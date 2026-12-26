import { afterEach, expect, jest, test } from "@jest/globals";
import mongoose from "mongoose";
import readEnvironment from "../src/config/env.js";
import { connectDatabase } from "../src/config/database.js";
import BallCommentary from "../src/models/BallCommentary.js";
import BallEvent from "../src/models/BallEvent.js";
import ChatMessage from "../src/models/ChatMessage.js";
import Match from "../src/models/Match.js";
import Prediction from "../src/models/Prediction.js";
import User from "../src/models/User.js";

const testUri = "mongodb://127.0.0.1:27017/krickbuzz_live_test";
const applicationUri = "mongodb://127.0.0.1:27017/krickbuzz_live";
const baseEnvironment = {
  JWT_SECRET: "test-secret",
  JWT_EXPIRES_IN: "1h"
};
const originalDatabaseDescriptor = Object.getOwnPropertyDescriptor(
  mongoose.connection,
  "db"
);

afterEach(() => {
  jest.restoreAllMocks();
  if (originalDatabaseDescriptor) {
    Object.defineProperty(mongoose.connection, "db", originalDatabaseDescriptor);
  } else {
    delete mongoose.connection.db;
  }
});

test("normal mode selects MONGODB_URI and krickbuzz_live", () => {
  const config = readEnvironment({
    ...baseEnvironment,
    MONGODB_URI: applicationUri,
    MONGODB_TEST_URI: testUri
  });

  expect(config).toMatchObject({
    mongoUri: applicationUri,
    databaseName: "krickbuzz_live",
    localIntegrationTestMode: false
  });
});

test("explicit local integration-test mode selects the test URI and database", () => {
  const config = readEnvironment({
    ...baseEnvironment,
    LOCAL_INTEGRATION_TEST_MODE: "true",
    MONGODB_URI: applicationUri,
    MONGODB_TEST_URI: testUri
  });

  expect(config).toMatchObject({
    mongoUri: testUri,
    databaseName: "krickbuzz_live_test",
    localIntegrationTestMode: true
  });
});

test("integration-test mode is not enabled by a value other than exact true", () => {
  const config = readEnvironment({
    ...baseEnvironment,
    LOCAL_INTEGRATION_TEST_MODE: "TRUE",
    MONGODB_URI: applicationUri,
    MONGODB_TEST_URI: testUri
  });

  expect(config).toMatchObject({
    mongoUri: applicationUri,
    databaseName: "krickbuzz_live",
    localIntegrationTestMode: false
  });
});

test("integration-test mode requires MONGODB_TEST_URI without falling back", () => {
  expect(() =>
    readEnvironment({
      ...baseEnvironment,
      LOCAL_INTEGRATION_TEST_MODE: "true",
      MONGODB_URI: applicationUri
    })
  ).toThrow("MONGODB_TEST_URI is required");
});

test("integration-test mode rejects a URI targeting another database", () => {
  expect(() =>
    readEnvironment({
      ...baseEnvironment,
      LOCAL_INTEGRATION_TEST_MODE: "true",
      MONGODB_TEST_URI: "mongodb://127.0.0.1:27017/other_database"
    })
  ).toThrow("MONGODB_TEST_URI must target krickbuzz_live_test");
});

test.each([
  ["normal mode", applicationUri, "krickbuzz_live"],
  ["integration-test mode", testUri, "krickbuzz_live_test"]
])("%s passes only its selected database to MongoDB", async (_mode, uri, databaseName) => {
  jest.spyOn(mongoose, "connect").mockImplementation(async (_mongoUri, options) => {
    Object.defineProperty(mongoose.connection, "db", {
      configurable: true,
      value: { databaseName: options.dbName }
    });
    return mongoose;
  });
  jest.spyOn(mongoose, "disconnect").mockResolvedValue(mongoose);
  const userInit = jest.spyOn(User, "init").mockResolvedValue();
  const matchInit = jest.spyOn(Match, "init").mockResolvedValue();
  const ballEventInit = jest.spyOn(BallEvent, "init").mockResolvedValue();
  const otherInits = [Prediction, ChatMessage, BallCommentary].map((model) =>
    jest.spyOn(model, "init").mockResolvedValue()
  );

  await connectDatabase(uri, databaseName);

  expect(mongoose.connect).toHaveBeenCalledWith(uri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 10000
  });
  expect(userInit).toHaveBeenCalledTimes(1);
  expect(matchInit).toHaveBeenCalledTimes(1);
  expect(ballEventInit).toHaveBeenCalledTimes(1);
  for (const init of otherInits) {
    expect(init).toHaveBeenCalledTimes(1);
  }
});

test.each([
  [applicationUri, "krickbuzz_live"],
  [testUri, "krickbuzz_live_test"]
])("a failed index build disconnects and hides the driver message (%s)", async (uri, databaseName) => {
  jest.spyOn(mongoose, "connect").mockImplementation(async (_mongoUri, options) => {
    Object.defineProperty(mongoose.connection, "db", {
      configurable: true,
      value: { databaseName: options.dbName }
    });
    return mongoose;
  });
  const disconnectSpy = jest.spyOn(mongoose, "disconnect").mockResolvedValue(mongoose);
  for (const model of [User, Match, BallEvent, Prediction, ChatMessage]) {
    jest.spyOn(model, "init").mockResolvedValue();
  }
  jest.spyOn(BallCommentary, "init").mockRejectedValue(new Error("duplicate value: private"));

  await expect(connectDatabase(uri, databaseName)).rejects.toThrow(/^Database startup failed$/);
  expect(disconnectSpy).toHaveBeenCalledTimes(1);
});

test.each([
  [applicationUri, "krickbuzz_live"],
  [testUri, "krickbuzz_live_test"]
])("disconnect waits for index builds still pending after a failure (%s)", async (uri, databaseName) => {
  jest.spyOn(mongoose, "connect").mockImplementation(async (_mongoUri, options) => {
    Object.defineProperty(mongoose.connection, "db", {
      configurable: true,
      value: { databaseName: options.dbName }
    });
    return mongoose;
  });
  const disconnectSpy = jest.spyOn(mongoose, "disconnect").mockResolvedValue(mongoose);
  let finishPending;
  const pending = new Promise((resolve) => {
    finishPending = resolve;
  });
  jest.spyOn(User, "init").mockRejectedValue(new Error("duplicate value: private"));
  jest.spyOn(Match, "init").mockReturnValue(pending);
  for (const model of [BallEvent, Prediction, ChatMessage, BallCommentary]) {
    jest.spyOn(model, "init").mockResolvedValue();
  }

  const rejection = expect(connectDatabase(uri, databaseName)).rejects.toThrow(
    /^Database startup failed$/
  );
  await new Promise((resolve) => setImmediate(resolve));
  expect(Match.init).toHaveBeenCalledTimes(1);
  expect(disconnectSpy).not.toHaveBeenCalled();

  finishPending();
  await rejection;
  expect(disconnectSpy).toHaveBeenCalledTimes(1);
});

test("a connected database mismatch disconnects before initializing indexes", async () => {
  jest.spyOn(mongoose, "connect").mockImplementation(async () => {
    Object.defineProperty(mongoose.connection, "db", {
      configurable: true,
      value: { databaseName: "krickbuzz_live" }
    });
    return mongoose;
  });
  const disconnectSpy = jest
    .spyOn(mongoose, "disconnect")
    .mockResolvedValue(mongoose);
  const userInit = jest.spyOn(User, "init").mockResolvedValue();
  const matchInit = jest.spyOn(Match, "init").mockResolvedValue();
  const ballEventInit = jest.spyOn(BallEvent, "init").mockResolvedValue();

  await expect(
    connectDatabase(testUri, "krickbuzz_live_test")
  ).rejects.toThrow("Connected database does not match the selected database");

  expect(disconnectSpy).toHaveBeenCalledTimes(1);
  expect(userInit).not.toHaveBeenCalled();
  expect(matchInit).not.toHaveBeenCalled();
  expect(ballEventInit).not.toHaveBeenCalled();
});
