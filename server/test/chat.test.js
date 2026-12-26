import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { jest } from "@jest/globals";
import { createApp } from "../src/app.js";
import BallEvent from "../src/models/BallEvent.js";
import ChatMessage from "../src/models/ChatMessage.js";
import Match from "../src/models/Match.js";
import User from "../src/models/User.js";
import { subscribeToChatMessages } from "../src/realtime/chatHub.js";
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase
} from "./setup.js";

const config = {
  nodeEnv: "test",
  jwtSecret: "test-only-jwt-secret",
  jwtExpiresIn: "1h",
  geminiApiKey: "test-only-gemini-key"
};

const app = createApp(config);
const originalFetch = global.fetch;
const originalGeminiApiKey = config.geminiApiKey;

function authHeader(user) {
  const token = jwt.sign({}, config.jwtSecret, {
    subject: user.id,
    expiresIn: config.jwtExpiresIn,
    algorithm: "HS256"
  });
  return `Bearer ${token}`;
}

async function createUser(email) {
  const passwordHash = await bcrypt.hash("test-password", 4);
  return User.create({
    name: "Chat Fan",
    email,
    passwordHash,
    role: "fan"
  });
}

function mockGemini(text, status = 200) {
  const mockedFetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    text: async () => JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }]
    })
  });
  global.fetch = mockedFetch;
  return mockedFetch;
}

async function sendMessage(match, user, body = { text: "Great shot!" }) {
  return request(app)
    .post(`/api/matches/${match.id}/chat`)
    .set("Authorization", authHeader(user))
    .send(body);
}

beforeAll(async () => {
  await startTestDatabase();
}, 45000);

beforeEach(() => {
  mockGemini('{"allowed":true}');
});

afterEach(async () => {
  await clearTestDatabase();
  global.fetch = originalFetch;
  app.locals.config.nodeEnv = "test";
  app.locals.config.geminiApiKey = originalGeminiApiKey;
}, 30000);

afterAll(stopTestDatabase, 16000);

describe("match chat API", () => {
  test("requires authentication and derives the author from the authenticated user", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("chat-fan@example.com");
    const unauthenticated = await request(app)
      .post(`/api/matches/${match.id}/chat`)
      .send({ text: "Great shot!" });
    const impersonationAttempt = await sendMessage(match, user, {
      text: "Great shot!",
      userId: new Match().id
    });
    const accepted = await sendMessage(match, user);

    expect(unauthenticated.status).toBe(401);
    expect(impersonationAttempt.status).toBe(400);
    expect(accepted.status).toBe(201);
    expect(accepted.body.message).toMatchObject({
      matchId: match.id,
      user: { id: user.id, name: "Chat Fan" },
      text: "Great shot!"
    });
    expect(accepted.body.message).not.toHaveProperty("email");
    expect(accepted.body.message).not.toHaveProperty("passwordHash");
    expect(await ChatMessage.countDocuments({ matchId: match.id })).toBe(1);
  });

  test.each([
    ["empty", { text: "   " }],
    ["too long", { text: "x".repeat(501) }],
    ["extra fields", { text: "Hello", userId: "another-user" }]
  ])("rejects %s chat content", async (_description, body) => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("invalid-chat@example.com");

    const response = await sendMessage(match, user, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(await ChatMessage.countDocuments()).toBe(0);
  });

  test("persists approved messages before publishing the public DTO", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("private-chat-user@example.com");
    const received = [];
    const unsubscribe = subscribeToChatMessages(match.id, (message) => {
      received.push(message);
    });
    const mockedFetch = global.fetch;

    try {
      const response = await sendMessage(match, user);
      const stored = await ChatMessage.findOne({ matchId: match.id }).lean();

      expect(response.status).toBe(201);
      expect(received).toEqual([response.body.message]);
      expect(stored.userId.toString()).toBe(user.id);
      expect(stored.text).toBe("Great shot!");
      expect(Object.keys(response.body.message).sort()).toEqual([
        "createdAt",
        "id",
        "matchId",
        "text",
        "user"
      ]);
      expect(mockedFetch).toHaveBeenCalledTimes(1);
      const [url, options] = mockedFetch.mock.calls[0];
      expect(url).not.toContain(config.geminiApiKey);
      expect(options.headers["x-goog-api-key"]).toBe(config.geminiApiKey);
      const prompt = JSON.parse(options.body).contents[0].parts[0].text;
      expect(prompt).toContain("Great shot!");
      expect(prompt).not.toContain(user.email);
      expect(prompt).not.toContain(user.name);
    } finally {
      unsubscribe();
    }
  });

  test("rejects moderated messages without storing or publishing them", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("moderated-chat@example.com");
    const received = [];
    const unsubscribe = subscribeToChatMessages(match.id, (message) => {
      received.push(message);
    });
    mockGemini('{"allowed":false}');

    try {
      const response = await sendMessage(match, user, {
        text: "This message is not allowed"
      });

      expect(response.status).toBe(422);
      expect(response.body.error).toEqual({
        code: "CHAT_MODERATED",
        message: "Message was not accepted"
      });
      expect(await ChatMessage.countDocuments()).toBe(0);
      expect(received).toEqual([]);
    } finally {
      unsubscribe();
    }
  });

  test.each([
    ["provider outage", { type: "response", status: 503 }],
    ["malformed moderation result", { type: "response", text: "not JSON" }],
    ["timeout", { type: "timeout" }]
  ])("fails closed on Gemini %s", async (_description, behavior) => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("gemini-error@example.com");

    if (behavior.type === "timeout") {
      global.fetch = jest.fn().mockRejectedValue(
        Object.assign(new Error("timeout"), { name: "TimeoutError" })
      );
    } else {
      mockGemini(behavior.text || "provider error", behavior.status || 200);
    }

    const response = await sendMessage(match, user);

    expect(response.status).toBe(behavior.type === "timeout" ? 504 : 503);
    expect(response.body.error.message).not.toMatch(/provider|timeout|key/i);
    expect(await ChatMessage.countDocuments()).toBe(0);
  });

  test("returns public chat history in cursor-paginated chronological pages", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("history-user@example.com");
    const storedIds = [];

    for (const text of ["First", "Second", "Third"]) {
      const response = await sendMessage(match, user, { text });
      storedIds.push(response.body.message.id);
    }

    const latestPage = await request(app).get(
      `/api/matches/${match.id}/chat?limit=2`
    );
    const olderPage = await request(app).get(
      `/api/matches/${match.id}/chat?limit=2&before=${latestPage.body.nextCursor}`
    );

    expect(latestPage.status).toBe(200);
    expect(latestPage.body.messages.map((message) => message.text)).toEqual([
      "Second",
      "Third"
    ]);
    expect(latestPage.body.nextCursor).toBe(storedIds[1]);
    expect(olderPage.body.messages.map((message) => message.text)).toEqual([
      "First"
    ]);
    expect(olderPage.body.nextCursor).toBeNull();
    expect(olderPage.body.messages[0].user).toEqual({
      id: user.id,
      name: "Chat Fan"
    });
  });

  test("rejects invalid chat cursors and query limits", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });

    const invalidCursor = await request(app).get(
      `/api/matches/${match.id}/chat?before=invalid`
    );
    const excessiveLimit = await request(app).get(
      `/api/matches/${match.id}/chat?limit=51`
    );

    expect(invalidCursor.status).toBe(400);
    expect(excessiveLimit.status).toBe(400);
  });

  test("requires authentication and preserves the exact AI answer response shape", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("question-user@example.com");
    await BallEvent.insertMany(
      Array.from({ length: 15 }, (_unused, index) => ({
        matchId: match.id,
        seq: index + 1,
        data: {
          innings: 1,
          over: Math.floor(index / 6) + 1,
          ball: (index % 6) + 1,
          runs: index + 1,
          wicket: false
        }
      }))
    );
    mockGemini(
      "The available match data is insufficient to calculate official run rate."
    );

    const unauthenticated = await request(app)
      .post(`/api/matches/${match.id}/ask`)
      .send({ question: "What is the current run rate?" });
    const response = await request(app)
      .post(`/api/matches/${match.id}/ask`)
      .set("Authorization", authHeader(user))
      .send({ question: "What is the current run rate?" });

    expect(unauthenticated.status).toBe(401);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      answer:
        "The available match data is insufficient to calculate official run rate."
    });
    const prompt = JSON.parse(global.fetch.mock.calls[0][1].body)
      .contents[0].parts[0].text;
    const context = JSON.parse(
      prompt.split("Context: ")[1].split("\nQuestion:")[0]
    );
    expect(context.inningsStatistics).toEqual([
      { innings: 1, totalRuns: 120, recordedDeliveries: 15, legalBalls: 15, overs: "2.3", runRate: 48 }
    ]);
    expect(context.recentBalls).toHaveLength(12);
    expect(context.recentBalls[0].seq).toBe(4);
    expect(context.recentBalls[11].seq).toBe(15);
    expect(prompt).toContain("inningsStatistics.legalBalls counts legal deliveries");
    expect(prompt).toContain("inningsStatistics.runRate is the computed runs per six legal balls");
    expect(prompt).not.toContain(user.email);
    expect(prompt).not.toContain(user.name);
  });

  test("returns a safe unavailable error for Gemini Q&A provider failures", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("question-provider-error@example.com");
    mockGemini("provider error", 429);

    const response = await request(app)
      .post(`/api/matches/${match.id}/ask`)
      .set("Authorization", authHeader(user))
      .send({ question: "How is the match going?" });

    expect(response.status).toBe(503);
    expect(response.body.error).toEqual({
      code: "AI_UNAVAILABLE",
      message: "AI service is temporarily unavailable"
    });
    expect(response.body.error.message).not.toMatch(/provider|key/i);
  });

  test("returns safely when the Gemini API key is missing", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("question-no-key@example.com");
    const mockedFetch = global.fetch;
    app.locals.config.geminiApiKey = undefined;

    const response = await request(app)
      .post(`/api/matches/${match.id}/ask`)
      .set("Authorization", authHeader(user))
      .send({ question: "How is the match going?" });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("AI_UNAVAILABLE");
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  test("maps a response-body timeout to a safe timeout response", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("question-body-timeout@example.com");
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.reject(
          Object.assign(new Error("body timeout"), { name: "TimeoutError" })
        )
    });

    const response = await request(app)
      .post(`/api/matches/${match.id}/ask`)
      .set("Authorization", authHeader(user))
      .send({ question: "How is the match going?" });

    expect(response.status).toBe(504);
    expect(response.body.error).toEqual({
      code: "AI_TIMEOUT",
      message: "AI service timed out"
    });
  });

  test("rate limits match Q&A requests", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("question-rate-limit@example.com");
    app.locals.config.nodeEnv = "development";
    mockGemini("A safe match update.");

    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(
        await request(app)
          .post(`/api/matches/${match.id}/ask`)
          .set("Authorization", authHeader(user))
          .send({ question: "How is the match going?" })
      );
    }

    expect(responses.slice(0, 5).every((response) => response.status === 200))
      .toBe(true);
    expect(responses[5].status).toBe(429);
    expect(responses[5].body.error.code).toBe("RATE_LIMITED");
  });

  test("rate limits valid chat sends", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const user = await createUser("rate-limited-chat@example.com");
    app.locals.config.nodeEnv = "development";

    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(
        await sendMessage(match, user, { text: `Message ${index}` })
      );
    }

    expect(responses.slice(0, 5).every((response) => response.status === 201))
      .toBe(true);
    expect(responses[5].status).toBe(429);
    expect(responses[5].body.error.code).toBe("RATE_LIMITED");
    // The rejected send never reaches moderation or storage.
    expect(global.fetch).toHaveBeenCalledTimes(5);
    expect(await ChatMessage.countDocuments({ matchId: match.id })).toBe(5);
  });
});
