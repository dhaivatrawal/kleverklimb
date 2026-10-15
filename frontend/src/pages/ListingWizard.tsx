import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { ListingResult, Meta } from "../types";
import { ListingSections } from "../components/ListingSections";

const PLATFORM_ICONS: Record<string, string> = {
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

const PRICE_OPTIONS = [
  "Budget / value — cheapest option",
  "Competitive / standard — fair price, great quality",
  "Premium — higher price, premium positioning",
];
const VIBE_OPTIONS = [
  "Benefit-driven",
  "Premium — polished & trustworthy",
  "Friendly / casual",
  "Technical",
  "Storytelling",
];

export default function ListingWizard() {
  const { workspace } = useWorkspace();
  const nav = useNavigate();
  const [platforms, setPlatforms] = useState<Meta[]>([]);
  const [selectedMarketplace, setSelectedMarketplace] = useState<string>("");
  const [demoUsed, setDemoUsed] = useState(false);

  const [form, setForm] = useState({
    product_name: "",
    whats_special: "",
    who_for: "",
    price: "",
    vibe: "",
    brand: workspace?.brand_name ?? "",
    sku: "",
    search_terms: "",
    safety_certs: "",
    competitors: "",
  });
  const [result, setResult] = useState<ListingResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.platforms().then((p) => {
      setPlatforms(p);
      if (workspace) setSelectedMarketplace(workspace.platform);
    });
  }, [workspace]);

  function set(k: string, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function loadDemo() {
    setForm({
      product_name: "Merino Wool Hiking Socks",
      whats_special: "80% merino wool, blister-resistant flat seam, machine washable, cushioned sole",
      who_for: "UK winter hikers and ramblers",
      price: PRICE_OPTIONS[1],
      vibe: VIBE_OPTIONS[0],
      brand: workspace?.brand_name ?? "Trex",
      sku: "TRX-SOCK-001",
      search_terms: "hiking socks, merino socks, walking socks",
      safety_certs: "",
      competitors: "Darn Tough, Bridgedale, Smartwool",
    });
    setDemoUsed(true);
  }

  async function generate() {
    if (!workspace) return;
    if (!form.whats_special.trim()) {
      setError("Please describe what makes the product special.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const r = await api.generateListing(workspace.id, {
        ...form,
        marketplace: selectedMarketplace || workspace.platform,
      });
      setResult(r);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  if (result) {
    return (
      <div className="content">
        <div className="page-eyebrow">Listing AI</div>
        <div className="page-head-row">
          <div className="page-title">Your generated listing</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="ghost" onClick={() => setResult(null)}>Generate another</button>
            <button className="dark" onClick={() => nav("/listing")}>Back to listings</button>
          </div>
        </div>
        {result.error && <div className="banner-error"><span className="error">AI error: {result.error}. Partial output shown.</span></div>}
        <div className="card pad-lg">
          <ListingSections listing={result} />
        </div>
      </div>
    );
  }

  return (
    <div className="content">
      <div className="page-eyebrow">Listing AI</div>
      <div className="page-title">New listing task</div>

      {/* 1. Imagery */}
      <div className="card pad-lg">
        <div className="section-num">1. Upload product imagery <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></div>
        <div className="dropzone">
          <div className="up-ico">☁︎</div>
          <div style={{ marginTop: 6 }}>Drag &amp; drop image here</div>
          <div className="muted">or click to browse</div>
        </div>
        <span className="demo-link" onClick={loadDemo}>
          {demoUsed ? "Demo data loaded ✓" : "Or use demo data instantly"}
        </span>
      </div>

      {/* 2. Marketplace */}
      <div className="card pad-lg">
        <div className="section-num">2. Target marketplace</div>
        <div className="mp-grid">
          {platforms.map((p) => (
            <div
              key={p.id}
              className={`mp-tile ${selectedMarketplace === p.id ? "selected" : ""}`}
              onClick={() => setSelectedMarketplace(p.id)}
            >
              <span className="mp-ico">{PLATFORM_ICONS[p.id] ?? "🛒"}</span>
              <span className="mp-name">{p.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Product details */}
      <div className="card pad-lg">
        <div className="section-num">3. Tell us about your product</div>

        <label>What makes your product special? *</label>
        <textarea
          value={form.whats_special}
          onChange={(e) => set("whats_special", e.target.value)}
          placeholder="e.g. Made from merino wool, blister-resistant, machine washable…"
        />

        <label>Who is this product for? <span className="opt">(optional)</span></label>
        <textarea
          value={form.who_for}
          onChange={(e) => set("who_for", e.target.value)}
          placeholder="e.g. winter hikers, ramblers, outdoor enthusiasts…"
        />

        <div className="row">
          <div>
            <label>How would you price this product? <span className="opt">(optional)</span></label>
            <select value={form.price} onChange={(e) => set("price", e.target.value)}>
              <option value="">Select…</option>
              {PRICE_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label>What vibe should the writing have? <span className="opt">(optional)</span></label>
            <select value={form.vibe} onChange={(e) => set("vibe", e.target.value)}>
              <option value="">Select…</option>
              {VIBE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
        </div>

        <div className="row">
          <div>
            <label>Your brand name *</label>
            <input value={form.brand} onChange={(e) => set("brand", e.target.value)} placeholder="e.g. Trex" />
          </div>
          <div>
            <label>Product code (SKU or part number)</label>
            <input value={form.sku} onChange={(e) => set("sku", e.target.value)} placeholder="e.g. TRX-SOCK-001" />
          </div>
        </div>

        <label>Search words buyers type to find products like yours <span className="opt">(optional)</span></label>
        <input value={form.search_terms} onChange={(e) => set("search_terms", e.target.value)}
          placeholder="e.g. merino hiking socks, blister-resistant walking socks" />

        <label>Known competitors for this product <span className="opt">(optional)</span></label>
        <input value={form.competitors || ""} onChange={(e) => set("competitors", e.target.value)}
          placeholder="e.g. Darn Tough, Bridgedale, Smartwool — shapes competitor discovery" />
        <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
          These are product-level, not brand-level. The AI uses them when discovering competitors in your analysis.
        </p>

        <label>Any safety warnings or certifications? <span className="opt">(optional)</span></label>
        <input value={form.safety_certs} onChange={(e) => set("safety_certs", e.target.value)} />

        <label>Product name <span className="opt">(optional)</span></label>
        <input value={form.product_name} onChange={(e) => set("product_name", e.target.value)} />

        {error && <p className="error">{error}</p>}
        <div style={{ marginTop: 18 }}>
          <button onClick={generate} disabled={loading}>
            {loading ? "Generating…" : "Generate full listing"}
          </button>
        </div>
      </div>
    </div>
  );
}
