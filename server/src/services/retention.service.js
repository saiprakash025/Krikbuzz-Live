import BallCommentary from "../models/BallCommentary.js";
import BallEvent from "../models/BallEvent.js";
import Prediction, { predictionBuckets } from "../models/Prediction.js";
import { bucketForRuns, pointsForPrediction } from "../utils/scoring.js";

export const KEPT_INNINGS = 4;
const floors = new Map();

// Every ball at or below this seq has been deleted.
export function prunedThroughSeq(matchId) {
  return floors.get(String(matchId)) ?? 0;
}

export async function loadPrunedFloor(matchId) {
  const first = await BallEvent.findOne({ matchId }).sort({ seq: 1 }).select("seq").lean();
  floors.set(String(matchId), first ? first.seq - 1 : 0);
}

// Scores predictions for old innings, then deletes their balls and commentary.
export async function pruneHistory(matchId, currentInnings) {
  const oldestKept = currentInnings - KEPT_INNINGS + 1;
  const old = { matchId, "data.innings": { $lt: oldestKept } };
  const balls = await BallEvent.find(old).select("seq data").lean();
  if (balls.length === 0) {
    return;
  }

  const overs = new Map();
  for (const { data } of balls) {
    const key = `${data.innings}:${data.over}`;
    const total = overs.get(key) ?? { innings: data.innings, over: data.over, runs: 0 };
    total.runs += data.runs;
    overs.set(key, total);
  }
  for (const { innings, over, runs } of overs.values()) {
    const actual = bucketForRuns(runs);
    for (const bucket of predictionBuckets) {
      await Prediction.updateMany(
        { matchId, innings, over, bucket },
        { $set: { settledPoints: pointsForPrediction(bucket, actual), settledExact: bucket === actual } }
      );
    }
  }

  const through = Math.max(...balls.map((ball) => ball.seq));
  floors.set(String(matchId), through);
  await BallCommentary.deleteMany({ matchId, seq: { $lte: through } });
  await BallEvent.deleteMany({ matchId, seq: { $lte: through } });
}
