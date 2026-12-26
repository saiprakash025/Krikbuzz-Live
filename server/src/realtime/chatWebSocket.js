import { WebSocketServer, WebSocket } from "ws";
import { subscribeToChatMessages } from "./chatHub.js";
import * as matchService from "../services/match.service.js";
import { matchIdParamsSchema } from "../validators/match.validators.js";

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

  if (request.method !== "GET" || url.pathname !== "/ws/chat") {
    return { error: true, statusCode: 404, code: "NOT_FOUND" };
  }

  const params = url.searchParams;
  const keys = [...params.keys()];
  if (
    keys.some((key) => key !== "matchId") ||
    params.getAll("matchId").length !== 1
  ) {
    return { error: true, statusCode: 400, code: "VALIDATION_ERROR" };
  }

  const matchResult = matchIdParamsSchema.safeParse({
    id: params.get("matchId")
  });
  if (!matchResult.success) {
    return { error: true, statusCode: 400, code: "VALIDATION_ERROR" };
  }

  return { matchId: matchResult.data.id.toLowerCase() };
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

export function createChatWebSocketHandler({
  assertMatchExists = matchService.assertMatchExists,
  subscribeToMessages = subscribeToChatMessages
} = {}) {
  const webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: 1024
  });
  const pendingSockets = new Set();
  const subscriptions = new Map();
  let closing = false;
  let closePromise;

  function cleanupConnection(webSocket) {
    const unsubscribe = subscriptions.get(webSocket);
    if (!unsubscribe) {
      return;
    }

    subscriptions.delete(webSocket);
    unsubscribe();
  }

  async function handleUpgrade(request, socket, head) {
    const parsed = parseConnectionRequest(request);
    if (parsed.error) {
      writeHandshakeError(
        socket,
        parsed.statusCode,
        parsed.code,
        parsed.statusCode === 404
          ? "Not found"
          : "Invalid WebSocket connection parameters"
      );
      return;
    }

    if (closing) {
      writeHandshakeError(
        socket,
        503,
        "SERVICE_UNAVAILABLE",
        "Server is shutting down"
      );
      return;
    }

    pendingSockets.add(socket);
    socket.once("close", () => pendingSockets.delete(socket));

    let resolved;
    try {
      resolved = await assertMatchExists(parsed.matchId);
    } catch (error) {
      pendingSockets.delete(socket);
      rejectHandshake(socket, error);
      return;
    }

    if (closing || socket.destroyed) {
      pendingSockets.delete(socket);
      if (!socket.destroyed) {
        writeHandshakeError(
          socket,
          503,
          "SERVICE_UNAVAILABLE",
          "Server is shutting down"
        );
      }
      return;
    }

    try {
      webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
        pendingSockets.delete(socket);
        const unsubscribe = subscribeToMessages(
          resolved?.matchId ?? parsed.matchId,
          (message) => {
            if (webSocket.readyState !== WebSocket.OPEN) {
              return;
            }

            try {
              webSocket.send(
                JSON.stringify({ type: "chat", message }),
                (error) => {
                  if (error) {
                    cleanupConnection(webSocket);
                    webSocket.terminate();
                  }
                }
              );
            } catch {
              cleanupConnection(webSocket);
              webSocket.terminate();
            }
          }
        );
        subscriptions.set(webSocket, unsubscribe);
        webSocket.on("close", () => cleanupConnection(webSocket));
        webSocket.on("error", () => {
          cleanupConnection(webSocket);
          webSocket.terminate();
        });
        webSocket.on("message", () => {
          webSocket.close(1008, "Chat stream is receive-only");
        });
      });
    } catch {
      pendingSockets.delete(socket);
      writeHandshakeError(
        socket,
        500,
        "INTERNAL_ERROR",
        "Unexpected server error"
      );
    }
  }

  function close() {
    if (closePromise) {
      return closePromise;
    }

    closing = true;
    for (const socket of [...pendingSockets]) {
      pendingSockets.delete(socket);
      if (!socket.destroyed) {
        writeHandshakeError(
          socket,
          503,
          "SERVICE_UNAVAILABLE",
          "Server is shutting down"
        );
      }
    }

    closePromise = new Promise((resolve, reject) => {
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
        client.close(1001, "Server shutting down");
      }
    });

    return closePromise;
  }

  return { handleUpgrade, close };
}
