import { api } from "./client.js";

export async function getChatHistory(matchId, { before, limit = 50 } = {}) {
  const response = await api.get(
    `/matches/${encodeURIComponent(matchId)}/chat`,
    { params: { before, limit } }
  );
  return response.data;
}

export async function sendChatMessage(matchId, text) {
  const response = await api.post(
    `/matches/${encodeURIComponent(matchId)}/chat`,
    { text },
    { requiresAuth: true }
  );
  return response.data.message;
}

export async function askMatchQuestion(matchId, question) {
  const response = await api.post(
    `/matches/${encodeURIComponent(matchId)}/ask`,
    { question },
    { requiresAuth: true }
  );
  return response.data.answer;
}
