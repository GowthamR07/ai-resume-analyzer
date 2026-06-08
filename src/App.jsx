import { useState, useEffect, useRef } from "react";

// ─── Design Tokens ───────────────────────────────────────────────────────────
const COLORS = {
  bg: "#070B14",
  surface: "#0E1525",
  card: "#131C30",
  border: "#1E2D4A",
  accent: "#4F8EF7",
  accentGlow: "#4F8EF733",
  teal: "#00D4B4",
  tealGlow: "#00D4B433",
  gold: "#F4C542",
  red: "#F75A5A",
  green: "#3DD68C",
  textPrimary: "#E8EDF8",
  textSecondary: "#7A90B8",
  textMuted: "#3D5070",
};

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;500;600;700;800&family=DM+Sans:wght@300;400;500;600&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'DM Sans', sans-serif; background: ${COLORS.bg}; color: ${COLORS.textPrimary}; min-height: 100vh; }
  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: ${COLORS.bg}; }
  ::-webkit-scrollbar-thumb { background: ${COLORS.border}; border-radius: 2px; }
  h1,h2,h3,h4,h5 { font-family: 'Syne', sans-serif; }
  @keyframes fadeUp { from { opacity:0; transform:translateY(20px); } to { opacity:1; transform:translateY(0); } }
  @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:.5; } }
  @keyframes shimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes glow { 0%,100% { box-shadow: 0 0 20px ${COLORS.accentGlow}; } 50% { box-shadow: 0 0 40px ${COLORS.accent}44; } }
  .fade-up { animation: fadeUp .5s ease both; }
  .fade-up-1 { animation: fadeUp .5s .1s ease both; }
  .fade-up-2 { animation: fadeUp .5s .2s ease both; }
  .fade-up-3 { animation: fadeUp .5s .3s ease both; }
  .fade-up-4 { animation: fadeUp .5s .4s ease both; }
  button { cursor: pointer; font-family: 'DM Sans', sans-serif; border: none; outline: none; }
  input, textarea { font-family: 'DM Sans', sans-serif; }
`;

// ─── Icons ────────────────────────────────────────────────────────────────────
const Icon = ({ name, size = 18, color = "currentColor" }) => {
  const icons = {
    home: "M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z M9 21V12h6v9",
    chart: "M3 3v18h18 M7 16l4-4 4 4 4-8",
    user: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8z",
    upload: "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4 M17 8l-5-5-5 5 M12 3v12",
    briefcase: "M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2",
    star: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
    zap: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
    target: "M22 12A10 10 0 1112 2 M22 12a10 10 0 00-10-10 M15 12a3 3 0 11-6 0 3 3 0 016 0z",
    logout: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4 M16 17l5-5-5-5 M21 12H9",
    settings: "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z",
    bell: "M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 01-3.46 0",
    check: "M20 6L9 17l-5-5",
    x: "M18 6L6 18 M6 6l12 12",
    arrow: "M5 12h14 M12 5l7 7-7 7",
    plus: "M12 5v14 M5 12h14",
    eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M12 9a3 3 0 100 6 3 3 0 000-6z",
    file: "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6",
    brain: "M9.5 2A2.5 2.5 0 017 4.5v0A2.5 2.5 0 009.5 7h5A2.5 2.5 0 0017 4.5v0A2.5 2.5 0 0014.5 2h-5z M7 4.5A4.5 4.5 0 002.5 9v0A4.5 4.5 0 007 13.5 M17 4.5A4.5 4.5 0 0121.5 9v0A4.5 4.5 0 0117 13.5 M7 13.5V18a3 3 0 006 0v-4.5 M17 13.5V18a3 3 0 01-6 0",
    trending: "M23 6l-9.5 9.5-5-5L1 18",
    award: "M12 15a7 7 0 100-14 7 7 0 000 14z M8.21 13.89L7 23l5-3 5 3-1.21-9.12",
    grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]?.split(" M").map((d, i) => <path key={i} d={i === 0 ? d : "M" + d} />)}
    </svg>
  );
};

// ─── Shared Components ────────────────────────────────────────────────────────
const Badge = ({ children, color = COLORS.accent }) => (
  <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"3px 10px", borderRadius:20, fontSize:11, fontWeight:600, letterSpacing:.5, background: color + "22", color, border:`1px solid ${color}44` }}>
    {children}
  </span>
);

const Card = ({ children, style = {}, glow = false }) => (
  <div style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius:16, padding:24, ...(glow ? { boxShadow:`0 0 30px ${COLORS.accentGlow}`, animation:"glow 3s ease infinite" } : {}), ...style }}>
    {children}
  </div>
);

const CircleScore = ({ score, size = 100, color = COLORS.accent, label }) => {
  const r = (size / 2) - 10;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  return (
    <div style={{ textAlign:"center" }}>
      <svg width={size} height={size} style={{ transform:"rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={COLORS.border} strokeWidth={8} />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={8} strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" style={{ transition:"stroke-dasharray 1s ease" }} />
      </svg>
      <div style={{ marginTop:-size/2-8, paddingBottom:size/2-8, fontSize:size*0.22, fontWeight:700, fontFamily:"Syne, sans-serif", color }}>{score}</div>
      {label && <div style={{ fontSize:11, color:COLORS.textMuted, marginTop:4 }}>{label}</div>}
    </div>
  );
};

const ProgressBar = ({ value, color = COLORS.accent, label, showValue = true }) => (
  <div style={{ marginBottom:12 }}>
    {(label || showValue) && (
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6, fontSize:13 }}>
        <span style={{ color:COLORS.textSecondary }}>{label}</span>
        {showValue && <span style={{ color, fontWeight:600 }}>{value}%</span>}
      </div>
    )}
    <div style={{ height:6, background:COLORS.border, borderRadius:3, overflow:"hidden" }}>
      <div style={{ height:"100%", width:`${value}%`, background:`linear-gradient(90deg, ${color}, ${color}bb)`, borderRadius:3, transition:"width 1s ease" }} />
    </div>
  </div>
);

const Btn = ({ children, variant="primary", onClick, style={}, icon }) => {
  const styles = {
    primary: { background:`linear-gradient(135deg, ${COLORS.accent}, #7B6EF6)`, color:"#fff", padding:"12px 24px", borderRadius:10, fontWeight:600, fontSize:14, display:"flex", alignItems:"center", gap:8 },
    secondary: { background:"transparent", color:COLORS.accent, border:`1px solid ${COLORS.accent}`, padding:"11px 24px", borderRadius:10, fontWeight:600, fontSize:14, display:"flex", alignItems:"center", gap:8 },
    ghost: { background:COLORS.surface, color:COLORS.textSecondary, padding:"11px 24px", borderRadius:10, fontWeight:500, fontSize:14, display:"flex", alignItems:"center", gap:8 },
    teal: { background:`linear-gradient(135deg, ${COLORS.teal}, #00B4D8)`, color:COLORS.bg, padding:"12px 24px", borderRadius:10, fontWeight:600, fontSize:14, display:"flex", alignItems:"center", gap:8 },
  };
  return (
    <button onClick={onClick} style={{ ...styles[variant], transition:"all .2s", ...style }}
      onMouseEnter={e => e.currentTarget.style.filter="brightness(1.1)"}
      onMouseLeave={e => e.currentTarget.style.filter="brightness(1)"}>
      {icon && <Icon name={icon} size={16} />}{children}
    </button>
  );
};

const Input = ({ label, type="text", placeholder, value, onChange, icon }) => (
  <div style={{ marginBottom:16 }}>
    {label && <label style={{ display:"block", fontSize:13, fontWeight:500, color:COLORS.textSecondary, marginBottom:8 }}>{label}</label>}
    <div style={{ position:"relative" }}>
      {icon && <span style={{ position:"absolute", left:12, top:"50%", transform:"translateY(-50%)", color:COLORS.textMuted }}><Icon name={icon} size={16} /></span>}
      <input type={type} placeholder={placeholder} value={value} onChange={onChange}
        style={{ width:"100%", background:COLORS.surface, border:`1px solid ${COLORS.border}`, borderRadius:10, padding:`12px ${icon?"12px 12px 36px":"12px"}`, color:COLORS.textPrimary, fontSize:14, outline:"none", transition:"border-color .2s", paddingLeft: icon ? 40 : 12 }}
        onFocus={e => e.target.style.borderColor=COLORS.accent}
        onBlur={e => e.target.style.borderColor=COLORS.border} />
    </div>
  </div>
);

// ─── Sidebar ──────────────────────────────────────────────────────────────────
const navItems = [
  { id:"dashboard", icon:"home", label:"Dashboard" },
  { id:"upload", icon:"upload", label:"Upload Resume" },
  { id:"analysis", icon:"file", label:"Resume Analysis" },
  { id:"ats", icon:"target", label:"ATS Score" },
  { id:"jobs", icon:"briefcase", label:"Job Matching" },
  { id:"skills", icon:"zap", label:"Skill Gap" },
  { id:"analytics", icon:"chart", label:"Analytics" },
  { id:"recommendations", icon:"star", label:"Recommendations" },
  { id:"profile", icon:"user", label:"Profile" },
];

const Sidebar = ({ page, setPage }) => (
  <div style={{ width:220, background:COLORS.surface, borderRight:`1px solid ${COLORS.border}`, height:"100vh", display:"flex", flexDirection:"column", position:"fixed", left:0, top:0, zIndex:100 }}>
    <div style={{ padding:"24px 20px", borderBottom:`1px solid ${COLORS.border}` }}>
      <div style={{ display:"flex", alignItems:"center", gap:10 }}>
        <div style={{ width:34, height:34, borderRadius:10, background:`linear-gradient(135deg, ${COLORS.accent}, #7B6EF6)`, display:"flex", alignItems:"center", justifyContent:"center" }}>
          <Icon name="brain" size={18} color="#fff" />
        </div>
        <div>
          <div style={{ fontFamily:"Syne, sans-serif", fontWeight:700, fontSize:15 }}>Lumina AI</div>
          <div style={{ fontSize:10, color:COLORS.textMuted, letterSpacing:.5 }}>CAREER OPTIMIZER</div>
        </div>
      </div>
    </div>
    <nav style={{ flex:1, padding:"16px 12px", overflowY:"auto" }}>
      {navItems.map(item => (
        <button key={item.id} onClick={() => setPage(item.id)}
          style={{ width:"100%", display:"flex", alignItems:"center", gap:10, padding:"10px 12px", borderRadius:10, marginBottom:2, background: page===item.id ? COLORS.accentGlow : "transparent", color: page===item.id ? COLORS.accent : COLORS.textSecondary, border: page===item.id ? `1px solid ${COLORS.accent}33` : "1px solid transparent", fontSize:13, fontWeight: page===item.id ? 600 : 400, transition:"all .15s", cursor:"pointer" }}
          onMouseEnter={e => { if(page!==item.id) { e.currentTarget.style.background=COLORS.card; e.currentTarget.style.color=COLORS.textPrimary; } }}
          onMouseLeave={e => { if(page!==item.id) { e.currentTarget.style.background="transparent"; e.currentTarget.style.color=COLORS.textSecondary; } }}>
          <Icon name={item.icon} size={16} color={page===item.id ? COLORS.accent : "currentColor"} />
          {item.label}
        </button>
      ))}
    </nav>
    <div style={{ padding:"16px 20px", borderTop:`1px solid ${COLORS.border}` }}>
      <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:12 }}>
        <div style={{ width:32, height:32, borderRadius:"50%", background:`linear-gradient(135deg, ${COLORS.teal}, ${COLORS.accent})`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:700, color:COLORS.bg }}>A</div>
        <div>
          <div style={{ fontSize:13, fontWeight:500 }}>Alex Johnson</div>
          <div style={{ fontSize:11, color:COLORS.textMuted }}>Pro Plan</div>
        </div>
      </div>
    </div>
  </div>
);

// ─── Landing Page ─────────────────────────────────────────────────────────────
const LandingPage = ({ setPage }) => (
  <div style={{ minHeight:"100vh", background:`radial-gradient(ellipse at 50% 0%, ${COLORS.accent}11 0%, ${COLORS.bg} 60%)` }}>
    <nav style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"20px 60px", borderBottom:`1px solid ${COLORS.border}` }}>
      <div style={{ display:"flex", alignItems:"center", gap:10 }}>
        <div style={{ width:36, height:36, borderRadius:10, background:`linear-gradient(135deg, ${COLORS.accent}, #7B6EF6)`, display:"flex", alignItems:"center", justifyContent:"center" }}><Icon name="brain" size={20} color="#fff" /></div>
        <span style={{ fontFamily:"Syne, sans-serif", fontWeight:800, fontSize:20 }}>Lumina AI</span>
      </div>
      <div style={{ display:"flex", gap:12 }}>
        <Btn variant="ghost" onClick={() => setPage("login")}>Log in</Btn>
        <Btn variant="primary" onClick={() => setPage("register")}>Get Started</Btn>
      </div>
    </nav>
    <div style={{ maxWidth:900, margin:"0 auto", textAlign:"center", padding:"100px 40px 60px" }}>
      <div className="fade-up"><Badge color={COLORS.teal}>✦ AI-Powered Career Intelligence</Badge></div>
      <h1 className="fade-up-1" style={{ fontSize:64, fontWeight:800, lineHeight:1.1, margin:"24px 0 20px", background:`linear-gradient(135deg, ${COLORS.textPrimary}, ${COLORS.accent})`, WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>
        Land Your Dream Job<br/>with AI Precision
      </h1>
      <p className="fade-up-2" style={{ fontSize:18, color:COLORS.textSecondary, lineHeight:1.7, maxWidth:580, margin:"0 auto 40px" }}>
        Optimize your resume for ATS systems, identify skill gaps, and discover perfectly matched opportunities — all powered by advanced AI.
      </p>
      <div className="fade-up-3" style={{ display:"flex", gap:12, justifyContent:"center" }}>
        <Btn variant="primary" onClick={() => setPage("register")} icon="arrow" style={{ padding:"14px 32px", fontSize:15 }}>Start Free Analysis</Btn>
        <Btn variant="secondary" onClick={() => setPage("dashboard")} icon="eye" style={{ padding:"14px 32px", fontSize:15 }}>View Demo</Btn>
      </div>
    </div>
    <div className="fade-up-4" style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:20, maxWidth:900, margin:"0 auto", padding:"0 40px 80px" }}>
      {[
        { icon:"target", title:"ATS Optimization", desc:"Score 90+ on any ATS with our AI-driven keyword optimization engine.", color:COLORS.accent },
        { icon:"zap", title:"Skill Gap Analysis", desc:"Pinpoint exactly which skills to learn to qualify for your target role.", color:COLORS.teal },
        { icon:"briefcase", title:"Smart Job Match", desc:"AI curates opportunities with 95% match accuracy based on your profile.", color:COLORS.gold },
      ].map((f, i) => (
        <Card key={i} style={{ textAlign:"center" }}>
          <div style={{ width:52, height:52, borderRadius:14, background:f.color+"22", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px" }}><Icon name={f.icon} size={24} color={f.color} /></div>
          <h3 style={{ fontWeight:700, marginBottom:8, fontSize:16 }}>{f.title}</h3>
          <p style={{ color:COLORS.textSecondary, fontSize:13, lineHeight:1.6 }}>{f.desc}</p>
        </Card>
      ))}
    </div>
  </div>
);

// ─── Auth Pages ───────────────────────────────────────────────────────────────
const AuthCard = ({ title, subtitle, children }) => (
  <div style={{ minHeight:"100vh", display:"flex", alignItems:"center", justifyContent:"center", background:`radial-gradient(ellipse at 50% 0%, ${COLORS.accent}11 0%, ${COLORS.bg} 60%)` }}>
    <div className="fade-up" style={{ width:"100%", maxWidth:440, padding:40 }}>
      <div style={{ textAlign:"center", marginBottom:32 }}>
        <div style={{ width:52, height:52, borderRadius:14, background:`linear-gradient(135deg, ${COLORS.accent}, #7B6EF6)`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px" }}><Icon name="brain" size={26} color="#fff" /></div>
        <h1 style={{ fontWeight:800, fontSize:26, marginBottom:6 }}>{title}</h1>
        <p style={{ color:COLORS.textSecondary, fontSize:14 }}>{subtitle}</p>
      </div>
      <Card>{children}</Card>
    </div>
  </div>
);

const LoginPage = ({ setPage }) => {
  const [email, setEmail] = useState("alex@example.com");
  const [pass, setPass] = useState("••••••••");
  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your Lumina AI account">
      <Input label="Email" icon="user" placeholder="you@email.com" value={email} onChange={e=>setEmail(e.target.value)} />
      <Input label="Password" type="password" icon="eye" placeholder="••••••••" value={pass} onChange={e=>setPass(e.target.value)} />
      <Btn variant="primary" onClick={() => setPage("dashboard")} style={{ width:"100%", justifyContent:"center", marginTop:8 }}>Sign In</Btn>
      <div style={{ textAlign:"center", marginTop:20, fontSize:13, color:COLORS.textSecondary }}>
        Don't have an account? <span style={{ color:COLORS.accent, cursor:"pointer" }} onClick={() => setPage("register")}>Create one</span>
      </div>
    </AuthCard>
  );
};

const RegisterPage = ({ setPage }) => (
  <AuthCard title="Create Account" subtitle="Start optimizing your career with AI">
    <Input label="Full Name" icon="user" placeholder="Alex Johnson" />
    <Input label="Email" placeholder="you@email.com" />
    <Input label="Password" type="password" placeholder="Min 8 characters" />
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:16 }}>
      {["Software Engineer","Product Manager","Data Scientist","Designer"].map(r => (
        <div key={r} style={{ padding:"10px 14px", borderRadius:8, border:`1px solid ${COLORS.border}`, fontSize:12, color:COLORS.textSecondary, cursor:"pointer", textAlign:"center" }}
          onMouseEnter={e=>{e.currentTarget.style.borderColor=COLORS.accent;e.currentTarget.style.color=COLORS.accent;}}
          onMouseLeave={e=>{e.currentTarget.style.borderColor=COLORS.border;e.currentTarget.style.color=COLORS.textSecondary;}}>
          {r}
        </div>
      ))}
    </div>
    <Btn variant="primary" onClick={() => setPage("dashboard")} style={{ width:"100%", justifyContent:"center" }}>Create Account</Btn>
    <div style={{ textAlign:"center", marginTop:16, fontSize:13, color:COLORS.textSecondary }}>
      Already have an account? <span style={{ color:COLORS.accent, cursor:"pointer" }} onClick={() => setPage("login")}>Sign in</span>
    </div>
  </AuthCard>
);

// ─── Dashboard ────────────────────────────────────────────────────────────────
const DashboardPage = ({ setPage }) => {
  const stats = [
    { label:"ATS Score", value:"87", unit:"%", delta:"+5", icon:"target", color:COLORS.accent },
    { label:"Job Matches", value:"24", unit:"", delta:"+8", icon:"briefcase", color:COLORS.teal },
    { label:"Skills Gap", value:"6", unit:" missing", delta:"-2", icon:"zap", color:COLORS.gold },
    { label:"Profile Strength", value:"82", unit:"%", delta:"+12", icon:"award", color:COLORS.green },
  ];
  return (
    <div>
      <div style={{ marginBottom:28 }}>
        <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Good morning, Alex 👋</h1>
        <p className="fade-up-1" style={{ color:COLORS.textSecondary }}>Your resume is performing well. Here's today's overview.</p>
      </div>
      <div className="fade-up-1" style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:16, marginBottom:24 }}>
        {stats.map((s,i) => (
          <Card key={i} style={{ padding:20 }}>
            <div style={{ display:"flex", justifyContent:"space-between", marginBottom:12 }}>
              <div style={{ width:40, height:40, borderRadius:10, background:s.color+"22", display:"flex", alignItems:"center", justifyContent:"center" }}><Icon name={s.icon} size={18} color={s.color} /></div>
              <Badge color={s.color}>↑ {s.delta}</Badge>
            </div>
            <div style={{ fontSize:30, fontWeight:800, fontFamily:"Syne, sans-serif", color:s.color }}>{s.value}<span style={{ fontSize:14, color:COLORS.textMuted }}>{s.unit}</span></div>
            <div style={{ fontSize:12, color:COLORS.textSecondary, marginTop:4 }}>{s.label}</div>
          </Card>
        ))}
      </div>
      <div className="fade-up-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }}>
        <Card>
          <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>ATS Performance</h3>
          {[["Software Engineer — Google","92%",COLORS.green],["Product Manager — Meta","78%",COLORS.accent],["Data Analyst — Netflix","71%",COLORS.gold]].map(([r,s,c],i) => (
            <div key={i} style={{ marginBottom:14 }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6, fontSize:13 }}>
                <span style={{ color:COLORS.textSecondary }}>{r}</span>
                <span style={{ color:c, fontWeight:600 }}>{s}</span>
              </div>
              <ProgressBar value={parseInt(s)} color={c} showValue={false} />
            </div>
          ))}
          <Btn variant="secondary" onClick={()=>setPage("ats")} style={{ marginTop:8, justifyContent:"center" }} icon="arrow">Full ATS Report</Btn>
        </Card>
        <Card>
          <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Top Job Matches</h3>
          {[
            { title:"Senior Software Engineer", co:"Stripe", match:95, tag:"Remote" },
            { title:"Full Stack Developer", co:"Vercel", match:88, tag:"NYC" },
            { title:"Backend Engineer", co:"Figma", match:84, tag:"SF" },
          ].map((j,i) => (
            <div key={i} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 0", borderBottom: i<2 ? `1px solid ${COLORS.border}` : "none" }}>
              <div>
                <div style={{ fontSize:14, fontWeight:500 }}>{j.title}</div>
                <div style={{ fontSize:12, color:COLORS.textMuted, marginTop:2 }}>{j.co} · {j.tag}</div>
              </div>
              <Badge color={j.match>=90?COLORS.green:COLORS.accent}>{j.match}% match</Badge>
            </div>
          ))}
          <Btn variant="secondary" onClick={()=>setPage("jobs")} style={{ marginTop:8, justifyContent:"center" }} icon="arrow">View All Jobs</Btn>
        </Card>
      </div>
    </div>
  );
};

// ─── Upload Resume ─────────────────────────────────────────────────────────────
const UploadPage = ({ setPage }) => {
  const [dragging, setDragging] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [progress, setProgress] = useState(0);
  const handleDrop = () => {
    setDragging(false); setUploaded(true);
    let p = 0;
    const t = setInterval(() => { p += 10; setProgress(p); if(p>=100) { clearInterval(t); setTimeout(()=>setPage("analysis"),800); }}, 100);
  };
  return (
    <div>
      <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Upload Resume</h1>
      <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>Upload your resume to get AI-powered analysis and optimization.</p>
      {!uploaded ? (
        <Card className="fade-up-2" style={{ maxWidth:600 }}>
          <div onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={handleDrop}
            style={{ border:`2px dashed ${dragging?COLORS.accent:COLORS.border}`, borderRadius:14, padding:60, textAlign:"center", transition:"all .2s", background: dragging?COLORS.accentGlow:"transparent" }}>
            <div style={{ width:64, height:64, borderRadius:16, background:COLORS.accentGlow, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px" }}><Icon name="upload" size={28} color={COLORS.accent} /></div>
            <h3 style={{ fontWeight:700, marginBottom:8 }}>Drop your resume here</h3>
            <p style={{ color:COLORS.textSecondary, fontSize:14, marginBottom:20 }}>Supports PDF, DOCX, TXT — max 10MB</p>
            <Btn variant="primary" onClick={handleDrop} icon="upload">Browse Files</Btn>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12, marginTop:20 }}>
            {[["PDF","Best format",COLORS.accent],["DOCX","Word document",COLORS.teal],["TXT","Plain text",COLORS.gold]].map(([f,d,c])=>(
              <div key={f} style={{ padding:14, borderRadius:10, background:COLORS.surface, textAlign:"center", border:`1px solid ${COLORS.border}` }}>
                <div style={{ fontSize:18, fontWeight:700, color:c, marginBottom:4 }}>.{f}</div>
                <div style={{ fontSize:11, color:COLORS.textMuted }}>{d}</div>
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <Card style={{ maxWidth:600, textAlign:"center", padding:40 }}>
          <div style={{ width:64, height:64, borderRadius:16, background:COLORS.tealGlow, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px" }}><Icon name="file" size={28} color={COLORS.teal} /></div>
          <h3 style={{ fontWeight:700, marginBottom:8 }}>resume_alex_johnson.pdf</h3>
          <p style={{ color:COLORS.textSecondary, fontSize:13, marginBottom:20 }}>Analyzing your resume...</p>
          <div style={{ height:6, background:COLORS.border, borderRadius:3, overflow:"hidden", marginBottom:8 }}>
            <div style={{ height:"100%", width:`${progress}%`, background:`linear-gradient(90deg,${COLORS.accent},${COLORS.teal})`, borderRadius:3, transition:"width .1s linear" }} />
          </div>
          <div style={{ fontSize:13, color:COLORS.textMuted }}>{progress}% — {progress<40?"Parsing document...":progress<70?"Extracting keywords...":"Running AI analysis..."}</div>
        </Card>
      )}
    </div>
  );
};

// ─── Resume Analysis ───────────────────────────────────────────────────────────
const AnalysisPage = () => {
  const sections = [
    { name:"Contact Information", score:100, issues:0, color:COLORS.green },
    { name:"Work Experience", score:88, issues:2, color:COLORS.accent },
    { name:"Skills Section", score:72, issues:3, color:COLORS.gold },
    { name:"Education", score:95, issues:1, color:COLORS.green },
    { name:"Summary/Objective", score:60, issues:4, color:COLORS.gold },
    { name:"Achievements", score:45, issues:5, color:COLORS.red },
  ];
  return (
    <div>
      <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Resume Analysis</h1>
      <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>Detailed AI breakdown of your resume's strengths and weaknesses.</p>
      <div className="fade-up-2" style={{ display:"grid", gridTemplateColumns:"1fr 320px", gap:20 }}>
        <div>
          <Card style={{ marginBottom:20 }}>
            <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Section Scores</h3>
            {sections.map((s,i)=>(
              <div key={i} style={{ marginBottom:16 }}>
                <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6, fontSize:13 }}>
                  <span>{s.name}</span>
                  <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                    {s.issues>0 && <Badge color={COLORS.gold}>{s.issues} issues</Badge>}
                    <span style={{ color:s.color, fontWeight:600 }}>{s.score}%</span>
                  </div>
                </div>
                <ProgressBar value={s.score} color={s.color} showValue={false} />
              </div>
            ))}
          </Card>
          <Card>
            <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>AI Recommendations</h3>
            {[
              { type:"critical", text:"Add quantifiable achievements to work experience (e.g., 'Increased performance by 40%')", icon:"x" },
              { type:"warning", text:"Summary section lacks industry keywords — add 'cloud architecture', 'distributed systems'", icon:"zap" },
              { type:"tip", text:"Reorder skills section — put most relevant technologies first", icon:"check" },
            ].map((r,i)=>(
              <div key={i} style={{ display:"flex", gap:12, padding:"12px 0", borderBottom: i<2?`1px solid ${COLORS.border}`:"none" }}>
                <div style={{ width:32, height:32, borderRadius:8, background:r.type==="critical"?COLORS.red+"22":r.type==="warning"?COLORS.gold+"22":COLORS.green+"22", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                  <Icon name={r.icon} size={14} color={r.type==="critical"?COLORS.red:r.type==="warning"?COLORS.gold:COLORS.green} />
                </div>
                <p style={{ fontSize:13, color:COLORS.textSecondary, lineHeight:1.5 }}>{r.text}</p>
              </div>
            ))}
          </Card>
        </div>
        <div>
          <Card style={{ textAlign:"center", marginBottom:20 }}>
            <h3 style={{ fontWeight:700, marginBottom:20, fontSize:15 }}>Overall Score</h3>
            <CircleScore score={76} size={140} color={COLORS.accent} label="Resume Strength" />
            <div style={{ marginTop:20 }}>
              <Badge color={COLORS.gold}>Room for improvement</Badge>
            </div>
          </Card>
          <Card>
            <h3 style={{ fontWeight:700, marginBottom:14, fontSize:15 }}>Top Keywords Found</h3>
            <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
              {["React","Node.js","Python","AWS","REST APIs","GraphQL","Docker","CI/CD","TypeScript","PostgreSQL"].map(k=>(
                <span key={k} style={{ padding:"4px 10px", borderRadius:20, fontSize:11, background:COLORS.accentGlow, color:COLORS.accent, border:`1px solid ${COLORS.accent}44` }}>{k}</span>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

// ─── ATS Score Breakdown ───────────────────────────────────────────────────────
const ATSPage = () => (
  <div>
    <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>ATS Score Breakdown</h1>
    <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>How your resume performs across different ATS systems and job descriptions.</p>
    <div className="fade-up-2" style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:16, marginBottom:24 }}>
      {[["Greenhouse","91%",COLORS.green],["Workday","83%",COLORS.accent],["Lever","78%",COLORS.gold]].map(([ats,score,color])=>(
        <Card key={ats} style={{ textAlign:"center" }}>
          <div style={{ fontSize:13, color:COLORS.textSecondary, marginBottom:12 }}>{ats} ATS</div>
          <CircleScore score={parseInt(score)} size={110} color={color} />
        </Card>
      ))}
    </div>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }}>
      <Card>
        <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Keyword Match by Category</h3>
        {[["Technical Skills","87%",COLORS.accent],["Soft Skills","72%",COLORS.teal],["Industry Terms","65%",COLORS.gold],["Action Verbs","91%",COLORS.green],["Certifications","50%",COLORS.red]].map(([cat,score,color])=>(
          <ProgressBar key={cat} label={cat} value={parseInt(score)} color={color} />
        ))}
      </Card>
      <Card>
        <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Missing High-Impact Keywords</h3>
        {[["Agile/Scrum","High impact",COLORS.red],["Kubernetes","High impact",COLORS.red],["System Design","Medium",COLORS.gold],["A/B Testing","Medium",COLORS.gold],["Data Pipelines","Low",COLORS.accent]].map(([kw,imp,color])=>(
          <div key={kw} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"10px 0", borderBottom:`1px solid ${COLORS.border}` }}>
            <div style={{ fontSize:13 }}>{kw}</div>
            <Badge color={color}>{imp}</Badge>
          </div>
        ))}
        <Btn variant="teal" style={{ width:"100%", justifyContent:"center", marginTop:16 }} icon="zap">Auto-Optimize Resume</Btn>
      </Card>
    </div>
  </div>
);

// ─── Job Matching ──────────────────────────────────────────────────────────────
const JobsPage = () => {
  const jobs = [
    { title:"Senior Software Engineer", company:"Stripe", location:"Remote", salary:"$160k–$220k", match:95, tags:["React","Node.js","Go"] },
    { title:"Full Stack Developer", company:"Vercel", location:"NYC / Remote", salary:"$140k–$190k", match:88, tags:["Next.js","TypeScript","AWS"] },
    { title:"Backend Engineer", company:"Figma", location:"San Francisco", salary:"$150k–$200k", match:84, tags:["Python","PostgreSQL","K8s"] },
    { title:"Platform Engineer", company:"Linear", location:"Remote", salary:"$130k–$175k", match:79, tags:["Go","Terraform","GCP"] },
    { title:"Staff Engineer", company:"Notion", location:"NYC", salary:"$180k–$240k", match:74, tags:["TypeScript","React","GraphQL"] },
  ];
  return (
    <div>
      <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Job Matching</h1>
      <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>AI-curated opportunities matched to your resume and career goals.</p>
      <div style={{ display:"flex", gap:12, marginBottom:20 }}>
        {["All Roles","Remote","Senior","Startup","FAANG"].map(f=>(
          <button key={f} style={{ padding:"8px 16px", borderRadius:20, fontSize:13, background:f==="All Roles"?COLORS.accentGlow:COLORS.surface, color:f==="All Roles"?COLORS.accent:COLORS.textSecondary, border:`1px solid ${f==="All Roles"?COLORS.accent:COLORS.border}`, cursor:"pointer" }}>{f}</button>
        ))}
      </div>
      <div style={{ display:"flex", flexDirection:"column", gap:12 }} className="fade-up-2">
        {jobs.map((j,i)=>(
          <Card key={i} style={{ display:"flex", alignItems:"center", gap:20 }}>
            <div style={{ width:48, height:48, borderRadius:12, background:`linear-gradient(135deg, ${COLORS.accent}44, ${COLORS.teal}44)`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:700, color:COLORS.textPrimary, flexShrink:0 }}>{j.company[0]}</div>
            <div style={{ flex:1 }}>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:4 }}>
                <span style={{ fontWeight:600, fontSize:15 }}>{j.title}</span>
                <Badge color={j.match>=90?COLORS.green:j.match>=80?COLORS.accent:COLORS.gold}>{j.match}% match</Badge>
              </div>
              <div style={{ fontSize:13, color:COLORS.textMuted, marginBottom:8 }}>{j.company} · {j.location} · {j.salary}</div>
              <div style={{ display:"flex", gap:6 }}>
                {j.tags.map(t=><span key={t} style={{ padding:"3px 10px", borderRadius:20, fontSize:11, background:COLORS.surface, color:COLORS.textSecondary, border:`1px solid ${COLORS.border}` }}>{t}</span>)}
              </div>
            </div>
            <div style={{ display:"flex", gap:8, flexShrink:0 }}>
              <Btn variant="ghost" style={{ padding:"8px 16px" }}>Save</Btn>
              <Btn variant="primary" style={{ padding:"8px 16px" }} icon="arrow">Apply</Btn>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};

// ─── Skill Gap Analysis ────────────────────────────────────────────────────────
const SkillGapPage = () => (
  <div>
    <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Skill Gap Analysis</h1>
    <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>Compared to your target role: Senior Software Engineer at FAANG.</p>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }} className="fade-up-2">
      <Card>
        <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15, color:COLORS.green }}>✓ Skills You Have</h3>
        {[["React / Next.js",95],["Node.js / Express",88],["TypeScript",82],["REST API Design",90],["Git / GitHub",97],["PostgreSQL",75]].map(([s,l])=>(
          <ProgressBar key={s} label={s} value={l} color={COLORS.green} />
        ))}
      </Card>
      <Card>
        <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15, color:COLORS.red }}>✗ Gaps to Close</h3>
        {[["System Design",30],["Kubernetes",15],["Go / Rust",10],["Data Structures (Advanced)",50],["Distributed Systems",35],["ML Fundamentals",5]].map(([s,l])=>(
          <ProgressBar key={s} label={s} value={l} color={COLORS.red} />
        ))}
      </Card>
    </div>
    <Card style={{ marginTop:20 }}>
      <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Recommended Learning Path</h3>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:16 }}>
        {[
          { skill:"System Design", time:"6 weeks", resource:"Grokking the System Design", priority:"High", color:COLORS.red },
          { skill:"Kubernetes", time:"3 weeks", resource:"CKA Certification Course", priority:"High", color:COLORS.red },
          { skill:"Go Language", time:"4 weeks", resource:"Go by Example + Tour of Go", priority:"Medium", color:COLORS.gold },
        ].map((r,i)=>(
          <div key={i} style={{ padding:16, borderRadius:12, background:COLORS.surface, border:`1px solid ${COLORS.border}` }}>
            <Badge color={r.priority==="High"?COLORS.red:COLORS.gold}>{r.priority} Priority</Badge>
            <div style={{ fontWeight:600, margin:"10px 0 4px", fontSize:15 }}>{r.skill}</div>
            <div style={{ fontSize:12, color:COLORS.textMuted, marginBottom:8 }}>{r.resource}</div>
            <div style={{ fontSize:12, color:COLORS.textSecondary }}><Icon name="trending" size={12} /> Est. {r.time}</div>
          </div>
        ))}
      </div>
    </Card>
  </div>
);

// ─── Analytics ────────────────────────────────────────────────────────────────
const AnalyticsPage = () => {
  const months = ["Jan","Feb","Mar","Apr","May","Jun"];
  const scores = [62,68,71,75,80,87];
  const maxScore = 100;
  const barH = 160;
  return (
    <div>
      <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Analytics</h1>
      <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>Track your resume performance and application progress over time.</p>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:16, marginBottom:24 }} className="fade-up-2">
        {[["Profile Views","248","↑ 34%",COLORS.accent],["Applications Sent","18","↑ 6",COLORS.teal],["Interview Invites","5","↑ 2",COLORS.gold]].map(([l,v,d,c])=>(
          <Card key={l} style={{ textAlign:"center" }}>
            <div style={{ fontSize:36, fontWeight:800, fontFamily:"Syne, sans-serif", color:c, marginBottom:4 }}>{v}</div>
            <div style={{ fontSize:13, color:COLORS.textSecondary, marginBottom:8 }}>{l}</div>
            <Badge color={c}>{d} this month</Badge>
          </Card>
        ))}
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr", gap:20 }} className="fade-up-3">
        <Card>
          <h3 style={{ fontWeight:700, marginBottom:20, fontSize:15 }}>ATS Score Progress</h3>
          <div style={{ display:"flex", alignItems:"flex-end", gap:12, height:barH+40, padding:"0 8px" }}>
            {months.map((m,i)=>(
              <div key={m} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:6 }}>
                <div style={{ fontSize:11, color:COLORS.accent, fontWeight:600 }}>{scores[i]}</div>
                <div style={{ width:"100%", height:Math.round((scores[i]/maxScore)*barH), background:`linear-gradient(180deg,${COLORS.accent},${COLORS.accent}66)`, borderRadius:"6px 6px 0 0", transition:"height 1s ease" }} />
                <div style={{ fontSize:11, color:COLORS.textMuted }}>{m}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Application Funnel</h3>
          {[["Applied","18",COLORS.accent,100],["Screened","11",COLORS.teal,61],["Interview","5",COLORS.gold,28],["Offer","1",COLORS.green,6]].map(([s,v,c,p])=>(
            <div key={s} style={{ marginBottom:14 }}>
              <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, marginBottom:5 }}>
                <span style={{ color:COLORS.textSecondary }}>{s}</span>
                <span style={{ color:c, fontWeight:600 }}>{v}</span>
              </div>
              <ProgressBar value={p} color={c} showValue={false} />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
};

// ─── Recommendations ───────────────────────────────────────────────────────────
const RecommendationsPage = () => (
  <div>
    <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:4 }}>Career Recommendations</h1>
    <p className="fade-up-1" style={{ color:COLORS.textSecondary, marginBottom:28 }}>Personalized AI insights to accelerate your career trajectory.</p>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }} className="fade-up-2">
      {[
        { icon:"zap", color:COLORS.accent, title:"Optimize for Senior Roles", priority:"High Impact", desc:"Your resume scores 87% for Senior Engineer roles but lacks quantifiable achievements. Adding 3–5 metrics (e.g., 'reduced latency by 40%') could push your ATS score above 92%." },
        { icon:"briefcase", color:COLORS.teal, title:"Target Fintech Companies", priority:"Great Fit", desc:"Your Node.js + PostgreSQL + REST API stack aligns perfectly with fintech stacks. Stripe, Plaid, and Brex are actively hiring and match 90%+ of your skills." },
        { icon:"award", color:COLORS.gold, title:"Get AWS Certified", priority:"Quick Win", desc:"AWS Solutions Architect certification appears in 68% of your target job postings. Your cloud experience makes you a candidate for fast-track certification in 4–6 weeks." },
        { icon:"trending", color:COLORS.green, title:"Build in Public", priority:"Long-term", desc:"Engineers who actively contribute to open source or write technical articles see 2.3x more recruiter outreach. Start with a weekly dev post or OSS contribution." },
      ].map((r,i)=>(
        <Card key={i}>
          <div style={{ display:"flex", gap:14, marginBottom:12 }}>
            <div style={{ width:44, height:44, borderRadius:12, background:r.color+"22", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}><Icon name={r.icon} size={20} color={r.color} /></div>
            <div>
              <Badge color={r.color}>{r.priority}</Badge>
              <h3 style={{ fontWeight:700, fontSize:15, marginTop:6 }}>{r.title}</h3>
            </div>
          </div>
          <p style={{ fontSize:13, color:COLORS.textSecondary, lineHeight:1.7 }}>{r.desc}</p>
        </Card>
      ))}
    </div>
    <Card style={{ marginTop:20 }}>
      <div style={{ display:"flex", alignItems:"center", gap:14 }}>
        <div style={{ width:48, height:48, borderRadius:12, background:COLORS.accentGlow, display:"flex", alignItems:"center", justifyContent:"center" }}><Icon name="brain" size={24} color={COLORS.accent} /></div>
        <div style={{ flex:1 }}>
          <h3 style={{ fontWeight:700, fontSize:15, marginBottom:4 }}>Weekly AI Career Coaching</h3>
          <p style={{ fontSize:13, color:COLORS.textSecondary }}>Get a fresh personalized action item every week tailored to your progress and market trends.</p>
        </div>
        <Btn variant="primary" icon="bell">Enable Weekly Insights</Btn>
      </div>
    </Card>
  </div>
);

// ─── User Profile ──────────────────────────────────────────────────────────────
const ProfilePage = () => (
  <div>
    <h1 className="fade-up" style={{ fontSize:28, fontWeight:800, marginBottom:28 }}>User Profile</h1>
    <div style={{ display:"grid", gridTemplateColumns:"300px 1fr", gap:20 }} className="fade-up-2">
      <div>
        <Card style={{ textAlign:"center", marginBottom:16 }}>
          <div style={{ width:80, height:80, borderRadius:"50%", background:`linear-gradient(135deg, ${COLORS.accent}, ${COLORS.teal})`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:28, fontWeight:800, color:COLORS.bg, margin:"0 auto 14px" }}>A</div>
          <h3 style={{ fontWeight:700, fontSize:17 }}>Alex Johnson</h3>
          <p style={{ color:COLORS.textMuted, fontSize:13, marginBottom:12 }}>Senior Software Engineer</p>
          <Badge color={COLORS.gold}>Pro Plan</Badge>
          <div style={{ marginTop:16 }}>
            <Btn variant="secondary" style={{ width:"100%", justifyContent:"center" }} icon="edit">Edit Photo</Btn>
          </div>
        </Card>
        <Card>
          <h4 style={{ fontWeight:700, marginBottom:12, fontSize:13, color:COLORS.textSecondary, letterSpacing:.5 }}>CAREER STATS</h4>
          {[["Resumes Analyzed","12"],["ATS Optimizations","8"],["Jobs Applied","18"],["Member Since","Jan 2024"]].map(([l,v])=>(
            <div key={l} style={{ display:"flex", justifyContent:"space-between", padding:"8px 0", borderBottom:`1px solid ${COLORS.border}`, fontSize:13 }}>
              <span style={{ color:COLORS.textSecondary }}>{l}</span>
              <span style={{ fontWeight:600 }}>{v}</span>
            </div>
          ))}
        </Card>
      </div>
      <div>
        <Card style={{ marginBottom:16 }}>
          <h3 style={{ fontWeight:700, marginBottom:20, fontSize:15 }}>Personal Information</h3>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
            <Input label="First Name" value="Alex" onChange={()=>{}} />
            <Input label="Last Name" value="Johnson" onChange={()=>{}} />
            <Input label="Email" value="alex@example.com" onChange={()=>{}} />
            <Input label="Phone" value="+1 (555) 234-5678" onChange={()=>{}} />
            <Input label="Location" value="New York, NY" onChange={()=>{}} />
            <Input label="LinkedIn" value="linkedin.com/in/alexj" onChange={()=>{}} />
          </div>
          <Btn variant="primary" style={{ marginTop:8 }} icon="check">Save Changes</Btn>
        </Card>
        <Card>
          <h3 style={{ fontWeight:700, marginBottom:16, fontSize:15 }}>Career Preferences</h3>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
            <Input label="Target Role" value="Senior Software Engineer" onChange={()=>{}} />
            <Input label="Desired Salary" value="$150k – $200k" onChange={()=>{}} />
            <Input label="Work Type" value="Remote / Hybrid" onChange={()=>{}} />
            <Input label="Industry" value="Fintech / SaaS" onChange={()=>{}} />
          </div>
          <Btn variant="teal" style={{ marginTop:8 }} icon="check">Update Preferences</Btn>
        </Card>
      </div>
    </div>
  </div>
);

// ─── App Shell ────────────────────────────────────────────────────────────────
const PAGES_WITH_SIDEBAR = ["dashboard","upload","analysis","ats","jobs","skills","analytics","recommendations","profile"];

export default function App() {
  const [page, setPage] = useState("landing");
  const hasSidebar = PAGES_WITH_SIDEBAR.includes(page);

  const renderPage = () => {
    switch(page) {
      case "landing": return <LandingPage setPage={setPage} />;
      case "login": return <LoginPage setPage={setPage} />;
      case "register": return <RegisterPage setPage={setPage} />;
      case "dashboard": return <DashboardPage setPage={setPage} />;
      case "upload": return <UploadPage setPage={setPage} />;
      case "analysis": return <AnalysisPage />;
      case "ats": return <ATSPage />;
      case "jobs": return <JobsPage />;
      case "skills": return <SkillGapPage />;
      case "analytics": return <AnalyticsPage />;
      case "recommendations": return <RecommendationsPage />;
      case "profile": return <ProfilePage />;
      default: return <DashboardPage setPage={setPage} />;
    }
  };

  return (
    <>
      <style>{css}</style>
      {hasSidebar ? (
        <div style={{ display:"flex", minHeight:"100vh" }}>
          <Sidebar page={page} setPage={setPage} />
          <main style={{ flex:1, marginLeft:220, padding:32, maxWidth:"calc(100vw - 220px)" }}>
            <div style={{ maxWidth:1100 }}>
              {renderPage()}
            </div>
          </main>
        </div>
      ) : renderPage()}
    </>
  );
}