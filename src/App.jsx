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

const Sidebar = ({ active, onNav, collapsed }) => (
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
      <div style={{ width: 32, height: 32, borderRadius: 10, background: `linear-gradient(135deg, ${COLORS.accent}55, ${COLORS.teal}55)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, flexShrink: 0 }}>AK</div>
      {!collapsed && <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary }}>Arjun Kumar</div>
        <div style={{ fontSize: 11, color: COLORS.textMuted, overflow: "hidden", textOverflow: "ellipsis" }}>arjun@email.com</div>
      </div>}
    </div>
  </aside>
);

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

const Input = ({ label, type = "text", placeholder, value, onChange }) => (
  <div style={{ marginBottom: 18 }}>
    <label style={{ display: "block", fontSize: 13, fontWeight: 500, color: COLORS.textSecondary, marginBottom: 8 }}>{label}</label>
    <input type={type} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)}
      style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: "11px 14px", color: COLORS.textPrimary, fontSize: 14, outline: "none" }} />
  </div>
);

const LoginPage = ({ onNavigate }) => {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your Lumina AI account">
      <Input label="Email address" type="email" placeholder="you@example.com" value={email} onChange={setEmail} />
      <Input label="Password" type="password" placeholder="••••••••" value={pass} onChange={setPass} />
      <div style={{ textAlign: "right", marginBottom: 20 }}>
        <a href="#" style={{ fontSize: 12, color: COLORS.accent, textDecoration: "none" }}>Forgot password?</a>
      </div>
      <Btn variant="primary" onClick={() => onNavigate("dashboard")} style={{ width: "100%", padding: 13, fontSize: 15, borderRadius: 10 }}>
        Sign In
      </Btn>
      <div style={{ textAlign: "center", marginTop: 24, fontSize: 13, color: COLORS.textSecondary }}>
        Don't have an account? <a href="#" onClick={e => { e.preventDefault(); onNavigate("register"); }} style={{ color: COLORS.accent, textDecoration: "none", fontWeight: 600 }}>Sign up</a>
      </div>
    </AuthLayout>
  );
};

const RegisterPage = ({ onNavigate }) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  return (
    <AuthLayout title="Create account" subtitle="Start your AI-powered career journey today">
      <Input label="Full name" placeholder="Arjun Kumar" value={name} onChange={setName} />
      <Input label="Email address" type="email" placeholder="you@example.com" value={email} onChange={setEmail} />
      <Input label="Password" type="password" placeholder="At least 8 characters" value={pass} onChange={setPass} />
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["Senior Engineer", "Product Manager", "Data Scientist", "Designer"].map(role => (
          <span key={role} style={{ fontSize: 11, background: COLORS.accentDim, color: COLORS.accent, padding: "4px 10px", borderRadius: 20, cursor: "pointer", fontWeight: 500 }}>{role}</span>
        ))}
      </div>
      <Btn variant="primary" onClick={() => onNavigate("upload")} style={{ width: "100%", padding: 13, fontSize: 15, borderRadius: 10 }}>
        Create Free Account
      </Btn>
      <div style={{ textAlign: "center", marginTop: 24, fontSize: 13, color: COLORS.textSecondary }}>
        Already have an account? <a href="#" onClick={e => { e.preventDefault(); onNavigate("login"); }} style={{ color: COLORS.accent, textDecoration: "none", fontWeight: 600 }}>Sign in</a>
      </div>
    </AuthLayout>
  );
};

// ─── APP LAYOUT ───────────────────────────────────────────────────────────────
const AppLayout = ({ screen, onNav, resumeData, setResumeData }) => {
  const [collapsed, setCollapsed] = useState(false);
  const screens = { dashboard: Dashboard, upload: UploadResume, resume: ResumeAnalysis, ats: ATSScore, jobs: JobMatching, skills: SkillGap, analytics: Analytics, career: CareerRecs, profile: UserProfile };
  const Screen = screens[screen] || Dashboard;

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <Sidebar active={screen} onNav={onNav} collapsed={collapsed} />
      <main style={{ flex: 1, overflowY: "auto", background: COLORS.bg }}>
        <div style={{ padding: "28px 36px", maxWidth: 1200 }}>
          <Screen onNav={onNav} resumeData={resumeData} setResumeData={setResumeData} />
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
const Dashboard = ({ onNav }) => {
  const activities = [
    { type: "resume", label: "Resume analyzed — 89% ATS score", time: "2h ago", color: COLORS.teal },
    { type: "job", label: "New match: Senior Frontend Engineer at Stripe", time: "5h ago", color: COLORS.accent },
    { type: "skill", label: "Kubernetes skill gap identified", time: "1d ago", color: COLORS.amber },
    { type: "award", label: "Profile strength reached 92%", time: "2d ago", color: COLORS.teal },
  ];

  const jobs = [
    { title: "Staff Engineer", company: "Notion", match: 94, tags: ["Remote", "₹42 LPA"], logo: "N" },
    { title: "Senior Backend Eng", company: "Razorpay", match: 88, tags: ["Bangalore", "₹38 LPA"], logo: "R" },
    { title: "ML Engineer", company: "Google", match: 81, tags: ["Hybrid", "₹55 LPA"], logo: "G" },
  ];

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Welcome back, Arjun — here's your career snapshot" action={<Btn variant="primary" onClick={() => onNav("upload")}>+ Upload Resume</Btn>} />

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 28 }}>
        <StatCard label="ATS Score" value="89" change={12} icon="target" accent={COLORS.teal} />
        <StatCard label="Job Matches" value="24" change={8} icon="briefcase" accent={COLORS.accent} />
        <StatCard label="Skill Gaps" value="7" change={-2} icon="brain" accent={COLORS.amber} />
        <StatCard label="Profile Score" value="92%" change={5} icon="award" accent="#A78BFA" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 20 }}>
        {/* Top matches */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Top Job Matches</div>
          {jobs.map(job => (
            <div key={job.title} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 0", borderBottom: `1px solid ${COLORS.border}` }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: COLORS.accentDim, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700, color: COLORS.accent }}>{job.logo}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary }}>{job.title}</div>
                <div style={{ fontSize: 12, color: COLORS.textSecondary }}>{job.company} · {job.tags.join(" · ")}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: job.match >= 90 ? COLORS.teal : COLORS.accent }}>{job.match}%</div>
                <div style={{ fontSize: 11, color: COLORS.textMuted }}>match</div>
              </div>
            </div>
          ))}
          <Btn variant="ghost" onClick={() => onNav("jobs")} style={{ width: "100%", marginTop: 16 }}>View All Matches →</Btn>
        </div>

        {/* Activity */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Recent Activity</div>
          {activities.map((a, i) => (
            <div key={i} style={{ display: "flex", gap: 12, padding: "10px 0", borderBottom: i < activities.length - 1 ? `1px solid ${COLORS.border}` : "none" }}>
              <div style={{ width: 8, height: 8, borderRadius: 4, background: a.color, marginTop: 5, flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 12, color: COLORS.textPrimary, lineHeight: 1.5 }}>{a.label}</div>
                <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2 }}>{a.time}</div>
              </div>
            </div>
          ))}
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
  console.log("FULL ERROR:", err);
  console.log("MESSAGE:", err.message);
  console.log("RESPONSE:", err.response);
  console.log("REQUEST:", err.request);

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
const ATSScore = ({ onNav }) => {
  const keywords = [
    { word: "React", found: true, count: 8, importance: "Critical" },
    { word: "Node.js", found: true, count: 5, importance: "High" },
    { word: "TypeScript", found: true, count: 6, importance: "High" },
    { word: "Kubernetes", found: false, count: 0, importance: "Critical" },
    { word: "AWS", found: true, count: 3, importance: "High" },
    { word: "Go/Golang", found: false, count: 0, importance: "High" },
    { word: "Docker", found: true, count: 4, importance: "Medium" },
    { word: "CI/CD", found: true, count: 2, importance: "Medium" },
    { word: "Terraform", found: false, count: 0, importance: "Medium" },
    { word: "PostgreSQL", found: true, count: 2, importance: "Medium" },
  ];

  const scores = [
    { label: "Keyword Match", score: 73, color: COLORS.amber },
    { label: "Format Compatibility", score: 92, color: COLORS.teal },
    { label: "File Parsing", score: 98, color: COLORS.teal },
    { label: "Length & Density", score: 85, color: COLORS.teal },
    { label: "Contact Info", score: 100, color: COLORS.teal },
    { label: "Section Structure", score: 88, color: COLORS.teal },
  ];

  return (
    <div>
      <PageHeader title="ATS Score Breakdown" subtitle="How applicant tracking systems see your resume" action={<Btn variant="primary" onClick={() => onNav("skills")}>Analyze Skill Gaps →</Btn>} />
      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 20 }}>
        {/* Big score */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 32, textAlign: "center" }}>
          <div style={{ position: "relative", display: "inline-block", marginBottom: 16 }}>
            <svg width={140} height={140} viewBox="0 0 140 140">
              <circle cx="70" cy="70" r="60" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
              <circle cx="70" cy="70" r="60" fill="none" stroke={COLORS.teal} strokeWidth="12" strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 60 * 0.89} ${2 * Math.PI * 60}`} strokeDashoffset={2 * Math.PI * 60 * 0.25} transform="rotate(-90 70 70)" />
              <text x="70" y="68" textAnchor="middle" fill={COLORS.textPrimary} fontSize="32" fontWeight="700" fontFamily="'Playfair Display', serif">89</text>
              <text x="70" y="86" textAnchor="middle" fill={COLORS.textSecondary} fontSize="11">/100</text>
            </svg>
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.teal, marginBottom: 4 }}>Excellent</div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.5 }}>Your resume passes most ATS filters. Fix keyword gaps to reach 95+.</div>
          <div style={{ borderTop: `1px solid ${COLORS.border}`, marginTop: 20, paddingTop: 20 }}>
            <div style={{ fontSize: 11, color: COLORS.textMuted, marginBottom: 8 }}>Top ATS Systems Tested</div>
            {["Workday", "Greenhouse", "Lever", "BambooHR"].map(sys => (
              <div key={sys} style={{ fontSize: 12, color: COLORS.textSecondary, display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span>{sys}</span><span style={{ color: COLORS.teal }}>✓ Pass</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Category scores */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 18 }}>Score Breakdown</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 24px" }}>
              {scores.map(s => (
                <div key={s.label}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{s.label}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: s.color }}>{s.score}</span>
                  </div>
                  <ProgressBar value={s.score} color={s.color} />
                </div>
              ))}
            </div>
          </div>

          {/* Keywords */}
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Keyword Analysis</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {keywords.map(k => (
                <div key={k.word} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: k.found ? COLORS.tealDim : COLORS.redDim, borderRadius: 8, border: `1px solid ${k.found ? COLORS.teal + "30" : COLORS.red + "30"}` }}>
                  <Icon name={k.found ? "check" : "close"} size={13} color={k.found ? COLORS.teal : COLORS.red} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textPrimary }}>{k.word}</div>
                    <div style={{ fontSize: 10, color: COLORS.textMuted }}>{k.found ? `Found ${k.count}x` : `Missing — ${k.importance}`}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── JOB MATCHING ─────────────────────────────────────────────────────────────
const JobMatching = ({ onNav }) => {
  const [filter, setFilter] = useState("All");
  const jobs = [
    { title: "Staff Software Engineer", company: "Notion", location: "Remote", salary: "₹42–55 LPA", match: 94, tags: ["React", "Node.js", "TypeScript"], type: "Remote", logo: "N", accentColor: "#000" },
    { title: "Senior Backend Engineer", company: "Razorpay", location: "Bangalore", salary: "₹35–45 LPA", match: 88, tags: ["Go", "PostgreSQL", "AWS"], type: "Hybrid", logo: "R", accentColor: "#2E5CE6" },
    { title: "Principal Engineer", company: "Flipkart", location: "Bangalore", salary: "₹50–65 LPA", match: 85, tags: ["Java", "Kafka", "Kubernetes"], type: "On-site", logo: "F", accentColor: "#2874F0" },
    { title: "ML Platform Engineer", company: "Google", location: "Hyderabad", salary: "₹55–75 LPA", match: 81, tags: ["Python", "TensorFlow", "GCP"], type: "Hybrid", logo: "G", accentColor: "#EA4335" },
    { title: "Engineering Manager", company: "Swiggy", location: "Bangalore", salary: "₹40–52 LPA", match: 78, tags: ["Leadership", "React", "AWS"], type: "On-site", logo: "S", accentColor: "#FC8019" },
    { title: "Tech Lead", company: "Meesho", location: "Remote", salary: "₹38–48 LPA", match: 75, tags: ["Node.js", "MongoDB", "Redis"], type: "Remote", logo: "M", accentColor: "#9B59B6" },
  ];

  const filtered = filter === "All" ? jobs : jobs.filter(j => j.type === filter);

  return (
    <div>
      <PageHeader title="Job Matching" subtitle={`${jobs.length} roles matched to your profile`} />
      <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
        {["All", "Remote", "Hybrid", "On-site"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            background: filter === f ? COLORS.accent : "transparent", color: filter === f ? "#fff" : COLORS.textSecondary,
            border: `1px solid ${filter === f ? COLORS.accent : COLORS.border}`, padding: "7px 16px", borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "'DM Sans', sans-serif"
          }}>{f}</button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {filtered.map(job => (
          <div key={job.title + job.company} style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 22, transition: "border-color 0.2s", cursor: "pointer" }}>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 14 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: job.accentColor + "22", border: `1px solid ${job.accentColor}33`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700, color: job.accentColor, flexShrink: 0 }}>{job.logo}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>{job.title}</div>
                <div style={{ fontSize: 12, color: COLORS.textSecondary }}>{job.company} · {job.location}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 20, fontWeight: 700, color: job.match >= 90 ? COLORS.teal : job.match >= 80 ? COLORS.accent : COLORS.amber }}>{job.match}%</div>
                <div style={{ fontSize: 10, color: COLORS.textMuted }}>match</div>
              </div>
            </div>
            <ProgressBar value={job.match} color={job.match >= 90 ? COLORS.teal : job.match >= 80 ? COLORS.accent : COLORS.amber} height={4} />
            <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", gap: 6 }}>
                {job.tags.map(t => <Badge key={t}>{t}</Badge>)}
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textSecondary }}>{job.salary}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── SKILL GAP ────────────────────────────────────────────────────────────────
const SkillGap = ({ onNav }) => {
  const skills = [
    { name: "React / Next.js", current: 90, required: 85, category: "Frontend" },
    { name: "TypeScript", current: 82, required: 88, category: "Frontend" },
    { name: "Node.js", current: 78, required: 80, category: "Backend" },
    { name: "Kubernetes", current: 20, required: 75, category: "DevOps" },
    { name: "Go / Golang", current: 15, required: 70, category: "Backend" },
    { name: "Terraform", current: 30, required: 65, category: "DevOps" },
    { name: "AWS", current: 65, required: 80, category: "Cloud" },
    { name: "System Design", current: 72, required: 85, category: "Architecture" },
  ];

  const courses = [
    { title: "Kubernetes for Developers", provider: "Linux Foundation", duration: "3 weeks", priority: "High" },
    { title: "Go Programming Language", provider: "Coursera", duration: "6 weeks", priority: "High" },
    { title: "HashiCorp Terraform", provider: "Udemy", duration: "4 weeks", priority: "Medium" },
    { title: "AWS Solutions Architect", provider: "A Cloud Guru", duration: "8 weeks", priority: "Medium" },
  ];

  return (
    <div>
      <PageHeader title="Skill Gap Analysis" subtitle="Compare your skills against market requirements for Staff Engineer roles" />
      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 20 }}>
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 20 }}>Skill Comparison</div>
          <div style={{ display: "flex", gap: 16, marginBottom: 16, fontSize: 11, color: COLORS.textSecondary }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS.accent, display: "inline-block" }} />Your level</span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS.border, display: "inline-block" }} />Required level</span>
          </div>
          {skills.map(skill => {
            const gap = skill.required - skill.current;
            return (
              <div key={skill.name} style={{ marginBottom: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <div>
                    <span style={{ fontSize: 13, fontWeight: 500, color: COLORS.textPrimary }}>{skill.name}</span>
                    <Badge color={COLORS.textMuted} bg="rgba(255,255,255,0.05)">{skill.category}</Badge>
                  </div>
                  {gap > 0 ? <Badge color={COLORS.red} bg={COLORS.redDim}>Gap: {gap}pts</Badge>
                    : <Badge color={COLORS.teal} bg={COLORS.tealDim}>✓ Met</Badge>}
                </div>
                <div style={{ position: "relative", height: 8 }}>
                  <ProgressBar value={skill.required} color="rgba(255,255,255,0.1)" height={8} />
                  <div style={{ position: "absolute", top: 0, left: 0, width: `${skill.current}%`, background: gap > 20 ? COLORS.red : gap > 0 ? COLORS.amber : COLORS.teal, height: 8, borderRadius: 4 }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: COLORS.textMuted, marginTop: 3 }}>
                  <span>Your level: {skill.current}/100</span><span>Required: {skill.required}/100</span>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24, marginBottom: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 4 }}>Readiness Score</div>
            <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 20 }}>for Staff Engineer roles</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ fontSize: 52, fontWeight: 700, color: COLORS.amber, fontFamily: "'Playfair Display', serif" }}>68%</div>
              <div style={{ flex: 1 }}>
                <ProgressBar value={68} color={COLORS.amber} height={10} />
                <div style={{ fontSize: 11, color: COLORS.textSecondary, marginTop: 6 }}>3 critical gaps to close</div>
              </div>
            </div>
          </div>

          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Recommended Courses</div>
            {courses.map(course => (
              <div key={course.title} style={{ padding: "12px 0", borderBottom: `1px solid ${COLORS.border}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textPrimary }}>{course.title}</div>
                  <Badge color={course.priority === "High" ? COLORS.red : COLORS.amber} bg={course.priority === "High" ? COLORS.redDim : COLORS.amberDim}>{course.priority}</Badge>
                </div>
                <div style={{ fontSize: 11, color: COLORS.textMuted }}>{course.provider} · {course.duration}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── ANALYTICS ────────────────────────────────────────────────────────────────
const Analytics = () => {
  const months = ["Aug", "Sep", "Oct", "Nov", "Dec", "Jan"];
  const scores = [62, 68, 71, 75, 82, 89];
  const maxScore = 100;
  const chartH = 160;

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Track your career progress and resume performance over time" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 20 }}>
        <StatCard label="Profile Views" value="342" change={28} icon="trending" accent={COLORS.accent} />
        <StatCard label="Applications" value="18" change={15} icon="briefcase" accent={COLORS.teal} />
        <StatCard label="Interview Rate" value="44%" change={18} icon="award" accent={COLORS.amber} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 20 }}>
        {/* Score trend chart */}
        <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 4 }}>ATS Score Trend</div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 24 }}>Last 6 months</div>
          <div style={{ position: "relative", height: chartH + 40 }}>
            {/* Grid lines */}
            {[0, 25, 50, 75, 100].map(v => (
              <div key={v} style={{ position: "absolute", left: 0, right: 0, bottom: 32 + (v / maxScore) * chartH, borderTop: "1px dashed rgba(255,255,255,0.05)", display: "flex", alignItems: "center" }}>
                <span style={{ fontSize: 10, color: COLORS.textMuted, marginLeft: 0, width: 24 }}>{v}</span>
              </div>
            ))}
            {/* Bars */}
            <div style={{ display: "flex", gap: 12, alignItems: "flex-end", height: "100%", paddingBottom: 32, paddingLeft: 30 }}>
              {scores.map((score, i) => (
                <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                  <div style={{ fontSize: 11, color: i === scores.length - 1 ? COLORS.teal : COLORS.textSecondary, fontWeight: i === scores.length - 1 ? 600 : 400 }}>{score}</div>
                  <div style={{ width: "100%", height: (score / maxScore) * chartH, background: i === scores.length - 1 ? `linear-gradient(180deg, ${COLORS.teal}, ${COLORS.teal}88)` : `linear-gradient(180deg, ${COLORS.accent}88, ${COLORS.accent}44)`, borderRadius: "6px 6px 0 0", transition: "height 0.5s" }} />
                  <div style={{ fontSize: 11, color: COLORS.textSecondary }}>{months[i]}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Top Performing Keywords</div>
            {[{ word: "React", pct: 92 }, { word: "TypeScript", pct: 88 }, { word: "Node.js", pct: 84 }, { word: "AWS", pct: 71 }].map(k => (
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
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 16 }}>Application Funnel</div>
            {[{ stage: "Applied", count: 18, color: COLORS.accent }, { stage: "Screened", count: 11, color: COLORS.amber }, { stage: "Interviewed", count: 8, color: COLORS.teal }, { stage: "Offer", count: 2, color: "#A78BFA" }].map(s => (
              <div key={s.stage} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{s.stage}</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 80, height: 6, background: "rgba(255,255,255,0.06)", borderRadius: 3, overflow: "hidden" }}>
                    <div style={{ width: `${(s.count / 18) * 100}%`, height: "100%", background: s.color, borderRadius: 3 }} />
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
const CareerRecs = () => {
  const recs = [
    {
      title: "Target Staff Engineer roles now",
      desc: "Your experience level and technical breadth qualify you for Staff roles. Close the Kubernetes gap first — it appears in 78% of Staff Engineer JDs.",
      impact: "High Impact", icon: "star", color: COLORS.accent,
      actions: ["Update resume headline to 'Staff Software Engineer'", "Add Kubernetes to skills after completing course", "Apply to Notion, Linear, and Vercel"],
    },
    {
      title: "Transition into ML Platform Engineering",
      desc: "Growing intersection of your backend expertise + rising ML infrastructure demand. 40% salary premium over pure backend roles.",
      impact: "High Growth", icon: "brain", color: COLORS.teal,
      actions: ["Complete AWS ML Specialty certification", "Build a personal ML ops project on GitHub", "Target companies: Cohere, Hugging Face, Weights & Biases"],
    },
    {
      title: "Build a technical content presence",
      desc: "Engineers with 5K+ LinkedIn followers get 3× more recruiter outreach. Your expertise in distributed systems is highly shareable content.",
      impact: "Long-term", icon: "trending", color: COLORS.amber,
      actions: ["Write 2 technical articles per month on LinkedIn", "Share open-source contributions publicly", "Speak at JSConf India or RubyConf"],
    },
  ];

  return (
    <div>
      <PageHeader title="Career Recommendations" subtitle="AI-curated strategies based on your profile, market trends, and goals" />
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {recs.map(rec => (
          <div key={rec.title} style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 28, display: "grid", gridTemplateColumns: "1fr auto", gap: 24 }}>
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
              <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textMuted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>Action Steps</div>
              {rec.actions.map((a, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 6 }}>
                  <div style={{ width: 18, height: 18, borderRadius: 5, border: `1px solid ${rec.color}55`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                    <span style={{ fontSize: 9, color: rec.color, fontWeight: 700 }}>{i + 1}</span>
                  </div>
                  <span style={{ fontSize: 13, color: COLORS.textSecondary }}>{a}</span>
                </div>
              ))}
            </div>
            <div style={{ minWidth: 100, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}>
              <Btn variant="outline" style={{ borderColor: rec.color, color: rec.color, padding: "8px 16px", fontSize: 12 }}>Save Plan</Btn>
              <Btn variant="ghost" style={{ padding: "8px 16px", fontSize: 12 }}>Dismiss</Btn>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── USER PROFILE ─────────────────────────────────────────────────────────────
const UserProfile = () => {
  const [name, setName] = useState("Arjun Kumar");
  const [title, setTitle] = useState("Senior Software Engineer");
  const [email, setEmail] = useState("arjun.kumar@gmail.com");
  const [location, setLocation] = useState("Bangalore, India");
  const [saved, setSaved] = useState(false);

  const handleSave = () => { setSaved(true); setTimeout(() => setSaved(false), 2000); };

  return (
    <div>
      <PageHeader title="User Profile" subtitle="Manage your account and career preferences" />
      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 20 }}>
        {/* Avatar card */}
        <div>
          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 28, textAlign: "center", marginBottom: 16 }}>
            <div style={{ width: 80, height: 80, borderRadius: 22, background: `linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700, color: "#fff", marginBottom: 16 }}>AK</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary }}>{name}</div>
            <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>{title}</div>
            <div style={{ marginTop: 16 }}>
              <Badge color={COLORS.teal} bg={COLORS.tealDim}>Profile 92% complete</Badge>
            </div>
            <ProgressBar value={92} color={COLORS.teal} height={4} />
          </div>

          <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 12 }}>Account Stats</div>
            {[{ label: "Resumes analyzed", value: "4" }, { label: "Jobs tracked", value: "18" }, { label: "Days active", value: "47" }, { label: "Plan", value: "Pro" }].map(s => (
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
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {["Staff Engineer", "Principal Engineer", "Engineering Manager", "Remote", "₹40L+", "Product-focused"].map(tag => (
                <span key={tag} style={{ background: COLORS.accentDim, color: COLORS.accent, fontSize: 12, padding: "5px 12px", borderRadius: 20, fontWeight: 500, cursor: "pointer" }}>{tag} ×</span>
              ))}
              <span style={{ background: "rgba(255,255,255,0.04)", color: COLORS.textMuted, fontSize: 12, padding: "5px 12px", borderRadius: 20, cursor: "pointer", border: `1px dashed ${COLORS.border}` }}>+ Add preference</span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            <Btn variant="primary" onClick={handleSave} style={{ minWidth: 130 }}>
              {saved ? "✓ Saved!" : "Save Changes"}
            </Btn>
            <Btn variant="ghost">Cancel</Btn>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── ROOT ─────────────────────────────────────────────────────────────────────
const APP_SCREENS = ["dashboard", "upload", "resume", "ats", "jobs", "skills", "analytics", "career", "profile"];

export default function App() {
  const [screen, setScreen] = useState("landing");
  const [resumeData, setResumeData] = useState(null);

  const navigateTo = (s) => setScreen(s);
  const isApp = APP_SCREENS.includes(screen);

  return (
    <>
      <style>{css}</style>
      {screen === "landing" && <LandingPage onNavigate={navigateTo} />}
      {screen === "login" && <LoginPage onNavigate={navigateTo} />}
      {screen === "register" && <RegisterPage onNavigate={navigateTo} />}
      {isApp && <AppLayout screen={screen} onNav={navigateTo} resumeData={resumeData} setResumeData={setResumeData} />}
    </>
  );
}
