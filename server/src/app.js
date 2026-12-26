import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import authRoutes from "./routes/auth.routes.js";
import matchRoutes from "./routes/match.routes.js";

const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));
import errorMiddleware from "./middleware/error.middleware.js";

export function createApp(config) {
  const app = express();

  app.disable("x-powered-by");
  // One hosting proxy sits in front of the app (Render, Railway).
  app.set("trust proxy", 1);
  app.locals.config = config;
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/matches", matchRoutes);
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    // Client-side routes such as /matches/demo load the React app.
    app.get(/^\/(?!api(\/|$)|ws(\/|$)).*/, (_request, response) => {
      response.sendFile(path.join(clientDist, "index.html"));
    });
  }
  app.use(errorMiddleware);

  return app;
}
