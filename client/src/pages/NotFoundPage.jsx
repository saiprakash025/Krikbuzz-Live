import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <section className="mx-auto max-w-xl py-16 text-center">
      <p className="text-xs font-bold uppercase tracking-[0.22em] text-lime-400">404 · Not found</p>
      <h1 className="mt-3 text-3xl font-semibold text-white">That page isn't on the scoreboard.</h1>
      <p className="mt-3 text-sm leading-6 text-white/55">
        The address may be incorrect, or the page may have moved.
      </p>
      <Link className="button-primary mt-6" to="/matches">Browse matches</Link>
    </section>
  );
}
