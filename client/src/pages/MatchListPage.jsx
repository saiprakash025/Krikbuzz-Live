import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { listMatches } from "../api/matches.js";
import { getApiErrorMessage } from "../api/client.js";
import MatchCard from "../components/MatchCard.jsx";
import { EmptyState, ErrorState, LoadingState, PageHeading } from "../components/Shared.jsx";

export default function MatchListPage() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setMatches(await listMatches());
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Matches could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches, reloadKey]);

  return (
    <>
      <section className="hero-panel mb-9">
        <div className="max-w-2xl">
          <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-lime-300">
            <Activity aria-hidden="true" size={15} />
            The game. The moment. The fans.
          </p>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
            Every ball brings the game closer.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-white/65 sm:text-base">
            Follow match events, make your predictions, and join the conversation as it unfolds.
          </p>
        </div>
        <div aria-hidden="true" className="hero-mark">
          <Activity size={68} strokeWidth={1.2} />
        </div>
      </section>

      <PageHeading
        action={
          <button
            className="button-secondary self-start"
            disabled={loading}
            onClick={() => setReloadKey((value) => value + 1)}
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "animate-spin" : ""} size={15} />
            Refresh
          </button>
        }
        description="Browse match status and open a match centre for the scoreboard and live event feed."
        eyebrow="Match centre"
        title="Matches"
      />

      {loading ? <LoadingState label="Loading matches..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : null}
      {!loading && !error && matches.length === 0 ? (
        <EmptyState title="No matches yet">
          Matches will appear here when they are available from the match service.
        </EmptyState>
      ) : null}
      {!loading && !error && matches.length > 0 ? (
        <section aria-label="Available matches" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {matches.map((match) => <MatchCard key={match.id} match={match} />)}
        </section>
      ) : null}
    </>
  );
}
