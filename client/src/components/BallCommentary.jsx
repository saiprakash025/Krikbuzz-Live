import { useEffect, useState } from "react";

const pendingMs = 30000;

function remainingMs(createdAt) {
  const remaining = pendingMs - (Date.now() - Date.parse(createdAt));
  return Math.min(pendingMs, Math.max(0, remaining || 0));
}

export default function BallCommentary({ commentary, createdAt }) {
  const [expired, setExpired] = useState(() => remainingMs(createdAt) === 0);

  useEffect(() => {
    if (commentary || expired) {
      return undefined;
    }
    const timer = window.setTimeout(() => setExpired(true), remainingMs(createdAt));
    return () => window.clearTimeout(timer);
  }, [commentary, expired, createdAt]);

  if (!commentary) {
    return (
      <p className="mt-2 text-xs italic text-white/35">
        {expired ? "No commentary available yet." : "Commentary on the way…"}
      </p>
    );
  }

  return (
    <p className="mt-2 break-words text-sm leading-snug text-white/75">
      <span className="mr-2 text-[10px] font-semibold uppercase tracking-wider text-lime-300">
        {commentary.source === "ai" ? "AI" : "Auto"}
      </span>
      {commentary.text}
    </p>
  );
}
