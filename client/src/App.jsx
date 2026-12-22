import { Activity, ArrowUpRight } from "lucide-react";
import { Link, Route, Routes } from "react-router-dom";

function FoundationPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-pitch-950 text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 sm:px-8">
        <header className="flex items-center justify-between border-b border-white/10 py-6">
          <Link
            aria-label="KRiKBUZZ LIVE home"
            className="flex items-center gap-3 font-semibold tracking-wide"
            to="/"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-lime-400 text-pitch-950">
              <Activity aria-hidden="true" size={21} strokeWidth={2.5} />
            </span>
            <span>
              <span className="block text-sm">KRiKBUZZ</span>
              <span className="block text-[10px] tracking-[0.28em] text-lime-400">
                LIVE
              </span>
            </span>
          </Link>
          <span className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/65">
            Project foundation
          </span>
        </header>

        <section className="flex flex-1 flex-col justify-center py-16">
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.24em] text-lime-400">
            The game. The moment. The fans.
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
            Every ball brings the game closer.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-white/65 sm:text-lg">
            A home for live cricket and its community. The application
            foundation is ready; match features will be built in their planned
            phases.
          </p>
          <div className="mt-9 inline-flex w-fit items-center gap-2 rounded-xl bg-lime-400 px-5 py-3 font-semibold text-pitch-950">
            Phase 1 setup
            <ArrowUpRight aria-hidden="true" size={18} />
          </div>
        </section>

        <footer className="border-t border-white/10 py-5 text-xs text-white/45">
          KRiKBUZZ LIVE · Built for cricket fans
        </footer>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<FoundationPage />} path="/" />
      <Route element={<FoundationPage />} path="*" />
    </Routes>
  );
}
