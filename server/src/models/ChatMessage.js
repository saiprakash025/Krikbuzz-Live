import mongoose from "mongoose";

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Match",
      required: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500
    }
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" }
);

chatMessageSchema.index(
  { matchId: 1, createdAt: -1, _id: -1 },
  { name: "match_chat_history" }
);

const ChatMessage =
  mongoose.models.ChatMessage ||
  mongoose.model("ChatMessage", chatMessageSchema);

export default ChatMessage;
