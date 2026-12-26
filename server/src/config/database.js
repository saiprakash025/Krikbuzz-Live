import mongoose from "mongoose";
import BallCommentary from "../models/BallCommentary.js";
import BallEvent from "../models/BallEvent.js";
import ChatMessage from "../models/ChatMessage.js";
import Match from "../models/Match.js";
import Prediction from "../models/Prediction.js";
import User from "../models/User.js";

const applicationDatabaseName = "krickbuzz_live";
const integrationTestDatabaseName = "krickbuzz_live_test";
const persistedModels = [User, Match, BallEvent, Prediction, ChatMessage, BallCommentary];

// init() only creates missing indexes; it never drops or rebuilds one.
// Every attempt settles before a failure is reported, so the caller never
// disconnects while an index build is still running.
async function initializeModels() {
  const results = await Promise.allSettled(
    persistedModels.map(async (model) => model.init())
  );
  const failure = results.find((result) => result.status === "rejected");
  if (failure) {
    throw failure.reason;
  }
}

// Driver messages can repeat the URI or stored values, so only name and code are kept.
function startupError(error) {
  return Object.assign(new Error("Database startup failed"), {
    reason: error?.name,
    code: error?.code
  });
}

export async function connectDatabase(
  mongoUri,
  databaseName = applicationDatabaseName
) {
  if (databaseName === applicationDatabaseName) {
    try {
      await mongoose.connect(mongoUri, {
        dbName: applicationDatabaseName,
        serverSelectionTimeoutMS: 10000
      });
      await initializeModels();
      return mongoose.connection;
    } catch (error) {
      try {
        await disconnectDatabase();
      } catch {
        throw new Error("Database startup failed and disconnect cleanup failed");
      }
      throw startupError(error);
    }
  }

  if (databaseName !== integrationTestDatabaseName) {
    throw new Error("Invalid database selection");
  }

  try {
    await mongoose.connect(mongoUri, {
      dbName: integrationTestDatabaseName,
      serverSelectionTimeoutMS: 10000
    });

    if (
      mongoose.connection.db?.databaseName !== integrationTestDatabaseName
    ) {
      throw new Error("Connected database does not match the selected database");
    }

    await initializeModels();
    return mongoose.connection;
  } catch (error) {
    try {
      await disconnectDatabase();
    } catch {
      throw new Error("Database startup failed and disconnect cleanup failed");
    }

    if (
      error instanceof Error &&
      error.message === "Connected database does not match the selected database"
    ) {
      throw error;
    }
    throw startupError(error);
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
