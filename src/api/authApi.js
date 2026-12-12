import apiClient, { call, tokenStore } from "./client";

/** Registers, stores the session token, and returns the user. */
export const register = async ({ name, email, password, title }) => {
  const data = await call(apiClient.post("/auth/register", { name, email, password, title }));
  tokenStore.set(data.token);
  return data.user;
};

export const login = async ({ email, password }) => {
  const data = await call(apiClient.post("/auth/login", { email, password }));
  tokenStore.set(data.token);
  return data.user;
};

export const logout = () => tokenStore.clear();
export const hasToken = () => Boolean(tokenStore.get());

export const fetchMe = async () => (await call(apiClient.get("/auth/me"))).user;

export const updateProfile = async (fields) =>
  (await call(apiClient.patch("/auth/me", fields))).user;

/** days: whole number 1..3650, or null to keep data until you delete it. Returns { user, purged }. */
export const setRetention = (days) => call(apiClient.patch("/auth/me/retention", { days }));

export const deleteAccount = async (password) => {
  await call(apiClient.delete("/auth/me", { data: { password } }));
  tokenStore.clear();
};

export const fetchAuditTrail = async (limit = 50) =>
  (await call(apiClient.get("/auth/audit", { params: { limit } }))).events;
