import { useMemo } from "react";
import { Activity, ArrowLeft, CircleDot, Radio, ShieldCheck } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import BallCommentary from "../components/BallCommentary.jsx";
import {
  AskPanel,
  ChatPanel,
  LeaderboardPreview,
  PredictionPanel
} from "../components/MatchPanels.jsx";
import InningsSummary from "../components/InningsSummary.jsx";
import { ErrorState, LoadingState, PageHeading } from "../components/Shared.jsx";
import useLiveMatch from "../hooks/useLiveMatch.js";

function statusClass(status = "") {
  const normalized = status.toLowerCase();
  if (normalized.includes("live")) {
    return "status-live";
  }
  if (normalized.includes("complete") || normalized.includes("finished")) {
    return "status-complete";
  }
  return "status-upcoming";
}

function LiveState({ status }) {
  const isLive = status === "live";
  return (
    <span aria-live="polite" className={`live-state ${isLive ? "live-state-on" : ""}`}>
      <Radio aria-hidden="true" size={14} />
      {isLive ? "Live updates connected" : status === "reconnecting" ? "Reconnecting to live feed" : status === "offline" ? "Live feed unavailable" : "Connecting to live feed"}
    </span>
  );
}

export default function MatchDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { match, balls, totalBalls, score, commentaryBySeq, loading, error, liveStatus, retry } =
    useLiveMatch(id);
  const latestEvent = balls[balls.length - 1] || null;
  const scoreByInnings = useMemo(
    () => [...score.entries()].sort(([left], [right]) => left - right),
    [score]
  );

  if (loading) {
    return <LoadingState label="Loading match centre..." />;
  }
  if (error) {
    return <ErrorState message={error} onRetry={retry} />;
  }
  if (!match) {
    return <ErrorState message="This match could not be found." />;
  }

  const matchStatus = match.status || "Status unavailable";

  return (
    <>
      <Link className="back-link" to="/matches">
        <ArrowLeft aria-hidden="true" size={15} />
        All matches
      </Link>
      <PageHeading
        action={
          user?.role === "admin" ? (
            <Link className="button-secondary self-start" to={`/matches/${encodeURIComponent(id)}/simulate`}>
              <ShieldCheck aria-hidden="true" size={15} />
              Simulate events
            </Link>
          ) : null
        }
        description="Score and match context are assembled from the available match and ball-event data."
        eyebrow="Match centre"
        title={match.name}
      />

      <section aria-label="Match status and scoreboard" className="score-panel">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className={statusClass(matchStatus)}>
              {matchStatus.toLowerCase().includes("live") ? <CircleDot aria-hidden="true" className="animate-pulse" size={12} /> : null}
              {matchStatus}
            </span>
            <p className="mt-3 text-xs text-white/45">Match ID · {match.id}</p>
          </div>
          <LiveState status={liveStatus} />
        </div>
        <div className="mt-7">
          {scoreByInnings.length > 0 ? (
            <>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white/80">
                <Activity aria-hidden="true" className="text-lime-300" size={16} />
                Score from recorded events
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {scoreByInnings.map(([inningsNumber, score]) => (
                  <div className="innings-score" key={inningsNumber}>
                    <p className="text-xs font-medium uppercase tracking-wider text-white/50">Innings {inningsNumber}</p>
                    <p aria-label={`${score.runs} runs and ${score.wickets} wickets`} className="mt-1 text-3xl font-semibold tabular-nums text-white">
                      {score.runs}<span className="mx-1 text-white/35">/</span>{score.wickets}
                    </p>
                    <p className="mt-1 text-xs text-white/55">
                      {Math.floor(score.legalBalls / 6)}.{score.legalBalls % 6} overs · {score.events} deliveries
                      · run rate {score.legalBalls ? (score.runs * 6 / score.legalBalls).toFixed(2) : "0.00"}
                    </p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm text-white/55">
              No ball events have been recorded for this match yet.
            </p>
          )}
        </div>
        {latestEvent ? (
          <p className="mt-5 border-t border-white/10 pt-4 text-sm text-white/65">
            Latest event: innings <strong className="text-white">{latestEvent.data.innings}</strong>,
            {" "}recorded over <strong className="text-white">{latestEvent.data.over}</strong>,
            {" "}event ball <strong className="text-white">{latestEvent.data.ball}</strong>
            {" "}· sequence <span className="font-mono text-lime-300">{latestEvent.seq}</span>
          </p>
        ) : null}
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
        <section aria-labelledby="event-history-title" className="content-panel">
          <div className="panel-heading">
            <div>
              <p className="panel-eyebrow">Chronological feed</p>
              <h2 id="event-history-title">Ball-by-ball events</h2>
            </div>
            <span className="text-xs tabular-nums text-white/45">
              {totalBalls > balls.length ? `latest ${balls.length} of ${totalBalls}` : `${totalBalls} total`}
            </span>
          </div>
          {balls.length === 0 ? (
            <p className="text-sm text-white/55">Event history will appear here when the first ball is recorded.</p>
          ) : (
            <ol aria-live="polite" className="event-list">
              {[...balls].reverse().map((event) => (
                <li className="event-row" key={event.seq}>
                  <span className="event-sequence">{event.seq}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">
                      Innings {event.data.innings} · over {event.data.over} · ball {event.data.ball}
                    </p>
                    <p className="mt-1 text-xs text-white/50">
                      {event.data.runs} team runs
                      {event.data.extraType && event.data.extraType !== "none"
                        ? ` · ${event.data.extraType} (${event.data.extraRuns} extra)`
                        : ""}
                      {event.data.wicket ? " · wicket recorded" : ""}
                    </p>
                    <BallCommentary
                      commentary={commentaryBySeq.get(event.seq)}
                      createdAt={event.createdAt}
                    />
                  </div>
                  <time className="hidden text-[10px] text-white/35 sm:block" dateTime={event.createdAt}>
                    {new Date(event.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>
        <div className="space-y-5">
          <PredictionPanel matchId={id} latestEvent={latestEvent} />
          <LeaderboardPreview matchId={id} />
          <InningsSummary matchId={id} innings={latestEvent?.data.innings} />
        </div>
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <ChatPanel matchId={id} />
        <AskPanel matchId={id} />
      </div>
    </>
  );
}
