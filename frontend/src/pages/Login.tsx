import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../AuthContext";
import BrandPanel from "../components/BrandPanel";
import { PLANS, TRIAL_DAYS, isPlanId } from "../pricing";

export default function Login() {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();

  // /signup opens in "create account" mode; ?plan=<id> records the chosen plan.
  const onSignup = location.pathname === "/signup";
  const planParam = params.get("plan");
  const selectedPlan = isPlanId(planParam) ? planParam : null;
  const planName = selectedPlan ? PLANS.find((p) => p.id === selectedPlan)?.name : null;

  const [mode, setMode] = useState<"login" | "register">(onSignup ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") await login(email.trim(), password);
      else await register(email.trim(), password, fullName.trim() || undefined, selectedPlan ?? undefined);
      nav("/");
    } catch (err) {
      const msg = String(err);
      if (msg.includes("401")) setError("Incorrect email or password.");
      else if (msg.includes("409")) setError("An account with that email already exists.");
      else setError(msg.replace(/^\d+:\s*/, ""));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onb-wrap">
      <BrandPanel
        tagline={mode === "login" ? "Welcome back to KleverKlimb." : "Join KleverKlimb."}
        subtitle="The AI listing engine for UK sellers — evidence-backed compliance, competitor intelligence, and learning that improves every listing you write."
      />

      <main className="onb-main">
        <div className="onb-mobile-brand">Klever<span>Klimb</span></div>

        <div className="onb-card" style={{ maxWidth: 420 }}>
        <h2 className="oc-title">
          {mode === "login" ? "Sign in" : "Create your account"}
        </h2>
        <p className="oc-sub">
          {mode === "login"
            ? "Welcome back. Sign in to your workspaces."
            : "Set up an account to manage your listings."}
        </p>
        {mode === "register" && planName && (
          <div className="signup-plan-note">
            Starting your <strong>{TRIAL_DAYS}-day free trial</strong> on the <strong>{planName}</strong> plan.
            Demo version: payments are not live and every feature is unlocked.
          </div>
        )}

        <form onSubmit={submit}>
          {mode === "register" && (
            <label style={{ display: "block", marginBottom: 12 }}>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Full name (optional)</div>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={inputStyle}
                autoComplete="name"
              />
            </label>
          )}
          <label style={{ display: "block", marginBottom: 12 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Email</div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
              autoComplete="email"
            />
          </label>
          <label style={{ display: "block", marginBottom: 16 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Password</div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={inputStyle}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </label>

          {error && (
            <div style={{ color: "var(--danger)", fontSize: 13, marginBottom: 12 }}>{error}</div>
          )}

          <button type="submit" disabled={busy} style={{ width: "100%" }}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <div style={{ marginTop: 16, fontSize: 13, textAlign: "center" }} className="muted">
          {mode === "login" ? (
            <>
              No account?{" "}
              <button className="link" type="button" onClick={() => { setMode("register"); setError(null); }}>
                Create one
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button className="link" type="button" onClick={() => { setMode("login"); setError(null); }}>
                Sign in
              </button>
            </>
          )}
        </div>
        </div>
      </main>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "9px 11px",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontSize: 14,
};
