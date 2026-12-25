import axios from "axios";

export const TOKEN_STORAGE_KEY = "krickbuzz.auth.token";
export const USER_STORAGE_KEY = "krickbuzz.auth.user";
const invalidSessionEvent = "krickbuzz:invalid-session";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  headers: {
    Accept: "application/json"
  }
});

export function clearStoredSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  window.dispatchEvent(new Event(invalidSessionEvent));
}

api.interceptors.request.use((config) => {
  if (config.requiresAuth) {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && error.config?.requiresAuth) {
      clearStoredSession();
    }
    return Promise.reject(error);
  }
);

export function getWebSocketUrl(path) {
  const apiUrl = new URL(
    import.meta.env.VITE_API_BASE_URL || "/api",
    window.location.origin
  );
  apiUrl.pathname = apiUrl.pathname.replace(/\/api\/?$/, "");
  const target = new URL(path, apiUrl.origin);
  apiUrl.pathname = `${apiUrl.pathname.replace(/\/$/, "")}${target.pathname}`;
  apiUrl.search = target.search;
  apiUrl.hash = "";
  apiUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
  return apiUrl.toString();
}

export function getApiErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  return error.response?.data?.error?.message || error.message || fallback;
}

export function getApiValidationDetails(error) {
  return error.response?.data?.error?.details || [];
}
