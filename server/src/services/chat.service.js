import mongoose from "mongoose";
import ChatMessage from "../models/ChatMessage.js";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import { publishChatMessage } from "../realtime/chatHub.js";
import AppError from "../utils/AppError.js";
import { playerStatistics } from "../utils/playerStats.js";
import { assertMatchExists } from "./match.service.js";
import {
  answerMatchQuestion,
  moderateChatMessage
} from "./gemini.service.js";

function toPublicChatMessage(message, user, publicMatchId) {
  const author = user || message.userId;
  return {
    id: String(message._id),
    matchId: String(publicMatchId ?? message.matchId),
    user: {
      id: String(author?._id || message.userId),
      name: author?.name || "Former user"
    },
    text: message.text,
    createdAt: message.createdAt.toISOString()
  };
}

export async function getChatHistory(
  matchId,
  { before, limit },
  { publicMatchId } = {}
) {
  await assertMatchExists(matchId);

  const filter = { matchId };
  if (before) {
    const cursor = await ChatMessage.findOne({ _id: before, matchId })
      .select("_id createdAt")
      .lean();
    if (!cursor) {
      throw new AppError(400, "INVALID_CHAT_CURSOR", "Chat cursor is invalid");
    }

    filter.$or = [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }
    ];
  }

  const results = await ChatMessage.find(filter)
    .populate({ path: "userId", select: "_id name" })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  const hasMore = results.length > limit;
  const page = results.slice(0, limit);
  const nextCursor =
    hasMore && page.length > 0 ? String(page[page.length - 1]._id) : null;

  return {
    messages: page.reverse().map((message) =>
      toPublicChatMessage(message, message.userId, publicMatchId)
    ),
    nextCursor
  };
}

export async function sendChatMessage(
  matchId,
  userId,
  userName,
  text,
  apiKey,
  { publicMatchId } = {}
) {
  await assertMatchExists(matchId);

  const allowed = await moderateChatMessage(apiKey, text);
  if (!allowed) {
    throw new AppError(422, "CHAT_MODERATED", "Message was not accepted");
  }

  const [createdMessage] = await ChatMessage.create([
    { matchId, userId, text }
  ]);
  const message = toPublicChatMessage(
    createdMessage,
    { _id: userId, name: userName },
    publicMatchId
  );
  publishChatMessage(message, String(matchId));
  return message;
}

export async function askMatchQuestion(matchId, question, apiKey) {
  const [match, recentEvents, inningsStatistics] = await Promise.all([
    Match.findById(matchId).select("name status").lean(),
    BallEvent.find({ matchId })
      .select("seq data")
      .sort({ seq: -1 })
      .limit(12)
      .lean(),
    BallEvent.aggregate([
      {
        $match: {
          matchId: new mongoose.Types.ObjectId(matchId)
        }
      },
      {
        $group: {
          _id: "$data.innings",
          totalRuns: { $sum: "$data.runs" },
          recordedDeliveries: { $sum: 1 },
          legalBalls: {
            $sum: {
              $cond: [
                { $in: ["$data.extraType", ["wide", "no-ball"]] },
                0,
                1
              ]
            }
          }
        }
      },
      { $sort: { _id: 1 } }
    ])
  ]);

  if (!match) {
    throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
  }

  const allBalls = await BallEvent.find({ matchId }).select("data").lean();

  const answer = await answerMatchQuestion(apiKey, question, {
    match: { name: match.name, status: match.status },
    inningsStatistics: inningsStatistics.map((statistics) => ({
      innings: statistics._id,
      totalRuns: statistics.totalRuns,
      recordedDeliveries: statistics.recordedDeliveries,
      legalBalls: statistics.legalBalls,
      overs: `${Math.floor(statistics.legalBalls / 6)}.${statistics.legalBalls % 6}`,
      runRate: statistics.legalBalls > 0
        ? Number((statistics.totalRuns * 6 / statistics.legalBalls).toFixed(2))
        : 0
    })),
    playerStatistics: playerStatistics(allBalls.map((event) => event.data)),
    recentBalls: recentEvents.reverse().map((event) => ({
      seq: event.seq,
      ...event.data
    }))
  });

  return { answer };
}
