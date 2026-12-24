import mongoose from "mongoose";

const ballDataSchema = new mongoose.Schema(
  {
    innings: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger
    },
    over: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger
    },
    ball: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger
    },
    runs: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger
    },
    wicket: {
      type: Boolean,
      required: true
    }
  },
  { _id: false, strict: "throw" }
);

const ballEventSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Match",
      required: true
    },
    seq: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger
    },
    data: {
      type: ballDataSchema,
      required: true
    }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ballEventSchema.index(
  { matchId: 1, seq: 1 },
  { unique: true, name: "match_seq_unique" }
);
ballEventSchema.index(
  { matchId: 1, "data.innings": 1, "data.over": 1, seq: 1 },
  { name: "match_innings_over_seq" }
);

const BallEvent =
  mongoose.models.BallEvent || mongoose.model("BallEvent", ballEventSchema);

export default BallEvent;
