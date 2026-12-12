// src/api/client.js
// One axios instance for the whole app: base URL, JWT attachment, expired-session handling.
import axios from "axios";

// "/api" works with the Vite dev proxy (vite.config.js). Set VITE_API_BASE_URL for production builds.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

const TOKEN_KEY = "lumina.token";

// Browser storage can throw (private mode, disabled storage). The app then just forgets the session on reload.
export const tokenStore = {
  get() {
    try { return window.localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token) {
    try { window.localStorage.setItem(TOKEN_KEY, token); } catch { /* session lasts until reload */ }
  },
  clear() {
    try { window.localStorage.removeItem(TOKEN_KEY); } catch { /* nothing to clear */ }
  },
};

export const UNAUTHORIZED_EVENT = "lumina:unauthorized";

const apiClient = axios.create({ baseURL: API_BASE_URL });

apiClient.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    const url = err.config?.url || "";
    const isCredentialCall = url.startsWith("/auth/login") || url.startsWith("/auth/register");
    // A 401 on a normal call means the stored token expired or the account was deleted.
    if (err.response?.status === 401 && tokenStore.get() && !isCredentialCall && !url.startsWith("/auth/me") ) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(err);
  }
);

/** Turns any axios failure into an Error whose .message is safe to show the user. */
export const toUserError = (err, fallback = "Something went wrong. Please try again.") => {
  if (err?.response) {
    return new Error(err.response.data?.error || `Request failed with status ${err.response.status}`, { cause: err });
  }
  if (err?.request) {
    return new Error("Could not reach the server. Please check your connection and try again.", { cause: err });
  }
  return new Error(err?.message || fallback, { cause: err });
};

/** Runs a request and returns response.data, throwing a user-readable Error on failure. */
export const call = async (promise) => {
  try {
    return (await promise).data;
  } catch (err) {
    throw toUserError(err);
  }
};

export default apiClient;
