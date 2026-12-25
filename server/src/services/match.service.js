import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import { publishBallEvent } from "../realtime/ballEventHub.js";
import AppError from "../utils/AppError.js";
import { toPublicBallEvent } from "../utils/ballEvent.js";
import { ballDataSchema } from "../validators/match.validators.js";

const publicMatchFields = "_id name status createdAt updatedAt";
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
      id: String(match._id),
      name: match.name,
      status: match.status,
      createdAt: match.createdAt,
      updatedAt: match.updatedAt
    }))
  };
}

export async function getBallHistory(matchId, since) {
  await assertMatchExists(matchId);

  const balls = await BallEvent.find({
    matchId,
    seq: { $gt: since }
  })
    .select(publicBallFields)
    .sort({ seq: 1 })
    .lean();

  return {
    balls: balls.map(toPublicBallEvent)
  };
}

export async function assertMatchExists(matchId) {
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
  }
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
      });
      publishBallEvent(toPublicBallEvent(ballEvent));
    } finally {
      await session.endSession();
    }

    return ballEvent;
  });
}
