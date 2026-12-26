import { afterAll, expect, jest, test } from "@jest/globals";
import mongoose from "mongoose";
import BallCommentary from "../src/models/BallCommentary.js";
import BallEvent from "../src/models/BallEvent.js";
import ChatMessage from "../src/models/ChatMessage.js";
import Match from "../src/models/Match.js";
import Prediction from "../src/models/Prediction.js";
import User from "../src/models/User.js";
import { startTestDatabase } from "./setup.js";

// Kept in its own file: startTestDatabase caches its first result.
const previousUri = process.env.MONGODB_TEST_URI;
const originalDb = Object.getOwnPropertyDescriptor(mongoose.connection, "db");

afterAll(() => {
  jest.restoreAllMocks();
  delete mongoose.connection.readyState;
  if (originalDb) {
    Object.defineProperty(mongoose.connection, "db", originalDb);
  } else {
    delete mongoose.connection.db;
  }
  if (previousUri === undefined) {
    delete process.env.MONGODB_TEST_URI;
  } else {
    process.env.MONGODB_TEST_URI = previousUri;
  }
});

test("disconnects only after a delayed index build settles", async () => {
  process.env.MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/krickbuzz_live_test";
  let readyState = 0;
  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    get: () => readyState
  });
  Object.defineProperty(mongoose.connection, "db", {
    configurable: true,
    value: { databaseName: "krickbuzz_live_test" }
  });
  jest.spyOn(mongoose, "connect").mockImplementation(async () => {
    readyState = 1;
    return mongoose;
  });
  const disconnect = jest.spyOn(mongoose, "disconnect").mockImplementation(async () => {
    readyState = 0;
  });
  const log = jest.spyOn(console, "error").mockImplementation(() => {});

  let finishDelayed;
  const delayed = new Promise((resolve) => {
    finishDelayed = resolve;
  });
  jest.spyOn(Match, "init").mockRejectedValue(new Error("mongodb://user:secret@host"));
  jest.spyOn(BallEvent, "init").mockReturnValue(delayed);
  for (const model of [User, Prediction, ChatMessage, BallCommentary]) {
    jest.spyOn(model, "init").mockResolvedValue();
  }

  const rejection = expect(startTestDatabase()).rejects.toThrow(
    /^Test database operation failed$/
  );
  await new Promise((resolve) => setImmediate(resolve));
  expect(BallEvent.init).toHaveBeenCalledTimes(1);
  expect(disconnect).not.toHaveBeenCalled();

  finishDelayed();
  await rejection;
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
});
