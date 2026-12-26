import { generateBallCommentary } from "./gemini.service.js";

// A reused line must not name a particular ball, over, innings or score.
const positionWords = /\b(innings?|score|total)\b|\b(over|ball)\s+\d|\b(first|second|third|fourth|fifth|sixth|last|final|opening)\s+(ball|over|delivery)\b|\d+(st|nd|rd|th)\b/i;

// A line depends only on the outcome, so AI lines are reused across balls.
// This keeps a few dozen Gemini calls instead of one per ball.
export function createPooledGenerator({
  generate = generateBallCommentary,
  variants = 3,
  minGapMs = 10000,
  now = Date.now,
  random = Math.random
} = {}) {
  const pool = new Map();
  let nextCallAt = 0;

  // Resolves to null when there is no line yet and no call is allowed.
  return async function pooled(apiKey, { runs, extraType = "none", extraRuns = 0, wicket }) {
    const outcome = { runs, extraType, extraRuns, wicket };
    const key = `${runs}|${extraType}|${extraRuns}|${wicket}`;
    const lines = pool.get(key) ?? [];
    pool.set(key, lines);

    if (lines.length < variants && now() >= nextCallAt) {
      nextCallAt = now() + minGapMs;
      try {
        const line = await generate(apiKey, outcome);
        if (!positionWords.test(line)) {
          lines.push(line);
          return line;
        }
      } catch (error) {
        if (lines.length === 0) {
          throw error;
        }
      }
    }
    return lines.length > 0 ? lines[Math.floor(random() * lines.length)] : null;
  };
}
