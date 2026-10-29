import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { AnalysisResult, ListingSummary } from "../types";
import { ScoreGauge, ProgressRow, CHART_COLORS } from "../components/Charts";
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

  const [tab, setTab] = useState<"intel" | "geo" | "competitors">("intel");

  return (
    <div className="content">
      <div className="page-eyebrow">Competitor Analysis</div>
      <div className="page-title">Market Intelligence</div>

      {/* Tab bar — one place to switch between the three tools (less scrolling) */}
      <div className="tabbar">
        <button className={tab === "intel" ? "active" : ""} onClick={() => setTab("intel")}>
          <span className="tab-ico">📊</span> Market Intelligence
        </button>
        <button className={tab === "geo" ? "active" : ""} onClick={() => setTab("geo")}>
          <span className="tab-ico">🤖</span> AI Visibility (GEO)
        </button>
        <button className={tab === "competitors" ? "active" : ""} onClick={() => setTab("competitors")}>
          <span className="tab-ico">🏷️</span> Competitors
        </button>
      </div>

      {/* --- TAB: AI Visibility (GEO) --- */}
      {tab === "geo" && workspace && (
        <div>
          <p className="tab-intro">
            How often AI assistants recommend your brand for buyer questions in your category.
            Re-run to track changes over time.
          </p>
          <GeoPanel
            workspaceId={workspace.id}
            listingId={selectedListing ? Number(selectedListing) : undefined}
          />
        </div>
      )}

      {/* --- TAB: Competitors --- */}
      {tab === "competitors" && workspace && (
        <div>
          <p className="tab-intro">
            AI-discovered competitors for your product, curated by you. Estimated metrics are
            AI-modelled (labelled), not scraped.
          </p>
          <CompetitorPanel
            workspaceId={workspace.id}
            yourUnitPrice={workspace.your_unit_price ?? null}
            listingId={selectedListing ? Number(selectedListing) : undefined}
          />
        </div>
      )}

      {/* --- TAB: Market Intelligence (analyse) --- */}
      {tab === "intel" && (
      <>
      <p className="tab-intro">
        Paste your listing and (optionally) competitors. Leave competitors blank and
        the AI will benchmark against category best practices instead.
        <br />
        <span style={{ fontSize: 12 }}>
          ℹ️ The analysis uses the text you paste/select here — not your workspace settings.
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

      {result && (
        <>
          <div className="grid-2">
            <div className="card">
              <h2>Quality scores</h2>
              <p className="oc-sub" style={{ marginTop: 2 }}>Listing quality, AI-readiness and projected score after fixes.</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "space-around", flexWrap: "wrap", margin: "16px 0 8px" }}>
                <div style={{ textAlign: "center" }}>
                  <ScoreGauge value={result.charts.score_breakdown.listing_quality} size={118} color={CHART_COLORS.accent} />
                  <div className="muted" style={{ fontSize: 12, marginTop: 6, fontWeight: 600 }}>Listing quality</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <ScoreGauge value={result.charts.score_breakdown.ai_readiness} size={118} color={CHART_COLORS.teal} />
                  <div className="muted" style={{ fontSize: 12, marginTop: 6, fontWeight: 600 }}>AI-readiness</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <ScoreGauge value={result.charts.score_breakdown.projected_quality} size={118} color={CHART_COLORS.brand} />
                  <div className="muted" style={{ fontSize: 12, marginTop: 6, fontWeight: 600 }}>Projected</div>
                </div>
              </div>
              <p className="disclaimer">{result.score_label}</p>
              <p className="muted">
                Competitor source: <span className="pill grey">{result.competitor_source}</span>
              </p>
            </div>
            <div className="card">
              <h2>Attribute coverage</h2>
              <p className="oc-sub" style={{ marginTop: 2 }}>Which quality attributes are present in your listing.</p>
              <div style={{ marginTop: 14 }}>
                {Object.entries(result.charts.attribute_coverage).map(([label, present]) => (
                  <ProgressRow
                    key={label}
                    label={label}
                    value={present ? 100 : 0}
                    suffix={present ? "% ✓" : "% — missing"}
                    color={present ? CHART_COLORS.teal : CHART_COLORS.rose}
                  />
                ))}
              </div>
              <p className="disclaimer">
                Full bar = present in your listing; empty = a quick-win to add.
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
                <ul className="insight-list warn" style={{ marginTop: 12 }}>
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
              <ol className="step-list" style={{ marginTop: 12 }}>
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
                <ul className="insight-list accent" style={{ marginTop: 12 }}>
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
                <ul className="insight-list warn" style={{ marginTop: 12 }}>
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
              <p style={{ fontWeight: 600, marginTop: 8 }}>{result.pricing_strategy.positioning}</p>
            )}
            {result.pricing_strategy?.recommendations?.length ? (
              <ul className="insight-list" style={{ marginTop: 12 }}>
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
                <span className="pill warn" style={{ marginBottom: 14, display: "inline-flex" }}>{result.market_table_label}</span>
                <div className="kw-grid">
                  {result.market_table.map((r, i) => (
                    <div className="kw-tile" key={i}>
                      <span className="kw-chip">{r.keyword}</span>
                      <p className="kw-why">{r.why_it_works}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {result.uk_suggestions.length > 0 && (
            <div className="card">
              <h2>UK differentiation suggestions</h2>
              <ul className="insight-list" style={{ marginTop: 12 }}>
                {result.uk_suggestions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
              <h2 style={{ margin: 0 }}>UK compliance</h2>
              <span className="pill">
                {result.compliance.review_status === "checked"
                  ? "Checked against official guidance"
                  : result.compliance.review_status === "legal_reviewed"
                  ? "Reviewed by a legal professional"
                  : result.compliance.review_status}
              </span>
            </div>
            <div className="compliance-disclaimer">
              <span>ℹ️</span>
              <span>Based on official UK government guidance. This is not legal advice. Check the requirements for your own products with your own solicitor.</span>
            </div>
            {result.compliance.flags.length > 0 ? (
              <ul className="insight-list" style={{ marginTop: 12 }}>
                {result.compliance.flags.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ marginTop: 8 }}>
                No sample compliance entries for this category yet.
              </p>
            )}
            {result.compliance.missing_certs.length > 0 && (
              <p className="muted" style={{ marginTop: 12 }}>
                <strong>Potentially missing vs competitors:</strong>{" "}
                {result.compliance.missing_certs.join(", ")}
              </p>
            )}

            {result.compliance.vat && result.compliance.vat.applicable.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em", margin: 0 }}>
                    VAT considerations
                  </h4>
                  <span className="pill warn">Draft — verify with HMRC or your accountant</span>
                </div>
                <ul className="insight-list" style={{ marginTop: 10 }}>
                  {result.compliance.vat.applicable.map((v) => (
                    <li key={v.rule_id}>
                      <span><strong>{v.title}.</strong> {v.requirement_detail}{" "}
                      {v.source_url && (
                        <a href={v.source_url} target="_blank" rel="noreferrer">source ↗</a>
                      )}</span>
                    </li>
                  ))}
                </ul>
                <p className="disclaimer">{result.compliance.vat.disclaimer}</p>
              </div>
            )}
          </div>
        </>
      )}
      </>
      )}
    </div>
  );
}
