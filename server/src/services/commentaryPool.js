import { generateBallCommentary } from "./gemini.service.js";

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
        lines.push(await generate(apiKey, outcome));
        return lines.at(-1);
      } catch (error) {
        if (lines.length === 0) {
          throw error;
        }
      }
    }
    return lines.length > 0 ? lines[Math.floor(random() * lines.length)] : null;
  };
}
