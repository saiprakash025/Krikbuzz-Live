import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { login as loginRequest, signup as signupRequest } from "../api/auth.js";
import {
  clearStoredSession,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY
} from "../api/client.js";

const AuthContext = createContext(null);
const invalidSessionEvent = "krickbuzz:invalid-session";

function clearExpiredSession(token) {
  try {
    const payloadPart = token.split(".")[1];
    if (!payloadPart) {
      return true;
    }
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const normalized = base64.padEnd(base64.length + ((4 - base64.length % 4) % 4), "=");
    const payload = JSON.parse(atob(normalized));
    return Number.isFinite(payload.exp) && payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

function readStoredSession() {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const serializedUser = localStorage.getItem(USER_STORAGE_KEY);
  if (!token || clearExpiredSession(token)) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }

  try {
    const user = JSON.parse(serializedUser);
    if (!user || typeof user.id !== "string" || typeof user.role !== "string") {
      throw new Error("Invalid stored user");
    }
    return { user };
  } catch {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }
}

function saveSession(result) {
  if (
    typeof result?.token !== "string" ||
    !result.token ||
    !result.user ||
    typeof result.user.id !== "string" ||
    typeof result.user.role !== "string"
  ) {
    throw new Error("The authentication response was invalid.");
  }
  localStorage.setItem(TOKEN_STORAGE_KEY, result.token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(result.user));
  return result.user;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readStoredSession()?.user || null);

  useEffect(() => {
    const handleInvalidSession = () => setUser(null);
    window.addEventListener(invalidSessionEvent, handleInvalidSession);
    return () => window.removeEventListener(invalidSessionEvent, handleInvalidSession);
  }, []);

  async function login(credentials) {
    const result = await loginRequest(credentials);
    setUser(saveSession(result));
  }

  async function signup(details) {
    const result = await signupRequest(details);
    setUser(saveSession(result));
  }

  function logout() {
    clearStoredSession();
    setUser(null);
  }

  const value = useMemo(
    () => ({ user, isAuthenticated: Boolean(user), login, signup, logout }),
    [user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
