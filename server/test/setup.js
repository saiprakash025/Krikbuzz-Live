import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import BallCommentary from "../src/models/BallCommentary.js";
import BallEvent from "../src/models/BallEvent.js";
import ChatMessage from "../src/models/ChatMessage.js";
import Match from "../src/models/Match.js";
import Prediction from "../src/models/Prediction.js";
import User from "../src/models/User.js";

const testDatabaseName = "krickbuzz_live_test";
const envPath = fileURLToPath(new URL("../.env", import.meta.url));
loadEnv({ path: envPath });

let testDatabaseVerified = false;
let shutdownRequested = false;
const originalErrors = new WeakMap();
let startupPromise;
let disconnectPromise;
let teardownPromise;

export function getTestDatabaseUri(environment = process.env) {
  const uri = environment.MONGODB_TEST_URI;
  if (!uri) {
    throw new Error("MONGODB_TEST_URI is required for backend tests");
  }

  let parsedUri;
  let databaseName;
  try {
    parsedUri = new URL(uri);
    databaseName = decodeURIComponent(parsedUri.pathname.slice(1));
  } catch {
    throw new Error("MONGODB_TEST_URI must target krickbuzz_live_test");
  }

  if (
    !["mongodb:", "mongodb+srv:"].includes(parsedUri.protocol) ||
    !parsedUri.hostname ||
    databaseName !== testDatabaseName
  ) {
    throw new Error("MONGODB_TEST_URI must target krickbuzz_live_test");
  }

  return uri;
}

function verifyActiveTestDatabase() {
  if (
    mongoose.connection.readyState !== 1 ||
    !mongoose.connection.db ||
    mongoose.connection.db.databaseName !== testDatabaseName
  ) {
    throw new Error("Refusing database operation outside krickbuzz_live_test");
  }
}

const safeErrorNames = new Set([
  "Error",
  "MongoAPIError",
  "MongoInvalidArgumentError",
  "MongoNetworkError",
  "MongoNetworkTimeoutError",
  "MongoParseError",
  "MongoServerError",
  "MongoServerSelectionError",
  "MongooseError",
  "MongooseServerSelectionError"
]);

const safeNetworkCodes = new Set([
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ETIMEOUT",
  "ETIMEDOUT"
]);

function safeErrorDetails(stage, error) {
  const name =
    typeof error?.name === "string" && safeErrorNames.has(error.name)
      ? error.name
      : "DatabaseError";
  const rawCode = error?.code;
  const code =
    typeof rawCode === "number" && Number.isSafeInteger(rawCode)
      ? rawCode
      : typeof rawCode === "string" && safeNetworkCodes.has(rawCode)
        ? rawCode
      : null;
  const rawMessage = typeof error?.message === "string" ? error.message : "";
  let message = "Test database operation failed";

  if (rawMessage === "MONGODB_TEST_URI is required for backend tests") {
    message = rawMessage;
  } else if (rawMessage === "MONGODB_TEST_URI must target krickbuzz_live_test") {
    message = rawMessage;
  } else if (rawMessage === "Refusing database operation outside krickbuzz_live_test") {
    message = rawMessage;
  } else if (stage === "validating test database URI") {
    message = "Test database configuration is invalid";
  } else if (safeNetworkCodes.has(rawCode)) {
    message = "MongoDB DNS or network connection failed";
  } else if (name === "MongoServerSelectionError") {
    message = "MongoDB server selection failed";
  } else if (rawCode === 18 || /authentication failed|bad auth/i.test(rawMessage)) {
    message = "MongoDB authentication failed";
  } else if (stage === "initializing user index") {
    message = "Test database index initialization failed";
  } else if (stage === "clearing test data") {
    message = "Test database cleanup failed";
  }

  return { name, code, message };
}

function reportDatabaseError(stage, error) {
  const details = safeErrorDetails(stage, error);
  console.error(
    `[test-db] ${JSON.stringify({
      stage,
      name: details.name,
      code: details.code,
      message: details.message
    })}`
  );
  return details;
}

async function closeTestConnection() {
  if (disconnectPromise) {
    await disconnectPromise;
    return;
  }

  if (mongoose.connection.readyState === 0) {
    return;
  }

  if (mongoose.connection.readyState !== 1) {
    throw new Error("Test database connection is not settled");
  }

  disconnectPromise = mongoose.disconnect().catch((error) => {
    disconnectPromise = undefined;
    throw error;
  });
  await disconnectPromise;
}

function throwSafeSetupError(stage, originalError, cleanupError) {
  const details = reportDatabaseError(stage, originalError);
  const safeError = new Error(details.message);
  originalErrors.set(safeError, { stage, originalError, cleanupError });

  if (cleanupError) {
    reportDatabaseError("closing test database after setup failure", cleanupError);
  }

  throw safeError;
}

function notifyWatchdog(type) {
  if (typeof process.send === "function" && process.connected) {
    process.send({ type });
  }
}

async function initializeTestDatabase() {
  shutdownRequested = false;
  testDatabaseVerified = false;
  let stage = "validating test database URI";

  try {
    const uri = getTestDatabaseUri();
    stage = "connecting to test database";
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

    if (shutdownRequested) {
      stage = "closing late test database connection";
      await closeTestConnection();
      throw new Error("Test database setup was cancelled during teardown");
    }

    stage = "verifying active test database";
    verifyActiveTestDatabase();
    testDatabaseVerified = true;

    stage = "initializing user index";
    await User.init();

    stage = "initializing match, ball, prediction, and chat indexes";
    // Every attempt settles before a failure reaches the cleanup below.
    const results = await Promise.allSettled(
      [Match, BallEvent, Prediction, ChatMessage, BallCommentary].map(async (model) => model.init())
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) {
      throw failure.reason;
    }

    if (shutdownRequested) {
      throw new Error("Test database setup was cancelled during teardown");
    }

    stage = "clearing test data";
    await clearTestDatabase();
  } catch (error) {
    testDatabaseVerified = false;
    let cleanupError;
    try {
      await closeTestConnection();
    } catch (closeError) {
      cleanupError = closeError;
    }
    throwSafeSetupError(stage, error, cleanupError);
  }
}

export function startTestDatabase() {
  if (!startupPromise) {
    startupPromise = initializeTestDatabase();
    startupPromise.catch(() => {});
  }
  return startupPromise;
}

export async function clearTestDatabase() {
  if (!testDatabaseVerified) {
    return;
  }

  verifyActiveTestDatabase();
  const collections = mongoose.connection.collections;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({}))
  );
}

async function teardownTestDatabase() {
  notifyWatchdog("database-teardown-started");
  shutdownRequested = true;
  testDatabaseVerified = false;

  try {
    if (startupPromise) {
      try {
        await startupPromise;
      } catch {
        // Startup has already reported a sanitized diagnostic to Jest.
      }
    }

    await closeTestConnection();
    if (mongoose.connection.readyState !== 0) {
      throw new Error("Test database connection remained open after teardown");
    }

    notifyWatchdog("database-teardown-completed");
  } catch (error) {
    const details = reportDatabaseError("test database teardown", error);
    const safeError = new Error(details.message);
    originalErrors.set(safeError, { stage: "test database teardown", originalError: error });
    throw safeError;
  } finally {
    testDatabaseVerified = false;
  }
}

export function stopTestDatabase() {
  if (!teardownPromise) {
    teardownPromise = teardownTestDatabase();
  }
  return teardownPromise;
}
