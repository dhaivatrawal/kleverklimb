import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";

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

  useEffect(() => {
    if (workspace) api.listListings(workspace.id).then((l) => setCount(l.length)).catch(() => {});
  }, [workspace]);

  if (!workspace) return null;
  const firstName = workspace.company_name.split(/\s+/)[0];

  return (
    <div className="content">
      <div className="page-head-row">
        <div>
          <div className="greeting">{timeGreeting()}, {firstName} 👋</div>
          <div className="page-title" style={{ marginBottom: 4 }}>Dashboard</div>
        </div>
        <span className="pill dot">{workspace.brand_name}</span>
      </div>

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

        <div className="card stat-card">
          <div className="stat-row">
            <div className="s-ico">📄</div>
            <div>
              <div className="s-val">{count}</div>
              <div className="s-label">Listings built</div>
            </div>
          </div>
          <div style={{ height: 1, background: "var(--line-2)" }} />
          <div className="stat-row">
            <div className="s-ico accent">✦</div>
            <div>
              <div className="s-val" style={{ fontSize: 20 }}>Free</div>
              <div className="s-label">Current plan</div>
            </div>
          </div>
        </div>
      </div>

      <h2 className="font-display" style={{ fontSize: 20, margin: "14px 0 16px" }}>Your tools</h2>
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
      </div>
    </div>
  );
}
