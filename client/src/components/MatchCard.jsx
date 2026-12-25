import { ArrowUpRight, CalendarDays, CircleDot } from "lucide-react";
import { Link } from "react-router-dom";

function statusPresentation(status = "") {
  const normalized = status.toLowerCase();
  if (normalized.includes("live")) {
    return { label: status, style: "status-live", live: true };
  }
  if (normalized.includes("complete") || normalized.includes("finished")) {
    return { label: status, style: "status-complete", live: false };
  }
  return { label: status || "Status unavailable", style: "status-upcoming", live: false };
}

export default function MatchCard({ match }) {
  const status = statusPresentation(match.status);
  return (
    <article className="match-card group">
      <div className="flex items-start justify-between gap-3">
        <span className={status.style}>
          {status.live ? <CircleDot aria-hidden="true" className="animate-pulse" size={12} /> : null}
          {status.label}
        </span>
        <span aria-label="Match ID" className="font-mono text-[10px] text-white/35">
          {match.id.slice(-6).toUpperCase()}
        </span>
      </div>
      <h2 className="mt-5 text-lg font-semibold leading-snug text-white sm:text-xl">{match.name}</h2>
      <p className="mt-3 flex items-center gap-2 text-xs text-white/45">
        <CalendarDays aria-hidden="true" size={14} />
        Updated {match.updatedAt ? new Date(match.updatedAt).toLocaleString() : "not available"}
      </p>
      <div className="mt-6 border-t border-white/10 pt-4">
        <Link
          aria-label={`Open ${match.name}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-lime-300 transition group-hover:gap-3"
          to={`/matches/${encodeURIComponent(match.id)}`}
        >
          Open match centre
          <ArrowUpRight aria-hidden="true" size={16} />
        </Link>
      </div>
    </article>
  );
}
