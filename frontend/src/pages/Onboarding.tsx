import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { Meta, Workspace, WorkspaceCreate } from "../types";

const STEPS = ["Company", "Platform & Category", "Brand Identity", "Your audience"];

export default function Onboarding() {
  const { setWorkspaceId } = useWorkspace();
  const nav = useNavigate();

  const [step, setStep] = useState(0);
  const [platforms, setPlatforms] = useState<Meta[]>([]);
  const [styles, setStyles] = useState<Meta[]>([]);
  const [budgets, setBudgets] = useState<Meta[]>([]);
  const [countries, setCountries] = useState<Meta[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [existing, setExisting] = useState<Workspace[]>([]);
  const [customCategory, setCustomCategory] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  // "existing" = pick a workspace to open; "create" = run the setup wizard.
  const [mode, setMode] = useState<"existing" | "create">("create");
  const [wsSearch, setWsSearch] = useState("");

  async function deleteWorkspace(id: number, name: string) {
    const ok = window.confirm(
      `Delete workspace "${name}"? This permanently removes it and all its ` +
        `listings, edits and analyses. This cannot be undone.`
    );
    if (!ok) return;
    setDeletingId(id);
    try {
      await api.deleteWorkspace(id);
      setExisting((list) => list.filter((w) => w.id !== id));
    } catch (e) {
      setError(String(e));
    } finally {
      setDeletingId(null);
    }
  }

  const [form, setForm] = useState<WorkspaceCreate>({
    company_name: "",
    platform: "",
    country: "United Kingdom",
    brand_name: "",
    website: "",
    usp: "",
    communication_style: "",
    budget_tier: "",
    target_audience: "",
    category: "",
    keywords: "",
    competitors: "",
  });

  useEffect(() => {
    // Load all the dropdown data. If the API is unreachable, surface a clear
    // banner instead of leaving the dropdowns silently empty.
    Promise.all([
      api.platforms().then(setPlatforms),
      api.styles().then(setStyles),
      api.budgets().then(setBudgets),
      api.countries().then(setCountries),
      api.categories().then(setCategories),
    ]).catch((e) => {
      setMetaError(
        "Couldn't reach the backend API (is it running on http://localhost:8000?). " +
          String(e)
      );
    });
    api.listWorkspaces()
      .then((ws) => {
        setExisting(ws);
        // If the user already has workspaces, default to the "open existing"
        // view; otherwise jump straight into the create wizard.
        if (ws.length > 0) setMode("existing");
      })
      .catch(() => {});
  }, []);

  function set<K extends keyof WorkspaceCreate>(k: K, v: WorkspaceCreate[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function validateStep(): string | null {
    if (step === 0 && !form.company_name.trim()) return "Company name is required.";
    if (step === 1 && !form.platform) return "Please select a platform.";
    if (step === 1 && !form.category) return "Please choose or add a category.";
    if (step === 2 && !form.brand_name.trim()) return "Brand name is required.";
    return null;
  }

  function next() {
    const err = validateStep();
    if (err) return setError(err);
    setError(null);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function submit() {
    const err = validateStep();
    if (err) return setError(err);
    setSaving(true);
    setError(null);
    try {
      const ws = await api.createWorkspace(form);
      setWorkspaceId(ws.id);
      nav("/dashboard");
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  function addCustomCategory() {
    const name = customCategory.trim();
    if (!name) return;
    if (!categories.includes(name)) setCategories((c) => [...c, name]);
    set("category", name);
    setCustomCategory("");
  }

  function initials(name: string): string {
    const parts = (name || "?").trim().split(/\s+/);
    return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "W";
  }

  const pct = Math.round(((step + 1) / STEPS.length) * 100);
  const STEP_ICONS = ["🏢", "🛒", "✨", "🎯"];
  const STEP_TITLES = [
    "Tell us about your company",
    "Where do you sell?",
    "Your brand identity",
    "Who are your customers?",
  ];
  const STEP_SUBS = [
    "The basics — this anchors every listing and analysis to your business.",
    "Pick your marketplace and product category.",
    "Your brand voice and positioning, used across all generated copy.",
    "Describe your typical buyer so the AI writes for the right audience.",
  ];

  return (
    <div className="onb-wrap">
      {/* Left marketing / brand panel */}
      <aside className="onb-aside">
        <div className="a-brand">Klever<span>Klimb</span></div>
        <div className="a-tag">Set up your workspace in under a minute.</div>
        <div className="a-sub">
          Your brand context powers everything — AI-written listings, evidence-backed
          compliance, competitor analysis and cross-marketplace learning.
        </div>
        <div className="a-points">
          <div className="a-point"><span className="a-ic">✓</span><span>Evidence-verified compliance claims</span></div>
          <div className="a-point"><span className="a-ic">✓</span><span>AI visibility &amp; competitor insight</span></div>
          <div className="a-point"><span className="a-ic">✓</span><span>Learns what's working across your category</span></div>
        </div>
      </aside>

      {/* Right form column */}
      <main className="onb-main">
        <div className="onb-mobile-brand">Klever<span>Klimb</span></div>

        {metaError && (
          <div className="banner-error" style={{ marginBottom: 18 }}>
            <p className="error" style={{ margin: 0 }}>{metaError}</p>
            <button className="secondary" style={{ marginTop: 10 }} onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        )}

        {/* Mode toggle — always shown on step 0. "Open existing" is disabled
            (non-clickable) when there are no workspaces, so a new user lands
            straight on "Create new". */}
        {step === 0 && (
          <div className="onb-modes">
            <button
              className={mode === "existing" ? "active" : ""}
              onClick={() => existing.length > 0 && setMode("existing")}
              disabled={existing.length === 0}
              title={existing.length === 0 ? "No workspaces yet — create your first one" : undefined}
            >
              Open existing ({existing.length})
            </button>
            <button className={mode === "create" ? "active" : ""} onClick={() => setMode("create")}>
              + Create new
            </button>
          </div>
        )}

        {/* Existing workspaces — scrollable, height-capped so it never pushes down */}
        {existing.length > 0 && step === 0 && mode === "existing" && (
          <div className="onb-card">
            <h2 className="oc-title" style={{ fontSize: 18 }}>
              <span style={{ marginRight: 8 }}>📂</span>Your workspaces
            </h2>
            <p className="oc-sub">Pick one to open, or switch to “Create new” above.</p>

            {existing.length > 5 && (
              <input
                className="ws-search"
                placeholder="Search workspaces…"
                value={wsSearch}
                onChange={(e) => setWsSearch(e.target.value)}
              />
            )}

            <div className="ws-scroll">
              <div className="ws-list" style={{ marginBottom: 0 }}>
                {existing
                  .filter((w) => {
                    const q = wsSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (w.company_name || "").toLowerCase().includes(q) ||
                      (w.brand_name || "").toLowerCase().includes(q) ||
                      (w.category || "").toLowerCase().includes(q)
                    );
                  })
                  .map((w) => (
                    <div key={w.id} className="ws-card">
                      <div className="ws-ava">{initials(w.brand_name || w.company_name)}</div>
                      <div className="ws-meta">
                        <div className="ws-co">{w.company_name}</div>
                        <div className="ws-sub">{w.brand_name}</div>
                        {w.category && <span className="ws-tag">{w.category}</span>}
                      </div>
                      <button onClick={() => { setWorkspaceId(w.id); nav("/dashboard"); }}>
                        Open
                      </button>
                      <button
                        className="ghost"
                        title="Delete workspace"
                        disabled={deletingId === w.id}
                        onClick={() => deleteWorkspace(w.id, w.company_name)}
                        style={{ color: "var(--danger)" }}
                      >
                        {deletingId === w.id ? "…" : "Delete"}
                      </button>
                    </div>
                  ))}
                {existing.filter((w) => {
                  const q = wsSearch.trim().toLowerCase();
                  if (!q) return false;
                  return !(
                    (w.company_name || "").toLowerCase().includes(q) ||
                    (w.brand_name || "").toLowerCase().includes(q) ||
                    (w.category || "").toLowerCase().includes(q)
                  );
                }).length === existing.length && (
                  <p className="muted" style={{ textAlign: "center", padding: 16 }}>
                    No workspaces match “{wsSearch}”.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Progress bar + step dots — hidden while browsing existing workspaces */}
        {!(existing.length > 0 && step === 0 && mode === "existing") && (
        <>
        <div className="onb-progress">
          <div className="onb-progress-head">
            <span className="p-step">Step {step + 1} of {STEPS.length} · {STEPS[step]}</span>
            <span className="p-pct">{pct}% complete</span>
          </div>
          <div className="onb-progress-track">
            <div className="onb-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="onb-steps">
            {STEPS.map((s, i) => (
              <span key={s} className={`s ${i === step ? "active" : i < step ? "done" : ""}`}>
                <span className="s-dot">{i < step ? "✓" : i + 1}</span>
                {s}
              </span>
            ))}
          </div>
        </div>

        <div className="onb-card">
          <h2 className="oc-title">
            <span style={{ marginRight: 8 }}>{STEP_ICONS[step]}</span>{STEP_TITLES[step]}
          </h2>
          <p className="oc-sub">{STEP_SUBS[step]}</p>

        {step === 0 && (
          <>
            <label>Company name *</label>
            <input
              value={form.company_name}
              onChange={(e) => set("company_name", e.target.value)}
              placeholder="e.g. Trex Ltd"
            />
            <label>Country</label>
            <select
              value={form.country}
              onChange={(e) => set("country", e.target.value)}
            >
              {countries.map((c) => (
                <option key={c.id} value={c.label} disabled={!c.enabled}>
                  {c.label} {c.enabled ? "" : "(coming soon)"}
                </option>
              ))}
            </select>
            <p className="disclaimer">Only the United Kingdom is enabled for now.</p>
          </>
        )}

        {step === 1 && (
          <>
            <label>Platform *</label>
            <select value={form.platform} onChange={(e) => set("platform", e.target.value)}>
              <option value="">Select a platform…</option>
              {platforms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <label>Product category *</label>
            <select value={form.category} onChange={(e) => set("category", e.target.value)}>
              <option value="">Select a category…</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="row" style={{ marginTop: 8 }}>
              <input
                placeholder="…or add a custom category"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
              />
              <button className="secondary" type="button" onClick={addCustomCategory}>
                Add
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <label>Brand name *</label>
            <input
              value={form.brand_name}
              onChange={(e) => set("brand_name", e.target.value)}
              placeholder="e.g. Trex"
            />
            <label>Website (optional)</label>
            <input
              value={form.website ?? ""}
              onChange={(e) => set("website", e.target.value)}
              placeholder="https://…"
            />
            <label>Unique selling point (optional)</label>
            <textarea
              value={form.usp ?? ""}
              onChange={(e) => set("usp", e.target.value)}
              placeholder="What makes your brand different from others? (e.g. 'Only UK brand using recycled merino wool')"
            />
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              This is brand-level — not product-specific. It anchors every listing to your brand voice.
            </p>
            <div className="row">
              <div>
                <label>Communication style</label>
                <select
                  value={form.communication_style ?? ""}
                  onChange={(e) => set("communication_style", e.target.value)}
                >
                  <option value="">Select…</option>
                  {styles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Budget range</label>
                <select
                  value={form.budget_tier ?? ""}
                  onChange={(e) => set("budget_tier", e.target.value)}
                >
                  <option value="">Select…</option>
                  {budgets.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <label>Target audience</label>
            <input
              value={form.target_audience ?? ""}
              onChange={(e) => set("target_audience", e.target.value)}
              placeholder="e.g. UK adults aged 25–45 who enjoy the outdoors"
            />
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Describe your typical customer — this shapes every listing the AI writes for this brand.
            </p>
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              ℹ️ <strong>Keywords and known competitors are per-listing, not per-workspace.</strong>
              {" "}Add them when you create or edit a listing — that way each product has its own
              specific keywords and competitor context rather than a generic brand-level guess.
            </p>
          </>
        )}

          {error && <p className="error" style={{ marginTop: 14 }}>{error}</p>}

          <div style={{ display: "flex", gap: 10, marginTop: 24, alignItems: "center" }}>
            {step > 0 && (
              <button className="secondary" onClick={() => setStep((s) => s - 1)}>
                ← Back
              </button>
            )}
            <div style={{ flex: 1 }} />
            {step < STEPS.length - 1 ? (
              <button onClick={next}>Continue →</button>
            ) : (
              <button onClick={submit} disabled={saving}>
                {saving ? "Creating…" : "Create workspace ✓"}
              </button>
            )}
          </div>
        </div>
        </>
        )}
      </main>
    </div>
  );
}
