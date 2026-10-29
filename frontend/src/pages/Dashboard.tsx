import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import { DistributionDonut, CHART_COLORS } from "../components/Charts";

function timeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Morning";
  if (h < 18) return "Afternoon";
  return "Evening";
}

export default function Dashboard() {
  const { workspace } = useWorkspace();
  const nav = useNavigate();
  const [count, setCount] = useState<number>(0);
  const [evidenceGrounded, setEvidenceGrounded] = useState<number>(0);

  useEffect(() => {
    if (!workspace) return;
    api.listListings(workspace.id).then((l) => {
      setCount(l.length);
      setEvidenceGrounded(l.filter((x) => (x as { evidence_grounded?: number }).evidence_grounded).length);
    }).catch(() => {});
  }, [workspace]);

  if (!workspace) return null;
  const firstName = workspace.company_name.split(/\s+/)[0];

  // Evidence-grounding coverage: how many of your listings are backed by
  // confirmed evidence. This is the metric that matters for compliant selling,
  // and unlike a profile-completeness bar it reflects real, ongoing work.
  const groundedPct = count > 0 ? Math.round((evidenceGrounded / count) * 100) : 0;

  return (
    <div className="content">
      <div className="page-head-row">
        <div>
          <div className="greeting">{timeGreeting()}, {firstName} 👋</div>
          <div className="page-title" style={{ marginBottom: 4 }}>Dashboard</div>
        </div>
        <span className="pill dot">{workspace.brand_name}</span>
      </div>

      {/* Hero + profile gauge */}
      <div className="grid-3">
        <div className="hero-card">
          <div className="eyebrow">Active workspace</div>
          <h1>{workspace.brand_name}</h1>
          <p>{workspace.usp ? workspace.usp : "No description set — add a USP to sharpen every listing."}</p>
          <div className="chips">
            <span className="hero-chip">🏷 {workspace.category ?? "—"}</span>
            <span className="hero-chip">🛒 {workspace.platform}</span>
            <span className="hero-chip">📍 {workspace.country}</span>
            {workspace.budget_tier && <span className="hero-chip">💷 {workspace.budget_tier}</span>}
          </div>
        </div>

        {count > 0 ? (
          <div className="card" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
            <DistributionDonut
              size={132}
              centerValue={`${groundedPct}%`}
              centerLabel="grounded"
              segments={[
                { label: "Evidence-grounded", value: evidenceGrounded, color: CHART_COLORS.brand },
                { label: "Not yet grounded", value: Math.max(count - evidenceGrounded, 0), color: "var(--surface-3)" },
              ]}
            />
            <div style={{ textAlign: "center" }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Evidence grounding</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {evidenceGrounded} of {count} listing{count === 1 ? "" : "s"} backed by confirmed evidence
              </div>
            </div>
          </div>
        ) : (
          <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 10 }}>
            <div className="eyebrow">Get started</div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Build your first listing</div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              Generate a compliant, UK-localised listing in a couple of minutes. Upload
              evidence and KleverKlimb checks every claim before you publish.
            </p>
            <button className="primary" style={{ alignSelf: "flex-start" }} onClick={() => nav("/listing/new")}>
              New listing →
            </button>
          </div>
        )}
      </div>

      {/* KPI row */}
      <div className="kpi-row" style={{ marginTop: 4 }}>
        <div className="kpi">
          <div className="k-val">{count}</div>
          <div className="k-label">📄 Listings built</div>
        </div>
        <div className="kpi">
          <div className="k-val pos">{evidenceGrounded}</div>
          <div className="k-label">🛡 Evidence-grounded</div>
        </div>
        <div className="kpi">
          <div className="k-val">{workspace.category ? "1" : "0"}</div>
          <div className="k-label">🏷 Category</div>
        </div>
        <div className="kpi">
          <div className="k-val" style={{ fontSize: 20 }}>Free</div>
          <div className="k-label">✦ Current plan</div>
        </div>
      </div>

      <h2 className="font-display" style={{ fontSize: 20, margin: "22px 0 16px" }}>Your tools</h2>
      <div className="grid-2">
        <div className="card tool-card" onClick={() => nav("/listing")}>
          <span className="pill" style={{ float: "right" }}>All plans</span>
          <div className="tool-icon">✨</div>
          <h2>Listing AI</h2>
          <p className="muted">
            Generate high-converting, UK-localised product listings for Amazon,
            eBay, Etsy, Shopify and more.
          </p>
          <span className="tool-link">Generate listing <span className="arr">→</span></span>
        </div>

        <div className="card tool-card" onClick={() => nav("/analysis")}>
          <span className="pill grey" style={{ float: "right" }}>All plans</span>
          <div className="tool-icon accent">📊</div>
          <h2>Competitor Analysis</h2>
          <p className="muted">
            See how you stack up — listing quality &amp; AI-readiness scores,
            market gaps, competitor weaknesses, pricing strategy and UK compliance.
          </p>
          <span className="tool-link">Open analysis <span className="arr">→</span></span>
        </div>

        <div className="card tool-card" onClick={() => nav("/whats-working")}>
          <span className="pill grey" style={{ float: "right" }}>All plans</span>
          <div className="tool-icon" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>📈</div>
          <h2>What's working</h2>
          <p className="muted">
            Track what drives sales across marketplaces and unlock anonymised
            category insights from other sellers.
          </p>
          <span className="tool-link">View insights <span className="arr">→</span></span>
        </div>

        <div className="card tool-card" onClick={() => nav("/compliance-rules")}>
          <span className="pill grey" style={{ float: "right" }}>All plans</span>
          <div className="tool-icon" style={{ background: "var(--brand-soft)", color: "var(--warn)" }}>⚖️</div>
          <h2>Compliance Rules</h2>
          <p className="muted">
            The UK compliance rules and VAT guidance your listings are checked
            against — every rule extracted from official UK government guidance
            and checked against its source.
          </p>
          <span className="tool-link">View rules <span className="arr">→</span></span>
        </div>
      </div>
    </div>
  );
}
