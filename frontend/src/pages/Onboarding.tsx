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
    api.listWorkspaces().then(setExisting).catch(() => {});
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

  return (
    <div className="content" style={{ maxWidth: 720 }}>
      <div className="brand" style={{ fontSize: 24, fontWeight: 800, padding: "0 0 8px" }}>
        Klever<span style={{ color: "var(--brand-ink)" }}>Klimb</span>
      </div>
      <div className="page-title" style={{ marginBottom: 6 }}>Create your workspace</div>
      <p className="muted">
        Set up your brand context once — every listing and analysis uses it.
      </p>

      {metaError && (
        <div className="card" style={{ borderColor: "var(--danger)" }}>
          <p className="error">{metaError}</p>
          <button className="secondary" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      )}

      {existing.length > 0 && step === 0 && (
        <div className="card">
          <h2>Continue an existing workspace</h2>
          {existing.map((w) => (
            <div
              key={w.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 0",
                borderBottom: "1px solid var(--line-2)",
              }}
            >
              <div style={{ flex: 1 }}>
                <strong>{w.company_name}</strong>
                <span className="muted"> — {w.brand_name}</span>
              </div>
              <button
                className="secondary"
                onClick={() => {
                  setWorkspaceId(w.id);
                  nav("/dashboard");
                }}
              >
                Open
              </button>
              <button
                className="ghost"
                title="Delete workspace"
                disabled={deletingId === w.id}
                onClick={() => deleteWorkspace(w.id, w.company_name)}
                style={{ color: "var(--danger)", borderColor: "var(--line)" }}
              >
                {deletingId === w.id ? "Deleting…" : "Delete"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="wizard-progress">
        {STEPS.map((s, i) => (
          <span key={s} className={`step ${i === step ? "active" : i < step ? "done" : ""}`}>
            {i + 1}. {s}
          </span>
        ))}
      </div>

      <div className="card">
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

        {error && <p className="error">{error}</p>}

        <div className="row" style={{ marginTop: 18 }}>
          {step > 0 && (
            <button className="secondary" onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
          )}
          {step < STEPS.length - 1 ? (
            <button onClick={next}>Next</button>
          ) : (
            <button onClick={submit} disabled={saving}>
              {saving ? "Creating…" : "Create workspace"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
