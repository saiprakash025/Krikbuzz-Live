import mongoose from "mongoose";

const ballCommentarySchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Match",
      required: true,
      immutable: true
    },
    seq: { type: Number, required: true, min: 1, immutable: true, validate: Number.isSafeInteger },
    text: { type: String, required: true, trim: true, maxlength: 300, immutable: true },
    source: { type: String, required: true, enum: ["ai", "fallback"], immutable: true }
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" }
);

ballCommentarySchema.index(
  { matchId: 1, seq: 1 },
  { unique: true, name: "commentary_match_seq_unique" }
);

export default mongoose.models.BallCommentary ||
  mongoose.model("BallCommentary", ballCommentarySchema);
