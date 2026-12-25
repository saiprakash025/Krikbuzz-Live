import { useCallback, useEffect, useRef, useState } from "react";
import { getApiErrorMessage, getWebSocketUrl } from "../api/client.js";
import { getBallHistory, listMatches } from "../api/matches.js";

const reconnectBaseMs = 1000;
const reconnectMaxMs = 30000;
const stableConnectionMs = 10000;

function compareEvents(left, right) {
  return left.seq - right.seq;
}

export default function useLiveMatch(matchId) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [liveStatus, setLiveStatus] = useState("connecting");
  const [reloadKey, setReloadKey] = useState(0);
  const cursorRef = useRef(0);
  const ballsRef = useRef([]);

  const retry = useCallback(() => setReloadKey((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    let stableTimer;
    let reconnectAttempt = 0;
    let processing = Promise.resolve();
    cursorRef.current = 0;
    ballsRef.current = [];
    setMatch(null);
    setBalls([]);
    setLoading(true);
    setError("");
    setLiveStatus("connecting");

    function appendContiguous(ball) {
      if (!Number.isSafeInteger(ball?.seq) || ball.seq !== cursorRef.current + 1) {
        throw new Error("The event sequence is not contiguous.");
      }
      cursorRef.current = ball.seq;
      ballsRef.current = [...ballsRef.current, ball];
      setBalls(ballsRef.current);
    }

    async function recoverBallHistory() {
      const history = await getBallHistory(matchId, cursorRef.current);
      if (!active) {
        return;
      }
      for (const ball of history.sort(compareEvents)) {
        if (ball.seq <= cursorRef.current) {
          continue;
        }
        appendContiguous(ball);
      }
    }

    async function processBallFrame(frame) {
      if (
        frame?.type !== "ball" ||
        !Number.isSafeInteger(frame.seq) ||
        frame.seq !== frame.ball?.seq ||
        !frame.ball?.data
      ) {
        throw new Error("The live event response was invalid.");
      }
      if (frame.seq <= cursorRef.current) {
        return;
      }
      if (frame.seq > cursorRef.current + 1) {
        await recoverBallHistory();
      }
      if (frame.seq <= cursorRef.current) {
        return;
      }
      appendContiguous(frame.ball);
    }

    function scheduleReconnect() {
      if (!active || reconnectTimer) {
        return;
      }
      setLiveStatus("reconnecting");
      const delay = Math.min(
        reconnectMaxMs,
        reconnectBaseMs * 2 ** Math.min(reconnectAttempt, 5)
      );
      reconnectAttempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connect();
      }, delay);
    }

    function connect() {
      if (!active) {
        return;
      }
      setLiveStatus(reconnectAttempt > 0 ? "reconnecting" : "connecting");
      try {
        socket = new WebSocket(
          getWebSocketUrl(`/ws?matchId=${encodeURIComponent(matchId)}&since=${cursorRef.current}`)
        );
      } catch {
        scheduleReconnect();
        return;
      }

      socket.addEventListener("open", () => {
        if (!active) {
          socket.close();
          return;
        }
        setLiveStatus("live");
        stableTimer = window.setTimeout(() => {
          reconnectAttempt = 0;
        }, stableConnectionMs);
      });
      socket.addEventListener("message", (event) => {
        processing = processing
          .then(() => {
            if (!active) {
              return;
            }
            return processBallFrame(JSON.parse(event.data));
          })
          .catch(() => {
            if (active && socket?.readyState === WebSocket.OPEN) {
              socket.close(1011, "Recovering event stream");
            }
          });
      });
      socket.addEventListener("error", () => socket.close());
      socket.addEventListener("close", () => {
        window.clearTimeout(stableTimer);
        scheduleReconnect();
      });
    }

    async function initialize() {
      try {
        const [matches, history] = await Promise.all([
          listMatches(),
          getBallHistory(matchId, 0)
        ]);
        if (!active) {
          return;
        }
        const selectedMatch = matches.find(
          (item) => item.id.toLowerCase() === matchId.toLowerCase()
        );
        if (!selectedMatch) {
          setError("This match could not be found.");
          setLoading(false);
          setLiveStatus("offline");
          return;
        }
        setMatch(selectedMatch);
        for (const ball of history.sort(compareEvents)) {
          if (ball.seq <= cursorRef.current) {
            continue;
          }
          if (ball.seq > cursorRef.current + 1) {
            await recoverBallHistory();
          }
          if (ball.seq <= cursorRef.current) {
            continue;
          }
          appendContiguous(ball);
        }
        setLoading(false);
        connect();
      } catch (requestError) {
        if (active) {
          setError(getApiErrorMessage(requestError, "Match data could not be loaded."));
          setLoading(false);
          setLiveStatus("offline");
        }
      }
    }

    initialize();
    return () => {
      active = false;
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(stableTimer);
      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close(1000, "Match view closed");
      }
    };
  }, [matchId, reloadKey]);

  return { match, balls, loading, error, liveStatus, retry };
}
