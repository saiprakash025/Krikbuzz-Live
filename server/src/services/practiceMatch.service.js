import Match from "../models/Match.js";

const name = "Admin Practice Match";

// Admin simulation needs a match with no balls, so keep one available.
export async function ensurePracticeMatch() {
  if (!(await Match.exists({ name, lastBallSeq: 0 }))) {
    await Match.create({ name, status: "scheduled" });
  }
}
