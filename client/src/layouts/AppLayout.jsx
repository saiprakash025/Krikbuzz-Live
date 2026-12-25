import { Activity, LogOut, UserRound } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-pitch-950 text-white">
      <header className="border-b border-white/10 bg-pitch-950/95">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-7">
          <Link aria-label="KRiKBUZZ LIVE matches" className="flex shrink-0 items-center gap-2.5" to="/matches">
            <span className="grid size-9 place-items-center rounded-xl bg-lime-400 text-pitch-950">
              <Activity aria-hidden="true" size={20} strokeWidth={2.5} />
            </span>
            <span className="font-semibold leading-tight tracking-wide">
              <span className="block text-sm">KRiKBUZZ</span>
              <span className="block text-[9px] font-bold tracking-[0.28em] text-lime-400">
                LIVE
              </span>
            </span>
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-2 sm:gap-5">
            <NavLink className={({ isActive }) => `nav-link ${isActive ? "nav-link-active" : ""}`} to="/matches">
              Matches
            </NavLink>
            {user ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="hidden items-center gap-1.5 text-xs text-white/65 sm:flex">
                  <UserRound aria-hidden="true" size={15} />
                  {user.name}
                </span>
                <button
                  aria-label="Sign out"
                  className="button-quiet"
                  onClick={logout}
                  type="button"
                >
                  <LogOut aria-hidden="true" size={16} />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <>
                <NavLink className="nav-link hidden sm:inline-flex" to="/login">
                  Sign in
                </NavLink>
                <Link className="button-primary !px-3 !py-2 text-xs sm:!px-4 sm:text-sm" to="/signup">
                  Create account
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto min-h-[calc(100vh-8rem)] max-w-7xl px-4 py-8 sm:px-7 sm:py-10">
        <Outlet />
      </main>
      <footer className="border-t border-white/10 px-4 py-5 text-center text-xs text-white/40">
        KRiKBUZZ LIVE · Follow every moment
      </footer>
    </div>
  );
}
