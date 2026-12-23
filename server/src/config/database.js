import mongoose from "mongoose";
import User from "../models/User.js";

export async function connectDatabase(mongoUri) {
  await mongoose.connect(mongoUri, {
    dbName: "krickbuzz_live",
    serverSelectionTimeoutMS: 10000
  });

  await User.init();
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
