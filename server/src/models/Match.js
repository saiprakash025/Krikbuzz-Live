import mongoose from "mongoose";
import { DEMO_PUBLIC_ID } from "../utils/matchIdentifier.js";

const matchSchema = new mongoose.Schema(
  {
    publicId: {
      type: String,
      enum: [DEMO_PUBLIC_ID],
      immutable: true
    },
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

// Partial: existing matches have no publicId and are not indexed.
matchSchema.index(
  { publicId: 1 },
  {
    unique: true,
    name: "match_public_id_unique",
    partialFilterExpression: { publicId: { $type: "string" } }
  }
);

const Match = mongoose.models.Match || mongoose.model("Match", matchSchema);

export default Match;
