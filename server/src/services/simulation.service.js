import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import { appendBallEvent } from "./match.service.js";
import AppError from "../utils/AppError.js";

function simulationConflict(code, message) {
  return new AppError(409, code, message);
}

async function acquireSimulationLock(matchId, simulationLockId) {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const match = await Match.findById(matchId)
        .select("+lastBallSeq +simulationLockId")
        .session(session);

      if (!match) {
        throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
      }

      const existingBall = await BallEvent.exists({ matchId }).session(session);
      if (existingBall || match.lastBallSeq !== 0) {
        throw simulationConflict(
          "SIMULATION_NOT_ELIGIBLE",
          "Simulation requires a match with no recorded balls"
        );
      }

      const claimedMatch = await Match.findOneAndUpdate(
        {
          _id: matchId,
          lastBallSeq: 0,
          $or: [
            { simulationLockId: { $exists: false } },
            { simulationLockId: null }
          ]
        },
        { $set: { simulationLockId } },
        {
          returnDocument: "after",
          session,
          select: "+lastBallSeq +simulationLockId"
        }
      );

      if (!claimedMatch) {
        throw simulationConflict(
          "SIMULATION_IN_PROGRESS",
          "A simulation or ball append is already in progress"
        );
      }
    });
  } finally {
    await session.endSession();
  }
}

async function releaseSimulationLock(matchId, simulationLockId) {
  const result = await Match.updateOne(
    { _id: matchId, simulationLockId },
    { $unset: { simulationLockId: 1 } }
  );

  if (result.matchedCount !== 1) {
    throw simulationConflict(
      "SIMULATION_LOCK_LOST",
      "Simulation lock could not be released"
    );
  }
}

function dataMatches(actual, expected) {
  return (
    actual.innings === expected.innings &&
    actual.over === expected.over &&
    actual.ball === expected.ball &&
    actual.runs === expected.runs &&
    (actual.extraType ?? "none") === (expected.extraType ?? "none") &&
    (actual.extraRuns ?? 0) === (expected.extraRuns ?? 0) &&
    actual.wicket === expected.wicket &&
    actual.batter === expected.batter &&
    actual.nonStriker === expected.nonStriker &&
    actual.bowler === expected.bowler
  );
}

async function readVerifiedProgress(matchId, events) {
  const [persistedBalls, match] = await Promise.all([
    BallEvent.find({ matchId })
      .select("seq data")
      .sort({ seq: 1 })
      .lean(),
    Match.findById(matchId).select("+lastBallSeq").lean()
  ]);

  const isExpectedPrefix =
    Boolean(match) &&
    match.lastBallSeq === persistedBalls.length &&
    persistedBalls.length <= events.length &&
    persistedBalls.every(
      (ball, index) =>
        ball.seq === index + 1 && dataMatches(ball.data, events[index])
    );

  if (!isExpectedPrefix) {
    return { status: "unknown" };
  }

  const eventCount = persistedBalls.length;
  return {
    status: "verified",
    eventCount,
    firstSeq: eventCount > 0 ? persistedBalls[0].seq : null,
    lastSeq: eventCount > 0 ? persistedBalls[eventCount - 1].seq : null
  };
}

function simulationFailure(progress) {
  return new AppError(
    503,
    "SIMULATION_FAILED",
    "Simulation could not be completed",
    { progress }
  );
}

export async function simulateMatch(matchId, events, { publicMatchId } = {}) {
  const simulationLockId = randomUUID();
  await acquireSimulationLock(matchId, simulationLockId);

  let progress = { status: "unknown" };
  let failure;

  try {
    for (const event of events) {
      await appendBallEvent(matchId, event, { simulationLockId });
    }

    progress = await readVerifiedProgress(matchId, events);
    if (
      progress.status !== "verified" ||
      progress.eventCount !== events.length
    ) {
      failure = new Error("Persisted simulation events did not match the request");
    }
  } catch (error) {
    failure = error;
    try {
      progress = await readVerifiedProgress(matchId, events);
    } catch {
      progress = { status: "unknown" };
    }
  }

  try {
    await releaseSimulationLock(matchId, simulationLockId);
  } catch (error) {
    failure = failure || error;
  }

  if (failure) {
    throw simulationFailure(progress);
  }

  return {
    simulation: {
      matchId: String(publicMatchId ?? matchId),
      eventCount: progress.eventCount,
      firstSeq: progress.firstSeq,
      lastSeq: progress.lastSeq
    }
  };
}
