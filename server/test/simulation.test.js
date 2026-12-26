import { createServer } from "node:http";
import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { jest } from "@jest/globals";
import { WebSocket } from "ws";
import { createApp } from "../src/app.js";
import BallEvent from "../src/models/BallEvent.js";
import Match from "../src/models/Match.js";
import Prediction from "../src/models/Prediction.js";
import User from "../src/models/User.js";
import { attachWebSocketServer } from "../src/realtime/websocket.js";
import { subscribeToBallEvents } from "../src/realtime/ballEventHub.js";
import { appendBallEvent } from "../src/services/match.service.js";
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

function ballData(over, ball, runs) {
  return { innings: 1, over, ball, runs, wicket: false };
}

async function createUser(email, role = "fan") {
  const passwordHash = await bcrypt.hash("test-password", 4);
  return User.create({
    name: email.split("@")[0],
    email,
    passwordHash,
    role
  });
}

function authHeader(user, claimedRole = "fan") {
  const token = jwt.sign({ role: claimedRole }, config.jwtSecret, {
    subject: user.id,
    expiresIn: config.jwtExpiresIn,
    algorithm: "HS256"
  });
  return `Bearer ${token}`;
}

function simulate(appInstance, match, user, events, claimedRole = "fan") {
  return request(appInstance)
    .post(`/api/matches/${match.id}/simulate`)
    .set("Authorization", authHeader(user, claimedRole))
    .send({ events });
}

function submitPrediction(match, user, innings, over, bucket) {
  return request(app)
    .post(`/api/matches/${match.id}/predictions`)
    .set("Authorization", authHeader(user))
    .send({ innings, over, bucket });
}

async function createTestWebSocketServer() {
  const httpServer = createServer(createApp(config));
  const closeWebSocketServer = attachWebSocketServer(httpServer);
  await new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(0, "127.0.0.1", () => {
      httpServer.removeListener("error", reject);
      resolve();
    });
  });

  return {
    url: `ws://127.0.0.1:${httpServer.address().port}/ws`,
    async close() {
      const httpClosed = new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
      await closeWebSocketServer();
      await httpClosed;
    }
  };
}

function waitForMessages(messages, count, timeoutMs = 2000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (messages.length >= count) {
        resolve();
        return;
      }
      if (Date.now() - startedAt >= timeoutMs) {
        reject(new Error("Timed out waiting for simulation WebSocket events"));
        return;
      }
      setTimeout(check, 5);
    };
    check();
  });
}

function closeClient(client) {
  if (client.readyState === WebSocket.CLOSED) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    client.once("close", resolve);
    if (client.readyState === WebSocket.OPEN) {
      client.close(1000);
    } else {
      client.terminate();
    }
  });
}

beforeAll(async () => {
  await startTestDatabase();
}, 45000);

afterEach(clearTestDatabase, 30000);

afterAll(stopTestDatabase, 16000);

describe("administrator match simulation", () => {
  test("requires authentication and database-backed administrator role", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const fan = await createUser("simulation-fan@example.com");
    const admin = await createUser("simulation-admin@example.com", "admin");
    const events = [ballData(1, 1, 4)];

    const unauthenticated = await request(app)
      .post(`/api/matches/${match.id}/simulate`)
      .send({ events });
    const deniedFan = await simulate(app, match, fan, events, "admin");
    const allowedAdmin = await simulate(app, match, admin, events);

    expect(unauthenticated.status).toBe(401);
    expect(deniedFan.status).toBe(403);
    expect(allowedAdmin.status).toBe(201);
    expect(allowedAdmin.body.simulation).toMatchObject({
      matchId: match.id,
      eventCount: 1,
      firstSeq: 1,
      lastSeq: 1
    });
  });

  test("rejects invalid and missing match IDs", async () => {
    const admin = await createUser("simulation-id-admin@example.com", "admin");
    const invalidId = await request(app)
      .post("/api/matches/not-an-object-id/simulate")
      .set("Authorization", authHeader(admin))
      .send({ events: [ballData(1, 1, 4)] });
    const missingMatch = await request(app)
      .post("/api/matches/000000000000000000000001/simulate")
      .set("Authorization", authHeader(admin))
      .send({ events: [ballData(1, 1, 4)] });

    expect(invalidId.status).toBe(400);
    expect(invalidId.body.error.code).toBe("VALIDATION_ERROR");
    expect(missingMatch.status).toBe(404);
    expect(missingMatch.body.error.code).toBe("MATCH_NOT_FOUND");
  });

  test.each([
    ["empty events", { events: [] }],
    ["too many events", { events: Array.from({ length: 31 }, () => ballData(1, 1, 0)) }],
    ["invalid event after a valid event", {
      events: [ballData(1, 1, 4), { innings: 1, over: 1, ball: 2, runs: 1 }]
    }],
    ["extra event field", {
      events: [{ ...ballData(1, 1, 4), legalDelivery: true }]
    }],
    ["extra body field", { events: [ballData(1, 1, 4)], matchId: "other-match" }],
    ["fractional innings", {
      events: [{ ...ballData(1, 1, 4), innings: 1.5 }]
    }],
    ["unsafe runs", {
      events: [{ ...ballData(1, 1, 4), runs: Number.MAX_SAFE_INTEGER + 1 }]
    }]
  ])("validates %s before any writes", async (_name, body) => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-validation@example.com", "admin");

    const response = await request(app)
      .post(`/api/matches/${match.id}/simulate`)
      .set("Authorization", authHeader(admin))
      .send(body);
    const storedMatch = await Match.findById(match.id).select("+simulationLockId");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(0);
    expect(storedMatch.simulationLockId).toBeUndefined();
  });

  test("rejects initial simulation when ball history already exists", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-history@example.com", "admin");
    await appendBallEvent(match.id, ballData(1, 1, 4));

    const response = await simulate(app, match, admin, [ballData(1, 2, 2)]);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SIMULATION_NOT_ELIGIBLE");
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(1);
  });

  test("preserves supplied event data and assigns contiguous sequences", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-order@example.com", "admin");
    const events = [
      ballData(2, 3, 4),
      { innings: 2, over: 4, ball: 1, runs: 1, wicket: true },
      ballData(1, 1, 0)
    ];

    const response = await simulate(app, match, admin, events);
    const stored = await BallEvent.find({ matchId: match.id })
      .sort({ seq: 1 })
      .select("seq data")
      .lean();

    expect(response.status).toBe(201);
    expect(response.body.simulation).toEqual({
      matchId: match.id,
      eventCount: 3,
      firstSeq: 1,
      lastSeq: 3
    });
    expect(stored.map((ball) => ball.seq)).toEqual([1, 2, 3]);
    expect(stored.map((ball) => ball.data)).toMatchObject(events);
  });

  test("serializes competing simulation requests from separate app instances", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-race@example.com", "admin");
    const secondApp = createApp(config);
    const events = [ballData(1, 1, 4), ballData(1, 2, 2)];

    const responses = await Promise.all([
      simulate(app, match, admin, events),
      simulate(secondApp, match, admin, events)
    ]);
    const stored = await BallEvent.find({ matchId: match.id }).sort({ seq: 1 });

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(stored.map((ball) => ball.seq)).toEqual([1, 2]);
  });

  test("rejects ordinary appends while a simulation owns the Match lock", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await Match.updateOne(
      { _id: match.id },
      { $set: { simulationLockId: "active-simulation" } }
    );

    await expect(appendBallEvent(match.id, ballData(1, 1, 4))).rejects.toMatchObject({
      statusCode: 409,
      code: "SIMULATION_IN_PROGRESS"
    });
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(0);
    const storedMatch = await Match.findById(match.id).select("+lastBallSeq");
    expect(storedMatch.lastBallSeq).toBe(0);
  });

  test("reports only database-verified progress after a partial failure", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-partial@example.com", "admin");
    const originalCreate = BallEvent.create.bind(BallEvent);
    let createCalls = 0;
    const createSpy = jest.spyOn(BallEvent, "create").mockImplementation((...args) => {
      createCalls += 1;
      if (createCalls === 2) {
        return Promise.reject(new Error("simulated append failure"));
      }
      return originalCreate(...args);
    });

    let response;
    try {
      response = await simulate(app, match, admin, [
        ballData(1, 1, 4),
        ballData(1, 2, 2),
        ballData(1, 3, 1)
      ]);
    } finally {
      createSpy.mockRestore();
    }

    expect(response.status).toBe(503);
    expect(response.body.error).toMatchObject({
      code: "SIMULATION_FAILED",
      progress: {
        status: "verified",
        eventCount: 1,
        firstSeq: 1,
        lastSeq: 1
      }
    });
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(1);
    const retry = await simulate(app, match, admin, [ballData(1, 1, 4)]);
    expect(retry.status).toBe(409);
  });

  test("verifies progress when publication fails after an event commit", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-publish-failure@example.com", "admin");
    const unsubscribe = subscribeToBallEvents(match.id, () => {
      throw new Error("simulated subscriber failure");
    });

    let response;
    try {
      response = await simulate(app, match, admin, [ballData(1, 1, 4)]);
    } finally {
      unsubscribe();
    }

    expect(response.status).toBe(503);
    expect(response.body.error.progress).toEqual({
      status: "verified",
      eventCount: 1,
      firstSeq: 1,
      lastSeq: 1
    });
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(1);
  });

  test("reports unknown progress when MongoDB verification fails", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-unknown@example.com", "admin");
    const findSpy = jest
      .spyOn(BallEvent, "find")
      .mockImplementation(() => {
        throw new Error("simulated progress read failure");
      });

    let response;
    try {
      response = await simulate(app, match, admin, [ballData(1, 1, 4)]);
    } finally {
      findSpy.mockRestore();
    }

    expect(response.status).toBe(503);
    expect(response.body.error).toMatchObject({
      code: "SIMULATION_FAILED",
      progress: { status: "unknown" }
    });
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(1);
  });

  test("delivers committed simulation events exactly once and in sequence over /ws", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-websocket@example.com", "admin");
    const server = await createTestWebSocketServer();
    const client = new WebSocket(`${server.url}?matchId=${match.id}`);
    const received = [];
    client.on("message", (data) => received.push(JSON.parse(data.toString())));
    client.on("error", () => {});

    try {
      await new Promise((resolve, reject) => {
        client.once("open", resolve);
        client.once("error", reject);
      });

      const events = [
        ballData(1, 1, 4),
        ballData(1, 2, 2),
        ballData(2, 1, 1)
      ];
      const response = await simulate(app, match, admin, events);
      await waitForMessages(received, events.length);
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(response.status).toBe(201);
      expect(received).toHaveLength(events.length);
      expect(received.map((message) => message.seq)).toEqual([1, 2, 3]);
      expect(received.every((message) => message.type === "ball")).toBe(true);
      expect(received.map((message) => message.ball.data)).toMatchObject(events);
      expect(received.every((message) => message.seq === message.ball.seq)).toBe(true);
    } finally {
      await closeClient(client);
      await server.close();
    }
  });

  test("preserves prediction cutoff and leaderboard scoring behavior", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const admin = await createUser("simulation-prediction-admin@example.com", "admin");
    const predictor = await createUser("simulation-predictor@example.com");
    const pendingPredictor = await createUser("simulation-pending@example.com");

    const prediction = await submitPrediction(match, predictor, 1, 1, "6-10");
    expect(prediction.status).toBe(201);

    const response = await simulate(app, match, admin, [
      ballData(1, 1, 4),
      ballData(1, 2, 3),
      ballData(2, 1, 1)
    ]);
    const pendingPrediction = await submitPrediction(
      match,
      pendingPredictor,
      1,
      3,
      "0-5"
    );
    const afterCutoff = await submitPrediction(
      match,
      pendingPredictor,
      1,
      1,
      "6-10"
    );
    const leaderboard = await request(app).get(
      `/api/matches/${match.id}/leaderboard`
    );

    expect(response.status).toBe(201);
    expect(pendingPrediction.status).toBe(201);
    expect(afterCutoff.status).toBe(409);
    expect(afterCutoff.body.error.code).toBe("PREDICTION_CLOSED");
    expect(leaderboard.status).toBe(200);
    expect(leaderboard.body.leaderboard).toHaveLength(1);
    expect(leaderboard.body.leaderboard[0]).toMatchObject({
      user: { id: predictor.id },
      points: 10,
      correctPredictions: 1,
      totalPredictions: 1
    });
  });

  test("limits simulation requests to five per minute", async () => {
    const limitedApp = createApp({ ...config, nodeEnv: "development" });
    const admin = await createUser("simulation-rate-limit@example.com", "admin");
    const matches = await Promise.all(
      Array.from({ length: 6 }, (_unused, index) =>
        Match.create({ name: `Rate Limit Match ${index}`, status: "live" })
      )
    );

    const responses = [];
    for (const match of matches) {
      responses.push(
        await simulate(limitedApp, match, admin, [ballData(1, 1, 1)])
      );
    }

    expect(responses.slice(0, 5).every((response) => response.status === 201)).toBe(
      true
    );
    expect(responses[5].status).toBe(429);
    expect(responses[5].body.error.code).toBe("RATE_LIMITED");
  }, 30000);
});
