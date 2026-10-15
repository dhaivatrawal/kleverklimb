import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { AnalysisResult, ListingSummary } from "../types";
import { CoverageChart, ScoreBar } from "../components/Charts";
import CompetitorPanel from "../components/CompetitorPanel";
import GeoPanel from "../components/GeoPanel";

export default function CompetitorAnalysis() {
  const { workspace } = useWorkspace();
  const [yourText, setYourText] = useState("");
  const [competitorText, setCompetitorText] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myListings, setMyListings] = useState<ListingSummary[]>([]);
  const [selectedListing, setSelectedListing] = useState<string>("");
  const [loadingListing, setLoadingListing] = useState(false);

  useEffect(() => {
    if (workspace) api.listListings(workspace.id).then(setMyListings).catch(() => {});
  }, [workspace]);

  async function useMyListing(listingId: string) {
    setSelectedListing(listingId);
    if (!listingId) return;
    setLoadingListing(true);
    try {
      const l = await api.getListing(Number(listingId));
      const parts = [
        l.title,
        (l.bullets ?? []).join("\n"),
        l.description,
        l.keyword_block,
      ].filter(Boolean);
      setYourText(parts.join("\n\n"));
    } finally {
      setLoadingListing(false);
    }
  }

  async function run() {
    if (!workspace) return;
    if (!yourText.trim()) {
      setError("Please paste your own listing text first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const competitors = competitorText.trim()
        ? competitorText.split("\n---\n").map((s) => s.trim()).filter(Boolean)
        : null;
      const r = await api.analyze(workspace.id, yourText, competitors);
      setResult(r);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="content">
      <div className="page-eyebrow">Competitor Analysis</div>
      <div className="page-title">Market Intelligence</div>
      <p className="muted" style={{ marginTop: -14, marginBottom: 20 }}>
        Paste your listing and (optionally) competitors. Leave competitors blank and
        the AI will benchmark against category best practices instead.
        <br />
        <span style={{ fontSize: 12, color: "var(--muted)" }}>
          ℹ️ The analysis uses the text you paste/select here — not your workspace settings.
          Different text = different results.
        </span>
      </p>

      <div className="card">
        {myListings.length > 0 && (
          <>
            <label>Use one of your generated listings</label>
            <div className="row" style={{ alignItems: "center" }}>
              <select value={selectedListing} onChange={(e) => useMyListing(e.target.value)}>
                <option value="">— Select a saved listing (or paste below) —</option>
                {myListings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.product_name || l.title || `Listing #${l.id}`}
                  </option>
                ))}
              </select>
              {loadingListing && <span className="muted" style={{ flex: "0 0 auto" }}>Loading…</span>}
            </div>
            <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              Picks the title, bullets, description and keywords from that listing.
            </p>
          </>
        )}

        <label>Your listing text *</label>
        <textarea value={yourText} onChange={(e) => setYourText(e.target.value)} />
        <label>Competitor listings (optional — separate multiple with a line "---")</label>
        <textarea
          value={competitorText}
          onChange={(e) => setCompetitorText(e.target.value)}
          placeholder="Paste competitor listing text, or leave blank for AI-suggested competitors"
        />
        {error && <p className="error">{error}</p>}
        <div style={{ marginTop: 14 }}>
          <button onClick={run} disabled={loading}>
            {loading ? "Analysing…" : "Analyse"}
          </button>
        </div>
      </div>

      {workspace && (
        <GeoPanel
          workspaceId={workspace.id}
          listingId={selectedListing ? Number(selectedListing) : undefined}
        />
      )}

      {workspace && (
        <CompetitorPanel
          workspaceId={workspace.id}
          yourUnitPrice={workspace.your_unit_price ?? null}
          listingId={selectedListing ? Number(selectedListing) : undefined}
        />
      )}

      {result && (
        <>
          <div className="grid-2">
            <div className="card">
              <h2>Quality scores</h2>
              <ScoreBar
                listingQuality={result.charts.score_breakdown.listing_quality}
                aiReadiness={result.charts.score_breakdown.ai_readiness}
                projected={result.charts.score_breakdown.projected_quality}
              />
              <p className="disclaimer">{result.score_label}</p>
              <p className="muted">
                Competitor source: <span className="pill grey">{result.competitor_source}</span>
              </p>
            </div>
            <div className="card">
              <h2>Attribute coverage</h2>
              <CoverageChart coverage={result.charts.attribute_coverage} />
              <p className="disclaimer">
                Green = present in your listing, red = missing (a quick-win checklist).
              </p>
            </div>
          </div>

          {result.ai_suggested && (
            <div className="card">
              <h2>AI-suggested competitors & searches</h2>
              <span className="pill warn">AI-suggested — not live search results</span>
              <p className="muted" style={{ marginTop: 10 }}>
                <strong>Likely competitors:</strong>{" "}
                {result.ai_suggested.competitors.join(", ") || "—"}
              </p>
              <p className="muted">
                <strong>Common buyer searches:</strong>{" "}
                {result.ai_suggested.buyer_searches.join(", ") || "—"}
              </p>
            </div>
          )}

          <div className="grid-2">
            <div className="card">
              <h2>Gaps vs competitors</h2>
              {result.gaps.length ? (
                <ul className="clean">
                  {result.gaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No major gaps found.</p>
              )}
            </div>
            <div className="card">
              <h2>Optimisation steps</h2>
              <ol className="step-list">
                {result.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h2>🔍 Discover market gaps</h2>
              <p className="muted" style={{ marginTop: -2 }}>
                Unmet needs and angles competitors aren't covering.
              </p>
              {result.market_gaps?.length ? (
                <ul className="clean">
                  {result.market_gaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No distinct market gaps identified.</p>
              )}
            </div>
            <div className="card">
              <h2>⛏️ Mine competitor weaknesses</h2>
              <p className="muted" style={{ marginTop: -2 }}>
                Exploitable weak points in the competition.
              </p>
              {result.competitor_weaknesses?.length ? (
                <ul className="clean">
                  {result.competitor_weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No clear weaknesses surfaced.</p>
              )}
            </div>
          </div>

          <div className="card">
            <h2>💷 Evaluate pricing strategy</h2>
            {result.pricing_strategy?.positioning && (
              <p style={{ fontWeight: 600 }}>{result.pricing_strategy.positioning}</p>
            )}
            {result.pricing_strategy?.recommendations?.length ? (
              <ul className="clean">
                {result.pricing_strategy.recommendations.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">No pricing recommendations available.</p>
            )}
            <p className="disclaimer">
              Strategic reasoning based on your inputs — not live market pricing data.
            </p>
          </div>

          <div className="card">
            <h2>Market keyword table</h2>
            {result.market_table_unavailable ? (
              <p className="muted" style={{ marginTop: 6 }}>🔒 {result.market_table_unavailable}</p>
            ) : (
              <>
                <span className="pill warn">{result.market_table_label}</span>
                <table style={{ marginTop: 12 }}>
                  <thead>
                    <tr>
                      <th>Keyword / attribute</th>
                      <th>Why it works</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.market_table.map((r, i) => (
                      <tr key={i}>
                        <td>{r.keyword}</td>
                        <td className="muted">{r.why_it_works}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>

          {result.uk_suggestions.length > 0 && (
            <div className="card">
              <h2>UK differentiation suggestions</h2>
              <ul className="clean">
                {result.uk_suggestions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <h2>UK compliance</h2>
            <span className="pill warn">
              {result.compliance.review_status === "pending_solicitor_review"
                ? "Sample data — pending solicitor review"
                : result.compliance.review_status}
            </span>
            <table style={{ marginTop: 12 }}>
              <tbody>
                {result.compliance.flags.map((f, i) => (
                  <tr key={i}>
                    <td>{f}</td>
                  </tr>
                ))}
                {result.compliance.flags.length === 0 && (
                  <tr>
                    <td className="muted">
                      No sample compliance entries for this category yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {result.compliance.missing_certs.length > 0 && (
              <p className="muted" style={{ marginTop: 10 }}>
                <strong>Potentially missing vs competitors:</strong>{" "}
                {result.compliance.missing_certs.join(", ")}
              </p>
            )}

            {result.compliance.vat && result.compliance.vat.applicable.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  VAT considerations
                </h4>
                <span className="pill warn">Draft — pending accountant/solicitor review</span>
                <ul className="clean" style={{ marginTop: 8 }}>
                  {result.compliance.vat.applicable.map((v) => (
                    <li key={v.rule_id}>
                      <strong>{v.title}.</strong> {v.requirement_detail}{" "}
                      {v.source_url && (
                        <a href={v.source_url} target="_blank" rel="noreferrer">source</a>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="disclaimer">{result.compliance.vat.disclaimer}</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
