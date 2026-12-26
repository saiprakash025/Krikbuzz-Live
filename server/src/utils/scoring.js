import { predictionBuckets } from "../models/Prediction.js";

const exactPoints = 10;
const adjacentPoints = 3;

export function bucketForRuns(runs) {
  if (runs <= 5) {
    return "0-5";
  }
  return runs <= 10 ? "6-10" : "11+";
}

// Adjacent means next to each other in predictionBuckets order.
export function pointsForPrediction(predictedBucket, actualBucket) {
  const predicted = predictionBuckets.indexOf(predictedBucket);
  const actual = predictionBuckets.indexOf(actualBucket);
  if (predicted === -1 || actual === -1) {
    return 0;
  }
  const distance = Math.abs(predicted - actual);
  if (distance === 0) {
    return exactPoints;
  }
  return distance === 1 ? adjacentPoints : 0;
}
