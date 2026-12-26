import { afterEach, expect, jest, test } from "@jest/globals";
import BallEvent from "../src/models/BallEvent.js";
import Match from "../src/models/Match.js";
import Prediction from "../src/models/Prediction.js";
import User from "../src/models/User.js";
import {
  getMatchLeaderboard,
  pointsForPrediction
} from "../src/services/prediction.service.js";

const matchId = "65f000000000000000000001";
const chain = (value) => ({ select: () => ({ lean: async () => value }) });

afterEach(() => jest.restoreAllMocks());

test.each([
  ["0-5", "0-5", 10],
  ["6-10", "6-10", 10],
  ["11+", "11+", 10],
  ["0-5", "6-10", 3],
  ["6-10", "0-5", 3],
  ["6-10", "11+", 3],
  ["11+", "6-10", 3],
  ["0-5", "11+", 0],
  ["11+", "0-5", 0],
  ["unknown", "0-5", 0]
])("predicting %s when the result is %s earns %i", (predicted, actual, points) => {
  expect(pointsForPrediction(predicted, actual)).toBe(points);
});

test("reading a settled leaderboard again does not add points", async () => {
  const prediction = (userId, over, bucket) => ({ userId, innings: 1, over, bucket });
  jest.spyOn(Match, "exists").mockResolvedValue({ _id: matchId });
  jest.spyOn(Prediction, "find").mockReturnValue(
    chain([
      prediction("exact", 1, "6-10"),
      prediction("adjacent", 1, "11+"),
      prediction("exact", 2, "0-5"),
      prediction("adjacent", 2, "0-5")
    ])
  );
  // Over 1 is finished (8 runs); over 2 is still pending.
  jest.spyOn(BallEvent, "aggregate").mockResolvedValue([
    { _id: { innings: 1, over: 1 }, totalRuns: 8, lastSeq: 6 },
    { _id: { innings: 1, over: 2 }, totalRuns: 2, lastSeq: 7 }
  ]);
  jest.spyOn(User, "find").mockReturnValue(
    chain([
      { _id: "exact", name: "A" },
      { _id: "adjacent", name: "B" }
    ])
  );

  const first = await getMatchLeaderboard(matchId);
  const second = await getMatchLeaderboard(matchId);

  expect(first.leaderboard.map((row) => [row.user.id, row.points, row.correctPredictions, row.totalPredictions])).toEqual([
    ["exact", 10, 1, 1],
    ["adjacent", 3, 0, 1]
  ]);
  expect(second).toEqual(first);
});
