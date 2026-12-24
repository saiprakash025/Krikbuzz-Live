import express from "express";
import authRoutes from "./routes/auth.routes.js";
import matchRoutes from "./routes/match.routes.js";
import errorMiddleware from "./middleware/error.middleware.js";

export function createApp(config) {
  const app = express();

  app.disable("x-powered-by");
  app.locals.config = config;
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/matches", matchRoutes);
  app.use(errorMiddleware);

  return app;
}
