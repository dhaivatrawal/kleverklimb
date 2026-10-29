import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { RuleProposal, RuleProposalGroup, RuleChange, TrainingDocument } from "../types";
import { StackedBar, ScoreGauge, CHART_COLORS } from "../components/Charts";

/**
 * R&D Metrics — internal infrastructure view. Three parts:
 *   1. Source documents (guidance library) — upload / update / delete official
 *      UK government guidance (GOV.UK, OPSS, CMA, HMRC), see each file's
 *      lifecycle timeline and review status, and queue a rule-extraction run.
 *      Extraction is NOT executed from the web app.
 *   2. AI rule proposals — candidate compliance rules extracted from the source
 *      documents, with full provenance. The team marks each rule "checked"
 *      against its source (or retires it); legal review is added later.
 *   3. Evaluation metrics — accuracy of the claim-verification model.
 */

const SOURCE_TYPES = [
  { id: "govuk_guidance", label: "GOV.UK guidance" },
  { id: "opss_guidance", label: "OPSS guidance" },
  { id: "cma_guidance", label: "CMA guidance" },
  { id: "regulation", label: "Regulation / statute" },
  { id: "standard", label: "Standard (BS/EN/ISO)" },
  { id: "other", label: "Other" },
];

// Theme-aware pill colours (CSS variables resolve per light/dark theme).
const REVIEW_COLOUR: Record<string, React.CSSProperties> = {
  checked: { background: "var(--ok-soft)", color: "var(--ok)" },
  legal_reviewed: { background: "var(--brand-soft)", color: "var(--brand-ink)" },
  retired: { background: "var(--surface-3)", color: "var(--muted)" },
  draft: { background: "color-mix(in srgb, var(--warn) 16%, transparent)", color: "var(--warn)" },
};

const REVIEW_LABEL: Record<string, string> = {
  checked: "Checked against guidance",
  legal_reviewed: "Legal reviewed",
  retired: "Retired",
  draft: "Draft",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

type StatusFilter = "all" | "draft" | "checked" | "legal_reviewed" | "retired";

export default function RdMetrics() {
  const [docs, setDocs] = useState<TrainingDocument[]>([]);
  const [groups, setGroups] = useState<RuleProposalGroup[]>([]);
  const [evalData, setEvalData] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [reviewer, setReviewer] = useState("KleverKlimb team");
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

  async function runExtraction() {
    setExtracting(true);
    setMsg(null);
    try {
      const res = await api.rdQueueExtraction();
      setMsg(`✓ Extraction queued — run ${res.run_id} (${res.queued_count} documents). ${res.note}`);
      await refresh();
    } catch (e) {
      setMsg(String(e));
    } finally {
      setExtracting(false);
    }
  }

  const draftDocs = docs.filter((d) => d.review_status === "draft").length;
  const totalRules = groups.reduce((n, g) => n + g.counts.total, 0);
  const draftRules = groups.reduce((n, g) => n + g.counts.draft, 0);
  const checkedRules = groups.reduce((n, g) => n + g.counts.checked + g.counts.legal_reviewed, 0);
  const retiredRules = groups.reduce((n, g) => n + g.counts.retired, 0);

  return (
    <div className="content">
      <div className="page-eyebrow">R&D infrastructure · internal</div>
      <div className="page-title">R&D Metrics</div>
      <p className="muted" style={{ marginTop: -14, marginBottom: 18, maxWidth: 760 }}>
        How UK compliance rules are built and audited. Rules are{" "}
        <strong>extracted from official UK government guidance documents</strong> (GOV.UK, OPSS,
        CMA and similar). Upload a source document, queue a rule-extraction run, then check each
        extracted rule against its source. A rule is only shown to sellers once it is{" "}
        <strong>checked</strong> (team) or <strong>legal&nbsp;reviewed</strong>. Expert legal
        review is added later once the business has revenue. This view will later sit behind
        separate R&D authentication.
      </p>

      {/* Summary strip */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <SummaryStat value={docs.length} label="Source documents" />
        <SummaryStat value={totalRules} label="Extracted rules" />
        <SummaryStat value={checkedRules} label="Checked (live to sellers)" />
        <SummaryStat value={retiredRules} label="Retired (excluded)" />
        <SummaryStat value={draftDocs + draftRules} label="Awaiting check" warn={draftDocs + draftRules > 0} />
      </div>

      {/* Review-progress overview: gauge + per-category stacked bar */}
      {totalRules > 0 && (
        <div className="grid-3" style={{ marginBottom: 18 }}>
          <div className="card" style={{ display: "flex", gap: 18, alignItems: "center" }}>
            <ScoreGauge
              size={120}
              value={totalRules ? Math.round((checkedRules / totalRules) * 100) : 0}
              label="checked"
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Check progress</div>
              <p className="muted" style={{ fontSize: 13, margin: "4px 0 0" }}>
                {checkedRules} of {totalRules} rules checked against their source and live to sellers.
                {draftRules > 0 && ` ${draftRules} still awaiting a check.`}
              </p>
            </div>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 2 }}>Rules by category</h2>
            <p className="oc-sub" style={{ marginTop: 0 }}>Checked · draft · retired per category.</p>
            <StackedBar
              height={Math.max(160, groups.length * 42)}
              categories={groups.map((g) => g.category)}
              series={[
                { label: "Checked", color: CHART_COLORS.teal, data: groups.map((g) => g.counts.checked + g.counts.legal_reviewed) },
                { label: "Draft", color: CHART_COLORS.amber, data: groups.map((g) => g.counts.draft) },
                { label: "Retired", color: CHART_COLORS.tick, data: groups.map((g) => g.counts.retired) },
              ]}
            />
          </div>
        </div>
      )}

      {msg && (
        <div style={{ padding: "10px 14px", background: msg.startsWith("✓") ? "var(--ok-soft)" : "color-mix(in srgb, var(--warn) 14%, transparent)", border: `1px solid ${msg.startsWith("✓") ? "var(--ok)" : "var(--warn)"}`, borderRadius: 10, fontSize: 13, marginBottom: 16 }}>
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

      {/* 1. Source documents (guidance library) */}
      <section style={{ marginBottom: 28 }}>
        <SectionHeader n={1} title="Source documents" subtitle="Official UK government guidance (GOV.UK, OPSS, CMA, HMRC) that rules are extracted from" />
        <UploadForm onUploaded={() => refresh().then(() => setMsg("✓ Document uploaded."))} />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "16px 0 8px", flexWrap: "wrap", gap: 8 }}>
          <h4 style={{ margin: 0, fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {docs.length} document{docs.length === 1 ? "" : "s"}
          </h4>
          <button onClick={runExtraction} disabled={extracting || docs.length === 0} className="secondary">
            {extracting ? "Queuing…" : "▶ Run extraction"}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 0, marginBottom: 10 }}>
          "Run extraction" queues the documents for the offline R&D extraction job that proposes
          candidate rules from the guidance — it does not run a model inside this web app.
        </p>

        {docs.length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>No source documents yet. Upload one above.</p></div>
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
                  <th>Review</th>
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
        <SectionHeader n={2} title="AI rule proposals" subtitle="Candidate rules extracted from the source documents, grouped by category. Checked rules go live to sellers; retired ones are excluded from listing generation." />

        {/* Status filter — one view, filter instead of separate tables */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {([
            ["all", `All (${totalRules})`],
            ["draft", `Draft (${draftRules})`],
            ["checked", `Checked (${checkedRules})`],
            ["retired", `Retired (${retiredRules})`],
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
              rules:
                filter === "all"
                  ? g.rules
                  : filter === "checked"
                  ? g.rules.filter((r) => r.review_status === "checked" || r.review_status === "legal_reviewed")
                  : g.rules.filter((r) => r.review_status === filter),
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
    <div className="comp-metric" style={{ minWidth: 150, ...(warn ? { borderColor: "var(--warn)" } : {}) }}>
      <div className="cm-val" style={warn ? { color: "var(--warn)" } : {}}>{value}</div>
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
    if (!window.confirm("Delete this source document? This cannot be undone.")) return;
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
                <button className="mini" onClick={() => review("checked")} disabled={busy}>Mark as checked</button>
                <button className="ghost mini" onClick={() => review("retired")} disabled={busy}>Retire</button>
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
          {c.checked > 0 && <CountPill status="checked" n={c.checked} />}
          {c.legal_reviewed > 0 && <CountPill status="legal_reviewed" n={c.legal_reviewed} />}
          {c.draft > 0 && <CountPill status="draft" n={c.draft} />}
          {c.retired > 0 && <CountPill status="retired" n={c.retired} />}
        </span>
      </div>

      {open && (
        <div className="table-wrap" style={{ margin: 0 }}>
          <table style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>Proposed rule</th>
                <th>Source (compare)</th>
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
      {n} {REVIEW_LABEL[status] ?? status}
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
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<RuleChange[] | null>(null);

  async function review(status: string) {
    setBusy(true);
    try {
      await api.rdReviewRuleProposal(rule.id, status, reviewer);
      await onChange();
    } catch (e) {
      // Surface the backend's clear "needs a source + page" error to the reviewer.
      setMsg(String(e).replace(/^Error:\s*/, ""));
    } finally { setBusy(false); }
  }

  async function toggleHistory() {
    const next = !showHistory;
    setShowHistory(next);
    if (next && history === null) {
      try { setHistory(await api.rdRuleProposalHistory(rule.id)); }
      catch { setHistory([]); }
    }
  }

  const conf = rule.confidence != null ? Math.round(rule.confidence * 100) : null;
  const rowBg =
    rule.review_status === "checked" || rule.review_status === "legal_reviewed" ? "color-mix(in srgb, var(--ok) 7%, transparent)"
    : rule.review_status === "retired" ? "color-mix(in srgb, var(--muted) 8%, transparent)"
    : undefined;
  const src = rule.source;
  return (
    <>
    <tr style={rowBg ? { background: rowBg } : undefined}>
      {/* Extracted rule text + rationale + legal basis */}
      <td style={{ maxWidth: 300, fontSize: 13, verticalAlign: "top" }}>
        {rule.rule_text}
        {rule.rationale && <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{rule.rationale}</div>}
        {rule.legal_basis && <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>⚖ {rule.legal_basis}</div>}
      </td>
      {/* Source shown side by side so the reviewer can compare before checking */}
      <td style={{ maxWidth: 300, fontSize: 12, verticalAlign: "top" }}>
        <div style={{ fontWeight: 600 }}>{src?.source_title || "—"}</div>
        <div className="muted" style={{ fontSize: 11 }}>
          {[src?.issuing_body, src?.source_page ? `p.${src.source_page}` : null, src?.source_published_date]
            .filter(Boolean).join(" · ") || "No source yet"}
        </div>
        {src?.source_quote && (
          <div style={{ fontSize: 11, fontStyle: "italic", margin: "4px 0", color: "var(--ink-2)", borderLeft: "2px solid var(--brand)", paddingLeft: 8 }}>
            “{src.source_quote}”
          </div>
        )}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {src?.document_url && (
            <a href={docFileHref(src.document_url, src.source_page)} target="_blank" rel="noreferrer" style={{ fontSize: 11 }}>
              View document
            </a>
          )}
          {src?.source_url && (
            <a href={src.source_url} target="_blank" rel="noreferrer" style={{ fontSize: 11 }}>official source ↗</a>
          )}
        </div>
        {!rule.has_source_and_page && (
          <div style={{ fontSize: 11, color: "var(--danger)", marginTop: 4 }}>
            ⚠ Needs a source document/URL and page before it can be checked.
          </div>
        )}
      </td>
      <td style={{ fontSize: 12, verticalAlign: "top" }}>
        {conf != null ? (
          <span style={{ color: conf >= 85 ? "var(--ok)" : conf >= 70 ? "var(--warn)" : "var(--danger)", fontWeight: 600 }}>{conf}%</span>
        ) : "—"}
      </td>
      <td style={{ verticalAlign: "top" }}>
        <ReviewPill status={rule.review_status} />
        {rule.checked_by && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>by {rule.checked_by}</div>}
        <button className="linklike" onClick={toggleHistory} style={{ fontSize: 11, marginTop: 4 }}>
          {showHistory ? "Hide history" : "History"}
        </button>
      </td>
      <td style={{ verticalAlign: "top" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {rule.review_status !== "checked" && (
            <button
              className="mini"
              onClick={() => review("checked")}
              disabled={busy || !rule.has_source_and_page}
              title={rule.has_source_and_page ? "Mark this rule as checked against its source" : "Add a source and page first"}
            >
              Mark as checked
            </button>
          )}
          {rule.review_status !== "retired" && (
            <button className="ghost mini" onClick={() => review("retired")} disabled={busy}>Retire</button>
          )}
          {rule.review_status !== "draft" && (
            <button className="ghost mini" onClick={() => review("draft")} disabled={busy}>Reset to draft</button>
          )}
        </div>
      </td>
    </tr>
    {showHistory && (
      <tr>
        <td colSpan={5} style={{ background: "var(--surface-2)", fontSize: 12 }}>
          <strong style={{ fontSize: 12 }}>Change history</strong>
          {history === null ? (
            <span className="muted"> loading…</span>
          ) : history.length === 0 ? (
            <span className="muted"> no changes recorded.</span>
          ) : (
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {history.map((h) => (
                <li key={h.id} style={{ marginBottom: 2 }}>
                  <span className="muted">{fmtDate(h.created_at)}</span>{" · "}
                  {h.changed_by || "—"}{" · "}
                  {h.change_type === "status_change"
                    ? `status ${h.old_value} → ${h.new_value}`
                    : h.change_type === "edit"
                    ? `edited ${h.field}`
                    : h.change_type}
                  {h.note ? ` — ${h.note}` : ""}
                </li>
              ))}
            </ul>
          )}
        </td>
      </tr>
    )}
    </>
  );
}

function docFileHref(documentUrl: string, page: string | null): string {
  const origin = (import.meta.env.VITE_API_BASE ?? "http://localhost:8000/api").replace(/\/api$/, "");
  const base = documentUrl.startsWith("http") ? documentUrl : origin + documentUrl;
  return page ? `${base}#page=${String(page).split(/[-,\s]/)[0]}` : base;
}

function UploadForm({ onUploaded }: { onUploaded: () => void }) {
  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState("govuk_guidance");
  const [category, setCategory] = useState("");
  const [issuingBody, setIssuingBody] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [publishedDate, setPublishedDate] = useState("");
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function doUpload(file: File) {
    setUploading(true);
    setErr(null);
    try {
      await api.rdUploadTrainingDoc(file, {
        title: title || file.name, source_type: sourceType, category,
        issuing_body: issuingBody, source_url: sourceUrl, published_date: publishedDate,
      });
      setTitle("");
      setCategory("");
      setIssuingBody("");
      setSourceUrl("");
      setPublishedDate("");
      if (fileRef.current) fileRef.current.value = "";
      onUploaded();
    } catch (e) {
      setErr(String(e));
    } finally {
      setUploading(false);
    }
  }

  const cell = { width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8 } as const;
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 12 }}>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Document title</div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Toy safety (GOV.UK)" style={cell} />
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Source type</div>
          <select value={sourceType} onChange={(e) => setSourceType(e.target.value)} style={cell}>
            {SOURCE_TYPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Issuing body</div>
          <input value={issuingBody} onChange={(e) => setIssuingBody(e.target.value)} placeholder="e.g. OPSS, CMA, GOV.UK" style={cell} />
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Category (optional)</div>
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Toys & Games" style={cell} />
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Official source URL</div>
          <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://www.gov.uk/…" style={cell} />
        </label>
        <label style={{ fontSize: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>Published / version date</div>
          <input value={publishedDate} onChange={(e) => setPublishedDate(e.target.value)} placeholder="e.g. 2023-08-01" style={cell} />
        </label>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.doc,.docx,image/*"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) doUpload(f); }} disabled={uploading} />
        {uploading && <span className="muted" style={{ fontSize: 13 }}>Uploading…</span>}
      </div>
      {err && <div style={{ color: "var(--danger)", fontSize: 12, marginTop: 8 }}>{err}</div>}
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
