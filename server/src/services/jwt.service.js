import jwt from "jsonwebtoken";

export function signToken(user, secret, expiresIn) {
  return jwt.sign(
    { role: user.role },
    secret,
    {
      subject: user.id,
      expiresIn,
      algorithm: "HS256"
    }
  );
}

export function verifyToken(token, secret) {
  return jwt.verify(token, secret, { algorithms: ["HS256"] });
}
