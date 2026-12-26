import { rateLimit } from "express-rate-limit";

const minuteMs = 60 * 1000;

const byUser = (request) => `user:${request.user?.id ?? "anonymous"}`;

function limiter(windowMs, max, options = {}) {
  return rateLimit({
    ...options,
    windowMs,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (request) => request.app.locals.config.nodeEnv === "test",
    handler: (_request, _response, next) => {
      const error = new Error("Too many attempts");
      error.statusCode = 429;
      error.code = "RATE_LIMITED";
      next(error);
    }
  });
}

export const signupLimiter = limiter(15 * minuteMs, 100);
export const loginLimiter = limiter(15 * minuteMs, 100);
export const chatMessageLimiter = limiter(10 * 1000, 5, { keyGenerator: byUser });
export const matchAskLimiter = limiter(minuteMs, 5, { keyGenerator: byUser });
export const matchSimulationLimiter = limiter(minuteMs, 5);
