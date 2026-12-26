import mongoose from "mongoose";
import BallCommentary from "../models/BallCommentary.js";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import { publishBallEvent } from "../realtime/ballEventHub.js";
import AppError from "../utils/AppError.js";
import { toPublicBallEvent } from "../utils/ballEvent.js";
import { toPublicCommentary } from "../utils/commentary.js";
import { toPublicMatchId } from "../utils/matchIdentifier.js";
import { resolveMatch } from "./matchResolver.service.js";
import { ballDataSchema } from "../validators/match.validators.js";

const publicMatchFields = "_id publicId name status createdAt updatedAt";
const publicBallFields = "_id matchId seq data createdAt";
const appendQueues = new Map();

// Avoid same-process write conflicts; the transaction remains authoritative across processes.
async function serializeMatchAppend(matchId, append) {
  const key = String(matchId);
  const previous = appendQueues.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  appendQueues.set(key, current);

  await previous;
  try {
    return await append();
  } finally {
    release();
    if (appendQueues.get(key) === current) {
      appendQueues.delete(key);
    }
  }
}

export async function listMatches() {
  const matches = await Match.find()
    .select(publicMatchFields)
    .sort({ _id: 1 })
    .lean();

  return {
    matches: matches.map((match) => ({
      id: toPublicMatchId(match),
      name: match.name,
      status: match.status,
      createdAt: match.createdAt,
      updatedAt: match.updatedAt
    }))
  };
}

// With `limit`, returns one page plus `hasMore` and `nextSince`; REST requests
// always have one. Without it (internal callers only), returns every ball.
export async function getBallHistory(
  matchId,
  since,
  { publicMatchId, includeCommentary = true, limit } = {}
) {
  await assertMatchExists(matchId);

  let query = BallEvent.find({
    matchId,
    seq: { $gt: since }
  })
    .select(publicBallFields)
    .sort({ seq: 1 });
  if (limit !== undefined) {
    // One extra document shows whether another page exists.
    query = query.limit(limit + 1);
  }
  const found = await query.lean();
  const hasMore = limit !== undefined && found.length > limit;
  const balls = hasMore ? found.slice(0, limit) : found;

  let records = [];
  if (includeCommentary && (limit === undefined || balls.length > 0)) {
    const seq = { $gt: since };
    if (limit !== undefined) {
      seq.$lte = balls[balls.length - 1].seq;
    }
    records = await BallCommentary.find({ matchId, seq })
      .select("seq text source createdAt")
      .lean();
  }
  const commentaryBySeq = new Map(
    records.map((record) => [record.seq, toPublicCommentary(record)])
  );

  const result = {
    balls: balls.map((ball) =>
      toPublicBallEvent(
        { ...ball, commentary: commentaryBySeq.get(ball.seq) },
        publicMatchId ?? String(ball.matchId),
        { includeCommentary }
      )
    )
  };
  if (limit !== undefined) {
    result.hasMore = hasMore;
    result.nextSince = balls.length > 0 ? balls[balls.length - 1].seq : since;
  }
  return result;
}

export async function getRecentCommentary(matchId, publicMatchId) {
  const records = await BallCommentary.find({ matchId })
    .select("seq text source createdAt")
    .sort({ seq: -1 })
    .limit(50)
    .lean();

  return records.reverse().map((record) => ({
    type: "commentary",
    matchId: publicMatchId,
    seq: record.seq,
    commentary: toPublicCommentary(record)
  }));
}

export async function assertMatchExists(identifier) {
  return resolveMatch(identifier);
}

export async function appendBallEvent(matchId, data, { simulationLockId } = {}) {
  const parsedData = ballDataSchema.safeParse(data);
  if (!parsedData.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Ball data is invalid",
      parsedData.error.issues.map((issue) => ({
        field: issue.path.join(".") || "data",
        message: issue.message
      }))
    );
  }

  return serializeMatchAppend(matchId, async () => {
    const session = await mongoose.startSession();
    let ballEvent;
    let publicMatchId;

    try {
      await session.withTransaction(async () => {
        const match = await Match.findOneAndUpdate(
          {
            _id: matchId,
            lastBallSeq: { $lt: Number.MAX_SAFE_INTEGER },
            ...(simulationLockId
              ? { simulationLockId }
              : {
                  $or: [
                    { simulationLockId: { $exists: false } },
                    { simulationLockId: null }
                  ]
                })
          },
          { $inc: { lastBallSeq: 1, predictionCutoffVersion: 1 } },
          {
            returnDocument: "after",
            runValidators: true,
            session,
            select: "+lastBallSeq"
          }
        );

        if (!match) {
          const existingMatch = await Match.findById(matchId)
            .select("+lastBallSeq +simulationLockId")
            .session(session);
          if (!existingMatch) {
            throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
          }
          if (
            simulationLockId &&
            existingMatch.simulationLockId !== simulationLockId
          ) {
            throw new AppError(
              409,
              "SIMULATION_LOCK_LOST",
              "Simulation no longer owns the match"
            );
          }
          if (!simulationLockId && existingMatch.simulationLockId) {
            throw new AppError(
              409,
              "SIMULATION_IN_PROGRESS",
              "A simulation is in progress for this match"
            );
          }
          throw new AppError(409, "SEQUENCE_EXHAUSTED", "Match sequence is exhausted");
        }

        const [createdBall] = await BallEvent.create(
          [
            {
              matchId,
              seq: match.lastBallSeq,
              data: parsedData.data
            }
          ],
          { session }
        );
        ballEvent = createdBall;
        publicMatchId = toPublicMatchId(match);
      });
      publishBallEvent(
        toPublicBallEvent(ballEvent, publicMatchId),
        String(ballEvent.matchId)
      );
    } finally {
      await session.endSession();
    }

    return ballEvent;
  });
}
