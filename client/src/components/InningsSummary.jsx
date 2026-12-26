import { useEffect, useState } from "react";
import { getInningsSummary } from "../api/matches.js";

export default function InningsSummary({ matchId, innings }) {
  const [summary, setSummary] = useState(null);

  // Refetches when a new innings starts, and polls to catch the end of the last one.
  useEffect(() => {
    let active = true;
    setSummary(null);
    const load = () =>
      getInningsSummary(matchId)
        .then((result) => active && setSummary(result))
        .catch(() => {});
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [matchId, innings]);

  if (!summary) {
    return null;
  }

  return (
    <section aria-labelledby="summary-title" className="content-panel">
      <p className="panel-eyebrow">{summary.source === "ai" ? "AI summary" : "Summary"}</p>
      <h2 id="summary-title">Innings {summary.innings}: {summary.runs}/{summary.wickets}</h2>
      <p className="mt-3 text-sm leading-6 text-white/80">{summary.text}</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-white/70">
        {summary.highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
    </section>
  );
}
