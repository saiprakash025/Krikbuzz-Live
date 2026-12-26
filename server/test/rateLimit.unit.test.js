import { afterAll, beforeAll, expect, jest, test } from "@jest/globals";
import express from "express";
import request from "supertest";

let app;

beforeAll(async () => {
  // Faked before the import, so the limiter's clock and timer are both fake.
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  const { chatMessageLimiter } = await import("../src/middleware/rateLimit.middleware.js");
  const { default: errorMiddleware } = await import("../src/middleware/error.middleware.js");

  app = express();
  app.locals.config = { nodeEnv: "development" };
  app.post("/chat", chatMessageLimiter, (_request, response) => response.sendStatus(201));
  app.use(errorMiddleware);
});

afterAll(() => jest.useRealTimers());

test("allows five messages per 10 seconds, then resets", async () => {
  const send = () => request(app).post("/chat");

  for (let index = 0; index < 5; index += 1) {
    expect((await send()).status).toBe(201);
  }
  const rejected = await send();
  expect(rejected.status).toBe(429);
  expect(rejected.body).toEqual({
    error: { code: "RATE_LIMITED", message: "Too many attempts" }
  });

  jest.advanceTimersByTime(9000);
  expect((await send()).status).toBe(429);

  jest.advanceTimersByTime(1001);
  for (let index = 0; index < 5; index += 1) {
    expect((await send()).status).toBe(201);
  }
  expect((await send()).status).toBe(429);
});
