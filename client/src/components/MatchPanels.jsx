import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Send, Sparkles, Trophy } from "lucide-react";
import {
  askMatchQuestion,
  getChatHistory,
  sendChatMessage
} from "../api/chat.js";
import { getApiErrorMessage, getWebSocketUrl } from "../api/client.js";
import { getLeaderboard, submitPrediction } from "../api/matches.js";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  AuthPrompt,
  EmptyState,
  ErrorState,
  Field,
  FormError,
  LoadingState
} from "./Shared.jsx";
import { Link } from "react-router-dom";

const predictionBuckets = ["0-5", "6-10", "11+"];

export function PredictionPanel({ matchId, latestEvent }) {
  const { isAuthenticated } = useAuth();
  const [innings, setInnings] = useState("1");
  const [over, setOver] = useState("1");
  const [bucket, setBucket] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const liveInnings = latestEvent?.data.innings;
  const liveOver = latestEvent?.data.over;

  // Point the form at the next over; after over 20 comes the next innings.
  useEffect(() => {
    if (!liveOver) {
      return;
    }
    setInnings(String(liveOver >= 20 ? liveInnings + 1 : liveInnings));
    setOver(String(liveOver >= 20 ? 1 : liveOver + 1));
  }, [liveInnings, liveOver]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!Number.isSafeInteger(Number(innings)) || Number(innings) < 1) {
      setError("Choose a valid innings number.");
      return;
    }
    if (!Number.isSafeInteger(Number(over)) || Number(over) < 1) {
      setError("Choose a valid over number.");
      return;
    }
    if (!predictionBuckets.includes(bucket)) {
      setError("Choose one of the available run buckets.");
      return;
    }

    setSubmitting(true);
    try {
      await submitPrediction(matchId, {
        innings: Number(innings),
        over: Number(over),
        bucket
      });
      setSuccess(`Prediction submitted for innings ${innings}, over ${over}.`);
    } catch (requestError) {
      const code = requestError.response?.data?.error?.code;
      if (code === "PREDICTION_CLOSED") {
        setError("That over has already started. Predict the next over.");
      } else if (code === "PREDICTION_NOT_OPEN") {
        setError(`${requestError.response.data.error.message}.`);
      } else if (code === "PREDICTION_EXISTS") {
        setError("You already submitted a prediction for this innings and over.");
      } else {
        setError(getApiErrorMessage(requestError, "Your prediction could not be submitted."));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="prediction-title" className="content-panel">
      <div className="panel-heading">
        <div>
          <p className="panel-eyebrow">Make your call</p>
          <h2 id="prediction-title">Over prediction</h2>
        </div>
        <span className="panel-icon"><Trophy aria-hidden="true" size={18} /></span>
      </div>
      {latestEvent ? (
        <p className="context-note">
          Latest recorded event: innings {latestEvent.data.innings}, over {latestEvent.data.over},
          {" "}ball {latestEvent.data.ball}, {latestEvent.data.runs} runs
          {latestEvent.data.wicket ? ", wicket recorded" : ""}.
          {" "}Only the next over is open for predictions.
        </p>
      ) : (
        <p className="context-note">No ball events are recorded yet. Predictions are open for innings 1, over 1.</p>
      )}
      {!isAuthenticated ? (
        <AuthPrompt>Sign in to submit a prediction.</AuthPrompt>
      ) : (
        <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-3">
            <Field
              id="prediction-innings"
              label="Target innings"
              min="1"
              name="innings"
              onChange={(event) => setInnings(event.target.value)}
              placeholder="Select innings"
              required
              type="number"
              value={innings}
            />
            <Field
              id="prediction-over"
              label="Target over"
              min="1"
              name="over"
              onChange={(event) => setOver(event.target.value)}
              placeholder="Select over"
              required
              type="number"
              value={over}
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-white/80">Runs in the over</legend>
            <div className="grid grid-cols-3 gap-2">
              {predictionBuckets.map((value) => (
                <label
                  className={`bucket-choice ${bucket === value ? "bucket-choice-selected" : ""}`}
                  key={value}
                >
                  <input
                    className="sr-only"
                    checked={bucket === value}
                    name="bucket"
                    onChange={() => setBucket(value)}
                    type="radio"
                    value={value}
                  />
                  {value}
                </label>
              ))}
            </div>
          </fieldset>
          <FormError>{error}</FormError>
          {success ? <p aria-live="polite" className="success-message" role="status">{success}</p> : null}
          <button className="button-primary" disabled={submitting} type="submit">
            {submitting ? "Submitting..." : "Submit prediction"}
          </button>
        </form>
      )}
    </section>
  );
}

function mergeMessages(current, incoming) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    byId.set(message.id, message);
  }
  return [...byId.values()].sort(
    (left, right) =>
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime() ||
      left.id.localeCompare(right.id)
  );
}

export function ChatPanel({ matchId }) {
  const { isAuthenticated } = useAuth();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [nextCursor, setNextCursor] = useState(null);
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState("connecting");

  const refreshLatest = useCallback(async (isCurrent = () => true) => {
    try {
      const history = await getChatHistory(matchId);
      if (isCurrent()) {
        setMessages((current) => mergeMessages(current, history.messages));
        setNextCursor(history.nextCursor);
        setError("");
      }
    } catch (requestError) {
      if (isCurrent()) {
        setError(getApiErrorMessage(requestError, "Chat history could not be loaded."));
      }
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }, [matchId]);

  useEffect(() => {
    let active = true;
    const isActive = () => active;
    let socket;
    let reconnectTimer;
    let attempt = 0;
    setMessages([]);
    setLoading(true);
    setError("");
    setNextCursor(null);
    setLiveStatus("connecting");

    function scheduleReconnect() {
      if (!active || reconnectTimer) {
        return;
      }
      setLiveStatus("reconnecting");
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connect();
      }, Math.min(30000, 1000 * 2 ** Math.min(attempt++, 5)));
    }

    function connect() {
      if (!active) {
        return;
      }
      try {
        socket = new WebSocket(
          getWebSocketUrl(`/ws/chat?matchId=${encodeURIComponent(matchId)}`)
        );
      } catch {
        setLiveStatus("reconnecting");
        scheduleReconnect();
        return;
      }
      socket.addEventListener("open", () => {
        if (active) {
          attempt = 0;
          setLiveStatus("live");
          void refreshLatest(isActive);
        }
      });
      socket.addEventListener("message", (event) => {
        try {
          const frame = JSON.parse(event.data);
          if (frame.type === "chat" && frame.message?.id && active) {
            setMessages((current) => mergeMessages(current, [frame.message]));
          }
        } catch {
          setError("A live chat update could not be read.");
        }
      });
      socket.addEventListener("error", () => socket.close());
      socket.addEventListener("close", () => scheduleReconnect());
    }

    connect();
    void refreshLatest(isActive);
    return () => {
      active = false;
      window.clearTimeout(reconnectTimer);
      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close(1000, "Chat view closed");
      }
    };
  }, [matchId, refreshLatest]);

  async function loadEarlier() {
    if (!nextCursor || loadingOlder) {
      return;
    }
    setLoadingOlder(true);
    setError("");
    try {
      const history = await getChatHistory(matchId, { before: nextCursor });
      setMessages((current) => mergeMessages(current, history.messages));
      setNextCursor(history.nextCursor);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Earlier messages could not be loaded."));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    setSendError("");
    if (!trimmed || trimmed.length > 500) {
      setSendError("Messages must contain 1–500 characters.");
      return;
    }
    setSending(true);
    try {
      const message = await sendChatMessage(matchId, trimmed);
      setMessages((current) => mergeMessages(current, [message]));
      setText("");
    } catch (requestError) {
      setSendError(getApiErrorMessage(requestError, "Your message could not be sent."));
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-labelledby="chat-title" className="content-panel">
      <div className="panel-heading">
        <div>
          <p className="panel-eyebrow">The fan stand</p>
          <h2 id="chat-title">Match chat</h2>
        </div>
        <div className="flex items-center gap-2">
          <span aria-live="polite" className={`live-state ${liveStatus === "live" ? "live-state-on" : ""}`}>
            <MessageCircle aria-hidden="true" size={13} />
            {liveStatus === "live" ? "Live" : liveStatus === "reconnecting" ? "Reconnecting" : "Connecting"}
          </span>
          <span className="panel-icon"><MessageCircle aria-hidden="true" size={18} /></span>
        </div>
      </div>
      {nextCursor ? (
        <button className="button-quiet mb-3" disabled={loadingOlder} onClick={loadEarlier} type="button">
          {loadingOlder ? "Loading..." : "Load earlier messages"}
        </button>
      ) : null}
      {loading ? <LoadingState label="Loading chat..." /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={() => refreshLatest()} /> : null}
      {!loading && !error && messages.length === 0 ? (
        <EmptyState title="Start the conversation">There are no messages in this match chat yet.</EmptyState>
      ) : null}
      {messages.length > 0 ? (
        <ol aria-live="polite" className="chat-list">
          {messages.map((message) => (
            <li className="chat-message" key={message.id}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-white">{message.user.name}</span>
                <time className="shrink-0 text-[10px] text-white/40" dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                </time>
              </div>
              <p className="mt-1 break-words text-sm leading-6 text-white/75">{message.text}</p>
            </li>
          ))}
        </ol>
      ) : null}
      {isAuthenticated ? (
        <form className="mt-4" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="chat-message">Write a message</label>
          <div className="flex gap-2">
            <input
              className="field-input min-w-0 flex-1"
              id="chat-message"
              maxLength={500}
              onChange={(event) => setText(event.target.value)}
              placeholder="Say something about the match..."
              value={text}
            />
            <button aria-label="Send message" className="button-primary !px-3" disabled={sending || !text.trim()} type="submit">
              <Send aria-hidden="true" size={16} />
            </button>
          </div>
          <div className="mt-2 flex items-start justify-between gap-3">
            <FormError>{sendError}</FormError>
            <span className="ml-auto shrink-0 text-[10px] text-white/40">{text.length}/500</span>
          </div>
        </form>
      ) : (
        <div className="mt-4"><AuthPrompt>Sign in to send a chat message.</AuthPrompt></div>
      )}
      <p className="mt-3 text-[11px] leading-5 text-white/40">Messages are moderated before they are published.</p>
    </section>
  );
}

export function AskPanel({ matchId }) {
  const { isAuthenticated } = useAuth();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const [listening, setListening] = useState(false);

  function listen() {
    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.onresult = (event) => setQuestion(event.results[0][0].transcript);
    recognition.onerror = () => setError("Voice input failed. Check microphone access or type instead.");
    recognition.onend = () => setListening(false);
    setError("");
    setListening(true);
    recognition.start();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = question.trim();
    setError("");
    setAnswer("");
    if (!trimmed || trimmed.length > 1000) {
      setError("Questions must contain 1–1,000 characters.");
      return;
    }
    setAsking(true);
    try {
      setAnswer(await askMatchQuestion(matchId, trimmed));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "The question could not be answered."));
    } finally {
      setAsking(false);
    }
  }

  return (
    <section aria-labelledby="ask-title" className="content-panel">
      <div className="panel-heading">
        <div>
          <p className="panel-eyebrow">Match context</p>
          <h2 id="ask-title">Ask about the match</h2>
        </div>
        <span className="panel-icon"><Sparkles aria-hidden="true" size={18} /></span>
      </div>
      {!isAuthenticated ? (
        <AuthPrompt>Sign in to ask a match question.</AuthPrompt>
      ) : (
        <form className="space-y-3" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="match-question">Your question</label>
          <textarea
            className="field-input min-h-24 resize-y"
            id="match-question"
            maxLength={1000}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask something about this match..."
            required
            value={question}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-white/40">{question.length}/1000</span>
            {Recognition ? (
              <button className="button-primary ml-auto" disabled={listening || asking} onClick={listen} type="button">
                {listening ? "Listening..." : "Speak"}
              </button>
            ) : null}
            <button className="button-primary" disabled={asking} type="submit">
              {asking ? "Thinking..." : "Ask question"}
            </button>
          </div>
          <FormError>{error}</FormError>
          {answer ? (
            <div aria-live="polite" className="answer-card" role="status">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-lime-300">Answer</p>
              <p className="whitespace-pre-wrap text-sm leading-6 text-white/80">{answer}</p>
            </div>
          ) : null}
        </form>
      )}
      <p className="mt-3 text-[11px] leading-5 text-white/40">
        Answers use the available match data; official overs and run rate are not inferred.
      </p>
    </section>
  );
}

export function LeaderboardPreview({ matchId }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = () => getLeaderboard(matchId)
      .then((result) => {
        if (active) {
          setRows(result);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(requestError, "Leaderboard could not be loaded."));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [matchId]);

  return (
    <section aria-labelledby="leaderboard-preview-title" className="content-panel">
      <div className="panel-heading">
        <div>
          <p className="panel-eyebrow">Prediction standings</p>
          <h2 id="leaderboard-preview-title">Leaderboard</h2>
        </div>
        <span className="panel-icon"><Trophy aria-hidden="true" size={18} /></span>
      </div>
      {loading ? <LoadingState label="Loading leaderboard..." /> : null}
      {!loading && error ? <ErrorState message={error} /> : null}
      {!loading && !error && rows.length === 0 ? (
        <EmptyState title="No finalized predictions yet">
          Rankings appear after predictions have been finalized by later match events.
        </EmptyState>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <>
          <ol className="divide-y divide-white/10">
            {rows.slice(0, 3).map((row) => (
              <li className="flex items-center gap-3 py-3" key={row.user.id}>
                <span className="rank-chip">{row.rank}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">{row.user.name}</span>
                <span className="text-sm font-bold tabular-nums text-lime-300">{row.points} pts</span>
              </li>
            ))}
          </ol>
          <Link className="mt-3 inline-block text-sm font-semibold text-lime-300 underline-offset-4 hover:underline" to={`/matches/${encodeURIComponent(matchId)}/leaderboard`}>
            View full leaderboard
          </Link>
        </>
      ) : null}
    </section>
  );
}
