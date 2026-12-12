import { useEffect, useState } from "react";
import { COLORS } from "../theme";
import { Btn, Input, PageHeader } from "../ui";
import { listJobDescriptions, createJobDescription, updateJobDescription, deleteJobDescription } from "../api/dataApi";
import { Card, ErrorBanner, EmptyState, ConfirmDelete } from "./common";
import { fmtDate, smallBtn } from "./helpers";

const MAX = 5000;
const MIN = 30;
const EMPTY = { title: "", company: "", content: "" };

export default function JobDescriptionsScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null); // null = closed, "new" = creating, else id
  const [form, setForm] = useState(EMPTY);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listJobDescriptions().then(setItems).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const startNew = () => { setForm(EMPTY); setFieldErrors({}); setEditingId("new"); };
  const startEdit = (jd) => { setForm({ title: jd.title, company: jd.company || "", content: jd.content }); setFieldErrors({}); setEditingId(jd.id); };

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = "Give this job description a title.";
    if (form.content.trim().length < MIN) e.content = `Paste at least ${MIN} characters of the job description.`;
    setFieldErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = { title: form.title.trim(), company: form.company.trim() || null, content: form.content.trim() };
      if (editingId === "new") {
        const jd = await createJobDescription(payload);
        setItems((i) => [jd, ...i]);
      } else {
        const jd = await updateJobDescription(editingId, payload);
        setItems((i) => [jd, ...i.filter((x) => x.id !== jd.id)]);
      }
      setEditingId(null);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      await deleteJobDescription(id);
      setItems((i) => i.filter((x) => x.id !== id));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div>
      <PageHeader title="Job Descriptions" subtitle="Save the roles you are targeting, then score any resume against them" action={editingId === null ? <Btn variant="primary" onClick={startNew}>+ New job description</Btn> : null} />
      <ErrorBanner message={error} onClose={() => setError("")} />

      {editingId !== null && (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 18 }}>{editingId === "new" ? "New job description" : "Edit job description"}</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <Input label="Title" placeholder="e.g. Software Developer (Fresher)" value={form.title} onChange={(v) => setForm({ ...form, title: v })} error={fieldErrors.title} />
            <Input label="Company (optional)" placeholder="e.g. Acme Corp" value={form.company} onChange={(v) => setForm({ ...form, company: v })} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: COLORS.textSecondary }}>Job description</label>
            <span style={{ fontSize: 11, color: form.content.length > MAX * 0.9 ? COLORS.amber : COLORS.textMuted }}>{form.content.length}/{MAX}</span>
          </div>
          <textarea
            aria-label="Job description text"
            value={form.content}
            onChange={(e) => e.target.value.length <= MAX && setForm({ ...form, content: e.target.value })}
            rows={10}
            placeholder={"Paste the full posting. Use headings like “Required Skills:” and “Good to Have:” so skills are sorted into essential / preferred tiers."}
            style={{ width: "100%", background: "rgba(255,255,255,0.03)", border: `1px solid ${fieldErrors.content ? COLORS.red : COLORS.border}`, borderRadius: 12, padding: "12px 14px", color: COLORS.textPrimary, fontSize: 13, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "'DM Sans', sans-serif" }}
          />
          {fieldErrors.content && <div style={{ fontSize: 11, color: COLORS.red, marginTop: 6 }}>{fieldErrors.content}</div>}
          <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
            <Btn variant="primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</Btn>
            <Btn variant="ghost" onClick={() => setEditingId(null)}>Cancel</Btn>
          </div>
        </Card>
      )}

      {!loading && items.length === 0 && editingId === null ? (
        <EmptyState icon="briefcase" title="No saved job descriptions" text="Save a job description once and reuse it for every resume version." action={<Btn variant="primary" onClick={startNew}>+ New job description</Btn>} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {items.map((jd) => (
            <Card key={jd.id} style={{ padding: 18 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>{jd.title}{jd.company && <span style={{ color: COLORS.textMuted, fontWeight: 400 }}> · {jd.company}</span>}</div>
                  <div style={{ fontSize: 12, color: COLORS.textSecondary, margin: "4px 0 8px" }}>Updated {fmtDate(jd.updated_at)} · {jd.content.length} characters</div>
                  <div style={{ fontSize: 12, color: COLORS.textMuted, lineHeight: 1.5, maxHeight: 54, overflow: "hidden" }}>{jd.content}</div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <Btn variant="outline" onClick={() => startEdit(jd)} style={smallBtn}>Edit</Btn>
                  <ConfirmDelete onConfirm={() => remove(jd.id)} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
