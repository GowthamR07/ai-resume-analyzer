import { useEffect, useState } from "react";
import { COLORS } from "../theme";
import { Badge, Btn, PageHeader } from "../ui";
import {
  listResumes, getResume, renameResume, deleteResume, deleteVersion,
  compareVersions, reanalyzeVersion, downloadVersionFile, listJobDescriptions,
} from "../api/dataApi";
import { Card, ErrorBanner, EmptyState, ConfirmDelete } from "./common";
import { scoreColor, fmtDate, formatSize, selectStyle, smallBtn } from "./helpers";

const Delta = ({ value }) => {
  const color = value > 0 ? COLORS.teal : value < 0 ? COLORS.red : COLORS.textMuted;
  return <span style={{ color, fontWeight: 700 }}>{value > 0 ? "+" : ""}{value}</span>;
};

const Chips = ({ items, color, bg, empty = "none" }) =>
  items.length === 0 ? <span style={{ fontSize: 12, color: COLORS.textMuted }}>{empty}</span> : (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {items.map((s) => <Badge key={s} color={color} bg={bg}>{s}</Badge>)}
    </div>
  );

function ComparisonPanel({ data, onClose }) {
  const c = data.comparison;
  const verdictColor = c.verdict === "improved" ? COLORS.teal : c.verdict === "declined" ? COLORS.red : COLORS.textSecondary;
  return (
    <Card style={{ marginTop: 16, borderColor: COLORS.accent + "55" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary }}>
          Version {data.from.versionNumber} → version {data.to.versionNumber}
        </div>
        <Btn variant="ghost" onClick={onClose} style={smallBtn}>Close</Btn>
      </div>
      <div data-testid="compare-summary" style={{ display: "flex", alignItems: "baseline", gap: 14, marginBottom: 6 }}>
        <span style={{ fontSize: 34, fontWeight: 700, color: COLORS.textPrimary, fontFamily: "'Playfair Display', serif" }}>{c.totalScore.before} → {c.totalScore.after}</span>
        <span style={{ fontSize: 18 }}><Delta value={c.totalScore.delta} /></span>
        <Badge color={verdictColor} bg={verdictColor + "22"}>{c.verdict}</Badge>
      </div>
      <div style={{ fontSize: 11, color: COLORS.textMuted, marginBottom: 18 }}>
        Both versions scored with the same rules (algorithm v{c.algorithmVersion}){c.jdProvided ? " against the selected job description" : " using generic skills"}, so the difference reflects your edits.
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 28px", marginBottom: 20 }}>
        {c.categories.map((k) => (
          <div key={k.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, borderBottom: `1px solid ${COLORS.border}`, padding: "6px 0" }}>
            <span style={{ color: COLORS.textSecondary }}>{k.label}</span>
            <span style={{ color: COLORS.textPrimary }}>{k.before} → {k.after} <Delta value={k.delta} /> <span style={{ color: COLORS.textMuted }}>/ {k.weight}</span></span>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textSecondary, marginBottom: 8 }}>Skills added</div>
          <Chips items={c.skills.added} color={COLORS.teal} bg={COLORS.tealDim} />
          <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textSecondary, margin: "14px 0 8px" }}>Skills removed</div>
          <Chips items={c.skills.removed} color={COLORS.red} bg={COLORS.redDim} />
        </div>
        <div>
          {c.jdProvided && (
            <>
              <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textSecondary, marginBottom: 8 }}>Job keywords gained</div>
              <Chips items={c.jdKeywords.gained} color={COLORS.teal} bg={COLORS.tealDim} />
              <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textSecondary, margin: "14px 0 8px" }}>Job keywords lost</div>
              <Chips items={c.jdKeywords.lost} color={COLORS.red} bg={COLORS.redDim} />
            </>
          )}
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: c.jdProvided ? 14 : 0 }}>
            Words: {c.wordCount.before} → {c.wordCount.after} · {c.textChanges.addedCount} line(s) added, {c.textChanges.removedCount} removed
          </div>
        </div>
      </div>

      {(c.textChanges.added.length > 0 || c.textChanges.removed.length > 0) && (
        <div style={{ marginTop: 18, fontSize: 12, fontFamily: "ui-monospace, Menlo, monospace", background: "rgba(0,0,0,0.25)", borderRadius: 10, padding: 12, maxHeight: 200, overflow: "auto" }}>
          {c.textChanges.removed.map((l, i) => <div key={"r" + i} style={{ color: COLORS.red }}>− {l}</div>)}
          {c.textChanges.added.map((l, i) => <div key={"a" + i} style={{ color: COLORS.teal }}>+ {l}</div>)}
        </div>
      )}
    </Card>
  );
}

function ResumeCard({ resume, jds, onChanged, onOpenResult, setError }) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState([]);
  const [selected, setSelected] = useState([]); // up to 2 version ids
  const [compareJd, setCompareJd] = useState("");
  const [comparison, setComparison] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(resume.title);
  const [busy, setBusy] = useState("");
  const [reanalyzeFor, setReanalyzeFor] = useState(null); // version id with JD picker open
  const [reJd, setReJd] = useState("");

  const loadVersions = async () => {
    const d = await getResume(resume.id);
    setVersions(d.versions);
  };

  const toggle = async () => {
    if (!open) {
      try { await loadVersions(); } catch (e) { setError(e.message); return; }
    }
    setOpen(!open);
  };

  const toggleSelect = (id) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 2 ? [s[1], id] : [...s, id]));

  const runCompare = async () => {
    // Older version first so "→" always reads old → new.
    const [a, b] = versions.filter((v) => selected.includes(v.id)).sort((x, y) => x.version_number - y.version_number);
    setBusy("compare");
    try {
      setComparison(await compareVersions(resume.id, a.id, b.id, compareJd || undefined));
      setError("");
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  };

  const doRename = async () => {
    try {
      await renameResume(resume.id, title.trim());
      setRenaming(false);
      onChanged();
    } catch (e) { setError(e.message); }
  };

  const doReanalyze = async (versionId) => {
    setBusy("re-" + versionId);
    try {
      const result = await reanalyzeVersion(resume.id, versionId, reJd ? { jobDescriptionId: reJd } : {});
      onOpenResult(result);
    } catch (e) { setError(e.message); setBusy(""); }
  };

  const doDownload = async (v) => {
    try { await downloadVersionFile(resume.id, v.id, v.original_filename); } catch (e) { setError(e.message); }
  };

  const doDeleteVersion = async (v) => {
    try {
      const r = await deleteVersion(resume.id, v.id);
      setSelected((s) => s.filter((x) => x !== v.id));
      setComparison(null);
      if (r.resumeDeleted) onChanged(); else { await loadVersions(); onChanged(); }
    } catch (e) { setError(e.message); }
  };

  const doDeleteResume = async () => {
    try { await deleteResume(resume.id); onChanged(); } catch (e) { setError(e.message); }
  };

  const latest = resume.latest_score == null ? null : Number(resume.latest_score);

  return (
    <Card style={{ padding: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: 18 }}>
        <div onClick={toggle} role="button" aria-label={`Toggle versions of ${resume.title}`} style={{ flex: 1, cursor: "pointer", minWidth: 0 }}>
          {renaming ? (
            <span onClick={(e) => e.stopPropagation()} style={{ display: "inline-flex", gap: 8 }}>
              <input aria-label="Resume title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} style={{ ...selectStyle, width: 260 }} />
              <Btn variant="primary" onClick={doRename} style={smallBtn}>Save</Btn>
              <Btn variant="ghost" onClick={() => { setRenaming(false); setTitle(resume.title); }} style={smallBtn}>Cancel</Btn>
            </span>
          ) : (
            <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary }}>{resume.title}</div>
          )}
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>
            {resume.version_count} version{resume.version_count === 1 ? "" : "s"} · updated {fmtDate(resume.updated_at)}
          </div>
        </div>
        {latest !== null && <div title="Latest score" style={{ fontSize: 22, fontWeight: 700, color: scoreColor(latest) }}>{Math.round(latest)}</div>}
        <div style={{ display: "flex", gap: 8 }}>
          {!renaming && <Btn variant="ghost" onClick={() => setRenaming(true)} style={smallBtn}>Rename</Btn>}
          <ConfirmDelete label="Delete resume" confirmLabel="Delete everything" onConfirm={doDeleteResume} />
        </div>
      </div>

      {open && (
        <div style={{ borderTop: `1px solid ${COLORS.border}`, padding: 18 }}>
          {versions.map((v) => (
            <div key={v.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${COLORS.border}` }}>
              <input type="checkbox" aria-label={`Select version ${v.version_number} for comparison`} checked={selected.includes(v.id)} onChange={() => toggleSelect(v.id)} />
              <Badge>v{v.version_number}</Badge>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: COLORS.textPrimary }}>{v.original_filename}</div>
                <div style={{ fontSize: 11, color: COLORS.textMuted }}>
                  {fmtDate(v.created_at)} · {formatSize(v.file_size)} · {v.word_count} words · {v.analysis_count} analys{v.analysis_count === 1 ? "is" : "es"}{!v.has_file && " · PDF not stored"}
                </div>
              </div>
              {v.latest_score != null && <span style={{ fontSize: 14, fontWeight: 700, color: scoreColor(Number(v.latest_score)) }}>{Math.round(Number(v.latest_score))}</span>}
              {reanalyzeFor === v.id ? (
                <span style={{ display: "inline-flex", gap: 6 }}>
                  <select aria-label="Job description for re-analysis" value={reJd} onChange={(e) => setReJd(e.target.value)} style={selectStyle}>
                    <option value="">Generic skills (no JD)</option>
                    {jds.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                  </select>
                  <Btn variant="primary" disabled={busy === "re-" + v.id} onClick={() => doReanalyze(v.id)} style={smallBtn}>{busy === "re-" + v.id ? "Analyzing…" : "Run"}</Btn>
                  <Btn variant="ghost" onClick={() => setReanalyzeFor(null)} style={smallBtn}>×</Btn>
                </span>
              ) : (
                <Btn variant="outline" onClick={() => { setReanalyzeFor(v.id); setReJd(""); }} style={smallBtn}>Re-analyze</Btn>
              )}
              {v.has_file && <Btn variant="ghost" onClick={() => doDownload(v)} style={smallBtn}>Download</Btn>}
              <ConfirmDelete label="Delete" onConfirm={() => doDeleteVersion(v)} />
            </div>
          ))}

          <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
            <Btn variant="primary" disabled={selected.length !== 2 || busy === "compare"} onClick={runCompare} style={smallBtn}>
              {busy === "compare" ? "Comparing…" : "Compare selected versions"}
            </Btn>
            <select aria-label="Job description for comparison" value={compareJd} onChange={(e) => setCompareJd(e.target.value)} style={selectStyle}>
              <option value="">Generic skills (no JD)</option>
              {jds.map((j) => <option key={j.id} value={j.id}>Against: {j.title}</option>)}
            </select>
            {selected.length !== 2 && <span style={{ fontSize: 12, color: COLORS.textMuted }}>Tick exactly two versions to compare.</span>}
          </div>
          {comparison && <ComparisonPanel data={comparison} onClose={() => setComparison(null)} />}
        </div>
      )}
    </Card>
  );
}

export default function ResumesScreen({ onNav, onOpenResult, onDataChanged }) {
  const [resumes, setResumes] = useState([]);
  const [jds, setJds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = async () => {
    try {
      setResumes(await listResumes());
      onDataChanged?.();
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    Promise.all([listResumes(), listJobDescriptions()])
      .then(([r, j]) => { setResumes(r); setJds(j); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader title="My Resumes" subtitle="Each resume keeps a version history — compare versions to see what your edits changed" />
      <ErrorBanner message={error} onClose={() => setError("")} />
      {!loading && resumes.length === 0 && !error ? (
        <EmptyState icon="file" title="No saved resumes" text="Upload a resume and it is saved here with its version history." action={<Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {resumes.map((r) => <ResumeCard key={r.id} resume={r} jds={jds} onChanged={refresh} onOpenResult={onOpenResult} setError={setError} />)}
        </div>
      )}
    </div>
  );
}
