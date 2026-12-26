import "dotenv/config";

const allowedModes = new Set(["development", "test", "production"]);
const applicationDatabaseName = "krickbuzz_live";
const integrationTestDatabaseName = "krickbuzz_live_test";

function validateIntegrationTestUri(uri) {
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
    databaseName !== integrationTestDatabaseName
  ) {
    throw new Error("MONGODB_TEST_URI must target krickbuzz_live_test");
  }
}

function readEnvironment(environment = process.env) {
  const nodeEnv = environment.NODE_ENV || "development";

  if (!allowedModes.has(nodeEnv)) {
    throw new Error("Invalid NODE_ENV configuration");
  }

  const localIntegrationTestMode =
    environment.LOCAL_INTEGRATION_TEST_MODE === "true";
  const mongoUri = localIntegrationTestMode
    ? environment.MONGODB_TEST_URI
    : environment.MONGODB_URI;

  if (localIntegrationTestMode) {
    if (!mongoUri) {
      throw new Error("MONGODB_TEST_URI is required");
    }
    validateIntegrationTestUri(mongoUri);
  }

  const config = {
    port: Number(environment.PORT) || 3000,
    mongoUri,
    databaseName: localIntegrationTestMode
      ? integrationTestDatabaseName
      : applicationDatabaseName,
    localIntegrationTestMode,
    jwtSecret: environment.JWT_SECRET,
    jwtExpiresIn: environment.JWT_EXPIRES_IN,
    geminiApiKey: environment.GEMINI_API_KEY,
    nodeEnv
  };

  if (!localIntegrationTestMode && nodeEnv !== "test" && !config.mongoUri) {
    throw new Error("MONGODB_URI is required");
  }

  if (!config.jwtSecret) {
    throw new Error("JWT_SECRET is required");
  }

  if (!config.jwtExpiresIn) {
    throw new Error("JWT_EXPIRES_IN is required");
  }

  return config;
}

export default readEnvironment;
