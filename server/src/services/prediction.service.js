import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import Prediction, { predictionBuckets } from "../models/Prediction.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import { bucketForRuns, pointsForPrediction } from "../utils/scoring.js";

export { pointsForPrediction };

const OVERS_PER_INNINGS = 20;
const WICKETS_PER_INNINGS = 10;

// The only over open for predictions: the one after the latest recorded ball.
async function findNextOver(matchId, session) {
  const latest = await BallEvent.findOne({ matchId })
    .sort({ seq: -1 })
    .select("data.innings data.over")
    .session(session)
    .lean();
  if (!latest) {
    return { innings: 1, over: 1 };
  }

  const { innings, over } = latest.data;
  const wickets = await BallEvent.countDocuments({
    matchId,
    "data.innings": innings,
    "data.wicket": true
  }).session(session);

  return over >= OVERS_PER_INNINGS || wickets >= WICKETS_PER_INNINGS
    ? { innings: innings + 1, over: 1 }
    : { innings, over: over + 1 };
}

function publicPrediction(prediction, publicMatchId) {
  return {
    id: String(prediction._id),
    matchId: String(publicMatchId ?? prediction.matchId),
    innings: prediction.innings,
    over: prediction.over,
    bucket: prediction.bucket,
    createdAt: prediction.createdAt
  };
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

export async function submitPrediction(
  matchId,
  userId,
  body,
  { publicMatchId } = {}
) {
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

      const nextOver = await findNextOver(matchId, session);
      if (body.innings !== nextOver.innings || body.over !== nextOver.over) {
        throw new AppError(
          409,
          "PREDICTION_NOT_OPEN",
          `Predictions are open only for innings ${nextOver.innings}, over ${nextOver.over}`
        );
      }

      [createdPrediction] = await Prediction.create(
        [{ ...predictionKey, bucket: body.bucket }],
        { session }
      );
    });

    return { prediction: publicPrediction(createdPrediction, publicMatchId) };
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
      .select("_id userId innings over bucket settledPoints settledExact")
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

    const settled = Number.isFinite(prediction.settledPoints);
    if (!settled && (!target || !predictionIsFinalized(target, allOverStats))) {
      continue;
    }

    const userId = String(prediction.userId);
    const totals = totalsByUser.get(userId) || {
      points: 0,
      correctPredictions: 0,
      totalPredictions: 0
    };
    const actualBucket = settled ? undefined : bucketForRuns(target.totalRuns);

    totals.totalPredictions += 1;
    totals.points += settled
      ? prediction.settledPoints
      : pointsForPrediction(prediction.bucket, actualBucket);
    // Only exact matches count as correct; adjacent ones earn points alone.
    if (settled ? prediction.settledExact : prediction.bucket === actualBucket) {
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
