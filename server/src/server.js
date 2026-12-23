import readEnvironment from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { createApp } from "./app.js";

async function startServer() {
  try {
    const config = readEnvironment();
    await connectDatabase(config.mongoUri);

    const app = createApp(config);
    app.listen(config.port, () => {
      console.log(`KRiKBUZZ LIVE server listening on port ${config.port}`);
    });

    const shutdown = async () => {
      await disconnectDatabase();
      process.exit(0);
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Server startup failed");
    process.exitCode = 1;
  }
}

startServer();
