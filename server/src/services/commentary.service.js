import BallCommentary from "../models/BallCommentary.js";
import BallEvent from "../models/BallEvent.js";
import Match from "../models/Match.js";
import { subscribeToAllBallEvents } from "../realtime/ballEventHub.js";
import { publishCommentary } from "../realtime/commentaryHub.js";
import { fallbackCommentary, toPublicCommentary } from "../utils/commentary.js";
import { DEMO_PUBLIC_ID } from "../utils/matchIdentifier.js";
import { createPooledGenerator } from "./commentaryPool.js";

const maxConcurrent = 3;
const maxQueued = 100;
// Fallback-only jobs beyond maxQueued. When full, the oldest one is discarded.
const maxOverflow = 1000;
const dropLogInterval = 100;
const failureLimit = 3;
const cooldownMs = 30000;
const recoveryLimit = 50;

// The unique index makes the first stored record final.
async function saveCommentary(record) {
  await BallCommentary.init();
  try {
    return await BallCommentary.create(record);
  } catch (error) {
    if (error?.code === 11000) {
      return null;
    }
    throw error;
  }
}

async function loadUncommentedDemoBalls() {
  const match = await Match.findOne({ publicId: DEMO_PUBLIC_ID }).select("_id").lean();
  if (!match) {
    return [];
  }

  const balls = await BallEvent.find({ matchId: match._id })
    .select("seq data")
    .sort({ seq: -1 })
    .limit(recoveryLimit)
    .lean();
  const done = new Set(
    await BallCommentary.distinct("seq", {
      matchId: match._id,
      seq: { $in: balls.map((ball) => ball.seq) }
    })
  );

  return balls
    .filter((ball) => !done.has(ball.seq))
    .reverse()
    .map((ball) => ({
      matchId: String(match._id),
      publicMatchId: DEMO_PUBLIC_ID,
      seq: ball.seq,
      data: ball.data
    }));
}

function report(error) {
  console.error(`[commentary] failed (${error?.code ?? error?.name ?? "Error"})`);
}

export function createCommentaryWorker({
  apiKey,
  generate = createPooledGenerator(),
  save = saveCommentary,
  loadMissing = loadUncommentedDemoBalls
} = {}) {
  const queue = [];
  // Jobs beyond maxQueued: they skip Gemini but share the same write slots.
  const overflow = [];
  const pendingKeys = new Set();
  const inFlight = new Set();
  let unsubscribe;
  let stopping = false;
  let closed = false;
  let active = 0;
  let dropped = 0;
  let failures = 0;
  let pausedUntil = 0;

  async function writeText(data) {
    if (!stopping && Date.now() >= pausedUntil) {
      try {
        const text = await generate(apiKey, data);
        failures = 0;
        if (text) {
          return { text, source: "ai" };
        }
      } catch {
        failures += 1;
        if (failures >= failureLimit) {
          // Protects the quota shared with moderation and match questions.
          pausedUntil = Date.now() + cooldownMs;
          failures = 0;
        }
      }
    }
    return { text: fallbackCommentary(data), source: "fallback" };
  }

  async function handle(job, content) {
    try {
      const { matchId, publicMatchId, seq } = job;
      const saved = await save({ matchId, seq, ...(content ?? (await writeText(job.data))) });
      if (saved) {
        publishCommentary(
          {
            type: "commentary",
            matchId: publicMatchId,
            seq,
            commentary: toPublicCommentary(saved)
          },
          matchId
        );
      }
    } catch (error) {
      report(error);
    } finally {
      pendingKeys.delete(job.key);
    }
  }

  function track(promise) {
    inFlight.add(promise);
    void promise.finally(() => inFlight.delete(promise));
  }

  function pump() {
    while (active < maxConcurrent && (overflow.length > 0 || queue.length > 0)) {
      // Fallback writes are quick, so clearing them first keeps the backlog small.
      const isOverflow = overflow.length > 0;
      const job = isOverflow ? overflow.shift() : queue.shift();
      active += 1;
      track(
        handle(job, isOverflow ? fallbackFor(job.data) : undefined).finally(() => {
          active -= 1;
          pump();
        })
      );
    }
  }

  const fallbackFor = (data) => ({ text: fallbackCommentary(data), source: "fallback" });

  function enqueue({ matchId, publicMatchId, seq, data }) {
    const key = `${matchId}:${seq}`;
    if (closed || pendingKeys.has(key)) {
      return;
    }
    pendingKeys.add(key);

    const { innings, over, ball, runs, extraType, extraRuns, wicket } = data;
    const job = { key, matchId, publicMatchId, seq, data: { innings, over, ball, runs, extraType, extraRuns, wicket } };
    if (queue.length < maxQueued) {
      queue.push(job);
    } else {
      if (overflow.length >= maxOverflow) {
        pendingKeys.delete(overflow.shift().key);
        dropped += 1;
        if (dropped % dropLogInterval === 1) {
          console.error(`[commentary] backlog full; jobs discarded so far: ${dropped}`);
        }
      }
      overflow.push(job);
    }
    // Deferred so the caller's ball delivery finishes first.
    setImmediate(pump);
  }

  return {
    // Counts only, safe to log.
    stats() {
      return { queued: queue.length, overflow: overflow.length, active, dropped };
    },
    start() {
      if (unsubscribe || stopping) {
        return;
      }
      unsubscribe = subscribeToAllBallEvents((ball, channelId) => {
        enqueue({
          matchId: String(channelId),
          publicMatchId: ball.matchId,
          seq: ball.seq,
          data: ball.data
        });
      });
      track(
        loadMissing()
          .then((jobs) => jobs.forEach(enqueue))
          .catch(report)
      );
    },
    async stop() {
      stopping = true;
      unsubscribe?.();
      // While stopping, writeText returns fallback text without calling Gemini.
      pump();
      while (inFlight.size > 0) {
        await Promise.allSettled([...inFlight]);
        pump();
      }
      // Set only after recovery and every write have settled.
      closed = true;
    }
  };
}
