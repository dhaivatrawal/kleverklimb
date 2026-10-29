import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { WhyThisListing as WTL } from "../types";

export default function WhyThisListingPanel({ listingId }: { listingId: number }) {
  const [data, setData] = useState<WTL | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    api.whyThisListing(listingId).then(setData).catch(() => {});
  }, [listingId]);

  const hasPatterns = data && data.patterns.length > 0;

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: hasPatterns ? "pointer" : "default" }}
        onClick={() => hasPatterns && setOpen((o) => !o)}
      >
        <div>
          <h4 style={{ margin: 0, fontSize: 14 }}>
            ✦ Why this listing looks like this
            {data?.prompt_version && (
              <span className="pill grey" style={{ marginLeft: 8, fontSize: 11 }}>{data.prompt_version}</span>
            )}
          </h4>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
            {hasPatterns
              ? `${data.patterns.length} pattern(s) from your sales history influenced this listing's style.`
              : "Once you record sales outcomes and refine listings, patterns that improved performance will appear here and personalise future generations."}
          </p>
        </div>
        {hasPatterns && (
          <span className="muted" style={{ fontSize: 13 }}>{open ? "▲ Hide" : "▼ Show"}</span>
        )}
      </div>

      {open && hasPatterns && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
          <ul className="clean">
            {data.patterns.map((p, i) => {
              const effect = p.effect ?? p.mean_effect ?? 0;
              const sign = effect >= 0 ? "+" : "";
              return (
                <li key={i} style={{ fontSize: 13, marginBottom: 8 }}>
                  <strong>{p.change_feature.replace(/_/g, " ")}</strong>
                  {" — "}
                  <span style={{ color: effect >= 0 ? "var(--ok)" : "var(--danger)" }}>
                    {sign}{(effect * 100).toFixed(0)}% effect
                  </span>
                  {" "}
                  <span className="muted">
                    ({p.source === "own" ? "your own sales data" : "anonymised category data"}
                    {p.confidence ? `, ${p.confidence} confidence` : ""})
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="disclaimer">
            Effects are measured estimates — they may not predict future performance.
          </p>
        </div>
      )}

      {!hasPatterns && (
        <div style={{ marginTop: 10, padding: "10px 14px", background: "var(--surface-2)", borderRadius: 10, fontSize: 13 }}>
          <strong>How to unlock this:</strong>
          <ol style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.8 }}>
            <li>Record sales outcomes for your listings (📈 What's working → Import sales CSV or manual entry)</li>
            <li>The system tracks which listing changes (benefit-led title, size guide, etc.) correlate with better sales</li>
            <li>After enough data, future generations automatically apply your best-performing patterns</li>
          </ol>
        </div>
      )}
    </div>
  );
}
