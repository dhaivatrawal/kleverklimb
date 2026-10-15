import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { ListingResult, PublishConnection, PublishRecord, PublishResult } from "../types";

const PRODUCT_TYPES = ["SOCKS", "SHOES", "SHIRT", "BEER", "COSMETIC", "TOYS", "ELECTRONICS", "HOME", "FOOD", "OTHER"];

// Marketplaces with a full demo publish flow built (Amazon first).
const AMAZON_SUPPORTED = ["amazon"];

// Human-readable names and icons for each platform.
const PLATFORM_LABEL: Record<string, string> = {
  amazon: "Amazon",
  etsy: "Etsy",
  ebay: "eBay",
  shopify: "Shopify",
  shein: "Shein",
  notonthehighstreet: "Notonthehighstreet",
  onbuy: "OnBuy",
  tiktok_shop: "TikTok Shop",
  own_website: "Your website",
  other_uk: "Other UK marketplace",
};

const PLATFORM_ICON: Record<string, string> = {
  amazon: "🛒",
  etsy: "🧶",
  ebay: "🏷️",
  shopify: "🛍️",
  shein: "👗",
  notonthehighstreet: "🎁",
  onbuy: "🛒",
  tiktok_shop: "🎵",
  own_website: "🌐",
  other_uk: "🇬🇧",
};

export default function PublishPanel({
  workspaceId,
  listing,
}: {
  workspaceId: number;
  listing: ListingResult;
}) {
  // Derive the marketplace from the listing, falling back to amazon.
  const marketplace = (listing.marketplace || "amazon").toLowerCase();
  const platformLabel = PLATFORM_LABEL[marketplace] ?? marketplace;
  const platformIcon = PLATFORM_ICON[marketplace] ?? "🛒";
  const isAmazonFlow = AMAZON_SUPPORTED.includes(marketplace);

  const [conn, setConn] = useState<PublishConnection | null>(null);
  const [history, setHistory] = useState<PublishRecord[]>([]);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [busy, setBusy] = useState(false);

  const [fields, setFields] = useState({
    product_type: listing.product_type ?? "",
    barcode: listing.barcode ?? "",
    barcode_type: listing.barcode_type ?? "EAN",
    price_gbp: listing.price_gbp != null ? String(listing.price_gbp) : "",
    quantity: listing.quantity != null ? String(listing.quantity) : "",
  });

  useEffect(() => {
    if (isAmazonFlow) {
      api.publishConnection(workspaceId, "amazon").then(setConn).catch(() => {});
      api.publishHistory(listing.id).then(setHistory).catch(() => {});
    } else {
      // For non-Amazon, still load history in case they previously had Amazon
      api.publishHistory(listing.id).then(setHistory).catch(() => {});
    }
  }, [workspaceId, listing.id, isAmazonFlow]);

  const connected = !!conn?.connected;

  async function connect() {
    setBusy(true);
    try {
      const c = await api.publishConnect(workspaceId, "amazon", `My ${platformLabel} account (demo)`);
      setConn({ ...c, connected: true });
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    await api.publishDisconnect(workspaceId, "amazon");
    setConn({ connected: false, marketplace: "amazon" });
  }

  async function saveFields() {
    await api.setPublishFields(listing.id, {
      product_type: fields.product_type || null,
      barcode: fields.barcode || null,
      barcode_type: fields.barcode_type || null,
      price_gbp: fields.price_gbp ? parseFloat(fields.price_gbp) : null,
      quantity: fields.quantity ? parseInt(fields.quantity, 10) : null,
    });
  }

  async function publish() {
    setBusy(true);
    setResult(null);
    try {
      await saveFields();
      const r = await api.publishListing(listing.id, "amazon");
      setResult(r);
      const h = await api.publishHistory(listing.id);
      setHistory(h);
    } catch (e) {
      setResult({ status: "error", detail: String(e) });
    } finally {
      setBusy(false);
    }
  }

  function set(k: string, v: string) {
    setFields((f) => ({ ...f, [k]: v }));
  }

  // ---- Non-Amazon platforms: show coming soon ----
  if (!isAmazonFlow) {
    return (
      <div className="card pad-lg">
        <div className="page-head-row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>{platformIcon} Publish to {platformLabel}</h2>
          <span className="pill grey">Coming soon</span>
        </div>
        <div style={{ padding: "16px", background: "var(--surface-2)", borderRadius: 12, fontSize: 13 }}>
          <p style={{ margin: "0 0 8px" }}>
            Direct publishing to <strong>{platformLabel}</strong> is on our roadmap.
            The full flow (connect account → validate fields → publish) is already built for Amazon
            and will be wired for {platformLabel} next.
          </p>
          <p className="muted" style={{ margin: 0 }}>
            For now: use the generated listing above to manually copy your content into {platformLabel}.
            The "Copy all" button at the top of the listing copies everything in one click.
          </p>
        </div>

        {history.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Publish history
            </h4>
            <table className="variant-table" style={{ border: "1px solid var(--line)" }}>
              <thead><tr><th>When</th><th>Platform</th><th>Status</th><th>Ref</th></tr></thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id}>
                    <td>{r.created_at?.slice(0, 16).replace("T", " ")}</td>
                    <td className="muted">{PLATFORM_LABEL[r.marketplace ?? ""] ?? r.marketplace ?? "—"}</td>
                    <td>{r.status}{r.demo ? " (demo)" : ""}</td>
                    <td>{r.external_id ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // ---- Amazon: full demo flow ----
  return (
    <div className="card pad-lg">
      <div className="sample-banner">
        <span className="sample-dot">●</span>
        <div>
          <strong>Demo publishing</strong> — simulates Amazon's Selling Partner API.
          No real listing is created yet. Connect a live seller account + SP-API credentials after approval to go live.
        </div>
      </div>

      <div className="page-head-row" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>{platformIcon} Publish to {platformLabel}</h2>
        {connected ? (
          <span className="pill live-pill"><span className="live-dot" /> Connected {conn?.demo ? "(demo)" : ""}</span>
        ) : (
          <span className="pill grey">Not connected</span>
        )}
      </div>

      {!connected ? (
        <>
          <p className="muted">Connect your Amazon seller account to publish listings directly.</p>
          <button onClick={connect} disabled={busy}>{busy ? "Connecting…" : `Connect ${platformLabel} account`}</button>
        </>
      ) : (
        <>
          <p className="muted">
            {conn?.account_label} · <a href="#" onClick={(e) => { e.preventDefault(); disconnect(); }}>Disconnect</a>
          </p>

          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 16 }}>
            Required fields
          </h4>
          <div className="row">
            <div>
              <label>Product type</label>
              <select value={fields.product_type} onChange={(e) => set("product_type", e.target.value)}>
                <option value="">Select…</option>
                {PRODUCT_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label>Price (£)</label>
              <input type="number" step="0.01" value={fields.price_gbp} onChange={(e) => set("price_gbp", e.target.value)} />
            </div>
            <div>
              <label>Quantity</label>
              <input type="number" value={fields.quantity} onChange={(e) => set("quantity", e.target.value)} />
            </div>
          </div>
          <div className="row">
            <div style={{ flex: 2 }}>
              <label>Barcode (GTIN / UPC / EAN)</label>
              <input value={fields.barcode} onChange={(e) => set("barcode", e.target.value)} placeholder="e.g. 5012345678900" />
            </div>
            <div>
              <label>Barcode type</label>
              <select value={fields.barcode_type} onChange={(e) => set("barcode_type", e.target.value)}>
                {["EAN", "UPC", "GTIN", "exempt"].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <button onClick={publish} disabled={busy}>
              {busy ? "Publishing…" : `🚀 Publish to ${platformLabel}`}
            </button>
          </div>

          {result && (
            <div className={`publish-result ${result.status}`} style={{ marginTop: 14 }}>
              {result.status === "submitted" && (
                <>
                  <strong>✓ Submitted{result.demo ? " (demo)" : ""}</strong>
                  {result.external_id && <div className="muted">Mock ASIN: {result.external_id}</div>}
                  {result.detail && <div className="muted" style={{ fontSize: 12 }}>{result.detail}</div>}
                </>
              )}
              {result.status === "needs_fields" && (
                <span className="error">Missing required fields: {result.missing?.join(", ")}</span>
              )}
              {result.status === "not_connected" && <span className="error">{result.message}</span>}
              {result.status === "blocked_by_claims" && (
                <div>
                  <strong style={{ color: "var(--danger)" }}>⚠ {result.message}</strong>
                  {(result.blocking ?? []).length > 0 && (
                    <ul className="clean" style={{ marginTop: 8 }}>
                      {(result.blocking ?? []).map((c) => (
                        <li key={c.id} style={{ fontSize: 13 }}>
                          <strong>{c.section}:</strong> "{c.text}"
                          <span className="muted"> — {c.claim_type}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                    Go to the <strong>Evidence tab</strong> to fix blocking claims.
                  </p>
                </div>
              )}
              {result.status === "error" && <span className="error">{result.detail}</span>}
            </div>
          )}
        </>
      )}

      {history.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Publish history
          </h4>
          <table className="variant-table" style={{ border: "1px solid var(--line)" }}>
            <thead><tr><th>When</th><th>Status</th><th>Ref</th></tr></thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.id}>
                  <td>{r.created_at?.slice(0, 16).replace("T", " ")}</td>
                  <td>{r.status}{r.demo ? " (demo)" : ""}</td>
                  <td>{r.external_id ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
