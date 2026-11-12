import { useEffect, useState } from "react";
import { Bar } from "react-chartjs-2";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { WhatsWorking as WW } from "../types";
import CsvImport from "../components/CsvImport";
import { CHART_COLORS, axisColors } from "../components/Charts";

const CONF_STYLE: Record<string, React.CSSProperties> = {
  not_enough_data: { background: "var(--surface-3)", color: "var(--muted)" },
  low: { background: "color-mix(in srgb, var(--warn) 16%, transparent)", color: "var(--warn)" },
  medium: { background: "var(--ok-soft)", color: "var(--ok)" },
  high: { background: "var(--ok-soft)", color: "var(--ok)", fontWeight: 700 },
};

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
            <h2>Changes timeline</h2>
            {data.timeline.length === 0 ? (
              <p className="muted">No changes with outcome data yet. Import sales data to see attribution.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Product</th>
                      <th>Marketplace</th>
                      <th>Change</th>
                      <th>Before</th>
                      <th>After</th>
                      <th>Effect</th>
                      <th>Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.timeline.slice(0, 50).map((row, i) => (
                      <tr key={i}>
                        <td className="muted">{row.created_at?.slice(0, 10) ?? "—"}</td>
                        <td>{row.product_name ?? `Listing ${row.listing_id}`}</td>
                        <td className="muted">{row.marketplace ?? "—"}</td>
                        <td>
                          {row.change_features.slice(0, 2).map((f) => (
                            <span key={f} className="pill grey" style={{ marginRight: 4, fontSize: 11 }}>
                              {f.replace(/_/g, " ")}
                            </span>
                          ))}
                        </td>
                        <td>{row.before_units}</td>
                        <td>{row.after_units}</td>
                        <td>
                          {row.own_effect != null ? (
                            <span style={{ color: row.own_effect >= 0 ? "var(--ok)" : "var(--danger)", fontWeight: 600 }}>
                              {row.own_effect >= 0 ? "+" : ""}{(row.own_effect * 100).toFixed(0)}%
                            </span>
                          ) : "—"}
                        </td>
                        <td>
                          <span style={{ ...CONF_STYLE[row.confidence] ?? {}, padding: "2px 8px", borderRadius: 999, fontSize: 12 }}>
                            {row.confidence.replace(/_/g, " ")}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pooled patterns */}
          <div className="card pad-lg">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h2 style={{ margin: 0 }}>Category patterns</h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  Based on anonymised data from opted-in sellers in {workspace.category ?? "this category"}.
                </p>
              </div>
              <div style={{ textAlign: "right" }}>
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
                  Only aggregate patterns are shared — never your listings or sales figures.
                </p>
              </div>
            </div>

            {data.pooled_locked ? (
              <div
                style={{
                  marginTop: 16, padding: "20px", textAlign: "center",
                  background: "var(--surface-2)", border: "1px dashed var(--line)",
                  borderRadius: 12,
                }}
              >
                <div style={{ fontSize: 28, marginBottom: 6 }}>🔒</div>
                <strong>Category insights are locked</strong>
                <p className="muted" style={{ maxWidth: 440, margin: "6px auto 12px", fontSize: 13 }}>
                  These cross-seller patterns come from sellers who share their anonymised
                  results. To see what's working across {workspace.category ?? "your category"},
                  switch on "Contribute my anonymised data" above — you unlock the shared
                  insights by contributing to them.
                </p>
                <button className="secondary" onClick={toggleOptIn} disabled={optInBusy}>
                  {optInBusy ? "Enabling…" : "Contribute & unlock insights"}
                </button>
              </div>
            ) : data.pooled_patterns.length === 0 ? (
              <p className="muted" style={{ marginTop: 16 }}>
                No category patterns yet — they appear once at least 5 contributing sellers
                in your category have data.
              </p>
            ) : (
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table>
                  <thead>
                    <tr><th>Change</th><th>Marketplace</th><th>Effect</th><th>Sellers</th></tr>
                  </thead>
                  <tbody>
                    {data.pooled_patterns.map((p, i) => (
                      <tr key={i}>
                        <td>{p.change_feature.replace(/_/g, " ")}</td>
                        <td className="muted">{p.marketplace ?? "all"}</td>
                        <td>
                          {p.available ? (
                            <span style={{ color: (p.mean_effect ?? 0) >= 0 ? "var(--ok)" : "var(--danger)", fontWeight: 600 }}>
                              {(p.mean_effect ?? 0) >= 0 ? "+" : ""}{((p.mean_effect ?? 0) * 100).toFixed(0)}%
                            </span>
                          ) : (
                            <span className="muted" style={{ fontSize: 12 }}>{p.message}</span>
                          )}
                        </td>
                        <td className="muted">{p.n_sellers ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="disclaimer" style={{ padding: "8px 16px" }}>
                  Adjusted estimate: own data combined with category mean using empirical Bayes
                  shrinkage (adjusted = (n × own + k × category) / (n + k)).
                  Requires ≥5 sellers to show; hidden otherwise.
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
