import { createServer } from "node:http";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import readEnvironment from "./config/env.js";
import { attachWebSocketServer } from "./realtime/websocket.js";
import { createCommentaryWorker } from "./services/commentary.service.js";
import { ensureDemoMatch } from "./services/demoMatch.service.js";
import { createDemoSimulator } from "./services/demoSimulator.service.js";

const defaults = {
  readEnvironment,
  connectDatabase,
  disconnectDatabase,
  ensureDemoMatch,
  createDemoSimulator,
  createCommentaryWorker,
  createHttpServer: (config) => createServer(createApp(config)),
  attachWebSocketServer
};

function closeHttpServer(server) {
  if (!server?.listening) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

// Starts the application and returns an idempotent shutdown function. A failed
// step releases whatever had already started, then rethrows with `step` set.
export async function startApplication(overrides = {}) {
  const deps = { ...defaults, ...overrides };
  let connected = false;
  let demoSimulator;
  let commentaryWorker;
  let httpServer;
  let closeWebSocketServer;
  let shutdownPromise;
  let step = "configuration";

  async function release() {
    const failures = [];
    const attempt = async (action) => {
      try {
        await action();
      } catch (error) {
        failures.push(error);
      }
    };

    await Promise.all([
      attempt(() => demoSimulator?.stop()),
      attempt(() => closeHttpServer(httpServer)),
      attempt(() => closeWebSocketServer?.())
    ]);
    // Drains pending writes, so it must finish before the disconnect.
    await attempt(() => commentaryWorker?.stop());
    if (connected) {
      await attempt(() => deps.disconnectDatabase());
    }
    if (failures.length > 0) {
      throw failures[0];
    }
  }

  const shutdown = () => {
    shutdownPromise ??= release();
    return shutdownPromise;
  };

  try {
    const config = deps.readEnvironment();
    step = "database";
    await deps.connectDatabase(config.mongoUri, config.databaseName);
    connected = true;

    try {
      await deps.ensureDemoMatch();
    } catch {
      // Not fatal: the simulator retries initialization on each tick.
      console.error("Demo match initialization failed");
    }

    step = "services";
    demoSimulator = deps.createDemoSimulator();
    commentaryWorker = deps.createCommentaryWorker({ apiKey: config.geminiApiKey });
    httpServer = deps.createHttpServer(config);
    closeWebSocketServer = deps.attachWebSocketServer(httpServer);

    step = "listen";
    await listen(httpServer, config.port);

    step = "background services";
    if (config.nodeEnv !== "test") {
      commentaryWorker.start();
    }
    if (!config.localIntegrationTestMode && config.nodeEnv !== "test") {
      demoSimulator.start();
    }

    console.log(`KRiKBUZZ LIVE server listening on port ${config.port}`);
    return { shutdown };
  } catch (error) {
    try {
      await shutdown();
    } catch {
      console.error("Startup cleanup failed");
    }
    throw Object.assign(error, { step });
  }
}
