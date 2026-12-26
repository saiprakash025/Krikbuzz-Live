import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import User from "../models/User.js";

const applicationDatabaseName = "krickbuzz_live";
const integrationTestDatabaseName = "krickbuzz_live_test";

export async function connectDatabase(
  mongoUri,
  databaseName = applicationDatabaseName
) {
  if (databaseName === applicationDatabaseName) {
    await mongoose.connect(mongoUri, {
      dbName: applicationDatabaseName,
      serverSelectionTimeoutMS: 10000
    });

    await Promise.all([User.init(), Match.init(), BallEvent.init()]);
    return mongoose.connection;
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

    await Promise.all([User.init(), Match.init(), BallEvent.init()]);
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
    throw new Error("Database startup failed");
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
