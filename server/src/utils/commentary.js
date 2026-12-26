export function toPublicCommentary({ text, source, createdAt }) {
  return { text, source, createdAt };
}

export function fallbackCommentary({ innings, over, ball, runs, extraType = "none", extraRuns = 0, wicket }) {
  const scored = `${runs} ${runs === 1 ? "run" : "runs"}`;
  const extra = extraType !== "none" ? `, including ${extraRuns} ${extraType} extra${extraRuns === 1 ? "" : "s"}` : "";
  const outcome = wicket ? `a wicket falls, with ${scored} recorded` : `${scored} recorded`;
  return `Innings ${innings}, over ${over}, ball ${ball}: ${outcome}${extra}.`;
}
