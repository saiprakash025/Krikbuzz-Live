import { WebSocketServer, WebSocket } from "ws";
import { subscribeToBallEvents } from "./ballEventHub.js";
import { createChatWebSocketHandler } from "./chatWebSocket.js";
import * as matchService from "../services/match.service.js";
import {
  ballHistoryQuerySchema,
  matchIdParamsSchema
} from "../validators/match.validators.js";

const closeReason = "Unable to maintain event sequence";
const shutdownReason = "Server shutting down";
const closeTimeoutMs = 1000;

function writeHandshakeError(socket, statusCode, code, message) {
  if (socket.destroyed || !socket.writable) {
    return;
  }

  const body = JSON.stringify({ error: { code, message } });
  const statusText = {
    400: "Bad Request",
    404: "Not Found",
    500: "Internal Server Error",
    503: "Service Unavailable"
  }[statusCode];
  socket.end(
    `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
      "Connection: close\r\n" +
      "Content-Type: application/json; charset=utf-8\r\n" +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
  );
}

function parseConnectionRequest(request) {
  let url;
  try {
    url = new URL(request.url, "http://localhost");
  } catch {
    return { error: true, statusCode: 400, code: "VALIDATION_ERROR" };
  }

  if (request.method !== "GET" || url.pathname !== "/ws") {
    return { error: true, statusCode: 404, code: "NOT_FOUND" };
  }

  const params = url.searchParams;
  const keys = [...params.keys()];
  if (
    keys.some((key) => key !== "matchId" && key !== "since") ||
    params.getAll("matchId").length !== 1 ||
    params.getAll("since").length > 1
  ) {
    return { error: true, statusCode: 400, code: "VALIDATION_ERROR" };
  }

  const matchResult = matchIdParamsSchema.safeParse({
    id: params.get("matchId")
  });
  const queryResult = ballHistoryQuerySchema.safeParse(
    params.has("since") ? { since: params.get("since") } : {}
  );

  if (!matchResult.success || !queryResult.success) {
    return { error: true, statusCode: 400, code: "VALIDATION_ERROR" };
  }

  return {
    matchId: matchResult.data.id.toLowerCase(),
    since: queryResult.data.since
  };
}

function makeConnectionState(matchId, since, pendingConnections) {
  return {
    matchId,
    lastSuccessfullySentSeq: since,
    inFlightSeq: undefined,
    pendingBySeq: new Map(),
    replayReady: false,
    processing: false,
    closed: false,
    socket: undefined,
    unsubscribe: undefined,
    pendingConnections
  };
}

function cleanupConnection(state) {
  if (state.closed) {
    return;
  }

  state.closed = true;
  state.unsubscribe?.();
  state.unsubscribe = undefined;
  state.pendingConnections.delete(state);
}

function closeFailedConnection(state) {
  cleanupConnection(state);
  if (state.socket?.readyState === WebSocket.OPEN) {
    state.socket.close(1011, closeReason);
  } else if (
    state.socket &&
    state.socket.readyState !== WebSocket.CLOSED &&
    state.socket.readyState !== WebSocket.CLOSING
  ) {
    state.socket.terminate();
  }
}

function enqueueEvent(state, ball) {
  if (state.closed || ball.matchId !== state.matchId) {
    return;
  }

  if (
    !Number.isSafeInteger(ball.seq) ||
    ball.seq <= state.lastSuccessfullySentSeq ||
    (Number.isSafeInteger(state.inFlightSeq) && ball.seq <= state.inFlightSeq)
  ) {
    return;
  }

  if (!state.pendingBySeq.has(ball.seq)) {
    state.pendingBySeq.set(ball.seq, ball);
  }
}

function sendBallEvent(state, ball, sendFrame) {
  return new Promise((resolve, reject) => {
    if (state.socket.readyState !== WebSocket.OPEN) {
      reject(new Error("WebSocket is not open"));
      return;
    }

    sendFrame(
      state.socket,
      JSON.stringify({ type: "ball", seq: ball.seq, ball }),
      { binary: false },
      (error) => {
        if (error) {
          reject(error);
          return;
        }

        state.lastSuccessfullySentSeq = ball.seq;
        resolve();
      }
    );
  });
}

async function reconcilePendingEvents(state, loadBallHistory) {
  const { balls } = await loadBallHistory(
    state.matchId,
    state.lastSuccessfullySentSeq
  );
  for (const ball of balls) {
    enqueueEvent(state, ball);
  }
}

async function drainEvents(state, loadBallHistory, sendEvent) {
  if (state.processing || state.closed || !state.replayReady) {
    return;
  }

  state.processing = true;
  try {
    while (!state.closed && state.socket.readyState === WebSocket.OPEN) {
      const nextSeq = state.lastSuccessfullySentSeq + 1;
      const nextBall = state.pendingBySeq.get(nextSeq);

      if (nextBall) {
        state.pendingBySeq.delete(nextSeq);
        state.inFlightSeq = nextSeq;
        try {
          await sendEvent(state, nextBall);
        } finally {
          state.inFlightSeq = undefined;
        }
        continue;
      }

      if (state.pendingBySeq.size === 0) {
        break;
      }

      await reconcilePendingEvents(state, loadBallHistory);
      if (!state.pendingBySeq.has(nextSeq)) {
        closeFailedConnection(state);
        break;
      }
    }
  } catch {
    closeFailedConnection(state);
  } finally {
    state.processing = false;
  }
}

function rejectHandshake(socket, error) {
  const statusCode =
    error?.statusCode === 404
      ? 404
      : error?.statusCode === 400
        ? 400
        : 500;
  const code =
    statusCode === 404
      ? "MATCH_NOT_FOUND"
      : statusCode === 400
        ? "VALIDATION_ERROR"
        : "INTERNAL_ERROR";
  const message =
    statusCode === 404
      ? "Match not found"
      : statusCode === 400
        ? "Invalid WebSocket connection parameters"
        : "Unexpected server error";
  writeHandshakeError(socket, statusCode, code, message);
}

export function attachWebSocketServer(
  httpServer,
  {
    assertMatchExists = matchService.assertMatchExists,
    loadBallHistory = matchService.getBallHistory,
    sendFrame = (socket, data, options, callback) =>
      socket.send(data, options, callback),
    chatWebSocketOptions = {}
  } = {}
) {
  const sendEvent = (state, ball) => sendBallEvent(state, ball, sendFrame);
  const chatWebSocket = createChatWebSocketHandler({
    ...chatWebSocketOptions,
    assertMatchExists
  });
  const webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: 1024
  });
  const pendingConnections = new Set();
  let closing = false;
  let closePromise;

  async function handleUpgrade(request, socket, head) {
    const parsed = parseConnectionRequest(request);
    if (parsed.error) {
      writeHandshakeError(
        socket,
        parsed.statusCode,
        parsed.code,
        parsed.statusCode === 404 ? "Not found" : "Invalid WebSocket connection parameters"
      );
      return;
    }

    if (closing) {
      writeHandshakeError(socket, 503, "SERVICE_UNAVAILABLE", "Server is shutting down");
      return;
    }

    const state = makeConnectionState(
      parsed.matchId,
      parsed.since,
      pendingConnections
    );
    pendingConnections.add(state);
    state.upgradeSocket = socket;
    socket.once("close", () => {
      if (!state.socket) {
        cleanupConnection(state);
      }
    });
    state.unsubscribe = subscribeToBallEvents(parsed.matchId, (ball) => {
      enqueueEvent(state, ball);
      void drainEvents(state, loadBallHistory, sendEvent);
    });

    try {
      await assertMatchExists(parsed.matchId);
    } catch (error) {
      cleanupConnection(state);
      rejectHandshake(socket, error);
      return;
    }

    if (closing || socket.destroyed) {
      cleanupConnection(state);
      if (!socket.destroyed) {
        writeHandshakeError(socket, 503, "SERVICE_UNAVAILABLE", "Server is shutting down");
      }
      return;
    }

    try {
      webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
        state.socket = webSocket;
        pendingConnections.delete(state);
        webSocket.on("close", () => cleanupConnection(state));
        webSocket.on("error", () => {
          cleanupConnection(state);
          webSocket.terminate();
        });
        void (async () => {
          try {
            const { balls } = await loadBallHistory(parsed.matchId, parsed.since);
            for (const ball of balls) {
              enqueueEvent(state, ball);
            }
            state.replayReady = true;
            await drainEvents(state, loadBallHistory, sendEvent);
          } catch {
            closeFailedConnection(state);
          }
        })();
      });
    } catch (error) {
      cleanupConnection(state);
      throw error;
    }
  }

  function onUpgrade(request, socket, head) {
    let pathname;
    try {
      pathname = new URL(request.url, "http://localhost").pathname;
    } catch {
      pathname = undefined;
    }

    if (pathname === "/ws/chat") {
      void chatWebSocket.handleUpgrade(request, socket, head).catch(() => {
        writeHandshakeError(
          socket,
          500,
          "INTERNAL_ERROR",
          "Unexpected server error"
        );
      });
      return;
    }

    void handleUpgrade(request, socket, head).catch(() => {
      writeHandshakeError(socket, 500, "INTERNAL_ERROR", "Unexpected server error");
    });
  }

  httpServer.on("upgrade", onUpgrade);

  return function closeWebSocketServer() {
    if (closePromise) {
      return closePromise;
    }

    closing = true;
    httpServer.removeListener("upgrade", onUpgrade);

    for (const state of [...pendingConnections]) {
      cleanupConnection(state);
      if (!state.upgradeSocket.destroyed) {
        writeHandshakeError(
          state.upgradeSocket,
          503,
          "SERVICE_UNAVAILABLE",
          "Server is shutting down"
        );
      }
    }

    const closeBallWebSocketServer = new Promise((resolve, reject) => {
      const forceCloseTimer = setTimeout(() => {
        for (const client of webSocketServer.clients) {
          client.terminate();
        }
      }, closeTimeoutMs);
      forceCloseTimer.unref();

      webSocketServer.close((error) => {
        clearTimeout(forceCloseTimer);
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });

      for (const client of webSocketServer.clients) {
        client.close(1001, shutdownReason);
      }
    });

    closePromise = Promise.all([
      closeBallWebSocketServer,
      chatWebSocket.close()
    ]).then(() => undefined);
    return closePromise;
  };
}
