import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { publishBallEvent } from "../src/realtime/ballEventHub.js";
import { publishCommentary } from "../src/realtime/commentaryHub.js";
import { attachWebSocketServer } from "../src/realtime/websocket.js";
import { BALL_PAGE_MAX } from "../src/validators/match.validators.js";

const oid = "65f000000000000000000001";
const pageSize = 2;
let store;
let gate;
let server;
let close;
let url;
let loadBallHistory;
let loadRecentCommentary;
const clients = [];

const ball = (seq) => ({
  id: `id${seq}`,
  matchId: "demo",
  seq,
  data: { innings: 1, over: 1, ball: 1, runs: 0, wicket: false },
  createdAt: "1970-01-01T00:00:00.000Z"
});
const add = (seq) => {
  store.push(ball(seq));
  return ball(seq);
};
const commentary = (seq) => ({
  type: "commentary",
  matchId: "demo",
  seq,
  commentary: { text: "t", source: "ai", createdAt: "1970-01-01T00:00:00.000Z" }
});

beforeEach(async () => {
  store = [];
  gate = undefined;
  loadBallHistory = jest.fn(async (_matchId, since, { limit }) => {
    // The result is fixed before waiting, like a query that already ran.
    const rows = store.filter((item) => item.seq > since);
    const result = {
      balls: rows.slice(0, limit).map((item) => ({ ...item, commentary: { text: "x" } })),
      hasMore: rows.length > limit
    };
    await gate;
    return result;
  });
  loadRecentCommentary = jest.fn(async () => [commentary(1), commentary(2), commentary(3)]);
  server = createServer();
  close = attachWebSocketServer(server, {
    assertMatchExists: async () => ({ matchId: oid, publicId: "demo" }),
    loadBallHistory,
    loadRecentCommentary,
    historyPageSize: pageSize
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `ws://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((client) => client.terminate());
  await close();
  await new Promise((resolve) => server.close(resolve));
});

function open(path) {
  const client = new WebSocket(`${url}${path}`);
  clients.push(client);
  const messages = [];
  client.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
  return { client, messages };
}

async function until(predicate) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Condition not reached");
}

const seqs = (messages) => messages.map((message) => message.seq);

test("replays every page without commentary, then resumes on reconnect", async () => {
  [1, 2, 3, 4, 5, 6, 7].forEach(add);
  const first = open("/ws?matchId=demo&since=2");
  await until(() => first.messages.length === 5);

  expect(seqs(first.messages)).toEqual([3, 4, 5, 6, 7]);
  for (const message of first.messages) {
    expect(message.type).toBe("ball");
    expect(Object.keys(message.ball)).toEqual(["id", "matchId", "seq", "data", "createdAt"]);
  }
  expect(loadBallHistory.mock.calls[0][2]).toMatchObject({ includeCommentary: false, limit: pageSize });
  expect(loadRecentCommentary).not.toHaveBeenCalled();

  first.client.close();
  add(8);
  const second = open("/ws?matchId=demo&since=7");
  await until(() => second.messages.length === 1);
  expect(seqs(second.messages)).toEqual([8]);
});

test("replay uses the maximum page size, not the REST default", async () => {
  add(1);
  const replayServer = createServer();
  const closeReplay = attachWebSocketServer(replayServer, {
    assertMatchExists: async () => ({ matchId: oid, publicId: "demo" }),
    loadBallHistory
  });
  await new Promise((resolve) => replayServer.listen(0, "127.0.0.1", resolve));
  const client = new WebSocket(`ws://127.0.0.1:${replayServer.address().port}/ws?matchId=demo`);
  client.on("error", () => {});
  clients.push(client);
  try {
    await until(() => loadBallHistory.mock.calls.length > 0);
    expect(loadBallHistory.mock.calls[0][2].limit).toBe(BALL_PAGE_MAX);
  } finally {
    client.terminate();
    await closeReplay();
    await new Promise((resolve) => replayServer.close(resolve));
  }
});

test("keeps order when live balls exceed the buffer during replay", async () => {
  add(1);
  let release;
  gate = new Promise((resolve) => {
    release = resolve;
  });
  const { messages } = open("/ws?matchId=demo");
  await until(() => loadBallHistory.mock.calls.length === 1);
  for (let seq = 2; seq <= 8; seq += 1) publishBallEvent(add(seq), oid);
  release();

  await until(() => messages.length === 8);
  expect(seqs(messages)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
});

test("recovers a multi-page gap and ignores duplicates", async () => {
  add(1);
  const { messages } = open("/ws?matchId=demo");
  await until(() => messages.length === 1);
  [2, 3, 4, 5].forEach(add);
  publishBallEvent(add(6), oid);
  await until(() => messages.length === 6);
  publishBallEvent(ball(6), oid);
  publishBallEvent(add(7), oid);
  await until(() => messages.length === 7);

  expect(seqs(messages)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test("streams are independent and demo resolves by ObjectId", async () => {
  add(1);
  const balls = open(`/ws?matchId=${oid}`);
  const lines = open("/ws/commentary?matchId=demo&since=1");
  await until(() => balls.messages.length === 1 && lines.messages.length === 2);
  publishCommentary(commentary(4), oid);
  publishBallEvent(add(2), oid);
  await until(() => balls.messages.length === 2 && lines.messages.length === 3);

  expect(balls.messages.map((message) => [message.type, message.ball.matchId])).toEqual([
    ["ball", "demo"],
    ["ball", "demo"]
  ]);
  expect(seqs(lines.messages)).toEqual([2, 3, 4]);
  expect(lines.messages.every((message) => message.type === "commentary")).toBe(true);
});

test("rejects DEMO with 400", async () => {
  for (const path of ["/ws", "/ws/commentary"]) {
    const client = new WebSocket(`${url}${path}?matchId=DEMO`);
    client.on("error", () => {});
    const status = await new Promise((resolve) => {
      client.once("unexpected-response", (_request, response) => resolve(response.statusCode));
    });
    client.terminate();
    expect(status).toBe(400);
  }
});
