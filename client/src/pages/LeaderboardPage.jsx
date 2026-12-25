import { useEffect, useState } from "react";
import { ArrowLeft, Trophy } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { getLeaderboard } from "../api/matches.js";
import { getApiErrorMessage } from "../api/client.js";
import { EmptyState, ErrorState, LoadingState, PageHeading } from "../components/Shared.jsx";

export default function LeaderboardPage() {
  const { id } = useParams();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getLeaderboard(id)
      .then((result) => {
        if (active) {
          setRows(result);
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
    return () => {
      active = false;
    };
  }, [id, reloadKey]);

  return (
    <>
      <Link className="back-link" to={`/matches/${encodeURIComponent(id)}`}>
        <ArrowLeft aria-hidden="true" size={15} />
        Back to match
      </Link>
      <PageHeading
        description="Standings are provided by the match leaderboard API; points are not recalculated in the browser."
        eyebrow="Prediction standings"
        title="Leaderboard"
      />
      {loading ? <LoadingState label="Loading leaderboard..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <EmptyState title="No finalized predictions yet">
          A ranking will appear after predictions have been finalized by subsequent match events.
        </EmptyState>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
          <div className="hidden grid-cols-[0.4fr_1.6fr_0.7fr_0.9fr_1fr] gap-4 bg-white/[0.04] px-5 py-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45 sm:grid">
            <span>Rank</span><span>Fan</span><span>Points</span><span>Correct</span><span>Finalized</span>
          </div>
          <ol>
            {rows.map((row) => (
              <li className="leaderboard-row" key={row.user.id}>
                <span className="rank-chip"><Trophy aria-hidden="true" size={13} />{row.rank}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-white">{row.user.name}</span>
                <span className="leaderboard-stat sm:text-white">{row.points}<small> pts</small></span>
                <span className="leaderboard-stat"><small className="sm:hidden">Correct </small>{row.correctPredictions}</span>
                <span className="leaderboard-stat"><small className="sm:hidden">Finalized </small>{row.totalPredictions}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}
