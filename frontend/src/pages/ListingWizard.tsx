import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { Meta, ImageComplianceItem } from "../types";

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Product image analysis (vision → packaging text/warnings → compliance ticks)
  const imgRef = useRef<HTMLInputElement>(null);
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [imgExtraction, setImgExtraction] = useState<Record<string, unknown> | null>(null);
  const [imgChecklist, setImgChecklist] = useState<ImageComplianceItem[]>([]);

  async function analyzeImages(files: File[]) {
    if (!workspace || files.length === 0) return;
    setImgFiles(files);
    setAnalyzing(true);
    setError(null);
    try {
      const r = await api.analyzeProductImages(workspace.id, files);
      setImgExtraction(r.extraction);
      setImgChecklist(r.compliance_checklist ?? []);
    } catch (e) {
      setError("Image analysis failed: " + String(e));
    } finally {
      setAnalyzing(false);
    }
  }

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
      product_name: "Little Oak Wooden Stacking Toy, 7 rings",
      whats_special: "Beech wood with water-based paint, passes EN 71-1/71-2/71-3 toy safety tests, UKCA and CE marked, suitable for 12 months and over, no sharp edges",
      who_for: "Parents of toddlers aged 12 months to 3 years",
      price: PRICE_OPTIONS[1],
      vibe: VIBE_OPTIONS[0],
      brand: workspace?.brand_name ?? "Little Oak Toys",
      sku: "LO-STACK-01",
      search_terms: "wooden stacking toy, stacking rings toddler, montessori toy 1 year old, wooden toys for toddlers",
      safety_certs: "EN 71-1:2014+A1:2018, EN 71-2:2020, EN 71-3:2019+A1:2021 — all PASS. UKCA marked. CE marked.",
      competitors: "Melissa & Doug, Hape, Plan Toys",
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
        image_extraction: imgExtraction,
        image_compliance: imgChecklist,
      });
      // Go straight to the full listing view (tabs: Listing / Evidence + Publish),
      // instead of the limited inline result. This is the same screen you'd
      // reach by opening the listing from the list.
      if (r.id) {
        nav(`/listing/${r.id}`);
        return;
      }
      setError(r.error || "Generation failed — no listing was created.");
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="content">
      <div className="page-eyebrow">Listing AI</div>
      <div className="page-title">New listing task</div>

      {/* 1. Imagery */}
      <div className="card pad-lg">
        <div className="section-num">1. Upload product imagery <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></div>
        <p className="muted" style={{ marginTop: -6, marginBottom: 10, fontSize: 13 }}>
          Upload product/packaging photos and we'll read the text, nutrition and safety
          warnings, then check them against your UK compliance requirements.
        </p>
        <div
          className="dropzone"
          onClick={() => imgRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const fs = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/")); if (fs.length) analyzeImages(fs); }}
          style={{ opacity: analyzing ? 0.6 : 1 }}
        >
          <div className="up-ico">{analyzing ? "⏳" : "☁︎"}</div>
          <div style={{ marginTop: 6 }}>
            {analyzing ? "Reading packaging…" : imgFiles.length ? `${imgFiles.length} image(s) selected` : "Drag & drop product photos here"}
          </div>
          <div className="muted">or click to browse (JPG/PNG)</div>
          <input
            ref={imgRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: "none" }}
            onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) analyzeImages(fs); }}
          />
        </div>

        {imgExtraction && (
          <div style={{ marginTop: 14 }}>
            <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Read from your photos
            </h4>
            <div style={{ display: "grid", gap: 6, fontSize: 13, marginTop: 6 }}>
              {!!imgExtraction.product_text && <div><strong>Text:</strong> {String(imgExtraction.product_text)}</div>}
              {!!imgExtraction.ingredients && <div><strong>Ingredients/materials:</strong> {String(imgExtraction.ingredients)}</div>}
              {!!imgExtraction.nutrition && <div><strong>Nutrition:</strong> {String(imgExtraction.nutrition)}</div>}
              {!!imgExtraction.age_suitability && <div><strong>Age suitability:</strong> {String(imgExtraction.age_suitability)}</div>}
              {Array.isArray(imgExtraction.warnings) && (imgExtraction.warnings as string[]).length > 0 && (
                <div><strong>Warnings:</strong> {(imgExtraction.warnings as string[]).join("; ")}</div>
              )}
              {Array.isArray(imgExtraction.markings) && (imgExtraction.markings as string[]).length > 0 && (
                <div><strong>Marks:</strong> {(imgExtraction.markings as string[]).join(", ")}</div>
              )}
            </div>

            {imgChecklist.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Compliance check vs. your category
                </h4>
                <ul className="insight-list rows" style={{ marginTop: 8 }}>
                  {imgChecklist.map((c, i) => (
                    <li key={i} style={{ alignItems: "flex-start", gap: 8 }}>
                      <span style={{ fontSize: 15 }}>
                        {c.status === "met" ? "✅" : c.status === "not_found" ? "⚠️" : "•"}
                      </span>
                      <span>
                        {c.rule_text}
                        {c.status === "met" && (
                          <span style={{ color: "var(--brand-ink)", fontWeight: 600 }}> — detected on packaging</span>
                        )}
                        {c.status === "not_found" && (
                          <span style={{ color: "var(--warn)" }}> — not detected, please verify</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                  These ticks are fed into the generated listing's compliance note.
                </p>
              </div>
            )}
          </div>
        )}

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
          placeholder="e.g. Made from beech wood, EN 71 safety tested, suitable for 12 months+"
        />

        <label>Who is this product for? <span className="opt">(optional)</span></label>
        <textarea
          value={form.who_for}
          onChange={(e) => set("who_for", e.target.value)}
          placeholder="e.g. parents of toddlers aged 1-3, nursery and gift buyers"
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
          placeholder="e.g. wooden stacking toy, toddler stacking rings, montessori toy" />

        <label>Known competitors for this product <span className="opt">(optional)</span></label>
        <input value={form.competitors || ""} onChange={(e) => set("competitors", e.target.value)}
          placeholder="e.g. Melissa & Doug, Hape, Plan Toys — shapes competitor discovery" />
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
