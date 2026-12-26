// Entries are {seq, commentary}: history balls and live frames both have this shape.
// The first record per seq wins, matching the server. Returns the same map if unchanged.
export function mergeCommentary(current, entries) {
  let next = current;
  for (const { seq, commentary } of entries) {
    if (!Number.isSafeInteger(seq) || typeof commentary?.text !== "string" || next.has(seq)) {
      continue;
    }
    if (next === current) {
      next = new Map(current);
    }
    next.set(seq, commentary);
  }
  return next;
}
