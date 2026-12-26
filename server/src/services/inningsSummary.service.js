import mongoose from "mongoose";
import BallEvent from "../models/BallEvent.js";
import { writeInningsSummary } from "./gemini.service.js";

const RETRY_AFTER_MS = 60_000;
const cache = new Map();

const isLegal = (ball) => ball.extraType !== "wide" && ball.extraType !== "no-ball";

// The latest innings that has ended: all out, 20 overs bowled, or a later one has begun.
async function findEndedInnings(matchId) {
  const last = await BallEvent.findOne({ matchId }).sort({ seq: -1 }).select("data.innings").lean();
  if (!last) {
    return null;
  }
  const { innings } = last.data;
  const balls = (await BallEvent.find({ matchId, "data.innings": innings }).select("data").lean())
    .map((event) => event.data);
  const ended =
    balls.filter((ball) => ball.wicket).length >= 10 || balls.filter(isLegal).length >= 120;
  if (ended) {
    return innings;
  }
  const earlier = await BallEvent.exists({ matchId, "data.innings": innings - 1 });
  return earlier ? innings - 1 : null;
}

function leader(totals) {
  return [...totals.entries()].sort((left, right) => right[1] - left[1])[0];
}

function add(totals, key, value) {
  if (key !== undefined && key !== null) {
    totals.set(key, (totals.get(key) ?? 0) + value);
  }
}

// Every number comes from stored balls, never from the model.
export function inningsFacts(innings, balls) {
  const batters = new Map();
  const bowlers = new Map();
  const overs = new Map();
  let runs = 0;
  let wickets = 0;

  for (const ball of balls) {
    runs += ball.runs;
    add(overs, ball.over, ball.runs);
    add(batters, ball.batter, ball.runs - (ball.extraRuns ?? 0));
    if (ball.wicket) {
      wickets += 1;
      add(bowlers, ball.bowler, 1);
    }
  }

  const highlights = [];
  const batter = leader(batters);
  const bowler = leader(bowlers);
  const over = leader(overs);
  if (batter) highlights.push(`Top scorer: ${batter[0]} with ${batter[1]} runs`);
  if (bowler) highlights.push(`Most wickets: ${bowler[0]} with ${bowler[1]}`);
  if (over) highlights.push(`Biggest over: over ${over[0]} with ${over[1]} runs`);
  if (highlights.length < 3) highlights.push(`Total: ${runs} for ${wickets}`);

  return { innings, runs, wickets, highlights };
}

// Rejects model text that contains a number the facts do not.
function isGrounded(text, facts) {
  const known = new Set(JSON.stringify(facts).match(/\d+/g));
  return (text.match(/\d+/g) ?? []).every((number) => known.has(number));
}

async function buildSummary(apiKey, matchId, innings) {
  const events = await BallEvent.find({ matchId, "data.innings": innings }).select("data").lean();
  const facts = inningsFacts(innings, events.map((event) => event.data));
  try {
    const text = await writeInningsSummary(apiKey, facts);
    if (isGrounded(text, facts)) {
      return { ...facts, text, source: "ai" };
    }
  } catch {
    // The template below is used while the AI service is unavailable.
  }
  return {
    ...facts,
    text: `Innings ${innings} ended at ${facts.runs} for ${facts.wickets}.`,
    source: "template"
  };
}

export async function getInningsSummary(apiKey, matchId) {
  if (!mongoose.isValidObjectId(matchId)) {
    return null;
  }
  const innings = await findEndedInnings(matchId);
  if (innings === null) {
    return null;
  }

  const key = `${matchId}:${innings}`;
  let entry = cache.get(key);
  if (!entry || Date.now() > entry.expiresAt) {
    // The promise is cached so that many fans share one AI call.
    entry = { expiresAt: Infinity, summary: buildSummary(apiKey, matchId, innings) };
    cache.set(key, entry);
    entry.summary.then(
      (summary) => {
        if (summary.source !== "ai") entry.expiresAt = Date.now() + RETRY_AFTER_MS;
      },
      () => cache.delete(key)
    );
  }
  return entry.summary;
}
