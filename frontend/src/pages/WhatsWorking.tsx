import { useEffect, useState } from "react";
import { Bar } from "react-chartjs-2";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { WhatsWorking as WW } from "../types";
import CsvImport from "../components/CsvImport";
import { CHART_COLORS, axisColors } from "../components/Charts";

// Map internal feature IDs to seller-facing labels (mirrors backend FEATURE_LABELS).
const FEATURE_LABELS: Record<string, string> = {
  benefit_led_title:              "Lead your title with a clear benefit",
  keyword_in_first_60_chars:      "Put your main keyword in the first 60 characters of your title",
  size_guide_in_top_bullets:      "Add a size guide to your bullet points",
  gift_messaging:                 "Mention gifting occasions (birthday, Christmas, etc.)",
  price_in_title:                 "Include your price in the title",
  "title_length_band:medium":     "Use a medium-length title (60–120 characters)",
  "title_length_band:long":       "Use a longer title (120+ characters)",
  "title_length_band:short":      "Shorten your title to under 60 characters",
  "description_length_band:medium": "Write a fuller description (50–150 words)",
  "description_length_band:long":   "Write a detailed description (150+ words)",
};
function featureLabel(f: string): string {
  return FEATURE_LABELS[f] ?? f.replace(/_/g, " ").replace(/:/, ": ");
}

export default function WhatsWorking() {
  const { workspace } = useWorkspace();
  const [data, setData] = useState<WW | null>(null);
  const [loading, setLoading] = useState(true);
  const [optInBusy, setOptInBusy] = useState(false);
  const [showCsv, setShowCsv] = useState(false);

  async function load() {
    if (!workspace) return;
    setLoading(true);
    try {
      const d = await api.whatsWorking(workspace.id);
      setData(d);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [workspace?.id]);

  const [showOptInWarning, setShowOptInWarning] = useState(false);
  const [showOptOutWarning, setShowOptOutWarning] = useState(false);

  async function confirmOptIn() {
    if (!workspace || !data) return;
    setShowOptInWarning(false);
    setOptInBusy(true);
    try {
      await api.poolingOptIn(workspace.id, true);
      await load();
    } finally {
      setOptInBusy(false);
    }
  }

  async function toggleOptIn() {
    if (!workspace || !data) return;

    if (!data.pooling_opt_in) {
      // Turning ON — show the commitment warning first
      setShowOptInWarning(true);
      return;
    }

    // Turning OFF — check if insights are locked (meaning they've benefited)
    if (data.pooled_locked === false) {
      // Insights are unlocked — show the hard "contact us to undo" warning
      setShowOptOutWarning(true);
      return;
    }

    // Insights still locked (they haven't accessed anything yet) — allow opt-out freely
    setOptInBusy(true);
    try {
      await api.poolingOptIn(workspace.id, false);
      await load();
    } finally {
      setOptInBusy(false);
    }
  }

  if (!workspace) return null;

  const mpLabels = data ? Object.keys(data.units_by_marketplace) : [];
  const mpValues = data ? Object.values(data.units_by_marketplace) : [];

  return (
    <div className="content">
      <div className="page-eyebrow">Learning &amp; performance</div>
      <div className="page-head-row">
        <div className="page-title">What's working</div>
        <div style={{ display: "flex", gap: 10 }}>
          <button className="secondary" onClick={() => setShowCsv((s) => !s)}>
            {showCsv ? "Hide CSV import" : "⬆ Import sales CSV"}
          </button>
          <button className="secondary" onClick={load} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>

      {showCsv && (
        <div className="card pad-lg" style={{ marginBottom: 20 }}>
          <CsvImport workspaceId={workspace.id} onImported={load} />
        </div>
      )}

      {data && (
        <>
          {/* KPI row */}
          <div className="kpi-row">
            <div className="kpi">
              <div className="k-val">{data.total_units_30d}</div>
              <div className="k-label">📦 Units · last 30 days</div>
            </div>
            <div className="kpi">
              <div className="k-val">{mpLabels.length}</div>
              <div className="k-label">🛒 Active marketplaces</div>
            </div>
            <div className="kpi">
              <div className="k-val">{data.timeline.length}</div>
              <div className="k-label">✏️ Tracked changes</div>
            </div>
            <div className="kpi">
              <div className="k-val" style={{ fontSize: 20, color: data.pooling_opt_in ? "var(--brand-ink)" : "var(--muted)" }}>
                {data.pooling_opt_in ? "On" : "Off"}
              </div>
              <div className="k-label">🔗 Data pooling</div>
            </div>
          </div>

          {/* Marketplace units bar chart */}
          {mpLabels.length > 0 && (
            <div className="card pad-lg" style={{ marginBottom: 20 }}>
              <h2>Units by marketplace — last 30 days</h2>
              <p className="muted">Combined total: {data.total_units_30d} units</p>
              <Bar
                data={{
                  labels: [...mpLabels, "Combined"],
                  datasets: [{
                    label: "Units",
                    data: [...mpValues, data.total_units_30d],
                    backgroundColor: [...mpLabels.map(() => CHART_COLORS.brand), CHART_COLORS.accent],
                    borderRadius: 6,
                  }],
                }}
                options={{
                  responsive: true,
                  scales: {
                    y: { grid: { color: axisColors().grid }, ticks: { color: axisColors().tick } },
                    x: { grid: { display: false }, ticks: { color: axisColors().tick } },
                  },
                  plugins: { legend: { display: false } },
                }}
              />
            </div>
          )}

          {/* Next steps */}
          {data.next_steps.length > 0 && (
            <div className="card pad-lg" style={{ marginBottom: 20 }}>
              <h2>Recommended next steps</h2>
              <ol className="step-list">
                {data.next_steps.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
            </div>
          )}

          {/* Changes timeline */}
          <div className="card pad-lg" style={{ marginBottom: 20 }}>
            <h2>Your listing changes</h2>
            <p className="muted" style={{ marginTop: 2, marginBottom: 14 }}>
              Every time you edit a listing, we measure the sales difference in the two weeks
              before and after. The more sales data you have, the higher the confidence.
            </p>
            {data.timeline.length === 0 ? (
              <p className="muted">No listing changes tracked yet. Import your sales data and edit a listing to start seeing results.</p>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {data.timeline.slice(0, 20).map((row, i) => {
                  const effect = row.own_effect;
                  const hasEffect = effect != null;
                  const positive = hasEffect && effect! >= 0;
                  return (
                    <div key={i} style={{
                      border: "1px solid var(--line)", borderRadius: 12, padding: "14px 16px",
                      background: hasEffect
                        ? positive ? "color-mix(in srgb, var(--ok) 5%, transparent)"
                                   : "color-mix(in srgb, var(--danger) 5%, transparent)"
                        : "var(--surface-2)",
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <div>
                          <strong style={{ fontSize: 14 }}>{row.product_name ?? `Listing ${row.listing_id}`}</strong>
                          <span className="muted" style={{ fontSize: 12, marginLeft: 10 }}>{row.created_at?.slice(0, 10)}</span>
                          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>{row.marketplace}</span>
                        </div>
                        {hasEffect ? (
                          <span style={{ fontWeight: 700, fontSize: 15, color: positive ? "var(--ok)" : "var(--danger)" }}>
                            {positive ? "+" : ""}{(effect! * 100).toFixed(0)}% sales
                          </span>
                        ) : (
                          <span className="muted" style={{ fontSize: 12 }}>Not enough data yet</span>
                        )}
                      </div>
                      <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {row.change_features.map((f) => (
                          <span key={f} className="pill grey" style={{ fontSize: 11 }}>{featureLabel(f)}</span>
                        ))}
                      </div>
                      {hasEffect && (
                        <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>
                          {row.before_units} units in the 2 weeks before · {row.after_units} units in the 2 weeks after
                          {row.confidence === "low" ? " · low confidence (small sample)" : ""}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pooled patterns */}
          <div className="card pad-lg">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>What works across {workspace.category ?? "your category"}</h2>
                <p className="muted" style={{ marginTop: 4, maxWidth: 520, fontSize: 13 }}>
                  Real patterns from opted-in sellers in your category — not generic advice.
                  Each insight shows a listing change that consistently led to more sales.
                </p>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={data.pooling_opt_in}
                    onChange={toggleOptIn}
                    disabled={optInBusy}
                    style={{ width: "auto", marginRight: 6 }}
                  />
                  Contribute my anonymised data
                </label>
                <p className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                  Only totals are shared — never your listings or figures.
                </p>
              </div>
            </div>

            {data.pooled_locked ? (
              <div style={{ marginTop: 16, padding: 20, textAlign: "center", background: "var(--surface-2)", border: "1px dashed var(--line)", borderRadius: 12 }}>
                <div style={{ fontSize: 28, marginBottom: 6 }}>🔒</div>
                <strong>Unlock category insights</strong>
                <p className="muted" style={{ maxWidth: 440, margin: "6px auto 12px", fontSize: 13 }}>
                  You unlock these insights by contributing your anonymised data to the pool.
                  Tick "Contribute my anonymised data" above to see what's working for other
                  {workspace.category ? ` ${workspace.category}` : ""} sellers.
                </p>
                <button className="secondary" onClick={toggleOptIn} disabled={optInBusy}>
                  {optInBusy ? "Enabling…" : "Contribute & unlock insights"}
                </button>
              </div>
            ) : data.pooled_patterns.length === 0 ? (
              <p className="muted" style={{ marginTop: 16 }}>
                No cross-seller patterns found yet — they appear once enough sellers in your
                category have recorded outcomes after making listing changes.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
                {data.pooled_patterns.map((p, i) => {
                  const effect = p.mean_effect ?? 0;
                  const label = (p as {label?: string}).label ?? featureLabel(p.change_feature);
                  return (
                    <div key={i} style={{
                      border: "1px solid var(--line)", borderRadius: 12, padding: "16px 18px",
                      background: "color-mix(in srgb, var(--ok) 5%, transparent)",
                      display: "flex", gap: 16, alignItems: "flex-start",
                    }}>
                      <div style={{ fontSize: 22, flexShrink: 0, lineHeight: 1.3 }}>💡</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                          <strong style={{ fontSize: 14 }}>{label}</strong>
                          <span style={{ fontWeight: 700, fontSize: 15, color: "var(--ok)", whiteSpace: "nowrap" }}>
                            +{(effect * 100).toFixed(0)}% avg sales
                          </span>
                        </div>
                        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                          Sellers on <strong>{p.marketplace}</strong> who made this change saw an average{" "}
                          <strong style={{ color: "var(--ok)" }}>+{(effect * 100).toFixed(0)}%</strong> in sales
                          in the two weeks after. Based on <strong>{p.n_sellers} sellers</strong> in {workspace.category ?? "your category"}.
                        </p>
                      </div>
                    </div>
                  );
                })}
                <p className="muted" style={{ fontSize: 12 }}>
                  Estimates combine the category average with your own data using statistical shrinkage.
                  Results need data from at least 5 sellers to show and are hidden otherwise.
                  This is not a guarantee of results.
                </p>
              </div>
            )}
          </div>
        </>
      )}

      {!data && !loading && <p className="muted">No data yet.</p>}

      {/* ---- Opt-in commitment warning ---- */}
      {showOptInWarning && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-box">
            <h3 style={{ margin: "0 0 10px" }}>Contribute your data?</h3>
            <p style={{ fontSize: 14, color: "var(--ink-2)", margin: "0 0 10px" }}>
              You're about to share your anonymised sales and listing-change data
              with the KleverKlimb pool. This unlocks category-wide insights —
              patterns from other opted-in sellers in your category.
            </p>
            <p style={{ fontSize: 13, color: "var(--warn)", margin: "0 0 18px" }}>
              <strong>Important:</strong> once you have accessed category insights,
              withdrawing your contribution requires contacting us at{" "}
              <a href="mailto:therawal13@gmail.com">therawal13@gmail.com</a>.
              Only your own sales figures and listing text are ever shared —
              never your personal information or business details.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className="ghost" onClick={() => setShowOptInWarning(false)}>
                Cancel
              </button>
              <button onClick={confirmOptIn} disabled={optInBusy}>
                {optInBusy ? "Enabling…" : "Yes, contribute & unlock insights"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Opt-out blocked warning (insights already accessed) ---- */}
      {showOptOutWarning && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-box">
            <h3 style={{ margin: "0 0 10px" }}>Withdrawing contribution</h3>
            <p style={{ fontSize: 14, color: "var(--ink-2)", margin: "0 0 10px" }}>
              You have already accessed category insights using contributed data.
              To keep the pool fair, withdrawing your contribution once you have
              seen the insights requires a manual request.
            </p>
            <p style={{ fontSize: 13, margin: "0 0 18px" }}>
              Please email us at{" "}
              <a href="mailto:therawal13@gmail.com" style={{ fontWeight: 600 }}>
                therawal13@gmail.com
              </a>{" "}
              and we will process your withdrawal within 2 working days.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setShowOptOutWarning(false)}>OK, got it</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
