import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import User from "../models/User.js";

export async function connectDatabase(mongoUri) {
  await mongoose.connect(mongoUri, {
    dbName: "krickbuzz_live",
    serverSelectionTimeoutMS: 10000
  });

  await Promise.all([User.init(), Match.init(), BallEvent.init()]);
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
