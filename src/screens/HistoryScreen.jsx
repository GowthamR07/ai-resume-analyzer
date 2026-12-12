import { useEffect, useState } from "react";
import { COLORS } from "../theme";
import { Badge, Btn, PageHeader } from "../ui";
import { listAnalyses, getAnalysis, deleteAnalysis } from "../api/dataApi";
import { analysisToResumeData } from "../api/mappers";
import { Card, ErrorBanner, EmptyState, ConfirmDelete } from "./common";
import { scoreColor, fmtDate, smallBtn } from "./helpers";

const PAGE = 15;

export default function HistoryScreen({ onNav, onOpenAnalysis, onAnalysisDeleted }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const loadMore = async () => {
    setLoading(true);
    try {
      const { analyses } = await listAnalyses({ limit: PAGE, offset: rows.length });
      setRows((prev) => [...prev, ...analyses]);
      setHasMore(analyses.length === PAGE);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    listAnalyses({ limit: PAGE, offset: 0 })
      .then(({ analyses }) => {
        if (cancelled) return;
        setRows(analyses);
        setHasMore(analyses.length === PAGE);
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, []);

  const open = async (id) => {
    setBusyId(id);
    try {
      const full = await getAnalysis(id);
      onOpenAnalysis(analysisToResumeData(full));
    } catch (e) {
      setError(e.message);
      setBusyId(null);
    }
  };

  const remove = async (id) => {
    setBusyId(id);
    try {
      await deleteAnalysis(id);
      setRows((r) => r.filter((x) => x.id !== id));
      onAnalysisDeleted?.(id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader title="Analysis History" subtitle="Every analysis is saved with the scoring algorithm version that produced it" />
      <ErrorBanner message={error} onClose={() => setError("")} />
      {!loading && rows.length === 0 && !error ? (
        <EmptyState icon="chart" title="No saved analyses yet" text="Analyze a resume and it will be saved here." action={<Btn variant="primary" onClick={() => onNav("upload")}>Upload Resume →</Btn>} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {rows.map((a) => {
            const score = Number(a.total_score);
            const color = scoreColor(score);
            return (
              <Card key={a.id} style={{ padding: 18, display: "flex", alignItems: "center", gap: 18 }}>
                <div style={{ width: 56, height: 56, borderRadius: 14, background: color + "22", color, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 700, flexShrink: 0 }}>{Math.round(score)}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>
                    {a.resume_title} <span style={{ color: COLORS.textMuted, fontWeight: 400 }}>· version {a.version_number}</span>
                  </div>
                  <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>
                    {fmtDate(a.created_at)} · {a.has_jd ? (a.job_description_title ? `JD: ${a.job_description_title}` : "Job description (pasted / since deleted)") : "Generic skills scoring"}
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                    <Badge>Algorithm v{a.algorithm_version}</Badge>
                    {a.has_ai ? <Badge color={COLORS.teal} bg={COLORS.tealDim}>AI feedback</Badge> : <Badge color={COLORS.amber} bg={COLORS.amberDim}>No AI feedback</Badge>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Btn variant="outline" disabled={busyId === a.id} onClick={() => open(a.id)} style={smallBtn}>{busyId === a.id ? "Opening…" : "Open"}</Btn>
                  <ConfirmDelete disabled={busyId === a.id} onConfirm={() => remove(a.id)} />
                </div>
              </Card>
            );
          })}
          {loading && <div style={{ color: COLORS.textSecondary, fontSize: 13 }}>Loading…</div>}
          {hasMore && !loading && <Btn variant="ghost" onClick={loadMore}>Load more</Btn>}
        </div>
      )}
    </div>
  );
}
