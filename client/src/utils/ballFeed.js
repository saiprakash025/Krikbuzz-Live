import { mergeCommentary } from "./commentary.js";

// Balls kept for display. Totals and the cursor still cover every ball.
export const maxVisibleBalls = 200;

export function createBallFeed() {
  return { balls: [], lastSeq: 0, score: new Map() };
}

// Returns a new feed, or the same one if every ball was already processed.
export function appendBalls(feed, incoming, { fromHistory = false } = {}) {
  let { lastSeq } = feed;
  let base = feed;
  let score;
  const added = [];

  for (const ball of [...incoming].sort((left, right) => left.seq - right.seq)) {
    if (Number.isSafeInteger(ball?.seq) && ball.seq <= lastSeq) {
      continue;
    }
    if (ball?.seq !== lastSeq + 1) {
      // The server deletes old innings, so stored history may start later.
      if (!fromHistory || added.length > 0 || !(ball?.seq > lastSeq)) {
        throw new Error("The event sequence is not contiguous.");
      }
      base = createBallFeed();
    }
    lastSeq = ball.seq;
    const { commentary: _commentary, ...event } = ball;
    added.push(event);

    score ??= new Map(base.score);
    const { innings, runs, wicket, extraType = "none" } = event.data;
    const total = score.get(innings) ?? { runs: 0, wickets: 0, events: 0, legalBalls: 0 };
    const illegalDelivery = extraType === "wide" || extraType === "no-ball";
    score.set(innings, {
      runs: total.runs + runs,
      wickets: total.wickets + (wicket ? 1 : 0),
      events: total.events + 1,
      legalBalls: total.legalBalls + (illegalDelivery ? 0 : 1)
    });
  }

  if (added.length === 0) {
    return feed;
  }
  return { balls: base.balls.concat(added).slice(-maxVisibleBalls), lastSeq, score };
}

// Keeps commentary only for visible balls and those shortly ahead of them.
// Returns the same map if nothing changed.
export function absorbFeedCommentary(current, feed, entries) {
  const oldest = feed.balls[0]?.seq ?? 1;
  const newest = feed.lastSeq + maxVisibleBalls;
  let next = mergeCommentary(
    current,
    entries.filter((entry) => entry.seq >= oldest && entry.seq <= newest)
  );

  for (const seq of next.keys()) {
    if (seq < oldest) {
      if (next === current) {
        next = new Map(current);
      }
      next.delete(seq);
    }
  }
  return next;
}
