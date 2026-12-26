import BallEvent from "../models/BallEvent.js";
import { ensureDemoMatch } from "./demoMatch.service.js";
import { appendBallEvent } from "./match.service.js";
import { pruneHistory } from "./retention.service.js";
import { lineupFor } from "../utils/lineup.js";

// Below three seconds to leave room for persistence latency.
export const DEMO_BALL_INTERVAL_MS = 2500;
const ballsPerOver = 6;
const oversPerInnings = 20;
const runOutcomes = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6];
const wicketProbability = 0.05;

export function nextDelivery(last, random = Math.random) {
  let innings = last?.innings ?? 1;
  let over = last?.over ?? 1;
  const previousWasIllegal = last?.extraType === "wide" || last?.extraType === "no-ball";
  let ball = last ? last.ball + (previousWasIllegal ? 0 : 1) : 1;

  if (ball > ballsPerOver) {
    ball = 1;
    over += 1;
  }
  if (over > oversPerInnings) {
    over = 1;
    innings += 1;
  }

  let players = lineupFor(last, { innings, over });
  if (players.allOut) {
    innings += 1;
    over = 1;
    ball = 1;
    players = lineupFor(undefined, { innings, over });
  }

  const wicket = random() < wicketProbability;
  const outcome = random();
  const extraType = outcome < 0.025 ? "wide" : outcome < 0.05 ? "no-ball" : "none";
  const batterRuns = wicket
    ? 0
    : runOutcomes[Math.floor(random() * runOutcomes.length)];
  const extraRuns = extraType === "none" ? 0 : 1;
  return {
    innings, over, ball, ...players,
    runs: batterRuns + extraRuns,
    extraType, extraRuns, wicket
  };
}

async function loadLastBall(matchId) {
  const event = await BallEvent.findOne({ matchId })
    .select("data")
    .sort({ seq: -1 })
    .lean();
  return event?.data;
}

export function createDemoSimulator({
  ensureMatch = ensureDemoMatch,
  loadLast = loadLastBall,
  appendBall = appendBallEvent,
  prune = pruneHistory,
  intervalMs = DEMO_BALL_INTERVAL_MS
} = {}) {
  let running = false;
  let timer;
  let matchId;
  let inFlight = Promise.resolve();

  async function simulateBall() {
    matchId ??= await ensureMatch();
    const last = await loadLast(matchId);
    if (running) {
      const delivery = nextDelivery(last);
      await appendBall(matchId, delivery);
      if (last && delivery.innings !== last.innings) {
        await prune(matchId, delivery.innings);
      }
    }
  }

  // The next tick is scheduled only after this one settles, so ticks never overlap.
  async function tick() {
    const startedAt = Date.now();
    try {
      await simulateBall();
    } catch (error) {
      if (error?.code === "MATCH_NOT_FOUND") {
        matchId = undefined;
      }
      console.error(
        `[demo-simulator] ball skipped (${error?.code ?? error?.name ?? "Error"})`
      );
    }

    if (running) {
      schedule(Math.max(0, intervalMs - (Date.now() - startedAt)));
    }
  }

  function schedule(delay) {
    timer = setTimeout(() => {
      inFlight = tick();
    }, delay);
  }

  return {
    start() {
      if (running) {
        return;
      }
      running = true;
      schedule(0);
    },
    async stop() {
      running = false;
      clearTimeout(timer);
      await inFlight;
    }
  };
}
