import Match from "../models/Match.js";
import { DEMO_PUBLIC_ID } from "../utils/matchIdentifier.js";

const findDemoMatch = () =>
  Match.findOne({ publicId: DEMO_PUBLIC_ID }).select("_id").lean();

// The unique publicId index makes overlapping initialization attempts safe.
// An existing demo match is only read, never changed.
export async function ensureDemoMatch() {
  const existing = await findDemoMatch();
  if (existing) {
    return String(existing._id);
  }

  try {
    const created = await Match.create({
      publicId: DEMO_PUBLIC_ID,
      name: "Demo Match",
      status: "live"
    });
    return String(created._id);
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }
    const winner = await findDemoMatch();
    if (!winner) {
      throw error;
    }
    return String(winner._id);
  }
}
