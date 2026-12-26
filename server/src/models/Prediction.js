import mongoose from "mongoose";

export const predictionBuckets = ["0-5", "6-10", "11+"];

const predictionSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Match",
      required: true,
      immutable: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true
    },
    innings: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true
    },
    over: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true
    },
    bucket: {
      type: String,
      enum: predictionBuckets,
      required: true,
      immutable: true
    },
    // Set before the balls of an old demo innings are deleted.
    settledPoints: { type: Number },
    settledExact: { type: Boolean }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    strict: "throw"
  }
);

predictionSchema.index(
  { matchId: 1, userId: 1, innings: 1, over: 1 },
  { unique: true, name: "match_user_innings_over_unique" }
);

const Prediction =
  mongoose.models.Prediction ||
  mongoose.model("Prediction", predictionSchema);

export default Prediction;
