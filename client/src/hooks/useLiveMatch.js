import { useCallback, useEffect, useRef, useState } from "react";
import { getApiErrorMessage, getWebSocketUrl } from "../api/client.js";
import { getBallHistory, listMatches } from "../api/matches.js";
import {
  absorbFeedCommentary,
  appendBalls,
  createBallFeed
} from "../utils/ballFeed.js";
import { ballPageSize, forEachBallPage } from "../utils/ballPages.js";
import { createCommentaryReconciler } from "../utils/commentaryReconciler.js";

const reconnectBaseMs = 1000;
const reconnectMaxMs = 30000;
const stableConnectionMs = 10000;
const reconcileTimeoutMs = 30000;

export default function useLiveMatch(matchId) {
  const [match, setMatch] = useState(null);
  const [feed, setFeed] = useState(createBallFeed);
  const [commentaryBySeq, setCommentaryBySeq] = useState(() => new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [liveStatus, setLiveStatus] = useState("connecting");
  const [reloadKey, setReloadKey] = useState(0);
  // Read by socket callbacks; lastSeq is the replay cursor.
  const feedRef = useRef(feed);
  const commentaryRef = useRef(new Map());

  const retry = useCallback(() => setReloadKey((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    let stableTimer;
    let reconnectAttempt = 0;
    let commentarySocket;
    let commentaryReconnectTimer;
    let commentaryStableTimer;
    let commentaryReconnectAttempt = 0;
    let processing = Promise.resolve();
    feedRef.current = createBallFeed();
    setMatch(null);
    setFeed(feedRef.current);
    commentaryRef.current = new Map();
    setCommentaryBySeq(commentaryRef.current);
    setLoading(true);
    setError("");
    setLiveStatus("connecting");

    function absorbCommentary(entries) {
      const next = absorbFeedCommentary(commentaryRef.current, feedRef.current, entries);
      if (active && next !== commentaryRef.current) {
        commentaryRef.current = next;
        setCommentaryBySeq(next);
      }
    }

    // Runs outside the ball queue, so it never delays live balls.
    const reconciler = createCommentaryReconciler({
      getBalls: () => feedRef.current.balls,
      hasCommentary: (seq) => commentaryRef.current.has(seq),
      fetchHistory: (since) =>
        getBallHistory(matchId, since, {
          timeout: reconcileTimeoutMs,
          limit: ballPageSize
        }),
      onHistory: absorbCommentary
    });

    // Throws on a sequence gap and ignores balls already processed.
    function appendEvents(events, options) {
      const next = appendBalls(feedRef.current, events, options);
      if (next !== feedRef.current) {
        feedRef.current = next;
        setFeed(next);
      }
      // History entries may carry commentary; absorbed once their balls are in.
      absorbCommentary(events);
    }

    // Pages from the cursor until the server has nothing newer.
    async function recoverBallHistory() {
      await forEachBallPage(
        (since) => getBallHistory(matchId, since, { limit: ballPageSize }),
        feedRef.current.lastSeq,
        (history) => {
          appendEvents(history, { fromHistory: true });
          reconciler.settle(history);
        },
        () => active
      );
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
      if (frame.seq > feedRef.current.lastSeq + 1) {
        await recoverBallHistory();
      }
      if (active) {
        appendEvents([frame.ball]);
      }
    }

    function reconnectDelay(attempt) {
      return Math.min(reconnectMaxMs, reconnectBaseMs * 2 ** Math.min(attempt, 5));
    }

    function scheduleReconnect() {
      if (!active || reconnectTimer) {
        return;
      }
      setLiveStatus("reconnecting");
      const delay = reconnectDelay(reconnectAttempt);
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
          getWebSocketUrl(`/ws?matchId=${encodeURIComponent(matchId)}&since=${feedRef.current.lastSeq}`)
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
        reconciler.request();
        stableTimer = window.setTimeout(() => {
          reconnectAttempt = 0;
          // Replayed ball frames carry no commentary and arrive after "open",
          // so check again for balls older than the commentary replay window.
          reconciler.request();
        }, stableConnectionMs);
      });
      socket.addEventListener("message", (event) => {
        let frame;
        try {
          frame = JSON.parse(event.data);
        } catch {
          socket.close(1011, "Recovering event stream");
          return;
        }
        // An older server may still send commentary here; it is not a ball error.
        if (frame?.type === "commentary") {
          return;
        }
        processing = processing
          .then(() => {
            if (!active) {
              return;
            }
            return processBallFrame(frame);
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

    // Separate from the ball socket: failures here never touch liveStatus or
    // the ball queue.
    function scheduleCommentaryReconnect() {
      if (!active || commentaryReconnectTimer) {
        return;
      }
      const delay = reconnectDelay(commentaryReconnectAttempt);
      commentaryReconnectAttempt += 1;
      commentaryReconnectTimer = window.setTimeout(() => {
        commentaryReconnectTimer = undefined;
        connectCommentary();
      }, delay);
    }

    function connectCommentary() {
      if (!active) {
        return;
      }
      let current;
      try {
        // No `since`: commentary can be saved out of order, so every
        // connection asks for the whole replay window.
        current = new WebSocket(
          getWebSocketUrl(`/ws/commentary?matchId=${encodeURIComponent(matchId)}`)
        );
      } catch {
        scheduleCommentaryReconnect();
        return;
      }
      commentarySocket = current;

      current.addEventListener("open", () => {
        if (!active) {
          current.close();
          return;
        }
        // Fetches anything older than the replay window that is still missing.
        reconciler.request();
        commentaryStableTimer = window.setTimeout(() => {
          commentaryReconnectAttempt = 0;
        }, stableConnectionMs);
      });
      current.addEventListener("message", (event) => {
        let frame;
        try {
          frame = JSON.parse(event.data);
        } catch {
          current.close();
          return;
        }
        if (active && frame?.type === "commentary") {
          absorbCommentary([frame]);
        }
      });
      current.addEventListener("error", () => current.close());
      current.addEventListener("close", () => {
        window.clearTimeout(commentaryStableTimer);
        scheduleCommentaryReconnect();
      });
    }

    async function initialize() {
      try {
        const matches = await listMatches();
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
        await recoverBallHistory();
        if (!active) {
          return;
        }
        setLoading(false);
        connect();
        connectCommentary();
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
      reconciler.stop();
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(stableTimer);
      window.clearTimeout(commentaryReconnectTimer);
      window.clearTimeout(commentaryStableTimer);
      for (const openSocket of [socket, commentarySocket]) {
        if (openSocket && openSocket.readyState < WebSocket.CLOSING) {
          openSocket.close(1000, "Match view closed");
        }
      }
    };
  }, [matchId, reloadKey]);

  return {
    match,
    balls: feed.balls,
    totalBalls: feed.lastSeq,
    score: feed.score,
    commentaryBySeq,
    loading,
    error,
    liveStatus,
    retry
  };
}
