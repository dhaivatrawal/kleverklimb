import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { Competitor, CompetitorProfile } from "../types";
import { SalesTrend } from "./Charts";
import { useWorkspace } from "../WorkspaceContext";

export default function CompetitorPanel({
  workspaceId,
  yourUnitPrice,
  listingId,
}: {
  workspaceId: number;
  yourUnitPrice?: number | null;
  listingId?: number;
}) {
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [addName, setAddName] = useState("");
  const [addUrl, setAddUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [addNote, setAddNote] = useState<string | null>(null);
  const { setWorkspaceId } = useWorkspace();
  const [unitPrice, setUnitPrice] = useState<string>(
    yourUnitPrice != null ? String(yourUnitPrice) : ""
  );

  async function saveUnitPrice() {
    const val = parseFloat(unitPrice);
    if (isNaN(val)) return;
    await api.updateWorkspace(workspaceId, { your_unit_price: val });
    setWorkspaceId(workspaceId); // reload workspace so comparison updates
  }

  useEffect(() => {
    api.listCompetitors(workspaceId).then(setCompetitors).catch(() => {});
  }, [workspaceId]);

  const kept = competitors.filter((c) => c.status === "kept");

  async function discover() {
    setDiscovering(true);
    setError(null);
    try {
      const r = await api.discoverCompetitors(workspaceId, listingId);
      if (r.error) setError(r.error);
      setSourceLabel(r.source_label ?? "");
      const list = await api.listCompetitors(workspaceId);
      setCompetitors(list);
    } catch (e) {
      setError(String(e));
    } finally {
      setDiscovering(false);
    }
  }

  async function remove(id: number) {
    await api.setCompetitorStatus(id, "removed");
    setCompetitors((c) => c.map((x) => (x.id === id ? { ...x, status: "removed" } : x)));
  }
  async function keep(id: number) {
    await api.setCompetitorStatus(id, "kept");
    setCompetitors((c) => c.map((x) => (x.id === id ? { ...x, status: "kept" } : x)));
  }

  async function addManual() {
    if (!addName.trim() && !addUrl.trim()) return;
    setAdding(true);
    setAddNote(null);
    try {
      const c = await api.addCompetitor(
        workspaceId,
        addName.trim() || addUrl.trim(),
        addUrl.trim() || undefined
      );
      setCompetitors((list) => [c, ...list]);
      setAddName("");
      setAddUrl("");
      if (c.fetch_status === "ok") {
        setAddNote(`✓ Fetched live details from the listing: “${c.name}”.`);
      } else if (c.fetch_status === "blocked") {
        setAddNote(`⚠ ${c.fetch_note ?? "That site blocked the fetch."} Added with sample data.`);
      } else if (c.fetch_status === "error") {
        setAddNote(`⚠ ${c.fetch_note ?? "Couldn't read that page."} Added with sample data.`);
      }
    } catch (e) {
      setAddNote(String(e));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="card pad-lg">
      <div className="sample-banner">
        <span className="sample-dot">●</span>
        <div>
          <strong>Data sources:</strong> real fields are fetched from public
          listings where available. Competitor sales/revenue estimates require a
          licensed data provider (e.g. Keepa) and are hidden unless demo mode is
          on. Amazon's API only returns your own data, never competitors'.
        </div>
      </div>

      <div className="page-head-row" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>🏁 Competitors</h2>
        <button onClick={discover} disabled={discovering}>
          {discovering ? "Discovering…" : "✨ Discover competitors"}
        </button>
      </div>
      {listingId && (
        <p style={{ fontSize: 12, color: "var(--brand-ink)", margin: "0 0 8px" }}>
          ✦ Discovery is based on your selected listing — competitors will match that specific product.
        </p>
      )}
      {!listingId && (
        <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 8px" }}>
          ℹ️ Select a listing from the dropdown above for more specific competitor discovery.
        </p>
      )}
      {sourceLabel && <span className="pill warn">{sourceLabel}</span>}
      {error && <p className="error">{error}</p>}

      <div className="row" style={{ marginTop: 12, alignItems: "flex-end" }}>
        <div style={{ maxWidth: 260 }}>
          <label style={{ marginTop: 0 }}>Your product's price per unit (£)</label>
          <input
            type="number"
            step="0.01"
            placeholder="e.g. 2.10"
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
          />
        </div>
        <button className="secondary" onClick={saveUnitPrice} style={{ flex: "0 0 auto" }}>
          Save
        </button>
        <div style={{ flex: 1 }} />
      </div>
      <p className="muted" style={{ fontSize: 12 }}>
        Set this to compare your per-unit price against each competitor's pack options.
      </p>

      {/* manual add — keeps the URL/name option you asked to retain */}
      <div className="row" style={{ marginTop: 14 }}>
        <input placeholder="Add a competitor by name" value={addName} onChange={(e) => setAddName(e.target.value)} />
        <input placeholder="…or paste a listing URL (we'll fetch real details)" value={addUrl} onChange={(e) => setAddUrl(e.target.value)} />
        <button
          className="secondary"
          onClick={addManual}
          disabled={adding || (!addName.trim() && !addUrl.trim())}
          style={{ flex: "0 0 auto" }}
        >
          {adding ? "Fetching…" : "+ Add"}
        </button>
      </div>
      {addNote && <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>{addNote}</p>}

      {competitors.length === 0 ? (
        <p className="muted" style={{ marginTop: 16 }}>
          No competitors yet. Click “Discover competitors” to let the AI suggest
          likely ones, then keep the relevant and remove the rest.
        </p>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 16 }}>
            Keep the relevant competitors, remove the rest. Your choices train future discovery.
          </p>
          <div style={{ display: "grid", gap: 12, marginTop: 8 }}>
            {competitors.map((c) => (
              <CompetitorCard
                key={c.id}
                c={c}
                yourUnitPrice={yourUnitPrice}
                onKeep={() => keep(c.id)}
                onRemove={() => remove(c.id)}
              />
            ))}
          </div>
          <p className="disclaimer" style={{ marginTop: 12 }}>
            {kept.length} kept · metrics shown are sample data for demonstration, not
            real competitor figures.
          </p>
        </>
      )}
    </div>
  );
}

function CompetitorCard({
  c,
  yourUnitPrice,
  onKeep,
  onRemove,
}: {
  c: Competitor;
  yourUnitPrice?: number | null;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const [profile, setProfile] = useState<CompetitorProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [refetching, setRefetching] = useState(false);
  const [refetchNote, setRefetchNote] = useState<string | null>(null);
  const removed = c.status === "removed";

  async function loadProfile() {
    if (profile) { setOpen((o) => !o); return; }
    setLoading(true);
    try {
      const p = await api.competitorProfile(c.id);
      setProfile(p);
      setOpen(true);
    } finally {
      setLoading(false);
    }
  }

  async function refetch() {
    setRefetching(true);
    setRefetchNote(null);
    try {
      const r = await api.refetchCompetitor(c.id);
      if (r.status === "ok") {
        // Reload the profile so fresh live values show.
        const p = await api.competitorProfile(c.id);
        setProfile(p);
        setOpen(true);
        setRefetchNote("✓ Updated with current data from the listing.");
      } else {
        setRefetchNote(`⚠ ${r.message ?? "Couldn't refresh this listing."}`);
      }
    } catch (e) {
      setRefetchNote(String(e));
    } finally {
      setRefetching(false);
    }
  }

  const isLive = Boolean(c.est_metrics?.live?.fetched);

  return (
    <div
      className={`comp-card ${isLive ? "live" : "sample"}`}
      style={{ opacity: removed ? 0.5 : 1 }}
    >
      <div className="comp-head">
        <div className={`comp-logo ${isLive ? "live" : ""}`}>{c.name.slice(0, 2).toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>{c.product || c.name}</div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            by {c.name}{c.marketplace ? ` · ${c.marketplace}` : ""}
          </div>
          {c.why_competes && <div className="muted" style={{ fontSize: 12 }}>{c.why_competes}</div>}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {isLive ? (
            <span className="pill live-pill" title="Details fetched live from the real listing">
              <span className="live-dot" /> Live listing
            </span>
          ) : (
            <span className="pill grey" title="AI-suggested; confirm with a listing URL or search">
              {c.verification === "unverified_suggestion"
                ? "Unverified suggestion"
                : c.source === "user_added"
                ? "You added"
                : "AI-discovered"}
            </span>
          )}
          {removed ? (
            <button className="ghost mini" onClick={onKeep}>Keep</button>
          ) : (
            <button className="ghost mini" onClick={onRemove} title="Remove (irrelevant)">✕ Remove</button>
          )}
        </div>
      </div>

      {!removed && (
        <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="ghost mini" onClick={loadProfile} disabled={loading}>
            {loading ? "Loading…" : open ? "Hide intel" : isLive ? "📊 View intel" : "📊 View estimated intel"}
          </button>
          {isLive && (
            <button className="ghost mini" onClick={refetch} disabled={refetching} title="Re-fetch current data from the listing">
              {refetching ? "Fetching…" : "↻ Fetch again"}
            </button>
          )}
          {refetchNote && <span className="muted" style={{ fontSize: 12 }}>{refetchNote}</span>}
        </div>
      )}

      {open && profile && !profile.error && (
        <div className="comp-profile">
          <span className={`pill ${profile.has_live ? "live-pill" : "warn"}`} style={{ marginBottom: 10 }}>
            {profile.has_live ? <span className="live-dot" /> : profile.demo_mode ? "🧪 " : "🔒 "}
            {profile.estimate_label ?? (profile.demo_mode ? "Sample data — not real figures." : "Live fields only")}
          </span>
          <div className="comp-metrics">
            <Metric
              label={profile.live?.per_unit ? "Price / unit" : "Price"}
              value={profile.live?.per_unit ?? profile.est_price_band ?? "—"}
              sub={profile.live?.per_unit ? `${profile.est_price_band ?? ""} pack` : undefined}
              live={!!profile.live?.per_unit || (profile.has_live && !!profile.live?.price)}
            />
            <Metric
              label="Rating"
              value={profile.live?.rating || profile.est_rating ? `${profile.est_rating}★` : "—"}
              live={!!profile.live?.rating}
            />
            <Metric
              label="Reviews"
              value={profile.live?.review_count ? fmt(profile.est_review_count) : profile.live?.trustpilot_handle ? "Trustpilot" : fmt(profile.est_review_count)}
              live={!!profile.live?.review_count}
            />
            {/* Sample-only tiles: present only when DEMO_MODE returned them */}
            {profile.est_monthly_units != null && (
              <Metric label="Est. units/mo" value={fmt(profile.est_monthly_units)} />
            )}
            {profile.est_monthly_revenue_gbp != null && (
              <Metric label="Est. revenue/mo" value={`£${fmt(profile.est_monthly_revenue_gbp)}`} />
            )}
            {profile.stock_signal && (
              <Metric label="Stock" value={profile.stock_signal.replace(/_/g, " ")} />
            )}
          </div>
          {profile.sample_unavailable && (
            <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
              🔒 {profile.sample_unavailable}
            </p>
          )}
          {profile.live?.trustpilot_url && (
            <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
              ⭐ Reviews on{" "}
              <a href={profile.live.trustpilot_url} target="_blank" rel="noreferrer">
                Trustpilot ({profile.live.trustpilot_handle})
              </a>{" "}
              — live review counts integrate via Trustpilot's API post-launch.
            </p>
          )}

          {profile.live?.variants && profile.live.variants.length > 1 && (
            <div style={{ marginTop: 14 }}>
              <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                <span className="live-corner" style={{ position: "static", display: "inline-block", marginRight: 6 }} />
                Pack options (live)
              </h4>
              <table className="variant-table">
                <thead>
                  <tr>
                    <th>Option</th>
                    <th>Price</th>
                    <th>Per unit</th>
                    <th>Subscribe</th>
                    {yourUnitPrice != null && <th>vs you</th>}
                  </tr>
                </thead>
                <tbody>
                  {profile.live.variants.map((v, i) => {
                    let delta: JSX.Element | string = "—";
                    if (yourUnitPrice != null && v.per_unit_value != null) {
                      const diff = v.per_unit_value - yourUnitPrice;
                      if (Math.abs(diff) < 0.005) {
                        delta = <span className="delta same">= same</span>;
                      } else if (diff > 0) {
                        // competitor is dearer per unit → you're cheaper (good)
                        delta = <span className="delta good">you −£{diff.toFixed(2)}</span>;
                      } else {
                        delta = <span className="delta bad">you +£{Math.abs(diff).toFixed(2)}</span>;
                      }
                    }
                    return (
                      <tr key={i} className={v.available === false ? "oos" : ""}>
                        <td>{v.title}{v.available === false ? " (sold out)" : ""}</td>
                        <td>{v.price}</td>
                        <td>{v.per_unit ?? "—"}</td>
                        <td>{v.subscribe_per_unit ? `${v.subscribe_per_unit}/unit` : v.subscribe_price ?? "—"}</td>
                        {yourUnitPrice != null && <td>{delta}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {yourUnitPrice == null && (
                <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Set your product's price-per-unit in workspace settings to see a
                  side-by-side comparison here.
                </p>
              )}
            </div>
          )}

          {profile.trend_points && profile.trend_points.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Est. 12-week sales trend {profile.surges?.length ? "· red dots = surges (hover for reason)" : ""}
              </h4>
              <SalesTrend points={profile.trend_points} surges={profile.surges ?? []} />
              {profile.surges && profile.surges.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Surges &amp; likely reasons
                  </h4>
                  <ul className="surge-list">
                    {profile.surges.map((s, i) => (
                      <li key={i}>
                        <span className="surge-when">{s.label} · {s.month}</span>
                        <span className="surge-why">{s.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {profile.sentiment && (
            <div style={{ marginTop: 14 }}>
              <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Sentiment</h4>
              <div className="sentiment-bar">
                <span style={{ width: `${(profile.sentiment.positive ?? 0) * 100}%`, background: "var(--ok)" }} />
                <span style={{ width: `${(profile.sentiment.neutral ?? 0) * 100}%`, background: "var(--gold)" }} />
                <span style={{ width: `${(profile.sentiment.negative ?? 0) * 100}%`, background: "var(--danger)" }} />
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                {Math.round((profile.sentiment.positive ?? 0) * 100)}% positive ·{" "}
                {Math.round((profile.sentiment.neutral ?? 0) * 100)}% neutral ·{" "}
                {Math.round((profile.sentiment.negative ?? 0) * 100)}% negative
              </div>
              {profile.sentiment_themes && (
                <div className="row" style={{ marginTop: 10 }}>
                  <div>
                    <div className="muted" style={{ fontSize: 12, fontWeight: 700 }}>👍 Loved</div>
                    <ul className="clean" style={{ margin: "4px 0" }}>
                      {(profile.sentiment_themes.loved ?? []).map((t, i) => <li key={i} style={{ fontSize: 13 }}>{t}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="muted" style={{ fontSize: 12, fontWeight: 700 }}>👎 Complaints</div>
                    <ul className="clean" style={{ margin: "4px 0" }}>
                      {(profile.sentiment_themes.complaints ?? []).map((t, i) => <li key={i} style={{ fontSize: 13 }}>{t}</li>)}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
          {profile.assortment_note && (
            <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>
              <strong>Assortment:</strong> {profile.assortment_note}
            </p>
          )}
        </div>
      )}
      {open && profile?.error && <p className="error">{profile.error}</p>}
    </div>
  );
}

function Metric({ label, value, sub, live }: { label: string; value: string; sub?: string; live?: boolean }) {
  return (
    <div className={`comp-metric ${live ? "live" : ""}`}>
      {live && <span className="live-corner" title="Fetched live from the real listing" />}
      <div className="cm-val">{value}</div>
      <div className="cm-label">{label}</div>
      {sub && <div className="cm-sub">{sub}</div>}
    </div>
  );
}

function fmt(n?: number): string {
  if (n === undefined || n === null) return "—";
  return n.toLocaleString("en-GB");
}
