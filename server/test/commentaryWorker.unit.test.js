import { afterEach, expect, jest, test } from "@jest/globals";
import BallCommentary from "../src/models/BallCommentary.js";
import BallEvent from "../src/models/BallEvent.js";
import Match from "../src/models/Match.js";
import { publishBallEvent, subscribeToBallEvents } from "../src/realtime/ballEventHub.js";
import { subscribeToCommentary } from "../src/realtime/commentaryHub.js";
import { createCommentaryWorker } from "../src/services/commentary.service.js";

const workers = [];
const flush = () => new Promise((resolve) => setImmediate(resolve));
const data = { innings: 1, over: 1, ball: 1, runs: 1, wicket: false };
const publish = (seq) => publishBallEvent({ matchId: "demo", seq, data }, "m");

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function makeWorker(options = {}) {
  const saved = [];
  const worker = createCommentaryWorker({
    generate: async () => "line.",
    save: async (record) => {
      saved.push(record);
      return { ...record, createdAt: new Date(0) };
    },
    loadMissing: async () => [],
    ...options
  });
  workers.push(worker);
  worker.start();
  return { worker, saved };
}

afterEach(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.stop()));
  jest.restoreAllMocks();
});

test("runs at most three jobs at once", async () => {
  const gates = [];
  const generate = jest.fn(() => {
    const gate = deferred();
    gates.push(gate);
    return gate.promise;
  });
  const { worker } = makeWorker({ generate });

  for (let seq = 1; seq <= 10; seq += 1) publish(seq);
  await flush();
  expect(generate).toHaveBeenCalledTimes(3);

  gates[0].resolve("done.");
  await flush();
  expect(generate).toHaveBeenCalledTimes(4);
  expect(worker.stats().active).toBe(3);
  // Release the calls still running so the worker can stop.
  const stopping = worker.stop();
  gates.forEach((gate) => gate.resolve("done."));
  await stopping;
});

test("processes a duplicate job once", async () => {
  const { worker, saved } = makeWorker();
  publish(1);
  publish(1);
  await worker.stop();

  expect(saved).toHaveLength(1);
});

test("discards the oldest overflow jobs and counts them", async () => {
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  const { worker, saved } = makeWorker();
  // Published synchronously: 100 queued, 1000 overflow, 5 too many.
  for (let seq = 1; seq <= 1105; seq += 1) publish(seq);
  expect(worker.stats()).toEqual({ queued: 100, overflow: 1000, active: 0, dropped: 5 });
  await worker.stop();

  const seqs = new Set(saved.map((record) => record.seq));
  expect(seqs.size).toBe(1100);
  expect(seqs.has(101)).toBe(false);
  expect(seqs.has(105)).toBe(false);
  expect(seqs.has(1105)).toBe(true);
  expect(saved.every((record) => record.source === "fallback")).toBe(true);
  expect(log).toHaveBeenCalledTimes(1);
});

test("a hanging or failing Gemini call does not block ball delivery", async () => {
  const delivered = [];
  const unsubscribe = subscribeToBallEvents("m", (ball) => delivered.push(ball.seq));
  const { worker, saved } = makeWorker({
    generate: async () => {
      throw new Error("provider");
    }
  });

  publish(1);
  expect(delivered).toEqual([1]);
  await flush();
  expect(saved[0].source).toBe("fallback");
  unsubscribe();
  await worker.stop();
});

test("stop waits for recovery and writes, then writes nothing more", async () => {
  const gate = deferred();
  const { worker, saved } = makeWorker({ loadMissing: () => gate.promise });
  let stopped = false;
  const stopping = worker.stop().then(() => {
    stopped = true;
  });
  await flush();
  expect(stopped).toBe(false);

  gate.resolve([{ matchId: "m", publicMatchId: "demo", seq: 7, data }]);
  await stopping;
  expect(saved.map((record) => record.seq)).toEqual([7]);

  publish(8);
  await flush();
  expect(saved).toHaveLength(1);
});

test("default recovery queues only balls without commentary", async () => {
  jest.spyOn(Match, "findOne").mockReturnValue({ select: () => ({ lean: async () => ({ _id: "m" }) }) });
  const query = {
    select: () => query,
    sort: () => query,
    limit: () => query,
    lean: async () => [{ seq: 2, data }, { seq: 1, data }]
  };
  jest.spyOn(BallEvent, "find").mockReturnValue(query);
  jest.spyOn(BallCommentary, "distinct").mockResolvedValue([1]);
  const { worker, saved } = makeWorker({ loadMissing: undefined });
  await worker.stop();

  expect(saved.map((record) => record.seq)).toEqual([2]);
});

test("a second record for a match and seq is not stored or broadcast", async () => {
  expect(BallCommentary.schema.indexes()).toEqual(
    expect.arrayContaining([[{ matchId: 1, seq: 1 }, expect.objectContaining({ unique: true })]])
  );
  jest.spyOn(BallCommentary, "init").mockResolvedValue();
  const create = jest
    .spyOn(BallCommentary, "create")
    .mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));
  const frames = [];
  const unsubscribe = subscribeToCommentary("m", (frame) => frames.push(frame));
  const { worker } = makeWorker({ save: undefined });
  publish(1);
  await worker.stop();

  expect(create).toHaveBeenCalledTimes(1);
  expect(frames).toEqual([]);
  unsubscribe();
});
