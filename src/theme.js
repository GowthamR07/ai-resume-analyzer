// Design tokens and small pure helpers shared by every screen.

export const COLORS = {
  bg: "#080C18",
  bgCard: "#0F1628",
  bgCardHover: "#141C35",
  bgSidebar: "#080D1C",
  accent: "#6C5FE6",
  accentLight: "#8B7FF0",
  accentDim: "rgba(108,95,230,0.15)",
  teal: "#0ECFA4",
  tealDim: "rgba(14,207,164,0.12)",
  amber: "#F5A623",
  amberDim: "rgba(245,166,35,0.12)",
  red: "#F04F5B",
  redDim: "rgba(240,79,91,0.12)",
  border: "rgba(255,255,255,0.07)",
  borderHover: "rgba(108,95,230,0.35)",
  textPrimary: "#F0F2FF",
  textSecondary: "#8B91B5",
  textMuted: "#4F567A",
};

export const css = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=DM+Sans:wght@300;400;500;600&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: ${COLORS.bg}; font-family: 'DM Sans', sans-serif; color: ${COLORS.textPrimary}; }
  /* index.css (Vite template) centers #root text in a 1126px box; this app lays itself out. */
  #root { text-align: left; width: 100%; max-width: none; border-inline: none; display: block; }
  ::-webkit-scrollbar { width: 4px; } 
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: rgba(108,95,230,0.3); border-radius: 2px; }
  input, textarea, select { font-family: 'DM Sans', sans-serif; }
  @keyframes luminaIndeterminate { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
`;

export const relativeTime = (isoString) => {
  const then = new Date(isoString).getTime();
  if (Number.isNaN(then)) return "";
  const diffMs = Date.now() - then;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};
