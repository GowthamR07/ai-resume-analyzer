import { useState, useEffect, useRef } from "react";
import { analyzeResume } from "./api/resumeApi";

// ─── Data Normalization Helpers (backend response -> UI shape) ────────────────
const pick = (obj, keys, fallback) => {
  if (!obj || typeof obj !== "object") return fallback;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
  }
  return fallback;
};

const arrify = (val) => {
  if (Array.isArray(val)) return val;
  if (typeof val === "string" && val.trim()) return [val];
  return [];
};

const humanize = (key) =>
  String(key)
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();

const relativeTime = (isoString) => {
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

const PROFILE_FIELDS = ["name", "title", "email", "location"];
const profileCompleteness = (profile) => {
  if (!profile) return 0;
  const filled = PROFILE_FIELDS.filter((f) => (profile[f] || "").toString().trim().length > 0).length;
  return Math.round((filled / PROFILE_FIELDS.length) * 100);
};

// Normalizes the raw backend payload ({ success, ats, ai, aiError }) into a
// flat shape the ResumeAnalysis screen can render, tolerant of minor key
// naming differences from the ATS engine / Gemini JSON output.
const normalizeAnalysis = (resumeData) => {
  const ats = resumeData?.ats || {};
  const ai = resumeData?.ai || null;
  const aiError = resumeData?.aiError || null;

  const atsScore = Number(pick(ats, ["totalScore", "total_score", "score", "overallScore", "total"], 0));
  const atsMax = Number(pick(ats, ["maxScore", "max_score", "outOf", "total_possible"], 100));

  const rawCategories =
    ats.categories || ats.breakdown || ats.sections || ats.scores || ats.categoryScores || null;

  const feedbackFrom = (c) => {
    // Backend's ATS engine returns a `details` string array per category
    // (e.g. ["Email address found", "Missing phone number"]).
    const direct = pick(c, ["feedback", "note", "message", "comment"], null);
    if (direct) return direct;
    if (Array.isArray(c?.details)) return c.details.join(" • ");
    return "";
  };

  let categories = [];
  if (Array.isArray(rawCategories)) {
    categories = rawCategories.map((c) => ({
      name: pick(c, ["name", "category", "label", "title"], "Category"),
      score: Number(pick(c, ["score", "value", "points"], 0)),
      max: Number(pick(c, ["maxScore", "max", "outOf", "total"], 20)),
      feedback: feedbackFrom(c),
    }));
  } else if (rawCategories && typeof rawCategories === "object") {
    categories = Object.entries(rawCategories).map(([key, c]) => {
      if (c && typeof c === "object") {
        return {
          name: pick(c, ["name", "label"], humanize(key)),
          score: Number(pick(c, ["score", "value", "points"], 0)),
          max: Number(pick(c, ["maxScore", "max", "outOf", "total"], 20)),
          feedback: feedbackFrom(c),
        };
      }
      return { name: humanize(key), score: Number(c) || 0, max: 20, feedback: "" };
    });
  }

  // The rule-based ATS engine (not Gemini) is the source of truth for
  // matched/missing skills — it returns these at the top level of `ats`.
  // Fall back to an AI-provided list if the backend ever moves these under `ai`.
  const matchedSkills = arrify(
    pick(ats, ["matchedSkills", "matched_skills"], null) ??
      pick(ai, ["matchedSkills", "matched_skills", "skillsMatched", "presentSkills"], [])
  );
  const missingSkills = arrify(
    pick(ats, ["missingSkills", "missing_skills"], null) ??
      pick(ai, ["missingSkills", "missing_skills", "skillsMissing", "gapSkills"], [])
  );

  const strengths = arrify(pick(ai, ["strengths", "pros", "positives"], []));
  const weaknesses = arrify(pick(ai, ["weaknesses", "cons", "areasForImprovement", "improvementAreas"], []));
  const jobRoles = arrify(pick(ai, ["recommendedRoles", "recommendedJobRoles", "jobRoles", "roles"], []));
  const summary = pick(ai, ["overallImpression", "summary", "aiSummary", "overallSummary", "review"], "");

  const rawSuggestions = pick(
    ai,
    ["suggestions", "improvementSuggestions", "recommendations", "improvements"],
    []
  );
  const suggestions = (Array.isArray(rawSuggestions) ? rawSuggestions : []).map((s) => {
    if (typeof s === "string") return { text: s, priority: "Medium" };
    return {
      text: pick(s, ["text", "suggestion", "description", "message"], ""),
      priority: pick(s, ["priority", "level"], "Medium"),
    };
  });

  return { atsScore, atsMax, categories, ai, aiError, strengths, weaknesses, matchedSkills, missingSkills, jobRoles, summary, suggestions };
};

// ─── Design Tokens ────────────────────────────────────────────────────────────
const COLORS = {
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

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=DM+Sans:wght@300;400;500;600&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: ${COLORS.bg}; font-family: 'DM Sans', sans-serif; color: ${COLORS.textPrimary}; }
  ::-webkit-scrollbar { width: 4px; } 
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: rgba(108,95,230,0.3); border-radius: 2px; }
  input, textarea, select { font-family: 'DM Sans', sans-serif; }
  @keyframes luminaIndeterminate { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
`;

// ─── Icons ────────────────────────────────────────────────────────────────────
const Icon = ({ name, size = 18, color = "currentColor" }) => {
  const icons = {
    home: "M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z M9 22V12h6v10",
    upload: "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4 M17 8l-5-5-5 5 M12 3v12",
    chart: "M18 20V10 M12 20V4 M6 20v-6",
    target: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M12 18a6 6 0 100-12 6 6 0 000 12z M12 14a2 2 0 100-4 2 2 0 000 4z",
    zap: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
    user: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8z",
    briefcase: "M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2",
    brain: "M12 5a3 3 0 10-5.997.125 4 4 0 00-2.526 5.77 4 4 0 00.556 6.588A4 4 0 1012 18z M12 5a3 3 0 115.997.125 4 4 0 012.526 5.77 4 4 0 01-.556 6.588A4 4 0 1112 18",
    star: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
    settings: "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z",
    check: "M20 6L9 17l-5-5",
    arrow: "M5 12h14 M12 5l7 7-7 7",
    arrowLeft: "M19 12H5 M12 19l-7-7 7-7",
    logout: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4 M16 17l5-5-5-5 M21 12H9",
    file: "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8",
    trending: "M23 6l-9.5 9.5-5-5L1 18 M17 6h6v6",
    award: "M12 15a7 7 0 100-14 7 7 0 000 14z M8.21 13.89L7 23l5-3 5 3-1.21-9.12",
    close: "M18 6L6 18 M6 6l12 12",
    plus: "M12 5v14 M5 12h14",
    mail: "M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z M22 6l-10 7L2 6",
    phone: "M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z",
    info: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M12 16v-4 M12 8h.01",
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {(icons[name] || "").split(" M").map((d, i) => (
        <path key={i} d={i === 0 ? d : "M" + d} />
      ))}
    </svg>
  );
};

// ─── Shared Components ────────────────────────────────────────────────────────
const Badge = ({ children, color = COLORS.accent, bg = COLORS.accentDim }) => (
  <span style={{ background: bg, color, fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, letterSpacing: "0.04em" }}>
    {children}
  </span>
);

const StatCard = ({ label, value, change, icon, accent = COLORS.accent }) => (
  <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: "20px 22px", position: "relative", overflow: "hidden" }}>
    <div style={{ position: "absolute", top: 0, right: 0, width: 80, height: 80, background: accent, opacity: 0.05, borderRadius: "0 16px 0 80px" }} />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
      <div>
        <div style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 8, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase" }}>{label}</div>
        <div style={{ fontSize: 28, fontWeight: 600, color: COLORS.textPrimary }}>{value}</div>
        {change && <div style={{ fontSize: 12, color: change > 0 ? COLORS.teal : COLORS.red, marginTop: 4, fontWeight: 500 }}>
          {change > 0 ? "↑" : "↓"} {Math.abs(change)}% this week
        </div>}
      </div>
      <div style={{ background: accent + "22", borderRadius: 12, padding: 10 }}>
        <Icon name={icon} size={20} color={accent} />
      </div>
    </div>
  </div>
);

const ProgressBar = ({ value, max = 100, color = COLORS.accent, height = 6 }) => (
  <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: height, overflow: "hidden", height }}>
    <div style={{ width: `${(value / max) * 100}%`, background: color, height: "100%", borderRadius: height, transition: "width 0.8s ease" }} />
  </div>
);

const Btn = ({ children, variant = "primary", onClick, style = {}, disabled = false }) => {
  const styles = {
    primary: { background: COLORS.accent, color: "#fff", border: "none" },
    outline: { background: "transparent", color: COLORS.accent, border: `1px solid ${COLORS.accent}` },
    ghost: { background: "rgba(255,255,255,0.04)", color: COLORS.textSecondary, border: `1px solid ${COLORS.border}` },
    teal: { background: COLORS.teal, color: "#080C18", border: "none" },
  };
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...styles[variant], padding: "10px 22px", borderRadius: 10, fontSize: 14, fontWeight: 600,
      cursor: disabled ? "not-allowed" : "pointer", fontFamily: "'DM Sans', sans-serif",
      opacity: disabled ? 0.5 : 1, transition: "all 0.2s", ...style
    }}>
      {children}
    </button>
  );
};

// ─── Sidebar ──────────────────────────────────────────────────────────────────
const NAV = [
  { id: "dashboard", label: "Dashboard", icon: "home" },
  { id: "upload", label: "Upload Resume", icon: "upload" },
  { id: "resume", label: "Resume Analysis", icon: "file" },
  { id: "ats", label: "ATS Score", icon: "target" },
  { id: "jobs", label: "Job Matching", icon: "briefcase" },
  { id: "skills", label: "Skill Gap Analysis", icon: "brain" },
  { id: "analytics", label: "Analytics", icon: "chart" },
  { id: "career", label: "Career Recs", icon: "star" },
  { id: "profile", label: "Profile", icon: "user" },
];

const initials = (name) => {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
};

const Sidebar = ({ active, onNav, collapsed, profile }) => {
  const displayName = profile?.name?.trim() || "Guest User";
  const displayEmail = profile?.email?.trim() || "Not signed in";
  return (
    <aside style={{
      width: collapsed ? 68 : 230, background: COLORS.bgSidebar, borderRight: `1px solid ${COLORS.border}`,
      display: "flex", flexDirection: "column", padding: "0", transition: "width 0.3s", flexShrink: 0,
      height: "100vh", position: "sticky", top: 0
    }}>
      {/* Logo */}
      <div style={{ padding: "24px 20px 20px", borderBottom: `1px solid ${COLORS.border}`, display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 32, height: 32, background: `linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon name="zap" size={16} color="#fff" />
        </div>
        {!collapsed && <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: COLORS.textPrimary, fontFamily: "'Playfair Display', serif", letterSpacing: "-0.02em" }}>Lumina</div>
          <div style={{ fontSize: 10, color: COLORS.textMuted, letterSpacing: "0.1em", textTransform: "uppercase" }}>AI Career</div>
        </div>}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: "12px 0", overflowY: "auto" }}>
        {NAV.map(item => {
          const isActive = active === item.id;
          return (
            <button key={item.id} onClick={() => onNav(item.id)} style={{
              width: "100%", display: "flex", alignItems: "center", gap: 12,
              padding: collapsed ? "12px 18px" : "10px 20px",
              background: isActive ? COLORS.accentDim : "transparent",
              border: "none", borderLeft: isActive ? `2px solid ${COLORS.accent}` : "2px solid transparent",
              color: isActive ? COLORS.accent : COLORS.textSecondary, cursor: "pointer",
              fontSize: 13, fontWeight: isActive ? 600 : 400, fontFamily: "'DM Sans', sans-serif",
              textAlign: "left", transition: "all 0.15s", whiteSpace: "nowrap",
            }}>
              <Icon name={item.icon} size={17} color={isActive ? COLORS.accent : COLORS.textSecondary} />
              {!collapsed && item.label}
            </button>
          );
        })}
      </nav>

      {/* User */}
      <div style={{ padding: "16px 14px", borderTop: `1px solid ${COLORS.border}`, display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 10, background: `linear-gradient(135deg, ${COLORS.accent}55, ${COLORS.teal}55)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, flexShrink: 0 }}>{initials(profile?.name)}</div>
        {!collapsed && <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayName}</div>
          <div style={{ fontSize: 11, color: COLORS.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayEmail}</div>
        </div>}
      </div>
    </aside>
  );
};

// ─── LANDING PAGE ─────────────────────────────────────────────────────────────
const LandingPage = ({ onNavigate }) => {
  const features = [
    { icon: "target", title: "ATS Optimization", desc: "Get past applicant tracking systems with AI-powered keyword matching and formatting analysis.", color: COLORS.accent },
    { icon: "brain", title: "Skill Gap Analysis", desc: "Discover missing skills for your target roles and get personalized learning roadmaps.", color: COLORS.teal },
    { icon: "briefcase", title: "Job Matching", desc: "Find your perfect role match with intelligent compatibility scoring across thousands of listings.", color: COLORS.amber },
    { icon: "zap", title: "Instant Rewrite", desc: "AI rewrites your resume bullets with quantifiable achievements and power verbs automatically.", color: "#A78BFA" },
    { icon: "trending", title: "Market Insights", desc: "Track salary trends and in-demand skills in real time across your target industry.", color: COLORS.teal },
    { icon: "award", title: "Interview Prep", desc: "Personalized interview questions based on your resume and target job description.", color: COLORS.red },
  ];

  return (
    <div style={{ minHeight: "100vh", background: COLORS.bg }}>
      {/* Nav */}
      <header style={{ padding: "20px 60px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${COLORS.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 36, height: 36, background: `linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="zap" size={18} color="#fff" />
          </div>
          <span style={{ fontSize: 20, fontWeight: 700, fontFamily: "'Playfair Display', serif", color: COLORS.textPrimary }}>Lumina AI</span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Btn variant="ghost" onClick={() => onNavigate("login")}>Log in</Btn>
          <Btn variant="primary" onClick={() => onNavigate("register")}>Get Started Free</Btn>
        </div>
      </header>

      {/* Hero */}
      <section style={{ textAlign: "center", padding: "100px 60px 80px", maxWidth: 880, margin: "0 auto" }}>
        <Badge color={COLORS.teal} bg={COLORS.tealDim}>✦ Powered by Claude AI</Badge>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 68, lineHeight: 1.08, marginTop: 24, marginBottom: 24, letterSpacing: "-0.03em", color: COLORS.textPrimary }}>
          Land Your Dream Job<br /><span style={{ background: `linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>10× Faster</span>
        </h1>
        <p style={{ fontSize: 20, color: COLORS.textSecondary, lineHeight: 1.6, maxWidth: 580, margin: "0 auto 48px", fontWeight: 300 }}>
          AI-powered resume optimization that beats ATS systems, closes skill gaps, and matches you with the perfect roles in seconds.
        </p>
        <div style={{ display: "flex", gap: 14, justifyContent: "center" }}>
          <Btn variant="primary" onClick={() => onNavigate("register")} style={{ padding: "14px 32px", fontSize: 16, borderRadius: 12 }}>
            Analyze My Resume Free →
          </Btn>
          <Btn variant="ghost" onClick={() => onNavigate("dashboard")} style={{ padding: "14px 32px", fontSize: 16, borderRadius: 12 }}>
            See Demo
          </Btn>
        </div>

        {/* Score card preview */}
        <div style={{ marginTop: 64, background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: "32px 40px", display: "inline-flex", gap: 40, alignItems: "center" }}>
          {[{ val: "94", label: "ATS Score", color: COLORS.teal }, { val: "87%", label: "Job Match", color: COLORS.accent }, { val: "+42%", label: "Interview Rate", color: COLORS.amber }].map(s => (
            <div key={s.label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 36, fontWeight: 700, color: s.color, fontFamily: "'Playfair Display', serif" }}>{s.val}</div>
              <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4, letterSpacing: "0.05em" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section style={{ padding: "0 60px 100px", maxWidth: 1100, margin: "0 auto" }}>
        <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 38, textAlign: "center", marginBottom: 56, color: COLORS.textPrimary }}>Everything you need to get hired</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
          {features.map(f => (
            <div key={f.title} style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: "28px 24px" }}>
              <div style={{ background: f.color + "20", borderRadius: 10, padding: 10, width: 42, height: 42, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
                <Icon name={f.icon} size={18} color={f.color} />
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>{f.title}</div>
              <div style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.6 }}>{f.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section style={{ background: `linear-gradient(135deg, ${COLORS.accent}15, ${COLORS.teal}10)`, borderTop: `1px solid ${COLORS.border}`, borderBottom: `1px solid ${COLORS.border}`, padding: "80px 60px", textAlign: "center" }}>
        <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 44, color: COLORS.textPrimary, marginBottom: 16 }}>Ready to transform your career?</h2>
        <p style={{ color: COLORS.textSecondary, fontSize: 16, marginBottom: 36 }}>Join 50,000+ professionals who landed jobs faster with Lumina AI.</p>
        <Btn variant="teal" onClick={() => onNavigate("register")} style={{ padding: "16px 40px", fontSize: 16, borderRadius: 12 }}>
          Start Free — No Credit Card Required
        </Btn>
      </section>
    </div>
  );
};

// ─── AUTH PAGES ───────────────────────────────────────────────────────────────
const AuthLayout = ({ children, title, subtitle }) => (
  <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: COLORS.bg, padding: 24 }}>
    <div style={{ width: "100%", maxWidth: 440 }}>
      <div style={{ textAlign: "center", marginBottom: 40 }}>
        <div style={{ width: 48, height: 48, background: `linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, borderRadius: 14, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
          <Icon name="zap" size={22} color="#fff" />
        </div>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 32, color: COLORS.textPrimary, marginBottom: 8 }}>{title}</h1>
        <p style={{ color: COLORS.textSecondary, fontSize: 14 }}>{subtitle}</p>
      </div>
      <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 36 }}>
        {children}
      </div>
    </div>
  </div>
);

const Input = ({ label, type = "text", placeholder, value, onChange, error }) => (
  <div style={{ marginBottom: error ? 6 : 18 }}>
    <label style={{ display: "block", fontSize: 13, fontWeight: 500, color: COLORS.textSecondary, marginBottom: 8 }}>{label}</label>
    <input type={type} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)}
      style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: `1px solid ${error ? COLORS.red : COLORS.border}`, borderRadius: 10, padding: "11px 14px", color: COLORS.textPrimary, fontSize: 14, outline: "none" }} />
    {error && <div style={{ fontSize: 11, color: COLORS.red, marginTop: 6 }}>{error}</div>}
  </div>
);

const DemoModeNotice = () => (
  <div style={{ display: "flex", gap: 8, alignItems: "flex-start", background: COLORS.amberDim, border: `1px solid ${COLORS.amber}40`, borderRadius: 10, padding: "10px 12px", marginBottom: 20 }}>
    <Icon name="info" size={14} color={COLORS.amber} />
    <span style={{ fontSize: 11.5, color: COLORS.textSecondary, lineHeight: 1.5 }}>
      Demo mode: no account is created or stored. Your details are only validated and used to personalize this session.
    </span>
  </div>
);

const EMAIL_REGEX_UI = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LoginPage = ({ onNavigate }) => {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next = {};
    if (!email.trim()) next.email = "Email address is required.";
    else if (!EMAIL_REGEX_UI.test(email.trim())) next.email = "Enter a valid email address.";
    if (!pass) next.password = "Password is required.";
    else if (pass.length < 6) next.password = "Password must be at least 6 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      onNavigate("dashboard");
    }, 400);
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your Lumina AI account">
      <DemoModeNotice />
      <Input label="Email address" type="email" placeholder="you@example.com" value={email} onChange={setEmail} error={errors.email} />
      <Input label="Password" type="password" placeholder="••••••••" value={pass} onChange={setPass} error={errors.password} />
      <div style={{ textAlign: "right", marginBottom: 20 }}>
        <a href="#" style={{ fontSize: 12, color: COLORS.accent, textDecoration: "none" }}>Forgot password?</a>
      </div>
      <Btn variant="primary" onClick={handleSubmit} disabled={submitting} style={{ width: "100%", padding: 13, fontSize: 15, borderRadius: 10 }}>
        {submitting ? "Signing in..." : "Sign In"}
      </Btn>
      <div style={{ textAlign: "center", marginTop: 24, fontSize: 13, color: COLORS.textSecondary }}>
        Don't have an account? <a href="#" onClick={e => { e.preventDefault(); onNavigate("register"); }} style={{ color: COLORS.accent, textDecoration: "none", fontWeight: 600 }}>Sign up</a>
      </div>
    </AuthLayout>
  );
};

const RegisterPage = ({ onNavigate, onRegistered }) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [selectedRole, setSelectedRole] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next = {};
    if (!name.trim()) next.name = "Full name is required.";
    if (!email.trim()) next.email = "Email address is required.";
    else if (!EMAIL_REGEX_UI.test(email.trim())) next.email = "Enter a valid email address.";
    if (!pass) next.password = "Password is required.";
    else if (pass.length < 8) next.password = "Password must be at least 8 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      onRegistered({ name: name.trim(), email: email.trim(), title: selectedRole || undefined });
      onNavigate("upload");
    }, 400);
  };

  return (
    <AuthLayout title="Create account" subtitle="Start your AI-powered career journey today">
      <DemoModeNotice />
      <Input label="Full name" placeholder="Your full name" value={name} onChange={setName} error={errors.name} />
      <Input label="Email address" type="email" placeholder="you@example.com" value={email} onChange={setEmail} error={errors.email} />
      <Input label="Password" type="password" placeholder="At least 8 characters" value={pass} onChange={setPass} error={errors.password} />
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {["Senior Engineer", "Product Manager", "Data Scientist", "Designer"].map(role => (
          <span key={role} onClick={() => setSelectedRole(role === selectedRole ? null : role)} style={{
            fontSize: 11, background: role === selectedRole ? COLORS.accent : COLORS.accentDim,
            color: role === selectedRole ? "#fff" : COLORS.accent, padding: "4px 10px", borderRadius: 20, cursor: "pointer", fontWeight: 500
          }}>{role}</span>
        ))}
      </div>
      <Btn variant="primary" onClick={handleSubmit} disabled={submitting} style={{ width: "100%", padding: 13, fontSize: 15, borderRadius: 10 }}>
        {submitting ? "Creating account..." : "Create Free Account"}
      </Btn>
      <div style={{ textAlign: "center", marginTop: 24, fontSize: 13, color: COLORS.textSecondary }}>
        Already have an account? <a href="#" onClick={e => { e.preventDefault(); onNavigate("login"); }} style={{ color: COLORS.accent, textDecoration: "none", fontWeight: 600 }}>Sign in</a>
      </div>
    </AuthLayout>
  );
};

// ─── APP LAYOUT ───────────────────────────────────────────────────────────────
const AppLayout = ({ screen, onNav, resumeData, setResumeData, resumeHistory, profile, setProfile }) => {
  const [collapsed, setCollapsed] = useState(false);
  const screens = { dashboard: Dashboard, upload: UploadResume, resume: ResumeAnalysis, ats: ATSScore, jobs: JobMatching, skills: SkillGap, analytics: Analytics, career: CareerRecs, profile: UserProfile };
  const Screen = screens[screen] || Dashboard;

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <Sidebar active={screen} onNav={onNav} collapsed={collapsed} profile={profile} />
      <main style={{ flex: 1, overflowY: "auto", background: COLORS.bg }}>
        <div style={{ padding: "28px 36px", maxWidth: 1200 }}>
          <Screen
            onNav={onNav}
            resumeData={resumeData}
            setResumeData={setResumeData}
            resumeHistory={resumeHistory}
            profile={profile}
            setProfile={setProfile}
          />
        </div>
      </main>
    </div>
  );
};

// ─── PAGE HEADER ──────────────────────────────────────────────────────────────
const PageHeader = ({ title, subtitle, action }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 32 }}>
    <div>
      <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, color: COLORS.textPrimary, marginBottom: 4 }}>{title}</h2>
      {subtitle && <p style={{ fontSize: 14, color: COLORS.textSecondary }}>{subtitle}</p>}
    </div>
    {action}
  </div>
);

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
const Dashboard = ({ onNav, profile, resumeData, resumeHistory }) => {
  const firstName = profile?.name?.trim()?.split(/\s+/)[0] || "there";
  const latest = resumeData ? normalizeAnalysis(resumeData) : null;

  const atsScoreValue = latest ? String(Math.round(latest.atsScore)) : "—";
  const jobMatchesValue = latest ? String(latest.jobRoles.length) : "—";
  const skillGapsValue = latest ? String(latest.missingSkills.length) : "—";
  const profileScoreValue = `${profileCompleteness(profile)}%`;

  const recentHistory = [...(resumeHistory || [])].reverse().slice(0, 4);

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={`Welcome back, ${firstName} — here's your career snapshot`} action={<Btn variant="primary" onClick={() => onNav("upload")}>+ Upload Resume</Btn>} />

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 28 }}>
        <StatCard label="ATS Score" value={atsScoreValue} icon="target" accent={COLORS.teal} />
        <StatCard label="Recommended Roles" value={jobMatchesValue} icon="briefcase" accent={COLORS.accent} />
        <StatCard label="Skill Gaps" value={skillGapsValue} icon="brain" accent={COLORS.amber} />
        <StatCard label="Profile Score" value={profileScoreValue} icon="award" accent="#A78BFA" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 20 }}>
        {/* Top matches */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Recommended Roles</div>
          {!latest ? (
            <div style={{ fontSize: 13, color: COLORS.textSecondary, padding: "12px 0" }}>Upload a resume to see AI-recommended roles here.</div>
          ) : latest.jobRoles.length === 0 ? (
            <div style={{ fontSize: 13, color: COLORS.textSecondary, padding: "12px 0" }}>No role recommendations available yet.</div>
          ) : latest.jobRoles.map(role => (
            <div key={role} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 0", borderBottom: `1px solid ${COLORS.border}` }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: COLORS.accentDim, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700, color: COLORS.accent }}>{role[0]?.toUpperCase()}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary }}>{role}</div>
                <div style={{ fontSize: 12, color: COLORS.textSecondary }}>Based on your latest resume analysis</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: latest.atsScore >= 85 ? COLORS.teal : COLORS.accent }}>{Math.round(latest.atsScore)}%</div>
                <div style={{ fontSize: 11, color: COLORS.textMuted }}>ATS score</div>
              </div>
            </div>
          ))}
          <Btn variant="ghost" onClick={() => onNav("jobs")} style={{ width: "100%", marginTop: 16 }}>View All Matches →</Btn>
        </div>

        {/* Activity */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Recent Activity</div>
          {recentHistory.length === 0 ? (
            <div style={{ fontSize: 13, color: COLORS.textSecondary, padding: "12px 0" }}>No activity yet — upload a resume to get started.</div>
          ) : recentHistory.map((entry, i) => {
            const norm = normalizeAnalysis(entry.data);
            const color = norm.atsScore >= 85 ? COLORS.teal : norm.atsScore >= 70 ? COLORS.amber : COLORS.red;
            return (
              <div key={entry.id} style={{ display: "flex", gap: 12, padding: "10px 0", borderBottom: i < recentHistory.length - 1 ? `1px solid ${COLORS.border}` : "none" }}>
                <div style={{ width: 8, height: 8, borderRadius: 4, background: color, marginTop: 5, flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 12, color: COLORS.textPrimary, lineHeight: 1.5 }}>Resume analyzed — {Math.round(norm.atsScore)}% ATS score</div>
                  <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2 }}>{relativeTime(entry.date)}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ─── UPLOAD RESUME ────────────────────────────────────────────────────────────
const UploadResume = ({ onNav, setResumeData }) => {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  const formatSize = (bytes) => {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const runAnalysis = async (selectedFile) => {
    const isPdf =
      selectedFile.type === "application/pdf" ||
      selectedFile.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setError("Only PDF files are supported. Please select a .pdf resume.");
      setFile(null);
      return;
    }

    setError(null);
    setFile(selectedFile);
    setAnalyzing(true);

    try {
      const data = await analyzeResume(selectedFile);
      setResumeData(data);
      onNav("resume");
    } catch (err) {
      setError(err.message || "Something went wrong while analyzing your resume.");
      setAnalyzing(false);
    }
  };

  const handleBrowseClick = () => fileInputRef.current?.click();

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) runAnalysis(selectedFile);
    e.target.value = "";
  };

  const handleDropFile = (e) => {
    e.preventDefault();
    setDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) runAnalysis(droppedFile);
  };

  return (
    <div>
      <PageHeader title="Upload Resume" subtitle="Upload your resume for AI-powered analysis and optimization" />
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileChange}
          style={{ display: "none" }}
        />

        {!file || error ? (
          <>
            <div
              onDragOver={e => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDropFile}
              onClick={handleBrowseClick}
              style={{
                border: `2px dashed ${dragging ? COLORS.accent : COLORS.border}`,
                borderRadius: 20, padding: "80px 40px", textAlign: "center", cursor: "pointer",
                background: dragging ? COLORS.accentDim : "rgba(255,255,255,0.02)",
                transition: "all 0.2s"
              }}
            >
              <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
                <Icon name="upload" size={28} color={COLORS.accent} />
              </div>
              <div style={{ fontSize: 18, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>Drop your resume here</div>
              <div style={{ fontSize: 14, color: COLORS.textSecondary, marginBottom: 24 }}>or click to browse files</div>
              <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                {["PDF"].map(f => <Badge key={f}>{f}</Badge>)}
              </div>
            </div>

            {error && (
              <div style={{ marginTop: 20, background: COLORS.redDim, border: `1px solid ${COLORS.red}40`, borderRadius: 12, padding: "14px 18px", display: "flex", gap: 10, alignItems: "center" }}>
                <Icon name="close" size={16} color={COLORS.red} />
                <span style={{ fontSize: 13, color: COLORS.textPrimary }}>{error}</span>
              </div>
            )}

            <div style={{ marginTop: 32 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, marginBottom: 16, textTransform: "uppercase", letterSpacing: "0.06em" }}>What we analyze</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {["ATS compatibility score", "Keyword optimization", "Skill gap identification", "Formatting analysis", "Quantifiable achievements", "Action verb strength"].map(item => (
                  <div key={item} style={{ display: "flex", gap: 10, alignItems: "center", color: COLORS.textSecondary, fontSize: 13 }}>
                    <Icon name="check" size={14} color={COLORS.teal} /> {item}
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 48, textAlign: "center" }}>
            <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.tealDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
              <Icon name="file" size={28} color={COLORS.teal} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 4 }}>{file.name}</div>
            <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 32 }}>{formatSize(file.size)} — Analyzing with AI...</div>
            <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: 8, overflow: "hidden", height: 8, position: "relative" }}>
              <div style={{ position: "absolute", top: 0, bottom: 0, width: "40%", background: COLORS.teal, borderRadius: 8, animation: "luminaIndeterminate 1.2s ease-in-out infinite" }} />
            </div>
            <div style={{ fontSize: 13, color: COLORS.textSecondary, marginTop: 12 }}>
              Parsing your resume and generating AI feedback — this can take a few seconds...
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const ResumeAnalysis = ({ onNav, resumeData }) => {
  if (!resumeData) {
    return (
      <div>
        <PageHeader title="Resume Analysis" subtitle="AI-powered analysis of your resume" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 60, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Icon name="file" size={28} color={COLORS.accent} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>No resume analyzed yet</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 24 }}>Upload a resume to see your ATS score and AI-powered feedback.</div>
          <Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>
        </div>
      </div>
    );
  }

  const {
    atsScore, atsMax, categories, ai, aiError,
    strengths, weaknesses, matchedSkills, missingSkills, jobRoles, summary, suggestions,
  } = normalizeAnalysis(resumeData);

  const scoreColor = atsScore >= 85 ? COLORS.teal : atsScore >= 70 ? COLORS.amber : COLORS.red;
  const scoreLabel = atsScore >= 85 ? "Excellent" : atsScore >= 70 ? "Good" : atsScore >= 50 ? "Needs Work" : "Weak";
  const priorityColor = (p) => (p === "High" ? COLORS.red : p === "Low" ? COLORS.teal : COLORS.amber);

  return (
    <div>
      <PageHeader title="Resume Analysis" subtitle="AI-powered analysis of your resume" action={<Btn variant="teal" onClick={() => onNav("ats")}>View ATS Score →</Btn>} />
      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 20 }}>
        {/* Left column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Section scores */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Section Analysis</div>
            {categories.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No section breakdown available.</div>
            ) : categories.map(s => {
              const pct = s.max > 0 ? (s.score / s.max) * 100 : 0;
              const c = pct >= 85 ? COLORS.teal : pct >= 70 ? COLORS.amber : COLORS.red;
              return (
                <div key={s.name} style={{ marginBottom: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: COLORS.textPrimary }}>{s.name}</span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: c }}>{s.score}/{s.max}</span>
                  </div>
                  <ProgressBar value={s.score} max={s.max} color={c} />
                  {s.feedback && <div style={{ fontSize: 11, color: COLORS.textSecondary, marginTop: 5 }}>{s.feedback}</div>}
                </div>
              );
            })}
          </div>

          {/* Strengths */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Strengths</div>
            {!ai ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>AI suggestions are currently unavailable.</div>
            ) : strengths.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No strengths identified.</div>
            ) : strengths.map((s, i) => (
              <div key={i} style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "flex-start" }}>
                <Icon name="check" size={14} color={COLORS.teal} />
                <span style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.5 }}>{s}</span>
              </div>
            ))}
          </div>

          {/* Weaknesses */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Weaknesses</div>
            {!ai ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>AI suggestions are currently unavailable.</div>
            ) : weaknesses.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No weaknesses identified.</div>
            ) : weaknesses.map((w, i) => (
              <div key={i} style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "flex-start" }}>
                <Icon name="close" size={14} color={COLORS.red} />
                <span style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.5 }}>{w}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Overall score */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Overall ATS Score</div>
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <div style={{ fontSize: 72, fontWeight: 700, color: scoreColor, fontFamily: "'Playfair Display', serif", lineHeight: 1 }}>{atsScore}</div>
              <div style={{ fontSize: 14, color: COLORS.textSecondary, marginTop: 8 }}>out of {atsMax} — {scoreLabel}</div>
            </div>
          </div>

          {/* Matched / Missing skills */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 14 }}>Matched Skills</div>
            {!ai ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 16 }}>AI suggestions are currently unavailable.</div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
                {matchedSkills.length === 0
                  ? <span style={{ fontSize: 13, color: COLORS.textSecondary }}>No matched skills found.</span>
                  : matchedSkills.map((k, i) => <Badge key={i} color={COLORS.teal} bg={COLORS.tealDim}>{k}</Badge>)}
              </div>
            )}

            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 14 }}>Missing Skills</div>
            {!ai ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>AI suggestions are currently unavailable.</div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {missingSkills.length === 0
                  ? <span style={{ fontSize: 13, color: COLORS.textSecondary }}>No missing skills found.</span>
                  : missingSkills.map((k, i) => <Badge key={i} color={COLORS.red} bg={COLORS.redDim}>{k}</Badge>)}
              </div>
            )}
          </div>

          {/* Recommended job roles */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 14 }}>Recommended Job Roles</div>
            {!ai ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>AI suggestions are currently unavailable.</div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {jobRoles.length === 0
                  ? <span style={{ fontSize: 13, color: COLORS.textSecondary }}>No role recommendations available.</span>
                  : jobRoles.map((r, i) => <Badge key={i} color={COLORS.accent} bg={COLORS.accentDim}>{r}</Badge>)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Improvement suggestions */}
      <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24, marginTop: 20 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Improvement Suggestions</div>
        {!ai ? (
          <div style={{ fontSize: 13, color: COLORS.textSecondary }}>AI suggestions are currently unavailable.</div>
        ) : suggestions.length === 0 ? (
          <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No suggestions available.</div>
        ) : suggestions.map((imp, i) => (
          <div key={i} style={{ display: "flex", gap: 10, marginBottom: 12, alignItems: "flex-start" }}>
            <Badge color={priorityColor(imp.priority)} bg={priorityColor(imp.priority) + "20"}>{imp.priority}</Badge>
            <div style={{ fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.5, flex: 1 }}>{imp.text}</div>
          </div>
        ))}
      </div>

      {/* AI summary */}
      <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24, marginTop: 20 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 12 }}>AI Summary</div>
        {!ai ? (
          <div style={{ fontSize: 13, color: COLORS.textSecondary }}>
            AI suggestions are currently unavailable.{aiError ? ` (${aiError})` : ""}
          </div>
        ) : (
          <p style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7 }}>
            {summary || "No summary provided."}
          </p>
        )}
      </div>
    </div>
  );
};

// ─── ATS SCORE ────────────────────────────────────────────────────────────────
const ATSScore = ({ onNav, resumeData }) => {
  if (!resumeData) {
    return (
      <div>
        <PageHeader title="ATS Score Breakdown" subtitle="How applicant tracking systems see your resume" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 60, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Icon name="target" size={28} color={COLORS.accent} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>No resume analyzed yet</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 24 }}>Upload a resume to see your ATS score breakdown.</div>
          <Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>
        </div>
      </div>
    );
  }

  const { atsScore, atsMax, categories, matchedSkills, missingSkills } = normalizeAnalysis(resumeData);
  const pct = atsMax > 0 ? (atsScore / atsMax) * 100 : 0;
  const scoreColor = pct >= 85 ? COLORS.teal : pct >= 70 ? COLORS.amber : COLORS.red;
  const scoreLabel = pct >= 85 ? "Excellent" : pct >= 70 ? "Good" : pct >= 50 ? "Needs Work" : "Weak";
  const strongCount = categories.filter(c => c.max > 0 && (c.score / c.max) >= 0.8).length;

  const keywords = [
    ...matchedSkills.map(word => ({ word, found: true })),
    ...missingSkills.map(word => ({ word, found: false })),
  ];

  const r = 60;
  const circumference = 2 * Math.PI * r;

  return (
    <div>
      <PageHeader title="ATS Score Breakdown" subtitle="How applicant tracking systems see your resume" action={<Btn variant="primary" onClick={() => onNav("skills")}>Analyze Skill Gaps →</Btn>} />
      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 20 }}>
        {/* Big score */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 32, textAlign: "center" }}>
          <div style={{ position: "relative", display: "inline-block", marginBottom: 16 }}>
            <svg width={140} height={140} viewBox="0 0 140 140">
              <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
              <circle cx="70" cy="70" r={r} fill="none" stroke={scoreColor} strokeWidth="12" strokeLinecap="round"
                strokeDasharray={`${circumference * (pct / 100)} ${circumference}`} strokeDashoffset={circumference * 0.25} transform="rotate(-90 70 70)" />
              <text x="70" y="68" textAnchor="middle" fill={COLORS.textPrimary} fontSize="32" fontWeight="700" fontFamily="'Playfair Display', serif">{Math.round(atsScore)}</text>
              <text x="70" y="86" textAnchor="middle" fill={COLORS.textSecondary} fontSize="11">/{atsMax}</text>
            </svg>
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: scoreColor, marginBottom: 4 }}>{scoreLabel}</div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.5 }}>
            {missingSkills.length > 0
              ? `Close ${missingSkills.length} keyword gap${missingSkills.length === 1 ? "" : "s"} to push your score higher.`
              : "No keyword gaps detected in this analysis."}
          </div>
          <div style={{ borderTop: `1px solid ${COLORS.border}`, marginTop: 20, paddingTop: 20 }}>
            <div style={{ fontSize: 11, color: COLORS.textMuted, marginBottom: 8 }}>Section Performance</div>
            <div style={{ fontSize: 12, color: COLORS.textSecondary, display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span>Categories scoring 80%+</span><span style={{ color: COLORS.teal, fontWeight: 600 }}>{strongCount}/{categories.length}</span>
            </div>
            <div style={{ fontSize: 12, color: COLORS.textSecondary, display: "flex", justifyContent: "space-between" }}>
              <span>Skills matched</span><span style={{ color: COLORS.teal, fontWeight: 600 }}>{matchedSkills.length}</span>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Category scores */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 18 }}>Score Breakdown</div>
            {categories.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No category breakdown available.</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 24px" }}>
                {categories.map(c => {
                  const catPct = c.max > 0 ? Math.round((c.score / c.max) * 100) : 0;
                  const color = catPct >= 80 ? COLORS.teal : catPct >= 60 ? COLORS.amber : COLORS.red;
                  return (
                    <div key={c.name}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{c.name}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color }}>{c.score}/{c.max}</span>
                      </div>
                      <ProgressBar value={c.score} max={c.max} color={color} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Keywords */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Keyword Analysis</div>
            {keywords.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No keyword data available.</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {keywords.map(k => (
                  <div key={k.word} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: k.found ? COLORS.tealDim : COLORS.redDim, borderRadius: 8, border: `1px solid ${k.found ? COLORS.teal + "30" : COLORS.red + "30"}` }}>
                    <Icon name={k.found ? "check" : "close"} size={13} color={k.found ? COLORS.teal : COLORS.red} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textPrimary }}>{k.word}</div>
                      <div style={{ fontSize: 10, color: COLORS.textMuted }}>{k.found ? "Found in resume" : "Missing"}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── JOB MATCHING ─────────────────────────────────────────────────────────────
const JobMatching = ({ onNav, resumeData }) => {
  if (!resumeData) {
    return (
      <div>
        <PageHeader title="Job Matching" subtitle="AI-recommended roles based on your resume" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 60, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Icon name="briefcase" size={28} color={COLORS.accent} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>No resume analyzed yet</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 24 }}>Upload a resume to get AI-recommended job roles.</div>
          <Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>
        </div>
      </div>
    );
  }

  const { ai, jobRoles, matchedSkills, missingSkills } = normalizeAnalysis(resumeData);
  const totalSkills = matchedSkills.length + missingSkills.length;
  const matchPct = totalSkills > 0 ? Math.round((matchedSkills.length / totalSkills) * 100) : 0;
  const matchColor = matchPct >= 90 ? COLORS.teal : matchPct >= 80 ? COLORS.accent : COLORS.amber;

  return (
    <div>
      <PageHeader title="Job Matching" subtitle={!ai ? "AI suggestions are currently unavailable." : `${jobRoles.length} AI-recommended role${jobRoles.length === 1 ? "" : "s"} based on your resume`} />
      {!ai ? (
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 40, textAlign: "center", fontSize: 13, color: COLORS.textSecondary }}>
          AI suggestions are currently unavailable.
        </div>
      ) : jobRoles.length === 0 ? (
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 40, textAlign: "center", fontSize: 13, color: COLORS.textSecondary }}>
          No role recommendations available for this resume.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {jobRoles.map(role => (
            <div key={role} style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 22 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 14 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: COLORS.accentDim, border: `1px solid ${COLORS.accent}33`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700, color: COLORS.accent, flexShrink: 0 }}>{role[0]?.toUpperCase()}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>{role}</div>
                  <div style={{ fontSize: 12, color: COLORS.textSecondary }}>Recommended from your resume analysis</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: matchColor }}>{matchPct}%</div>
                  <div style={{ fontSize: 10, color: COLORS.textMuted }}>skill match</div>
                </div>
              </div>
              <ProgressBar value={matchPct} color={matchColor} height={4} />
              {matchedSkills.length > 0 && (
                <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
                  {matchedSkills.slice(0, 6).map(t => <Badge key={t} color={COLORS.teal} bg={COLORS.tealDim}>{t}</Badge>)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── SKILL GAP ────────────────────────────────────────────────────────────────
const SkillGap = ({ onNav, resumeData }) => {
  if (!resumeData) {
    return (
      <div>
        <PageHeader title="Skill Gap Analysis" subtitle="Compare your skills against what your resume detected" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 60, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Icon name="brain" size={28} color={COLORS.accent} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>No resume analyzed yet</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 24 }}>Upload a resume to see your skill gap analysis.</div>
          <Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>
        </div>
      </div>
    );
  }

  const { matchedSkills, missingSkills } = normalizeAnalysis(resumeData);
  const totalSkills = matchedSkills.length + missingSkills.length;
  const readiness = totalSkills > 0 ? Math.round((matchedSkills.length / totalSkills) * 100) : 0;
  const readinessColor = readiness >= 80 ? COLORS.teal : readiness >= 50 ? COLORS.amber : COLORS.red;

  return (
    <div>
      <PageHeader title="Skill Gap Analysis" subtitle="Compare your skills against what your resume detected" />
      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 20 }}>
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Skill Comparison</div>
          {totalSkills === 0 ? (
            <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No skill data available for this resume.</div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 16, marginBottom: 16, fontSize: 11, color: COLORS.textSecondary }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS.teal, display: "inline-block" }} />Matched</span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS.border, display: "inline-block" }} />Gap</span>
              </div>
              {matchedSkills.map(skill => (
                <div key={"m-" + skill} style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: COLORS.textPrimary }}>{skill}</span>
                    <Badge color={COLORS.teal} bg={COLORS.tealDim}>✓ Matched</Badge>
                  </div>
                  <ProgressBar value={100} color={COLORS.teal} height={8} />
                </div>
              ))}
              {missingSkills.map(skill => (
                <div key={"g-" + skill} style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: COLORS.textPrimary }}>{skill}</span>
                    <Badge color={COLORS.red} bg={COLORS.redDim}>Gap</Badge>
                  </div>
                  <ProgressBar value={0} color={COLORS.red} height={8} />
                </div>
              ))}
            </>
          )}
        </div>

        <div>
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24, marginBottom: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 4 }}>Readiness Score</div>
            <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 20 }}>based on matched vs. missing skills</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ fontSize: 52, fontWeight: 700, color: readinessColor, fontFamily: "'Playfair Display', serif" }}>{readiness}%</div>
              <div style={{ flex: 1 }}>
                <ProgressBar value={readiness} color={readinessColor} height={10} />
                <div style={{ fontSize: 11, color: COLORS.textSecondary, marginTop: 6 }}>
                  {missingSkills.length} skill gap{missingSkills.length === 1 ? "" : "s"} to close
                </div>
              </div>
            </div>
          </div>

          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Skills to Develop</div>
            {missingSkills.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No skill gaps detected — nice work.</div>
            ) : missingSkills.map(skill => (
              <div key={skill} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${COLORS.border}` }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.textPrimary }}>{skill}</span>
                <a href={`https://www.coursera.org/search?query=${encodeURIComponent(skill)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: COLORS.accent, textDecoration: "none", fontWeight: 500 }}>
                  Find courses ↗
                </a>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── ANALYTICS ────────────────────────────────────────────────────────────────
const Analytics = ({ onNav, resumeHistory }) => {
  const chartH = 160;
  const history = resumeHistory || [];

  if (history.length === 0) {
    return (
      <div>
        <PageHeader title="Analytics" subtitle="Track your career progress and resume performance over time" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 60, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Icon name="chart" size={28} color={COLORS.accent} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>No analytics yet</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 24 }}>Analyze a resume to start tracking your progress this session.</div>
          <Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>
        </div>
      </div>
    );
  }

  const normalizedHistory = history.map(entry => ({ ...entry, norm: normalizeAnalysis(entry.data) }));
  const avgScore = Math.round(normalizedHistory.reduce((sum, e) => sum + e.norm.atsScore, 0) / normalizedHistory.length);
  const latest = normalizedHistory[normalizedHistory.length - 1].norm;

  // Skill presence rate across every analysis run this session — a real,
  // calculated value (not a fabricated per-keyword score).
  const skillCounts = {};
  normalizedHistory.forEach(e => e.norm.matchedSkills.forEach(s => { skillCounts[s] = (skillCounts[s] || 0) + 1; }));
  const topSkills = Object.entries(skillCounts)
    .map(([word, count]) => ({ word, pct: Math.round((count / normalizedHistory.length) * 100) }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 5);

  const totalSkills = latest.matchedSkills.length + latest.missingSkills.length;
  const funnelStages = [
    { stage: "Skills Detected", count: totalSkills, color: COLORS.accent },
    { stage: "Matched", count: latest.matchedSkills.length, color: COLORS.teal },
    { stage: "Gaps", count: latest.missingSkills.length, color: COLORS.amber },
    { stage: "Strengths Identified", count: latest.strengths.length, color: "#A78BFA" },
  ];
  const funnelMax = Math.max(1, ...funnelStages.map(s => s.count));

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Track your career progress and resume performance over time" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 20 }}>
        <StatCard label="Resumes Analyzed" value={String(normalizedHistory.length)} icon="file" accent={COLORS.accent} />
        <StatCard label="Average ATS Score" value={String(avgScore)} icon="target" accent={COLORS.teal} />
        <StatCard label="Latest Skill Gaps" value={String(latest.missingSkills.length)} icon="brain" accent={COLORS.amber} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 20 }}>
        {/* Score trend chart */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 4 }}>ATS Score Trend</div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 24 }}>This session — {normalizedHistory.length} analysis{normalizedHistory.length === 1 ? "" : "es"}</div>
          <div style={{ position: "relative", height: chartH + 40 }}>
            {/* Grid lines */}
            {[0, 25, 50, 75, 100].map(v => (
              <div key={v} style={{ position: "absolute", left: 0, right: 0, bottom: 32 + (v / 100) * chartH, borderTop: "1px dashed rgba(255,255,255,0.05)", display: "flex", alignItems: "center" }}>
                <span style={{ fontSize: 10, color: COLORS.textMuted, marginLeft: 0, width: 24 }}>{v}</span>
              </div>
            ))}
            {/* Bars */}
            <div style={{ display: "flex", gap: 12, alignItems: "flex-end", height: "100%", paddingBottom: 32, paddingLeft: 30 }}>
              {normalizedHistory.map((entry, i) => {
                const score = Math.round(entry.norm.atsScore);
                const isLast = i === normalizedHistory.length - 1;
                const label = new Date(entry.date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
                return (
                  <div key={entry.id} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                    <div style={{ fontSize: 11, color: isLast ? COLORS.teal : COLORS.textSecondary, fontWeight: isLast ? 600 : 400 }}>{score}</div>
                    <div style={{ width: "100%", height: (score / 100) * chartH, background: isLast ? `linear-gradient(180deg, ${COLORS.teal}, ${COLORS.teal}88)` : `linear-gradient(180deg, ${COLORS.accent}88, ${COLORS.accent}44)`, borderRadius: "6px 6px 0 0", transition: "height 0.5s" }} />
                    <div style={{ fontSize: 11, color: COLORS.textSecondary }}>{label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Most Consistent Matched Skills</div>
            {topSkills.length === 0 ? (
              <div style={{ fontSize: 13, color: COLORS.textSecondary }}>No matched skills yet.</div>
            ) : topSkills.map(k => (
              <div key={k.word} style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{k.word}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.accent }}>{k.pct}%</span>
                </div>
                <ProgressBar value={k.pct} color={COLORS.accent} />
              </div>
            ))}
          </div>

          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Latest Skill Breakdown</div>
            {funnelStages.map(s => (
              <div key={s.stage} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{s.stage}</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 80, height: 6, background: "rgba(255,255,255,0.06)", borderRadius: 3, overflow: "hidden" }}>
                    <div style={{ width: `${(s.count / funnelMax) * 100}%`, height: "100%", background: s.color, borderRadius: 3 }} />
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: s.color, minWidth: 20, textAlign: "right" }}>{s.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── CAREER RECS ──────────────────────────────────────────────────────────────
const RecCard = ({ rec }) => {
  const [saved, setSaved] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 28, display: "grid", gridTemplateColumns: "1fr auto", gap: 24 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <div style={{ background: rec.color + "20", borderRadius: 8, padding: 8, display: "flex" }}>
            <Icon name={rec.icon} size={18} color={rec.color} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary }}>{rec.title}</div>
            <Badge color={rec.color} bg={rec.color + "20"}>{rec.impact}</Badge>
          </div>
        </div>
        <p style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7, marginBottom: 16 }}>{rec.desc}</p>
        {rec.actions.length > 0 && (
          <>
            <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textMuted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>Action Steps</div>
            {rec.actions.map((a, i) => (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 6 }}>
                <div style={{ width: 18, height: 18, borderRadius: 5, border: `1px solid ${rec.color}55`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                  <span style={{ fontSize: 9, color: rec.color, fontWeight: 700 }}>{i + 1}</span>
                </div>
                <span style={{ fontSize: 13, color: COLORS.textSecondary }}>{a}</span>
              </div>
            ))}
          </>
        )}
      </div>
      <div style={{ minWidth: 100, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}>
        <Btn variant="outline" onClick={() => setSaved(true)} style={{ borderColor: rec.color, color: rec.color, padding: "8px 16px", fontSize: 12 }}>{saved ? "✓ Saved" : "Save Plan"}</Btn>
        <Btn variant="ghost" onClick={() => setDismissed(true)} style={{ padding: "8px 16px", fontSize: 12 }}>Dismiss</Btn>
      </div>
    </div>
  );
};

const CareerRecs = ({ onNav, resumeData }) => {
  if (!resumeData) {
    return (
      <div>
        <PageHeader title="Career Recommendations" subtitle="AI-curated strategies based on your resume analysis" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 60, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Icon name="star" size={28} color={COLORS.accent} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>No recommendations yet</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 24 }}>Upload a resume to get AI-curated career recommendations.</div>
          <Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>
        </div>
      </div>
    );
  }

  const { ai, jobRoles, missingSkills, suggestions, weaknesses } = normalizeAnalysis(resumeData);

  if (!ai) {
    return (
      <div>
        <PageHeader title="Career Recommendations" subtitle="AI-curated strategies based on your resume analysis" />
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 40, textAlign: "center", fontSize: 13, color: COLORS.textSecondary }}>
          AI suggestions are currently unavailable.
        </div>
      </div>
    );
  }

  const recs = [];
  if (jobRoles.length > 0) {
    recs.push({
      title: `Target ${jobRoles[0]} roles`,
      desc: `Based on your resume analysis, your background aligns with ${jobRoles.slice(0, 3).join(", ")}${jobRoles.length > 3 ? ", and more" : ""}.`,
      impact: "Role Fit", icon: "star", color: COLORS.accent,
      actions: jobRoles.slice(0, 4).map(r => `Consider applying to ${r} positions`),
    });
  }
  if (missingSkills.length > 0) {
    recs.push({
      title: "Close your top skill gaps",
      desc: `Your resume is missing ${missingSkills.length} skill${missingSkills.length === 1 ? "" : "s"} that commonly appear in job requirements.`,
      impact: "Skill Growth", icon: "brain", color: COLORS.teal,
      actions: missingSkills.slice(0, 4).map(s => `Build experience with ${s}`),
    });
  }
  if (weaknesses.length > 0 || suggestions.length > 0) {
    recs.push({
      title: "Strengthen your resume",
      desc: weaknesses.length > 0 ? weaknesses[0] : "The AI reviewer identified areas to improve in your resume.",
      impact: "Resume Quality", icon: "trending", color: COLORS.amber,
      actions: suggestions.slice(0, 4).map(s => s.text).filter(Boolean),
    });
  }

  return (
    <div>
      <PageHeader title="Career Recommendations" subtitle="AI-curated strategies based on your resume analysis" />
      {recs.length === 0 ? (
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 40, textAlign: "center", fontSize: 13, color: COLORS.textSecondary }}>
          No recommendations available for this resume.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {recs.map(rec => <RecCard key={rec.title} rec={rec} />)}
        </div>
      )}
    </div>
  );
};

// ─── USER PROFILE ─────────────────────────────────────────────────────────────
const UserProfile = ({ profile, setProfile, resumeData, resumeHistory }) => {
  const p = profile || DEFAULT_PROFILE;
  const [name, setName] = useState(p.name);
  const [title, setTitle] = useState(p.title);
  const [email, setEmail] = useState(p.email);
  const [location, setLocation] = useState(p.location);
  const [saved, setSaved] = useState(false);
  const [addingTag, setAddingTag] = useState(false);
  const [newTag, setNewTag] = useState("");

  const handleSave = () => {
    setProfile(prev => ({ ...prev, name, title, email, location }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleCancel = () => {
    setName(p.name); setTitle(p.title); setEmail(p.email); setLocation(p.location);
  };

  const removeTag = (tag) => {
    setProfile(prev => ({ ...prev, preferences: (prev.preferences || []).filter(t => t !== tag) }));
  };

  const addTag = () => {
    const t = newTag.trim();
    if (t && !(p.preferences || []).includes(t)) {
      setProfile(prev => ({ ...prev, preferences: [...(prev.preferences || []), t] }));
    }
    setNewTag("");
    setAddingTag(false);
  };

  const completeness = profileCompleteness(p);
  const latest = resumeData ? normalizeAnalysis(resumeData) : null;
  const history = resumeHistory || [];

  return (
    <div>
      <PageHeader title="User Profile" subtitle="Manage your account and career preferences" />
      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 20 }}>
        {/* Avatar card */}
        <div>
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 28, textAlign: "center", marginBottom: 16 }}>
            <div style={{ width: 80, height: 80, borderRadius: 22, background: `linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700, color: "#fff", marginBottom: 16 }}>{initials(p.name)}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary }}>{p.name?.trim() || "Guest User"}</div>
            <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>{p.title?.trim() || "No title set"}</div>
            <div style={{ marginTop: 16 }}>
              <Badge color={COLORS.teal} bg={COLORS.tealDim}>Profile {completeness}% complete</Badge>
            </div>
            <ProgressBar value={completeness} color={COLORS.teal} height={4} />
          </div>

          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 12 }}>Account Stats</div>
            {[
              { label: "Resumes analyzed", value: String(history.length) },
              { label: "Latest ATS score", value: latest ? String(Math.round(latest.atsScore)) : "—" },
              { label: "Latest skill gaps", value: latest ? String(latest.missingSkills.length) : "—" },
              { label: "Plan", value: "Free" },
            ].map(s => (
              <div key={s.label} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${COLORS.border}` }}>
                <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{s.label}</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.textPrimary }}>{s.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Edit form */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 28 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 24 }}>Personal Information</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
            <Input label="Full Name" value={name} onChange={setName} />
            <Input label="Job Title" value={title} onChange={setTitle} />
            <Input label="Email" type="email" value={email} onChange={setEmail} />
            <Input label="Location" value={location} onChange={setLocation} />
          </div>

          <div style={{ borderTop: `1px solid ${COLORS.border}`, paddingTop: 24, marginBottom: 24 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Target Role Preferences</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {(p.preferences || []).map(tag => (
                <span key={tag} onClick={() => removeTag(tag)} style={{ background: COLORS.accentDim, color: COLORS.accent, fontSize: 12, padding: "5px 12px", borderRadius: 20, fontWeight: 500, cursor: "pointer" }}>{tag} ×</span>
              ))}
              {addingTag ? (
                <input
                  autoFocus
                  value={newTag}
                  onChange={e => setNewTag(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") addTag(); if (e.key === "Escape") { setAddingTag(false); setNewTag(""); } }}
                  onBlur={addTag}
                  placeholder="Type and press Enter"
                  style={{ fontSize: 12, padding: "5px 12px", borderRadius: 20, border: `1px dashed ${COLORS.border}`, background: "rgba(255,255,255,0.04)", color: COLORS.textPrimary, outline: "none", width: 160 }}
                />
              ) : (
                <span onClick={() => setAddingTag(true)} style={{ background: "rgba(255,255,255,0.04)", color: COLORS.textMuted, fontSize: 12, padding: "5px 12px", borderRadius: 20, cursor: "pointer", border: `1px dashed ${COLORS.border}` }}>+ Add preference</span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            <Btn variant="primary" onClick={handleSave} style={{ minWidth: 130 }}>
              {saved ? "✓ Saved!" : "Save Changes"}
            </Btn>
            <Btn variant="ghost" onClick={handleCancel}>Cancel</Btn>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── ROOT ─────────────────────────────────────────────────────────────────────
const APP_SCREENS = ["dashboard", "upload", "resume", "ats", "jobs", "skills", "analytics", "career", "profile"];

const DEFAULT_PROFILE = {
  name: "",
  title: "",
  email: "",
  location: "",
  preferences: [],
};

export default function App() {
  const [screen, setScreen] = useState("landing");
  const [resumeData, setResumeData] = useState(null);
  const [resumeHistory, setResumeHistory] = useState([]);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);

  const navigateTo = (s) => setScreen(s);
  const isApp = APP_SCREENS.includes(screen);

  const handleRegistered = ({ name, email, title }) => {
    setProfile(p => ({ ...p, name, email, ...(title ? { title } : {}) }));
  };

  const recordAnalysis = (data) => {
    setResumeData(data);
    const { atsScore } = normalizeAnalysis(data);
    setResumeHistory(h => [
      ...h,
      { id: `${Date.now()}`, date: new Date().toISOString(), atsScore, data },
    ]);
  };

  return (
    <>
      <style>{css}</style>
      {screen === "landing" && <LandingPage onNavigate={navigateTo} />}
      {screen === "login" && <LoginPage onNavigate={navigateTo} />}
      {screen === "register" && <RegisterPage onNavigate={navigateTo} onRegistered={handleRegistered} />}
      {isApp && (
        <AppLayout
          screen={screen}
          onNav={navigateTo}
          resumeData={resumeData}
          setResumeData={recordAnalysis}
          resumeHistory={resumeHistory}
          profile={profile}
          setProfile={setProfile}
        />
      )}
    </>
  );
}
