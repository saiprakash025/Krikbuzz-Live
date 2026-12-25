import { rateLimit } from "express-rate-limit";

function limiter(windowMinutes, max) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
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

export const signupLimiter = limiter(15, 10);
export const loginLimiter = limiter(15, 20);
export const chatMessageLimiter = limiter(1, 10);
export const matchAskLimiter = limiter(1, 5);
export const matchSimulationLimiter = limiter(1, 5);
