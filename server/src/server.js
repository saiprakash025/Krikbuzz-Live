import { createServer } from "node:http";
import readEnvironment from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { createApp } from "./app.js";
import { attachWebSocketServer } from "./realtime/websocket.js";

function closeHttpServer(server) {
  if (!server.listening) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function startServer() {
  try {
    const config = readEnvironment();
    await connectDatabase(config.mongoUri, config.databaseName);

    const httpServer = createServer(createApp(config));
    const closeWebSocketServer = attachWebSocketServer(httpServer);
    await new Promise((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(config.port, () => {
        httpServer.removeListener("error", reject);
        console.log(`KRiKBUZZ LIVE server listening on port ${config.port}`);
        resolve();
      });
    });

    let shutdownPromise;
    const shutdown = () => {
      if (!shutdownPromise) {
        shutdownPromise = (async () => {
          try {
            const closeResults = await Promise.allSettled([
              closeHttpServer(httpServer),
              closeWebSocketServer()
            ]);
            const closeFailure = closeResults.find(
              (result) => result.status === "rejected"
            );
            if (closeFailure) {
              throw closeFailure.reason;
            }
          } finally {
            await disconnectDatabase();
          }
        })();
      }
      return shutdownPromise;
    };

    const handleShutdown = () => {
      void shutdown().catch(() => {
        console.error("KRiKBUZZ LIVE server shutdown failed");
        process.exitCode = 1;
      });
    };

    process.on("SIGINT", handleShutdown);
    process.on("SIGTERM", handleShutdown);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Server startup failed");
    process.exitCode = 1;
  }
}

startServer();
