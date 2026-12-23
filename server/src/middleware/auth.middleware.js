import User from "../models/User.js";
import { verifyToken } from "../services/jwt.service.js";

export default function authenticate(request, _response, next) {
  const authorization = request.get("authorization");

  if (!authorization) {
    const error = new Error("Authentication required");
    error.statusCode = 401;
    error.code = "AUTH_REQUIRED";
    return next(error);
  }

  const parts = authorization.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) {
    const error = new Error("Malformed Authorization header");
    error.statusCode = 401;
    error.code = "INVALID_TOKEN";
    return next(error);
  }

  let payload;
  try {
    payload = verifyToken(parts[1], request.app.locals.config.jwtSecret);
  } catch (error) {
    const authError = new Error(
      error?.name === "TokenExpiredError" ? "Authentication token expired" : "Invalid authentication token"
    );
    authError.statusCode = 401;
    authError.code = error?.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "INVALID_TOKEN";
    return next(authError);
  }

  User.findById(payload.sub)
    .then((user) => {
      if (!user) {
        const error = new Error("Authentication is no longer valid");
        error.statusCode = 401;
        error.code = "AUTH_REQUIRED";
        return next(error);
      }

      request.user = user;
      return next();
    })
    .catch(next);
}
