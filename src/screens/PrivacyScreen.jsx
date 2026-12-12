import { useEffect, useState } from "react";
import { COLORS } from "../theme";
import { Badge, Btn, Input, PageHeader } from "../ui";
import { setRetention, deleteAccount, fetchAuditTrail } from "../api/authApi";
import { Card, ErrorBanner } from "./common";
import { fmtDate, selectStyle } from "./helpers";

const OPTIONS = [
  { value: "", label: "Keep until I delete it" },
  { value: "30", label: "Delete after 30 days" },
  { value: "90", label: "Delete after 90 days" },
  { value: "180", label: "Delete after 180 days" },
  { value: "365", label: "Delete after 1 year" },
];

const EVENT_LABELS = {
  user_registered: "Account created",
  user_login: "Signed in",
  resume_version_created: "Resume version saved",
  analysis_created: "Resume analyzed",
  analysis_deleted: "Analysis deleted",
  resume_deleted: "Resume deleted",
  resume_version_deleted: "Resume version deleted",
  job_description_created: "Job description saved",
  job_description_deleted: "Job description deleted",
  retention_changed: "Retention policy changed",
  retention_purge: "Expired data purged",
};

const describe = (e) => {
  const m = e.metadata || {};
  if (e.event_type === "analysis_created") return `Score ${m.totalScore}${m.jdMode ? " vs job description" : " (generic)"}${m.aiAvailable ? "" : ", no AI feedback"}`;
  if (e.event_type === "resume_version_created") return `Version ${m.versionNumber}${m.fileStored ? ", PDF stored" : ", text only"}`;
  if (e.event_type === "retention_purge") return `${m.versions} version(s), ${m.analyses} analys(es) removed (policy ${m.retentionDays} days)`;
  if (e.event_type === "retention_changed") return m.retentionDays ? `${m.retentionDays} days` : "keep until deleted";
  return "";
};

export default function PrivacyScreen({ user, onUserChanged, onDataChanged, onAccountDeleted }) {
  const [days, setDays] = useState(user.retentionDays ? String(user.retentionDays) : "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [events, setEvents] = useState([]);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [armed, setArmed] = useState(false);

  const loadEvents = () => fetchAuditTrail(40).then(setEvents).catch((e) => setError(e.message));
  useEffect(() => { loadEvents(); }, []);

  const saveRetention = async () => {
    setSaving(true);
    setNotice("");
    try {
      const { user: u, purged } = await setRetention(days ? Number(days) : null);
      onUserChanged(u);
      if (purged && (purged.versions || purged.analyses || purged.emptyResumes)) {
        setNotice(`Saved. Removed ${purged.versions} expired resume version(s) and ${purged.analyses} expired analys(es).`);
        onDataChanged?.();
      } else {
        setNotice("Retention policy saved.");
      }
      setError("");
      loadEvents();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  const removeAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccount(password);
      onAccountDeleted();
    } catch (e) { setError(e.message); setDeleting(false); }
  };

  return (
    <div>
      <PageHeader title="Privacy & Data" subtitle="You control how long your resumes are kept, and can delete everything at any time" />
      <ErrorBanner message={error} onClose={() => setError("")} />

      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 6 }}>Data retention</div>
        <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 16, lineHeight: 1.6 }}>
          Resume versions and analyses older than this are deleted automatically (checked every few hours, and immediately when you save).
          Deleting a resume also deletes its stored PDF, its extracted text and its analyses.
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <select aria-label="Retention policy" value={days} onChange={(e) => setDays(e.target.value)} style={{ ...selectStyle, minWidth: 240 }}>
            {OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <Btn variant="primary" disabled={saving} onClick={saveRetention}>{saving ? "Saving…" : "Save policy"}</Btn>
        </div>
        {notice && <div role="status" style={{ marginTop: 12, fontSize: 12, color: COLORS.teal }}>{notice}</div>}
      </Card>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 6 }}>Audit trail</div>
        <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 16 }}>
          A timestamped record of what happened to your data. It stores ids and counts only, never resume content.
        </div>
        {events.length === 0 ? <div style={{ fontSize: 13, color: COLORS.textMuted }}>No events yet.</div> : (
          <div style={{ maxHeight: 320, overflowY: "auto" }}>
            {events.map((e) => (
              <div key={e.id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${COLORS.border}`, fontSize: 12 }}>
                <span style={{ width: 150, color: COLORS.textMuted, flexShrink: 0 }}>{fmtDate(e.created_at)}</span>
                <span style={{ color: COLORS.textPrimary, width: 190, flexShrink: 0 }}>{EVENT_LABELS[e.event_type] || e.event_type}</span>
                <span style={{ color: COLORS.textSecondary, flex: 1 }}>{describe(e)}</span>
                {e.algorithm_version && <Badge>algorithm v{e.algorithm_version}</Badge>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card style={{ borderColor: COLORS.red + "55" }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.red, marginBottom: 6 }}>Delete account</div>
        <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 16, lineHeight: 1.6 }}>
          Permanently deletes your account and every resume, stored PDF, analysis, job description and audit event. This cannot be undone.
        </div>
        {!armed ? (
          <Btn variant="ghost" onClick={() => setArmed(true)} style={{ color: COLORS.red }}>Delete my account…</Btn>
        ) : (
          <div style={{ maxWidth: 360 }}>
            <Input label="Confirm with your password" type="password" placeholder="Your password" value={password} onChange={setPassword} />
            <div style={{ display: "flex", gap: 10 }}>
              <Btn variant="primary" disabled={!password || deleting} onClick={removeAccount} style={{ background: COLORS.red }}>{deleting ? "Deleting…" : "Permanently delete"}</Btn>
              <Btn variant="ghost" onClick={() => { setArmed(false); setPassword(""); }}>Cancel</Btn>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
