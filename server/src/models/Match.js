import mongoose from "mongoose";

const matchSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120
    },
    status: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 40
    },
    lastBallSeq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      select: false,
      validate: Number.isSafeInteger
    },
    predictionCutoffVersion: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      select: false,
      validate: Number.isSafeInteger
    },
    simulationLockId: {
      type: String,
      select: false
    }
  },
  { timestamps: true }
);

const Match = mongoose.models.Match || mongoose.model("Match", matchSchema);

export default Match;
