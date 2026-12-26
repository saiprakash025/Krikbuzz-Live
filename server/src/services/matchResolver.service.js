import Match from "../models/Match.js";
import AppError from "../utils/AppError.js";
import { DEMO_PUBLIC_ID, toPublicMatchId } from "../utils/matchIdentifier.js";

// Maps a validated public identifier ("demo" or an ObjectId) to both forms.
export async function resolveMatch(identifier) {
  const match = await Match.findOne(
    identifier === DEMO_PUBLIC_ID
      ? { publicId: DEMO_PUBLIC_ID }
      : { _id: identifier }
  )
    .select("_id publicId")
    .lean();

  if (!match) {
    throw new AppError(404, "MATCH_NOT_FOUND", "Match not found");
  }

  return { matchId: String(match._id), publicId: toPublicMatchId(match) };
}
