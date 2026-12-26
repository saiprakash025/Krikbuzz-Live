import { forEachBallPage } from "./ballPages.js";

// Commentary still absent this long after a ball (measured in server time,
// against the newest ball in the same response) is no longer re-requested.
const settleMs = 10 * 60 * 1000;
const defaultRetryDelaysMs = [5000, 15000, 45000];

// The history API has only a lower bound (`since`), so one request starting at
// the oldest unresolved ball covers every later one.
export function createCommentaryReconciler({
  getBalls,
  hasCommentary,
  fetchHistory,
  onHistory,
  retryDelaysMs = defaultRetryDelaysMs
}) {
  const settled = new Set();
  let running = false;
  let requested = false;
  let stopped = false;
  let failures = 0;
  let timer;

  const oldestBall = () => getBalls()[0]?.seq ?? 0;
  const unresolved = (ball) => !settled.has(ball.seq) && !hasCommentary(ball.seq);

  function settle(history) {
    const oldest = oldestBall();
    const newest = history.reduce(
      (latest, ball) => Math.max(latest, Date.parse(ball.createdAt) || 0),
      0
    );
    for (const ball of history) {
      // Balls that left the visible feed are never requested again.
      if (ball.seq >= oldest && !ball.commentary && newest - Date.parse(ball.createdAt) > settleMs) {
        settled.add(ball.seq);
      }
    }
  }

  // At most one request is in flight; calls made meanwhile share one follow-up.
  async function run() {
    if (running || stopped) {
      return;
    }
    running = true;
    requested = false;
    let failed = false;
    for (const seq of settled) {
      if (seq < oldestBall()) {
        settled.delete(seq);
      }
    }
    const missing = getBalls().find(unresolved);

    if (missing) {
      try {
        await forEachBallPage(
          fetchHistory,
          missing.seq - 1,
          (history) => {
            onHistory(history);
            settle(history);
          },
          // Stops early once no visible ball needs anything. Read on every
          // page, so balls that arrive during the run are counted.
          () => !stopped && getBalls().some(unresolved)
        );
        failures = 0;
      } catch {
        failed = true;
      }
    }

    running = false;
    if (stopped) {
      return;
    }
    if (requested) {
      void run();
    } else if (failed && failures < retryDelaysMs.length) {
      timer = setTimeout(run, retryDelaysMs[failures]);
      failures += 1;
    }
  }

  return {
    settle,
    request() {
      requested = true;
      failures = 0;
      clearTimeout(timer);
      void run();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    }
  };
}
