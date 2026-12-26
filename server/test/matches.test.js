import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import BallEvent from "../src/models/BallEvent.js";
import Match from "../src/models/Match.js";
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
const ballData = (ball = 1) => ({
  innings: 1,
  over: 1,
  ball,
  runs: ball % 4,
  wicket: false
});

beforeAll(async () => {
  await startTestDatabase();
}, 45000);

afterEach(clearTestDatabase, 30000);

afterAll(stopTestDatabase, 16000);

describe("match APIs", () => {
  test("lists available matches", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });

    const response = await request(app).get("/api/matches");

    expect(response.status).toBe(200);
    expect(response.body.matches).toHaveLength(1);
    expect(response.body.matches[0]).toEqual({
      id: match.id,
      name: "Test Match",
      status: "live",
      createdAt: match.createdAt.toISOString(),
      updatedAt: match.updatedAt.toISOString()
    });
    expect(response.body.matches[0]).not.toHaveProperty("lastBallSeq");
  });

  test("returns an empty match list", async () => {
    const response = await request(app).get("/api/matches");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ matches: [] });
  });

  test("returns ball history strictly after since in sequence order", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    for (const ball of [1, 2, 3, 4, 5]) {
      await appendBallEvent(match.id, ballData(ball));
    }

    const response = await request(app).get(
      `/api/matches/${match.id}/balls?since=2`
    );

    expect(response.status).toBe(200);
    expect(response.body.balls.map((ball) => ball.seq)).toEqual([3, 4, 5]);
    expect(response.body.balls.every((ball) => ball.seq > 2)).toBe(true);
    expect(response.body).toMatchObject({ hasMore: false, nextSince: 5 });
    expect(response.body.balls[0]).toMatchObject({
      matchId: match.id,
      seq: 3,
      data: ballData(3)
    });
    expect(response.body.balls[0]).toHaveProperty("id");
    expect(response.body.balls[0]).toHaveProperty("createdAt");
  });

  test("defaults since to zero and returns all balls", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData());
    await appendBallEvent(match.id, ballData(2));

    const omittedSince = await request(app).get(
      `/api/matches/${match.id}/balls`
    );
    const zeroSince = await request(app).get(
      `/api/matches/${match.id}/balls?since=0`
    );

    expect(omittedSince.status).toBe(200);
    expect(zeroSince.status).toBe(200);
    expect(omittedSince.body.balls.map((ball) => ball.seq)).toEqual([1, 2]);
    expect(zeroSince.body).toEqual(omittedSince.body);
  });

  test("rejects an invalid match ID", async () => {
    const response = await request(app).get(
      "/api/matches/not-an-object-id/balls"
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  test("returns not found for a valid but missing match ID", async () => {
    const missingId = new mongoose.Types.ObjectId().toString();
    const response = await request(app).get(
      `/api/matches/${missingId}/balls`
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("MATCH_NOT_FOUND");
  });

  test.each([
    ["negative", "-1"],
    ["malformed", "abc"],
    ["decimal", "1.5"],
    ["unsafe integer", "9007199254740992"]
  ])("rejects a %s since value", async (_description, since) => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const response = await request(app).get(
      `/api/matches/${match.id}/balls?since=${since}`
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  test("returns an empty ball history", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const response = await request(app).get(
      `/api/matches/${match.id}/balls?since=0`
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ balls: [], hasMore: false, nextSince: 0 });
  });
});

describe("transactional ball sequence allocation", () => {
  test("allocates increasing sequence numbers for sequential appends", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });

    const first = await appendBallEvent(match.id, ballData(1));
    const second = await appendBallEvent(match.id, ballData(2));

    expect([first.seq, second.seq]).toEqual([1, 2]);
    const storedMatch = await Match.findById(match.id).select("+lastBallSeq");
    expect(storedMatch.lastBallSeq).toBe(2);
  });

  test("allocates unique increasing sequences for concurrent appends", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const appends = Array.from({ length: 8 }, (_unused, index) =>
      appendBallEvent(match.id, ballData(index + 1))
    );

    const createdBalls = await Promise.all(appends);
    const allocatedSequences = createdBalls.map((ball) => ball.seq);
    const sortedSequences = [...allocatedSequences].sort((a, b) => a - b);
    const storedBalls = await BallEvent.find({ matchId: match.id })
      .sort({ seq: 1 })
      .select("seq")
      .lean();
    const storedSequences = storedBalls.map((ball) => ball.seq);
    const storedMatch = await Match.findById(match.id).select("+lastBallSeq");

    expect(new Set(allocatedSequences).size).toBe(8);
    expect(sortedSequences).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(storedSequences).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(storedMatch.lastBallSeq).toBe(8);
  });

  test("rolls back the sequence counter when insertion fails", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await BallEvent.create({
      matchId: match.id,
      seq: 1,
      data: ballData()
    });

    await expect(appendBallEvent(match.id, ballData(2))).rejects.toMatchObject({
      code: 11000
    });

    const storedMatch = await Match.findById(match.id).select("+lastBallSeq");
    expect(storedMatch.lastBallSeq).toBe(0);
    expect(await BallEvent.countDocuments({ matchId: match.id })).toBe(1);
  });
});
