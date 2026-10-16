import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { GeoHistoryPoint, GeoRun } from "../types";
import { ScoreGauge, CHART_COLORS } from "./Charts";

export default function GeoPanel({
  workspaceId,
  listingId,
}: {
  workspaceId: number;
  listingId?: number;
}) {
  const [run, setRun] = useState<GeoRun | null>(null);
  const [history, setHistory] = useState<GeoHistoryPoint[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.geoHistory(workspaceId, listingId).then(setHistory).catch(() => {});
  }, [workspaceId, listingId]);

  async function measure() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.geoRun(workspaceId, listingId);
      if (r.error) setError(r.error);
      else {
        setRun(r);
        const h = await api.geoHistory(workspaceId, listingId);
        setHistory(h);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const change = run?.change_since_last;

  return (
    <div className="card pad-lg">
      <div className="page-head-row" style={{ marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>🔎 AI visibility (GEO)</h2>
          <p className="muted" style={{ margin: "2px 0 0" }}>
            How often AI assistants recommend your product across varied buyer searches.
          </p>
          <p style={{ fontSize: 12, color: "var(--brand-ink)", margin: "4px 0 0", fontWeight: 600 }}>
            🟢 Real data — we send real queries to Claude and record its actual answers. Not fabricated or sample.
          </p>
        </div>
        <button onClick={measure} disabled={busy}>
          {busy ? "Measuring…" : run ? "↻ Re-measure" : "Measure AI visibility"}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      {run && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 20, margin: "12px 0", flexWrap: "wrap" }}>
            <ScoreGauge
              size={130}
              value={run.share_of_recommendation}
              label="share of rec."
              color={CHART_COLORS.brand}
            />
            <div>
              {change != null && (
                <span className={`delta ${change > 0 ? "good" : change < 0 ? "bad" : "same"}`}>
                  {change > 0 ? "▲" : change < 0 ? "▼" : "="} {Math.abs(change)} pts vs last run
                </span>
              )}
              <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
                Your brand appeared in <strong>{run.seller_appearances}</strong> of{" "}
                <strong>{run.query_count}</strong> AI searches.
              </p>
            </div>
          </div>
          <p className="disclaimer">{run.label}</p>

          {history.length > 1 && <Sparkline points={history} />}

          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 16, marginBottom: 10 }}>
            Top products the AI recommends
          </h4>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>#</th><th>Product / brand</th><th>Appears in</th><th>Best rank</th></tr>
              </thead>
              <tbody>
                {run.top_products.map((t, i) => {
                  const isYou =
                    (run.brand && t.name.toLowerCase().includes(run.brand.toLowerCase())) ||
                    (run.product_name && t.name.toLowerCase().includes(run.product_name.toLowerCase()));
                  return (
                    <tr key={i} style={isYou ? { background: "var(--brand-soft)" } : undefined}>
                      <td>{i + 1}</td>
                      <td style={isYou ? { fontWeight: 700 } : undefined}>{t.name}{isYou ? " ⭐ (you)" : ""}</td>
                      <td>{t.count} / {run.query_count}</td>
                      <td>#{t.best_rank}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 16, marginBottom: 10 }}>
            Queries tested
          </h4>
          <ul className="insight-list rows">
            {run.results.map((r, i) => (
              <li key={i} style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span>"{r.query}"</span>
                {r.seller_found ? (
                  <span className="pill">you appear (#{r.seller_rank})</span>
                ) : (
                  <span className="pill grey">not recommended</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {!run && !busy && (
        <p className="muted">
          Run a measurement to see which products AI assistants recommend for
          buyer searches related to your listing — and whether yours appears.
        </p>
      )}
    </div>
  );
}

function Sparkline({ points }: { points: GeoHistoryPoint[] }) {
  const vals = points.map((p) => p.share_of_recommendation);
  const max = Math.max(...vals, 1);
  const w = 220;
  const h = 40;
  const step = points.length > 1 ? w / (points.length - 1) : w;
  const path = vals
    .map((v, i) => `${i === 0 ? "M" : "L"} ${i * step} ${h - (v / max) * h}`)
    .join(" ");
  return (
    <div style={{ marginTop: 8 }}>
      <svg width={w} height={h} style={{ overflow: "visible" }}>
        <path d={path} fill="none" stroke="var(--brand)" strokeWidth={2} />
        {vals.map((v, i) => (
          <circle key={i} cx={i * step} cy={h - (v / max) * h} r={2.5} fill="var(--brand-ink)" />
        ))}
      </svg>
      <div className="muted" style={{ fontSize: 11 }}>Share-of-recommendation over time</div>
    </div>
  );
}
