import { api } from "./client.js";

export async function listMatches() {
  const response = await api.get("/matches");
  return response.data.matches;
}

// Resolves to one page: { balls, hasMore, nextSince }.
export async function getBallHistory(matchId, since = 0, { timeout, limit } = {}) {
  const response = await api.get(`/matches/${encodeURIComponent(matchId)}/balls`, {
    params: { since, limit },
    timeout
  });
  return response.data;
}

export async function getLeaderboard(matchId) {
  const response = await api.get(
    `/matches/${encodeURIComponent(matchId)}/leaderboard`
  );
  return response.data.leaderboard;
}

export async function submitPrediction(matchId, prediction) {
  const response = await api.post(
    `/matches/${encodeURIComponent(matchId)}/predictions`,
    prediction,
    { requiresAuth: true }
  );
  return response.data.prediction;
}

export async function simulateMatch(matchId, events) {
  const response = await api.post(
    `/matches/${encodeURIComponent(matchId)}/simulate`,
    { events },
    { requiresAuth: true }
  );
  return response.data.simulation;
}

export async function getInningsSummary(matchId) {
  const response = await api.get(
    `/matches/${encodeURIComponent(matchId)}/innings-summary`
  );
  return response.data.summary;
}
