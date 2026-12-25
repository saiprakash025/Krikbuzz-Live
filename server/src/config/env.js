import "dotenv/config";

const allowedModes = new Set(["development", "test", "production"]);

function readEnvironment() {
  const nodeEnv = process.env.NODE_ENV || "development";

  if (!allowedModes.has(nodeEnv)) {
    throw new Error("Invalid NODE_ENV configuration");
  }

  const config = {
    port: Number(process.env.PORT) || 3000,
    mongoUri: process.env.MONGODB_URI,
    jwtSecret: process.env.JWT_SECRET,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN,
    geminiApiKey: process.env.GEMINI_API_KEY,
    nodeEnv
  };

  if (nodeEnv !== "test" && !config.mongoUri) {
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
