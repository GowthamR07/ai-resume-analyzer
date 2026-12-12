import { COLORS } from "../theme";

export const scoreColor = (pct) => (pct >= 85 ? COLORS.teal : pct >= 70 ? COLORS.amber : COLORS.red);

export const fmtDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const formatSize = (bytes) => {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const selectStyle = {
  background: "rgba(255,255,255,0.04)", border: `1px solid ${COLORS.border}`, borderRadius: 10,
  padding: "9px 12px", color: COLORS.textPrimary, fontSize: 13, outline: "none", fontFamily: "'DM Sans', sans-serif",
};

export const smallBtn = { padding: "6px 12px", fontSize: 12 };
