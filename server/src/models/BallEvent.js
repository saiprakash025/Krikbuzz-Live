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
    // `runs` remains the total team runs for backwards compatibility.
    // `extraRuns` is the subset not credited to the batter.
    extraType: {
      type: String,
      enum: ["none", "wide", "no-ball", "bye", "leg-bye"],
      required: true,
      default: "none"
    },
    extraRuns: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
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
    },
    batter: { type: String, maxlength: 60 },
    nonStriker: { type: String, maxlength: 60 },
    bowler: { type: String, maxlength: 60 }
  },
  { _id: false, strict: "throw" }
);

ballDataSchema.pre("validate", function validateExtras() {
  const type = this.extraType ?? "none";
  const extras = this.extraRuns ?? 0;
  if (extras > this.runs) {
    throw new Error("extraRuns cannot exceed total runs");
  }
  if (type === "none" && extras !== 0) {
    throw new Error("extraRuns must be zero when extraType is none");
  }
  if ((type === "wide" || type === "no-ball") && extras < 1) {
    throw new Error("Wides and no-balls must include at least one extra run");
  }
  if ((type === "bye" || type === "leg-bye") && extras < 1) {
    throw new Error("Byes and leg-byes must include at least one extra run");
  }
});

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
