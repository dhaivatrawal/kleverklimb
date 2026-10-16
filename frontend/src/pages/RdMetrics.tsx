import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { RuleProposal, RuleProposalGroup, TrainingDocument } from "../types";
import { StackedBar, ScoreGauge } from "../components/Charts";

/**
 * R&D Metrics — internal infrastructure view for innovator-visa assessors and
 * a reviewing solicitor. Three parts:
 *   1. Training documents — upload / update / delete source material, see each
 *      file's lifecycle timeline and solicitor review status, and queue a
 *      (demo) training run. Training is NOT executed from the web app.
 *   2. AI rule proposals — a table of candidate compliance rules the model has
 *      produced, with full provenance and solicitor review controls.
 *   3. Evaluation metrics — accuracy of the claim-verification model.
 */

const SOURCE_TYPES = [
  { id: "regulation", label: "Regulation / statute" },
  { id: "hmrc_guidance", label: "HMRC / gov guidance" },
  { id: "standard", label: "Standard (BS/EN/ISO)" },
  { id: "solicitor_memo", label: "Solicitor memo" },
  { id: "other", label: "Other" },
];

const REVIEW_COLOUR: Record<string, React.CSSProperties> = {
  approved: { background: "#edf7e2", color: "#4d8f28" },
  rejected: { background: "#fdeeec", color: "#c0392b" },
  pending_solicitor_review: { background: "#fbf1de", color: "#7a5a12" },
};

const REVIEW_LABEL: Record<string, string> = {
  approved: "Approved",
  rejected: "Rejected",
  pending_solicitor_review: "Pending solicitor review",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

type StatusFilter = "all" | "pending_solicitor_review" | "approved" | "rejected";

export default function RdMetrics() {
  const [docs, setDocs] = useState<TrainingDocument[]>([]);
  const [groups, setGroups] = useState<RuleProposalGroup[]>([]);
  const [evalData, setEvalData] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [training, setTraining] = useState(false);
  const [reviewer, setReviewer] = useState("Solicitor (demo)");
  const [filter, setFilter] = useState<StatusFilter>("all");

  async function refresh() {
    const [d, g, e] = await Promise.all([
      api.rdListTrainingDocs().catch(() => [] as TrainingDocument[]),
      api.rdListRuleProposalsGrouped().catch(() => [] as RuleProposalGroup[]),
      api.rdmetrics().catch(() => ({})),
    ]);
    setDocs(d);
    setGroups(g);
    setEvalData(e as Record<string, unknown>);
  }

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, []);

  async function runTraining() {
    setTraining(true);
    setMsg(null);
    try {
      const res = await api.rdTrain();
      setMsg(`✓ Training queued — run ${res.run_id} (${res.queued_count} documents). ${res.note}`);
      await refresh();
    } catch (e) {
      setMsg(String(e));
    } finally {
      setTraining(false);
    }
  }

  const pendingDocs = docs.filter((d) => d.review_status === "pending_solicitor_review").length;
  const totalRules = groups.reduce((n, g) => n + g.counts.total, 0);
  const pendingRules = groups.reduce((n, g) => n + g.counts.pending, 0);
  const approvedRules = groups.reduce((n, g) => n + g.counts.approved, 0);
  const rejectedRules = groups.reduce((n, g) => n + g.counts.rejected, 0);

  return (
    <div className="content">
      <div className="page-eyebrow">R&D infrastructure · internal</div>
      <div className="page-title">R&D Metrics</div>
      <p className="muted" style={{ marginTop: -14, marginBottom: 18, maxWidth: 760 }}>
        How the UK compliance-rule model is trained and audited. Upload source documents
        (regulations, HMRC guidance, standards, solicitor memos), queue a training run,
        and review the rules the AI proposes. Every rule is held in{" "}
        <strong>pending solicitor review</strong> until a solicitor approves it — nothing here is
        shown to sellers before sign-off. This view will later sit behind separate R&D
        authentication.
      </p>

      {/* Summary strip */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <SummaryStat value={docs.length} label="Training documents" />
        <SummaryStat value={totalRules} label="AI rule proposals" />
        <SummaryStat value={approvedRules} label="Approved (live to sellers)" />
        <SummaryStat value={rejectedRules} label="Rejected (excluded)" />
        <SummaryStat value={pendingDocs + pendingRules} label="Awaiting solicitor" warn={pendingDocs + pendingRules > 0} />
      </div>

      {/* Review-progress overview: gauge + per-category stacked bar */}
      {totalRules > 0 && (
        <div className="grid-3" style={{ marginBottom: 18 }}>
          <div className="card" style={{ display: "flex", gap: 18, alignItems: "center" }}>
            <ScoreGauge
              size={120}
              value={totalRules ? Math.round((approvedRules / totalRules) * 100) : 0}
              label="reviewed"
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Review progress</div>
              <p className="muted" style={{ fontSize: 13, margin: "4px 0 0" }}>
                {approvedRules} of {totalRules} proposals approved and live to sellers.
                {pendingRules > 0 && ` ${pendingRules} still awaiting solicitor sign-off.`}
              </p>
            </div>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 2 }}>Rules by category</h2>
            <p className="oc-sub" style={{ marginTop: 0 }}>Approved · pending · rejected per category.</p>
            <StackedBar
              height={Math.max(160, groups.length * 42)}
              categories={groups.map((g) => g.category)}
              series={[
                { label: "Approved", color: "#6fb738", data: groups.map((g) => g.counts.approved) },
                { label: "Pending", color: "#d7a13a", data: groups.map((g) => g.counts.pending) },
                { label: "Rejected", color: "#e5533c", data: groups.map((g) => g.counts.rejected) },
              ]}
            />
          </div>
        </div>
      )}

      {msg && (
        <div style={{ padding: "10px 14px", background: msg.startsWith("✓") ? "#edf7e2" : "#fbf1de", border: `1px solid ${msg.startsWith("✓") ? "#bfe3a0" : "#f0dcae"}`, borderRadius: 10, fontSize: 13, marginBottom: 16 }}>
          {msg}
        </div>
      )}

      {loading && <p className="muted">Loading…</p>}

      {/* Reviewer identity (demo stand-in for R&D auth) */}
      <div className="card" style={{ marginBottom: 18, padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 13 }}>Reviewing as:</span>
        <input
          value={reviewer}
          onChange={(e) => setReviewer(e.target.value)}
          style={{ padding: "6px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, minWidth: 220 }}
        />
        <span className="muted" style={{ fontSize: 12 }}>
          (Placeholder — a dedicated R&D login will replace this later.)
        </span>
      </div>

      {/* 1. Training documents */}
      <section style={{ marginBottom: 28 }}>
        <SectionHeader n={1} title="Training documents" subtitle="Source material used to train the compliance-rule model" />
        <UploadForm onUploaded={() => refresh().then(() => setMsg("✓ Document uploaded."))} />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "16px 0 8px", flexWrap: "wrap", gap: 8 }}>
          <h4 style={{ margin: 0, fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {docs.length} document{docs.length === 1 ? "" : "s"}
          </h4>
          <button onClick={runTraining} disabled={training || docs.length === 0} className="secondary">
            {training ? "Queuing…" : "▶ Run training"}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 0, marginBottom: 10 }}>
          "Run training" queues the documents for the offline R&D training job — it does not run
          a model inside this web app.
        </p>

        {docs.length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>No training documents yet. Upload one above.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Source type</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Timeline</th>
                  <th>Solicitor review</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <DocRow key={d.id} doc={d} reviewer={reviewer} onChange={refresh} setMsg={setMsg} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. AI rule proposals — grouped by category, all statuses in one view */}
      <section style={{ marginBottom: 28 }}>
        <SectionHeader n={2} title="AI rule proposals" subtitle="Candidate compliance rules grouped by category. Approved rules go live to sellers; rejected ones are excluded from listing generation." />

        {/* Status filter — one view, filter instead of separate tables */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {([
            ["all", `All (${totalRules})`],
            ["pending_solicitor_review", `Pending (${pendingRules})`],
            ["approved", `Approved (${approvedRules})`],
            ["rejected", `Rejected (${rejectedRules})`],
          ] as [StatusFilter, string][]).map(([key, label]) => (
            <button
              key={key}
              className={filter === key ? "mini" : "ghost mini"}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {groups.length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>No rule proposals yet.</p></div>
        ) : (
          groups
            .map((g) => ({
              ...g,
              rules: filter === "all" ? g.rules : g.rules.filter((r) => r.review_status === filter),
            }))
            .filter((g) => g.rules.length > 0)
            .map((g) => (
              <CategoryGroup
                key={g.category}
                group={g}
                reviewer={reviewer}
                onChange={refresh}
                setMsg={setMsg}
              />
            ))
        )}
      </section>

      {/* 3. Evaluation metrics */}
      <section>
        <SectionHeader n={3} title="Evaluation metrics" subtitle="Accuracy of the claim-verification model on the held-out eval set" />
        {Object.keys(evalData).length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>No evaluation results yet.</p></div>
        ) : (
          Object.entries(evalData).map(([filename, result]) => (
            <div key={filename} className="card" style={{ marginBottom: 16 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>{filename}</h3>
              <EvalResultTable result={result as Record<string, unknown>} />
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function SummaryStat({ value, label, warn }: { value: number; label: string; warn?: boolean }) {
  return (
    <div className="comp-metric" style={{ minWidth: 150, ...(warn ? { borderColor: "#f0dcae" } : {}) }}>
      <div className="cm-val" style={warn ? { color: "#7a5a12" } : {}}>{value}</div>
      <div className="cm-label">{label}</div>
    </div>
  );
}

function SectionHeader({ n, title, subtitle }: { n: number; title: string; subtitle: string }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <h2 style={{ fontSize: 17, margin: 0 }}>
        <span className="muted" style={{ fontWeight: 400 }}>{n}. </span>{title}
      </h2>
      <p className="muted" style={{ fontSize: 13, margin: "2px 0 0" }}>{subtitle}</p>
    </div>
  );
}

function ReviewPill({ status }: { status: string }) {
  return (
    <span style={{ ...REVIEW_COLOUR[status], padding: "2px 9px", borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>
      {REVIEW_LABEL[status] ?? status}
    </span>
  );
}

function Timeline({ events }: { events: TrainingDocument["timeline"] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11 }}>
      {events.map((e, i) => (
        <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", color: e.done ? "var(--text)" : "var(--muted)" }}>
          <span>{e.done ? "✓" : "○"}</span>
          <span>{e.label}</span>
          {e.at && <span className="muted">· {fmtDate(e.at)}</span>}
        </div>
      ))}
    </div>
  );
}

function DocRow({
  doc, reviewer, onChange, setMsg,
}: {
  doc: TrainingDocument;
  reviewer: string;
  onChange: () => Promise<void>;
  setMsg: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(doc.title);
  const [category, setCategory] = useState(doc.category ?? "");

  async function review(status: string) {
    setBusy(true);
    try {
      await api.rdReviewTrainingDoc(doc.id, status, reviewer);
      await onChange();
    } catch (e) { setMsg(String(e)); } finally { setBusy(false); }
  }
  async function save() {
    setBusy(true);
    try {
      await api.rdUpdateTrainingDoc(doc.id, { title, category });
      setEditing(false);
      await onChange();
    } catch (e) { setMsg(String(e)); } finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm("Delete this training document? This cannot be undone.")) return;
    setBusy(true);
    try {
      await api.rdDeleteTrainingDoc(doc.id);
      await onChange();
    } catch (e) { setMsg(String(e)); } finally { setBusy(false); }
  }

  return (
    <tr>
      <td style={{ maxWidth: 220 }}>
        {editing ? (
          <input value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: "100%", padding: "4px 6px", fontSize: 12 }} />
        ) : (
          <>
            <strong style={{ fontSize: 13 }}>{doc.title}</strong>
            <div className="muted" style={{ fontSize: 11 }}>{doc.original_filename}</div>
          </>
        )}
      </td>
      <td className="muted" style={{ fontSize: 12 }}>
        {SOURCE_TYPES.find((s) => s.id === doc.source_type)?.label ?? doc.source_type ?? "—"}
      </td>
      <td style={{ fontSize: 12 }}>
        {editing ? (
          <input value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 130, padding: "4px 6px", fontSize: 12 }} />
        ) : (doc.category || "—")}
      </td>
      <td className="muted" style={{ fontSize: 12 }}>{doc.status.replace(/_/g, " ")}</td>
      <td><Timeline events={doc.timeline} /></td>
      <td>
        <ReviewPill status={doc.review_status} />
        {doc.reviewed_by && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>by {doc.reviewed_by}</div>}
      </td>
      <td>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {editing ? (
            <>
              <button className="mini" onClick={save} disabled={busy}>Save</button>
              <button className="ghost mini" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
            </>
          ) : (
            <>
              <div style={{ display: "flex", gap: 4 }}>
                <button className="mini" onClick={() => review("approved")} disabled={busy}>Approve</button>
                <button className="ghost mini" onClick={() => review("rejected")} disabled={busy}>Reject</button>
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <button className="ghost mini" onClick={() => setEditing(true)} disabled={busy}>Edit</button>
                <button className="ghost mini" onClick={remove} disabled={busy} style={{ color: "var(--danger)" }}>Delete</button>
              </div>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function CategoryGroup({
  group, reviewer, onChange, setMsg,
}: {
  group: RuleProposalGroup;
  reviewer: string;
  onChange: () => Promise<void>;
  setMsg: (m: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const c = group.counts;

  return (
    <div className="card" style={{ marginBottom: 12, padding: 0, overflow: "hidden" }}>
      {/* Collapsible header — category name shown once */}
      <div
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "flex", alignItems: "center", gap: 10, cursor: "pointer",
          padding: "12px 16px", background: "var(--surface-2)", userSelect: "none",
        }}
      >
        <span style={{ fontSize: 12, width: 14 }}>{open ? "▾" : "▸"}</span>
        <strong style={{ fontSize: 14, flex: 1 }}>{group.category}</strong>
        {/* At-a-glance status counts for the whole category */}
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {c.approved > 0 && <CountPill status="approved" n={c.approved} />}
          {c.pending > 0 && <CountPill status="pending_solicitor_review" n={c.pending} />}
          {c.rejected > 0 && <CountPill status="rejected" n={c.rejected} />}
        </span>
      </div>

      {open && (
        <div className="table-wrap" style={{ margin: 0 }}>
          <table style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>Proposed rule</th>
                <th>Legal basis</th>
                <th>Source</th>
                <th>Confidence</th>
                <th>Review</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {group.rules.map((r) => (
                <RuleRow key={r.id} rule={r} reviewer={reviewer} onChange={onChange} setMsg={setMsg} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CountPill({ status, n }: { status: string; n: number }) {
  return (
    <span style={{ ...REVIEW_COLOUR[status], padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>
      {n} {REVIEW_LABEL[status]?.replace(" solicitor review", "")}
    </span>
  );
}

function RuleRow({
  rule, reviewer, onChange, setMsg,
}: {
  rule: RuleProposal;
  reviewer: string;
  onChange: () => Promise<void>;
  setMsg: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function review(status: string) {
    setBusy(true);
    try {
      await api.rdReviewRuleProposal(rule.id, status, reviewer);
      await onChange();
    } catch (e) { setMsg(String(e)); } finally { setBusy(false); }
  }
  const conf = rule.confidence != null ? Math.round(rule.confidence * 100) : null;
  // Tint the row subtly by status so all three read clearly in one view.
  const rowBg =
    rule.review_status === "approved" ? "rgba(77,143,40,0.05)"
    : rule.review_status === "rejected" ? "rgba(192,57,43,0.05)"
    : undefined;
  return (
    <tr style={rowBg ? { background: rowBg } : undefined}>
      <td style={{ maxWidth: 320, fontSize: 13 }}>
        {rule.rule_text}
        {rule.rationale && <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{rule.rationale}</div>}
      </td>
      <td className="muted" style={{ fontSize: 12, maxWidth: 160 }}>{rule.legal_basis || "—"}</td>
      <td style={{ fontSize: 12 }}>
        {rule.source_url ? (
          <a href={rule.source_url} target="_blank" rel="noreferrer">source ↗</a>
        ) : "—"}
      </td>
      <td style={{ fontSize: 12 }}>
        {conf != null ? (
          <span style={{ color: conf >= 85 ? "#4d8f28" : conf >= 70 ? "#7a5a12" : "#c0392b", fontWeight: 600 }}>{conf}%</span>
        ) : "—"}
      </td>
      <td>
        <ReviewPill status={rule.review_status} />
        {rule.reviewed_by && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>by {rule.reviewed_by}</div>}
      </td>
      <td>
        <div style={{ display: "flex", gap: 4 }}>
          {rule.review_status !== "approved" && (
            <button className="mini" onClick={() => review("approved")} disabled={busy}>Approve</button>
          )}
          {rule.review_status !== "rejected" && (
            <button className="ghost mini" onClick={() => review("rejected")} disabled={busy}>Reject</button>
          )}
          {rule.review_status !== "pending_solicitor_review" && (
            <button className="ghost mini" onClick={() => review("pending_solicitor_review")} disabled={busy}>Reset</button>
          )}
        </div>
      </td>
    </tr>
  );
}

function UploadForm({ onUploaded }: { onUploaded: () => void }) {
  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState("regulation");
  const [category, setCategory] = useState("");
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function doUpload(file: File) {
    setUploading(true);
    setErr(null);
    try {
      await api.rdUploadTrainingDoc(file, { title: title || file.name, source_type: sourceType, category });
      setTitle("");
      setCategory("");
      if (fileRef.current) fileRef.current.value = "";
      onUploaded();
    } catch (e) {
      setErr(String(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 12 }}>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Title</div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Toy Safety Regs 2011"
            style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8 }} />
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Source type</div>
          <select value={sourceType} onChange={(e) => setSourceType(e.target.value)}
            style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8 }}>
            {SOURCE_TYPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Category (optional)</div>
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Toys & Games"
            style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8 }} />
        </label>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.doc,.docx,image/*"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) doUpload(f); }} disabled={uploading} />
        {uploading && <span className="muted" style={{ fontSize: 13 }}>Uploading…</span>}
      </div>
      {err && <div style={{ color: "#c0392b", fontSize: 12, marginTop: 8 }}>{err}</div>}
    </div>
  );
}

function EvalResultTable({ result }: { result: Record<string, unknown> }) {
  const overall = result["overall"] as Record<string, number> | undefined;
  const byType = result["by_type"] as Record<string, Record<string, number>> | undefined;

  return (
    <>
      {overall && (
        <div style={{ marginBottom: 16 }}>
          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Overall
          </h4>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {Object.entries(overall).map(([k, v]) => (
              <div key={k} className="comp-metric" style={{ minWidth: 100 }}>
                <div className="cm-val">{typeof v === "number" ? (v * 100).toFixed(1) + "%" : String(v)}</div>
                <div className="cm-label">{k.replace(/_/g, " ")}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {byType && (
        <div>
          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Per claim type
          </h4>
          <table className="variant-table" style={{ border: "1px solid var(--line)" }}>
            <thead>
              <tr>
                <th>Type</th>
                <th>Precision</th>
                <th>Recall</th>
                <th>F1</th>
                <th>n</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(byType).map(([type, metrics]) => (
                <tr key={type}>
                  <td>{type}</td>
                  <td>{((metrics.precision ?? 0) * 100).toFixed(1)}%</td>
                  <td>{((metrics.recall ?? 0) * 100).toFixed(1)}%</td>
                  <td>{((metrics.f1 ?? 0) * 100).toFixed(1)}%</td>
                  <td>{metrics.n ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
