import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import AppLayout from "./layouts/AppLayout.jsx";
import AdminSimulationPage from "./pages/AdminSimulationPage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import LeaderboardPage from "./pages/LeaderboardPage.jsx";
import MatchDetailPage from "./pages/MatchDetailPage.jsx";
import MatchListPage from "./pages/MatchListPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";

function ProtectedRoute({ admin = false, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate replace state={{ from: location }} to="/login" />;
  }
  if (admin && user.role !== "admin") {
    return <Navigate replace to="/matches" />;
  }
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route element={<MatchListPage />} path="/" />
        <Route element={<MatchListPage />} path="/matches" />
        <Route element={<AuthPage mode="login" />} path="/login" />
        <Route element={<AuthPage mode="signup" />} path="/signup" />
        <Route element={<MatchDetailPage />} path="/matches/:id" />
        <Route element={<LeaderboardPage />} path="/matches/:id/leaderboard" />
        <Route
          element={
            <ProtectedRoute admin>
              <AdminSimulationPage />
            </ProtectedRoute>
          }
          path="/matches/:id/simulate"
        />
        <Route element={<NotFoundPage />} path="*" />
      </Route>
    </Routes>
  );
}
