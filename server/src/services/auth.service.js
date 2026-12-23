import bcrypt from "bcryptjs";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import publicUser from "../utils/publicUser.js";
import { signToken } from "./jwt.service.js";

const bcryptRounds = 12;

export async function signup({ email, password, name }, config) {
  const passwordHash = await bcrypt.hash(password, bcryptRounds);

  let user;
  try {
    user = await User.create({
      name,
      email,
      passwordHash,
      role: "fan"
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
    }
    throw error;
  }

  const token = signToken(user, config.jwtSecret, config.jwtExpiresIn);
  return { token, user: publicUser(user) };
}

export async function login({ email, password }, config) {
  const user = await User.findOne({ email }).select("+passwordHash");

  if (!user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const token = signToken(user, config.jwtSecret, config.jwtExpiresIn);
  return { token, user: publicUser(user) };
}
