import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import Prediction from "../models/Prediction.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";

function publicPrediction(prediction) {
  return {
    id: String(prediction._id),
    matchId: String(prediction.matchId),
    innings: prediction.innings,
    over: prediction.over,
    bucket: prediction.bucket,
    createdAt: prediction.createdAt
  };
}

function bucketForRuns(runs) {
  if (runs <= 5) {
    return "0-5";
  }
  if (runs <= 10) {
    return "6-10";
  }
  return "11+";
}

function hasLaterOverProgression(target, overStats) {
  return overStats.some(
    (stats) =>
      stats.innings === target.innings &&
      stats.over > target.over &&
      stats.lastSeq > target.lastSeq
  );
}

function hasLaterInningsProgression(target, overStats) {
  const latestSeqInInnings = Math.max(
    ...overStats
      .filter((stats) => stats.innings === target.innings)
      .map((stats) => stats.lastSeq)
  );
  if (target.lastSeq !== latestSeqInInnings) {
    return false;
  }

  return overStats.some(
    (stats) =>
      stats.innings > target.innings &&
      stats.lastSeq > target.lastSeq
  );
}

function predictionIsFinalized(target, overStats) {
  return (
    hasLaterOverProgression(target, overStats) ||
    hasLaterInningsProgression(target, overStats)
  );
}

export async function submitPrediction(matchId, userId, body) {
  const session = await mongoose.startSession();
  let createdPrediction;

  try {
    await session.withTransaction(async () => {
      const match = await Match.findOneAndUpdate(
        { _id: matchId },
        { $inc: { predictionCutoffVersion: 1 } },
        { returnDocument: "after", session, select: "_id" }
      );

      if (!match) {
        throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
      }

      const predictionKey = {
        matchId,
        userId,
        innings: body.innings,
        over: body.over
      };
      const existingPrediction = await Prediction.exists(
        predictionKey
      ).session(session);

      if (existingPrediction) {
        throw new AppError(
          409,
          "PREDICTION_EXISTS",
          "A prediction already exists for this over"
        );
      }

      const targetOverStarted = await BallEvent.exists({
        matchId,
        "data.innings": body.innings,
        "data.over": body.over
      }).session(session);

      if (targetOverStarted) {
        throw new AppError(
          409,
          "PREDICTION_CLOSED",
          "Predictions for this over are closed"
        );
      }

      [createdPrediction] = await Prediction.create(
        [{ ...predictionKey, bucket: body.bucket }],
        { session }
      );
    });

    return { prediction: publicPrediction(createdPrediction) };
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(
        409,
        "PREDICTION_EXISTS",
        "A prediction already exists for this over"
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function getMatchLeaderboard(matchId) {
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
  }

  const [predictions, overStats] = await Promise.all([
    Prediction.find({ matchId })
      .select("_id userId innings over bucket")
      .lean(),
    BallEvent.aggregate([
      { $match: { matchId: new mongoose.Types.ObjectId(matchId) } },
      {
        $group: {
          _id: {
            innings: "$data.innings",
            over: "$data.over"
          },
          totalRuns: { $sum: "$data.runs" },
          lastSeq: { $max: "$seq" }
        }
      }
    ])
  ]);

  const statsByOver = new Map(
    overStats.map((stats) => [
      `${stats._id.innings}:${stats._id.over}`,
      {
        innings: stats._id.innings,
        over: stats._id.over,
        totalRuns: stats.totalRuns,
        lastSeq: stats.lastSeq
      }
    ])
  );
  const allOverStats = [...statsByOver.values()];
  const totalsByUser = new Map();

  for (const prediction of predictions) {
    const target = statsByOver.get(
      `${prediction.innings}:${prediction.over}`
    );

    if (!target || !predictionIsFinalized(target, allOverStats)) {
      continue;
    }

    const userId = String(prediction.userId);
    const totals = totalsByUser.get(userId) || {
      points: 0,
      correctPredictions: 0,
      totalPredictions: 0
    };
    const isCorrect = bucketForRuns(target.totalRuns) === prediction.bucket;

    totals.totalPredictions += 1;
    if (isCorrect) {
      totals.points += 1;
      totals.correctPredictions += 1;
    }
    totalsByUser.set(userId, totals);
  }

  if (totalsByUser.size === 0) {
    return { leaderboard: [] };
  }

  const userIds = [...totalsByUser.keys()];
  const users = await User.find({ _id: { $in: userIds } })
    .select("_id name")
    .lean();
  const usersById = new Map(
    users.map((user) => [String(user._id), user])
  );
  const rows = [...totalsByUser.entries()]
    .map(([userId, totals]) => {
      const user = usersById.get(userId);
      return user
        ? {
            user: { id: userId, name: user.name },
            ...totals
          }
        : null;
    })
    .filter(Boolean)
    .sort(
      (left, right) =>
        right.points - left.points ||
        left.user.id.localeCompare(right.user.id)
    );

  let previousPoints;
  let previousRank = 0;
  const leaderboard = rows.map((row, index) => {
    const rank =
      row.points === previousPoints ? previousRank : index + 1;
    previousPoints = row.points;
    previousRank = rank;
    return { rank, ...row };
  });

  return { leaderboard };
}
