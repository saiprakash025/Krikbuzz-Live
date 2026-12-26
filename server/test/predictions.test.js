import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { jest } from "@jest/globals";
import { createApp } from "../src/app.js";
import BallEvent from "../src/models/BallEvent.js";
import Match from "../src/models/Match.js";
import Prediction from "../src/models/Prediction.js";
import User from "../src/models/User.js";
import { appendBallEvent } from "../src/services/match.service.js";
import { submitPrediction } from "../src/services/prediction.service.js";
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase
} from "./setup.js";

const config = {
  nodeEnv: "test",
  jwtSecret: "test-only-jwt-secret",
  jwtExpiresIn: "1h"
};

const app = createApp(config);

async function createUser(email, role = "fan") {
  const passwordHash = await bcrypt.hash("test-password", 4);
  return User.create({
    name: email.split("@")[0],
    email,
    passwordHash,
    role
  });
}

function authHeader(user) {
  const token = jwt.sign({}, config.jwtSecret, {
    subject: user.id,
    expiresIn: config.jwtExpiresIn,
    algorithm: "HS256"
  });
  return `Bearer ${token}`;
}

function predictionBody(innings, over, bucket) {
  return { innings, over, bucket };
}

function ballData(innings, over, ball, runs) {
  return { innings, over, ball, runs, wicket: false };
}

async function sendPrediction(match, user, body) {
  return request(app)
    .post(`/api/matches/${match.id}/predictions`)
    .set("Authorization", authHeader(user))
    .send(body);
}

beforeAll(async () => {
  await startTestDatabase();
}, 45000);

afterEach(clearTestDatabase, 30000);

afterAll(stopTestDatabase, 16000);

describe("prediction API", () => {
  test("requires authentication, accepts fan and admin users, and rejects duplicates", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const fan = await createUser("prediction-fan@example.com");
    const admin = await createUser("prediction-admin@example.com", "admin");
    const body = predictionBody(1, 5, "6-10");
    await appendBallEvent(match.id, ballData(1, 4, 1, 1));

    const unauthenticated = await request(app)
      .post(`/api/matches/${match.id}/predictions`)
      .send(body);
    const fanResponse = await sendPrediction(match, fan, body);
    const duplicate = await sendPrediction(match, fan, body);
    const adminResponse = await sendPrediction(
      match,
      admin,
      predictionBody(1, 5, "0-5")
    );

    expect(unauthenticated.status).toBe(401);
    expect(fanResponse.status).toBe(201);
    expect(Object.keys(fanResponse.body.prediction).sort()).toEqual([
      "bucket",
      "createdAt",
      "id",
      "innings",
      "matchId",
      "over"
    ]);
    expect(fanResponse.body.prediction).toMatchObject({
      matchId: match.id,
      innings: 1,
      over: 5,
      bucket: "6-10"
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("PREDICTION_EXISTS");
    expect(adminResponse.status).toBe(201);
    expect(await Prediction.countDocuments({ matchId: match.id })).toBe(2);
  }, 15000);

  test.each([
    ["unsupported bucket", { innings: 1, over: 1, bucket: "6+" }],
    ["zero innings", { innings: 0, over: 1, bucket: "0-5" }],
    ["fractional over", { innings: 1, over: 1.5, bucket: "0-5" }],
    ["unsafe innings", { innings: Number.MAX_SAFE_INTEGER + 1, over: 1, bucket: "0-5" }],
    ["extra field", { innings: 1, over: 1, bucket: "0-5", userId: "other" }]
  ])("rejects %s", async (_description, body) => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("invalid-prediction@example.com");

    const response = await sendPrediction(match, user, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  test("rejects a prediction after the target over has started", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("closed-over@example.com");
    await appendBallEvent(match.id, ballData(1, 2, 1, 4));

    const response = await sendPrediction(
      match,
      user,
      predictionBody(1, 2, "0-5")
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("PREDICTION_CLOSED");
  });

  test("accepts only the next over", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("next-over@example.com");
    await appendBallEvent(match.id, ballData(1, 5, 1, 1));

    const current = await sendPrediction(match, user, predictionBody(1, 5, "0-5"));
    const later = await sendPrediction(match, user, predictionBody(1, 12, "0-5"));
    const next = await sendPrediction(match, user, predictionBody(1, 6, "0-5"));

    expect(current.body.error.code).toBe("PREDICTION_CLOSED");
    expect(later.status).toBe(409);
    expect(later.body.error.code).toBe("PREDICTION_NOT_OPEN");
    expect(later.body.error.message).toContain("innings 1, over 6");
    expect(next.status).toBe(201);
  });

  test.each([
    ["over 20", [{ innings: 1, over: 20, ball: 1, runs: 1, wicket: false }]],
    [
      "the tenth wicket",
      Array.from({ length: 10 }, (_unused, index) => ({
        innings: 1,
        over: Math.floor(index / 6) + 1,
        ball: (index % 6) + 1,
        runs: 0,
        wicket: true
      }))
    ]
  ])("opens the next innings after %s", async (_description, balls) => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("next-innings@example.com");
    for (const ball of balls) {
      await appendBallEvent(match.id, ball);
    }

    const response = await sendPrediction(match, user, predictionBody(2, 1, "0-5"));

    expect(response.status).toBe(201);
  });

  test("scores exact and non-adjacent buckets, excludes pending predictions, and uses competition ranks", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const users = await Promise.all([
      createUser("rank-a@example.com"),
      createUser("rank-b@example.com"),
      createUser("rank-c@example.com"),
      createUser("rank-pending@example.com")
    ]);

    await sendPrediction(match, users[0], predictionBody(1, 1, "0-5"));
    await sendPrediction(match, users[2], predictionBody(1, 1, "11+"));

    await appendBallEvent(match.id, ballData(1, 1, 1, 2));
    await sendPrediction(match, users[1], predictionBody(1, 2, "6-10"));
    await appendBallEvent(match.id, ballData(1, 1, 2, 3));
    await appendBallEvent(match.id, ballData(1, 2, 1, 6));
    await sendPrediction(match, users[3], predictionBody(1, 3, "0-5"));
    await appendBallEvent(match.id, ballData(1, 3, 1, 4));

    const response = await request(app).get(
      `/api/matches/${match.id}/leaderboard`
    );

    expect(response.status).toBe(200);
    expect(response.body.leaderboard).toHaveLength(3);
    expect(response.body.leaderboard.map((row) => row.rank)).toEqual([
      1,
      1,
      3
    ]);
    expect(
      response.body.leaderboard.slice(0, 2).map((row) => row.user.id)
    ).toEqual([users[0].id, users[1].id].sort());
    expect(response.body.leaderboard[2].user.id).toBe(users[2].id);
    expect(response.body.leaderboard[0]).toMatchObject({
      user: { id: expect.any(String), name: expect.any(String) },
      points: 10,
      correctPredictions: 1,
      totalPredictions: 1
    });
    expect(
      response.body.leaderboard.find((row) => row.user.id === users[2].id)
    ).toMatchObject({
      rank: 3,
      points: 0,
      correctPredictions: 0,
      totalPredictions: 1
    });
    expect(
      response.body.leaderboard.some((row) => row.user.id === users[3].id)
    ).toBe(false);
  }, 15000);

  test("scores the 11+ bucket and leaves an unfinished final over pending", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const users = await Promise.all([
      createUser("bucket-low@example.com"),
      createUser("bucket-mid@example.com"),
      createUser("bucket-high@example.com")
    ]);

    await sendPrediction(match, users[0], predictionBody(1, 1, "0-5"));
    await sendPrediction(match, users[1], predictionBody(1, 1, "6-10"));
    await sendPrediction(match, users[2], predictionBody(1, 1, "11+"));

    await appendBallEvent(match.id, ballData(1, 1, 1, 11));
    await appendBallEvent(match.id, ballData(1, 2, 1, 0));

    const response = await request(app).get(
      `/api/matches/${match.id}/leaderboard`
    );

    expect(response.body.leaderboard).toHaveLength(3);
    expect(
      response.body.leaderboard.find((row) => row.user.id === users[2].id)
    ).toMatchObject({
      points: 10,
      correctPredictions: 1,
      totalPredictions: 1
    });
    // 6-10 neighbours 11+; 0-5 does not.
    expect(
      response.body.leaderboard.find((row) => row.user.id === users[1].id)
    ).toMatchObject({ points: 3, correctPredictions: 0, totalPredictions: 1 });
    expect(
      response.body.leaderboard.find((row) => row.user.id === users[0].id)
    ).toMatchObject({ points: 0, correctPredictions: 0, totalPredictions: 1 });

    const repeated = await request(app).get(
      `/api/matches/${match.id}/leaderboard`
    );
    expect(repeated.body).toEqual(response.body);
  }, 15000);

  test("a higher innings finalizes the previous innings and public reads handle missing matches", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const completedInningsUser = await createUser("innings-done@example.com");
    const pendingUser = await createUser("innings-pending@example.com");

    await appendBallEvent(match.id, ballData(1, 3, 1, 1));
    await sendPrediction(
      match,
      completedInningsUser,
      predictionBody(1, 4, "0-5")
    );
    await appendBallEvent(match.id, ballData(1, 4, 1, 3));
    await appendBallEvent(match.id, ballData(2, 1, 1, 1));
    await sendPrediction(match, pendingUser, predictionBody(2, 2, "0-5"));
    await appendBallEvent(match.id, ballData(2, 2, 1, 4));

    const leaderboard = await request(app).get(
      `/api/matches/${match.id}/leaderboard`
    );
    const missingMatch = await request(app).get(
      "/api/matches/000000000000000000000001/leaderboard"
    );

    expect(leaderboard.body.leaderboard).toHaveLength(1);
    expect(leaderboard.body.leaderboard[0]).toMatchObject({
      user: { id: completedInningsUser.id },
      points: 10,
      correctPredictions: 1,
      totalPredictions: 1
    });
    expect(missingMatch.status).toBe(404);
    expect(missingMatch.body.error.code).toBe("MATCH_NOT_FOUND");
  }, 15000);
});

describe("prediction cutoff transaction coordination", () => {
  test("serializes a submission against a concurrent internal ball append", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("cutoff-race@example.com");
    const originalExists = BallEvent.exists.bind(BallEvent);
    const originalFindOneAndUpdate = Match.findOneAndUpdate.bind(Match);
    let releaseCutoffRead;
    let notifyCutoffRead;
    let notifyAppendUpdate;
    const cutoffReadReached = new Promise((resolve) => {
      notifyCutoffRead = resolve;
    });
    const appendUpdateReached = new Promise((resolve) => {
      notifyAppendUpdate = resolve;
    });
    const cutoffReadGate = new Promise((resolve) => {
      releaseCutoffRead = resolve;
    });
    const existsSpy = jest
      .spyOn(BallEvent, "exists")
      .mockImplementation((queryFilter) => {
        const query = originalExists(queryFilter);
        if (
          String(queryFilter.matchId) === match.id &&
          queryFilter["data.innings"] === 1 &&
          queryFilter["data.over"] === 1
        ) {
          notifyCutoffRead();
          return {
            session(session) {
              return cutoffReadGate.then(() => query.session(session));
            }
          };
        }
        return query;
      });
    const updateSpy = jest
      .spyOn(Match, "findOneAndUpdate")
      .mockImplementation((criteria, update, options) => {
        const query = originalFindOneAndUpdate(criteria, update, options);
        if (update?.$inc?.lastBallSeq === 1) {
          notifyAppendUpdate();
        }
        return query;
      });

    try {
      const submission = submitPrediction(
        match.id,
        user.id,
        predictionBody(1, 1, "0-5")
      );
      await cutoffReadReached;

      const append = appendBallEvent(match.id, ballData(1, 1, 1, 3));
      await appendUpdateReached;
      releaseCutoffRead();

      const [predictionResult, appendedEvent] = await Promise.all([
        submission,
        append
      ]);

      expect(predictionResult.prediction.bucket).toBe("0-5");
      expect(appendedEvent.seq).toBe(1);
      expect(await Prediction.countDocuments({ matchId: match.id })).toBe(1);
    } finally {
      releaseCutoffRead();
      existsSpy.mockRestore();
      updateSpy.mockRestore();
    }
  });
});
