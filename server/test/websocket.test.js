import { createServer } from "node:http";
import mongoose from "mongoose";
import { WebSocket } from "ws";
import { createApp } from "../src/app.js";
import Match from "../src/models/Match.js";
import { publishBallEvent } from "../src/realtime/ballEventHub.js";
import { publishChatMessage } from "../src/realtime/chatHub.js";
import { attachWebSocketServer } from "../src/realtime/websocket.js";
import { getBallHistory, appendBallEvent } from "../src/services/match.service.js";
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase
} from "./setup.js";

const config = {
  nodeEnv: "test",
  jwtSecret: "test-only-jwt-secret",
  jwtExpiresIn: "1h"
};

const ballData = (ball = 1) => ({
  innings: 1,
  over: 1,
  ball,
  runs: ball % 4,
  wicket: false
});

const clientStates = new WeakMap();

async function createTestServer(webSocketOptions, chatWebSocketOptions) {
  const httpServer = createServer(createApp(config));
  const closeWebSocketServer = attachWebSocketServer(
    httpServer,
    {
      ...webSocketOptions,
      chatWebSocketOptions
    }
  );
  await new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(0, "127.0.0.1", () => {
      httpServer.removeListener("error", reject);
      resolve();
    });
  });

  const { port } = httpServer.address();
  let closePromise;
  return {
    url: `ws://127.0.0.1:${port}/ws`,
    close() {
      if (!closePromise) {
        closePromise = (async () => {
          const httpClosed = new Promise((resolve, reject) => {
            httpServer.close((error) => {
              if (error) {
                reject(error);
                return;
              }
              resolve();
            });
          });
          await closeWebSocketServer();
          await httpClosed;
        })();
      }
      return closePromise;
    }
  };
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(url);
    const state = {
      messages: [],
      messageWaiters: [],
      closeEvent: undefined,
      closeWaiters: []
    };
    clientStates.set(client, state);
    client.on("message", (data) => {
      const waiter = state.messageWaiters.shift();
      if (waiter) {
        waiter.resolve(JSON.parse(data.toString()));
      } else {
        state.messages.push(JSON.parse(data.toString()));
      }
    });
    client.on("close", (code, reason) => {
      state.closeEvent = { code, reason: reason.toString() };
      for (const waiter of state.closeWaiters.splice(0)) {
        waiter(state.closeEvent);
      }
    });
    client.on("error", () => {});
    client.once("open", () => resolve(client));
    client.once("unexpected-response", (_request, response) => {
      reject(new Error(`Unexpected HTTP response: ${response.statusCode}`));
    });
  });
}

function handshakeResponse(url) {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(url);
    client.on("error", () => {});
    client.once("open", () => {
      client.terminate();
      reject(new Error("Expected the handshake to be rejected"));
    });
    client.once("unexpected-response", (_request, response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        resolve({
          statusCode: response.statusCode,
          body: JSON.parse(body)
        });
      });
    });
  });
}

function nextMessage(client, timeoutMs = 2000) {
  const state = clientStates.get(client);
  if (state.messages.length > 0) {
    return Promise.resolve(state.messages.shift());
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const index = state.messageWaiters.indexOf(waiter);
      if (index >= 0) {
        state.messageWaiters.splice(index, 1);
      }
      reject(new Error("Timed out waiting for a WebSocket message"));
    }, timeoutMs);
    const waiter = {
      resolve: (message) => {
        clearTimeout(timer);
        resolve(message);
      }
    };
    if (state.closeEvent) {
      clearTimeout(timer);
      reject(
        Object.assign(
          new Error(
            `WebSocket closed: ${state.closeEvent.code} ${state.closeEvent.reason}`
          ),
          {
            closeCode: state.closeEvent.code,
            closeReason: state.closeEvent.reason
          }
        )
      );
      return;
    }
    state.messageWaiters.push(waiter);
  });
}

function nextClose(client) {
  const state = clientStates.get(client);
  if (state?.closeEvent) {
    return Promise.resolve(state.closeEvent);
  }

  return new Promise((resolve) => {
    state.closeWaiters.push(resolve);
  });
}

async function closeClient(client) {
  if (client.readyState === WebSocket.CLOSED) {
    return;
  }

  const closed = nextClose(client);
  if (client.readyState === WebSocket.OPEN) {
    client.close(1000);
  } else {
    client.terminate();
  }
  await closed;
}

function waitForCondition(predicate, timeoutMs = 1000) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const check = () => {
      if (predicate()) {
        resolve();
      } else if (Date.now() - startedAt >= timeoutMs) {
        reject(new Error("Timed out waiting for WebSocket cleanup"));
      } else {
        setTimeout(check, 5);
      }
    };
    check();
  });
}

let testServer;

beforeAll(async () => {
  await startTestDatabase();
}, 45000);

beforeEach(async () => {
  testServer = await createTestServer();
});

afterEach(async () => {
  await testServer?.close();
  await clearTestDatabase();
}, 30000);

afterAll(stopTestDatabase, 16000);

describe("match ball WebSocket", () => {
  test("connects publicly and replays the existing BallEvent DTO", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    await appendBallEvent(match.id, ballData(2));

    const client = await connect(`${testServer.url}?matchId=${match.id}`);
    const first = await nextMessage(client);
    const second = await nextMessage(client);

    expect([first.seq, second.seq]).toEqual([1, 2]);
    expect(first.type).toBe("ball");
    expect(first.seq).toBe(first.ball.seq);
    expect(first.ball).toMatchObject({
      id: expect.any(String),
      matchId: match.id,
      seq: 1,
      data: ballData(1),
      createdAt: expect.any(String)
    });

    expect(Object.keys(first.ball).sort()).toEqual([
      "createdAt",
      "data",
      "id",
      "matchId",
      "seq"
    ]);
    await closeClient(client);
  });

  test("defaults since to zero and replays strictly after an explicit cursor", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    await appendBallEvent(match.id, ballData(2));
    await appendBallEvent(match.id, ballData(3));

    const defaultCursorClient = await connect(
      `${testServer.url}?matchId=${match.id}`
    );
    const defaultCursorEvents = [
      await nextMessage(defaultCursorClient),
      await nextMessage(defaultCursorClient),
      await nextMessage(defaultCursorClient)
    ];
    expect(defaultCursorEvents.map((event) => event.seq)).toEqual([1, 2, 3]);
    await closeClient(defaultCursorClient);

    const resumedClient = await connect(
      `${testServer.url}?matchId=${match.id}&since=1`
    );
    expect((await nextMessage(resumedClient)).seq).toBe(2);
    expect((await nextMessage(resumedClient)).seq).toBe(3);
    await closeClient(resumedClient);
  });

  test("reconnects after missed events using the last received sequence", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));

    const firstClient = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    expect((await nextMessage(firstClient)).seq).toBe(1);
    await closeClient(firstClient);

    await appendBallEvent(match.id, ballData(2));
    await appendBallEvent(match.id, ballData(3));
    const resumedClient = await connect(
      `${testServer.url}?matchId=${match.id}&since=1`
    );

    expect([(await nextMessage(resumedClient)).seq, (await nextMessage(resumedClient)).seq])
      .toEqual([2, 3]);
    await closeClient(resumedClient);
  });

  test("buffers an event committed while the initial replay is pending", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    let releaseReplay;
    let markReplayStarted;
    const replayGate = new Promise((resolve) => {
      releaseReplay = resolve;
    });
    const replayStarted = new Promise((resolve) => {
      markReplayStarted = resolve;
    });
    let firstReplay = true;
    await testServer.close();
    testServer = await createTestServer({
      loadBallHistory: async (matchId, since) => {
        const result = await getBallHistory(matchId, since);
        if (firstReplay) {
          firstReplay = false;
          markReplayStarted();
          await replayGate;
        }
        return result;
      }
    });

    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    await replayStarted;
    await appendBallEvent(match.id, ballData(2));
    releaseReplay();

    expect([(await nextMessage(client)).seq, (await nextMessage(client)).seq])
      .toEqual([1, 2]);
    await closeClient(client);
  });

  test("reconciles out-of-order notifications from MongoDB before sending", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    await appendBallEvent(match.id, ballData(2));
    let markReplayReady;
    const replayReady = new Promise((resolve) => {
      markReplayReady = resolve;
    });
    let initialReplay = true;
    await testServer.close();
    testServer = await createTestServer({
      loadBallHistory: async (matchId, since) => {
        if (initialReplay) {
          initialReplay = false;
          markReplayReady();
          return { balls: [] };
        }
        return getBallHistory(matchId, since);
      }
    });

    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    await replayReady;
    const { balls } = await getBallHistory(match.id, 1);
    publishBallEvent(balls[0]);

    expect([(await nextMessage(client)).seq, (await nextMessage(client)).seq])
      .toEqual([1, 2]);
    await closeClient(client);
  });

  test("closes safely without skipping an unrecoverable sequence gap", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    await appendBallEvent(match.id, ballData(2));
    let markReplayReady;
    const replayReady = new Promise((resolve) => {
      markReplayReady = resolve;
    });
    await testServer.close();
    testServer = await createTestServer({
      loadBallHistory: async () => {
        markReplayReady();
        return { balls: [] };
      }
    });

    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    const received = [];
    client.on("message", (data) => received.push(JSON.parse(data.toString())));
    await replayReady;
    const close = nextClose(client);
    const { balls } = await getBallHistory(match.id, 1);
    publishBallEvent(balls[0]);

    const result = await close;
    expect(result.code).toBe(1011);
    expect(received).toEqual([]);
  });

  test("does not deliver events from another match", async () => {
    const firstMatch = await Match.create({ name: "First Match", status: "live" });
    const secondMatch = await Match.create({ name: "Second Match", status: "live" });
    const client = await connect(
      `${testServer.url}?matchId=${firstMatch.id}&since=0`
    );

    await appendBallEvent(secondMatch.id, ballData(1));
    const received = [];
    client.on("message", (data) => received.push(data.toString()));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(received).toEqual([]);

    await appendBallEvent(firstMatch.id, ballData(1));
    expect((await nextMessage(client)).ball.matchId).toBe(firstMatch.id);
    await closeClient(client);
  });

  test("delivers concurrent appends in contiguous sequence order", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );

    await Promise.all(
      Array.from({ length: 6 }, (_unused, index) =>
        appendBallEvent(match.id, ballData(index + 1))
      )
    );
    const events = [];
    for (let index = 0; index < 6; index += 1) {
      events.push(await nextMessage(client));
    }

    expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    await closeClient(client);
  });

  test("ignores duplicate notifications while a sequence is being sent", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    let injectedDuplicate = false;
    await testServer.close();
    testServer = await createTestServer({
      sendFrame: (socket, data, options, callback) => {
        if (!injectedDuplicate) {
          injectedDuplicate = true;
          publishBallEvent(JSON.parse(data).ball);
        }
        socket.send(data, options, callback);
      }
    });

    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    expect((await nextMessage(client)).seq).toBe(1);

    await appendBallEvent(match.id, ballData(2));
    expect((await nextMessage(client)).seq).toBe(2);
    await closeClient(client);
  });

  test("closes connected clients and cleans up on server shutdown", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    const close = nextClose(client);

    await testServer.close();
    expect(await close).toMatchObject({ code: 1001, reason: "Server shutting down" });
    expect(client.readyState).toBe(WebSocket.CLOSED);
  });

  test("returns 404 for a valid but nonexistent match", async () => {
    const response = await handshakeResponse(
      `${testServer.url}?matchId=${new mongoose.Types.ObjectId()}`
    );

    expect(response.statusCode).toBe(404);
    expect(response.body.error).toEqual({
      code: "MATCH_NOT_FOUND",
      message: "Match not found"
    });
  });

  describe("match chat WebSocket", () => {
    test("delivers public chat frames without changing the ball protocol", async () => {
      const match = await Match.create({ name: "Test Match", status: "live" });
      const ballClient = await connect(
        `${testServer.url}?matchId=${match.id}&since=0`
      );
      const chatClient = await connect(
        `${testServer.url.replace(/\/ws$/, "/ws/chat")}?matchId=${match.id}`
      );
      const message = {
        id: new mongoose.Types.ObjectId().toString(),
        matchId: match.id,
        user: { id: new mongoose.Types.ObjectId().toString(), name: "Fan" },
        text: "Great shot!",
        createdAt: new Date().toISOString()
      };

      publishChatMessage(message);
      const ball = await appendBallEvent(match.id, ballData(1));
      const chatFrame = await nextMessage(chatClient);
      const ballFrame = await nextMessage(ballClient);

      expect(chatFrame).toEqual({ type: "chat", message });
      expect(ballFrame).toMatchObject({
        type: "ball",
        seq: ball.seq,
        ball: { id: String(ball._id), matchId: match.id, seq: ball.seq }
      });
      await closeClient(chatClient);
      await closeClient(ballClient);
    });

    test("rejects invalid and nonexistent chat match subscriptions", async () => {
      const chatUrl = testServer.url.replace(/\/ws$/, "/ws/chat");
      const invalid = await handshakeResponse(`${chatUrl}?matchId=invalid`);
      const missingMatch = await handshakeResponse(
        `${chatUrl}?matchId=${new mongoose.Types.ObjectId()}`
      );

      expect(invalid.statusCode).toBe(400);
      expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
      expect(missingMatch.statusCode).toBe(404);
      expect(missingMatch.body.error.code).toBe("MATCH_NOT_FOUND");
    });

    test("closes clients that attempt to send into the receive-only chat channel", async () => {
      const match = await Match.create({ name: "Test Match", status: "live" });
      const client = await connect(
        `${testServer.url.replace(/\/ws$/, "/ws/chat")}?matchId=${match.id}`
      );
      const close = nextClose(client);
      client.send(JSON.stringify({ text: "must not be accepted" }));

      expect(await close).toMatchObject({
        code: 1008,
        reason: "Chat stream is receive-only"
      });
    });

    test("unsubscribes a client after it disconnects", async () => {
      await testServer.close();
      const activeSubscriptions = new Set();
      let unsubscribeCalls = 0;
      testServer = await createTestServer(undefined, {
        subscribeToMessages: (_matchId, subscriber) => {
          activeSubscriptions.add(subscriber);
          return () => {
            activeSubscriptions.delete(subscriber);
            unsubscribeCalls += 1;
          };
        }
      });
      const match = await Match.create({ name: "Test Match", status: "live" });
      const client = await connect(
        `${testServer.url.replace(/\/ws$/, "/ws/chat")}?matchId=${match.id}`
      );

      expect(activeSubscriptions.size).toBe(1);
      await closeClient(client);

      await waitForCondition(() => unsubscribeCalls === 1);
      expect(activeSubscriptions.size).toBe(0);
      expect(unsubscribeCalls).toBe(1);
    });

    test("closes clients and unsubscribes them during server shutdown", async () => {
      await testServer.close();
      const activeSubscriptions = new Set();
      let unsubscribeCalls = 0;
      testServer = await createTestServer(undefined, {
        subscribeToMessages: (_matchId, subscriber) => {
          activeSubscriptions.add(subscriber);
          return () => {
            activeSubscriptions.delete(subscriber);
            unsubscribeCalls += 1;
          };
        }
      });
      const match = await Match.create({ name: "Test Match", status: "live" });
      const client = await connect(
        `${testServer.url.replace(/\/ws$/, "/ws/chat")}?matchId=${match.id}`
      );
      const close = nextClose(client);

      await testServer.close();

      expect(await close).toMatchObject({
        code: 1001,
        reason: "Server shutting down"
      });
      expect(activeSubscriptions.size).toBe(0);
      expect(unsubscribeCalls).toBe(1);
    });
  });

  test.each([
    ["missing match ID", ""],
    ["invalid match ID", "?matchId=invalid"],
    ["negative cursor", "?matchId=000000000000000000000001&since=-1"],
    ["decimal cursor", "?matchId=000000000000000000000001&since=1.5"],
    ["malformed cursor", "?matchId=000000000000000000000001&since=nope"],
    [
      "unsafe cursor",
      "?matchId=000000000000000000000001&since=9007199254740992"
    ],
    [
      "repeated cursor",
      "?matchId=000000000000000000000001&since=1&since=2"
    ],
    [
      "repeated match ID",
      "?matchId=000000000000000000000001&matchId=000000000000000000000001"
    ],
    ["unknown query parameter", "?matchId=000000000000000000000001&extra=1"]
  ])("rejects %s during the HTTP handshake", async (_description, query) => {
    const response = await handshakeResponse(`${testServer.url}${query}`);
    expect(response.statusCode).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  test("rejects a path outside the WebSocket endpoint", async () => {
    const response = await handshakeResponse(
      `${testServer.url.replace("/ws", "/other")}?matchId=000000000000000000000001`
    );
    expect(response.statusCode).toBe(404);
  });

  test("rejects a WebSocket send failure without delivering later events", async () => {
    const match = await Match.create({ name: "Test Match", status: "live" });
    await appendBallEvent(match.id, ballData(1));
    await appendBallEvent(match.id, ballData(2));
    let sendCalls = 0;
    await testServer.close();
    testServer = await createTestServer({
      sendFrame: (_socket, _data, _options, callback) => {
        sendCalls += 1;
        callback(new Error("simulated send failure"));
      }
    });

    const client = await connect(
      `${testServer.url}?matchId=${match.id}&since=0`
    );
    const received = [];
    client.on("message", (data) => received.push(data.toString()));
    const close = await nextClose(client);

    expect(close.code).toBe(1011);
    expect(sendCalls).toBe(1);
    expect(received).toEqual([]);
  });
});
