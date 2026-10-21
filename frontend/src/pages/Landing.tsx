import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Lottie from "lottie-react";
import shieldCheck from "../assets/shield-check.json";
import { useTheme } from "../ThemeContext";

/** Reveal-on-scroll: adds .in when the element enters the viewport. */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add("in")),
      { threshold: 0.18 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/** Count-up number animation (for the accuracy stat). */
function useCountUp(target: number, run: boolean, ms = 1400) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, target, ms]);
  return v;
}

export default function Landing() {
  const nav = useNavigate();
  const { theme, toggle } = useTheme();

  return (
    <div className="lp2">
      <div className="lp2-aurora" aria-hidden />

      {/* Nav */}
      <header className="lp2-nav">
        <div className="lp2-logo">Klever<span>Klimb</span></div>
        <div className="lp2-nav-actions">
          <button className="lp2-ghost" onClick={toggle} aria-label="Toggle theme">
            {theme === "dark" ? "🌙" : "☀️"}
          </button>
          <button className="lp2-ghost" onClick={() => nav("/login")}>Sign in</button>
          <button className="lp2-primary sm" onClick={() => nav("/login")}>Get started</button>
        </div>
      </header>

      {/* Hero */}
      <section className="lp2-hero">
        <div className="lp2-hero-copy">
          <span className="lp2-pill">🛡 Compliance-first</span>
          <h1>
            List fast.<br /><span className="lp2-grad">Stay compliant.</span>
          </h1>
          <p>AI listings for UK marketplaces that verify every claim against real evidence.</p>
          <div className="lp2-cta">
            <button className="lp2-primary" onClick={() => nav("/login")}>Start free</button>
            <button className="lp2-ghost lg" onClick={() => nav("/login")}>See it live ↗</button>
          </div>
        </div>
        <VerificationDemo />
      </section>

      {/* Logos / marketplaces strip */}
      <div className="lp2-strip">
        <span>Built for</span>
        {["Amazon", "Etsy", "eBay", "Shopify", "OnBuy", "TikTok Shop"].map((m) => (
          <span key={m} className="lp2-chip">{m}</span>
        ))}
      </div>

      {/* Stat band — data viz, minimal text */}
      <StatBand />

      {/* How it works — animated flow */}
      <FlowSection />

      {/* Feature grid — short labels */}
      <FeatureGrid />

      {/* Final CTA */}
      <section className="lp2-final">
        <h2>Ready to list with confidence?</h2>
        <button className="lp2-primary lg" onClick={() => nav("/login")}>Get started free</button>
        <span className="lp2-note">No card required</span>
      </section>

      <footer className="lp2-footer">
        <div className="lp2-logo sm">Klever<span>Klimb</span></div>
        <span>UK compliance-first listing engine</span>
      </footer>
    </div>
  );
}

/* ---- Animated hero: claims resolve from "checking" to a verdict ---- */
function VerificationDemo() {
  const CLAIMS = [
    { text: "UKCA certified", verdict: "ok", label: "Verified", meta: "Matched to certificate" },
    { text: "Clinically proven", verdict: "warn", label: "Review", meta: "Partial evidence" },
    { text: "Suitable for ages 3+", verdict: "bad", label: "Blocked", meta: "No evidence" },
  ] as const;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (shown >= CLAIMS.length) {
      const reset = setTimeout(() => setShown(0), 3200);
      return () => clearTimeout(reset);
    }
    const t = setTimeout(() => setShown((s) => s + 1), 900);
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div className="lp2-demo-wrap">
      <div className="lp2-shield-badge" aria-hidden>
        <Lottie animationData={shieldCheck} loop autoplay />
      </div>
      <div className="lp2-demo">
      <div className="lp2-demo-head">
        <span className="d r" /><span className="d a" /><span className="d g" />
        <span className="lp2-demo-title">Claim verification</span>
        <span className="lp2-live"><span className="lp2-live-dot" />live</span>
      </div>
      <div className="lp2-demo-body">
        {CLAIMS.map((c, i) => {
          const revealed = i < shown;
          return (
            <div key={c.text} className={`lp2-claim ${revealed ? `show ${c.verdict}` : "checking"}`}>
              <span className="lp2-claim-ic">
                {!revealed ? <span className="lp2-spin" /> : c.verdict === "ok" ? "✓" : c.verdict === "warn" ? "!" : "✕"}
              </span>
              <div className="lp2-claim-main">
                <strong>"{c.text}"</strong>
                <span>{revealed ? c.meta : "Checking evidence…"}</span>
              </div>
              {revealed && <span className={`lp2-verdict ${c.verdict}`}>{c.label}</span>}
            </div>
          );
        })}
      </div>
      <div className="lp2-demo-foot">
        <span>🔒 Publishing gated until claims verify</span>
      </div>
      </div>
    </div>
  );
}

/* ---- Stat band with count-up + animated bars ---- */
function StatBand() {
  const ref = useReveal<HTMLDivElement>();
  const [run, setRun] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setRun(true), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  const acc = useCountUp(96.97, run);

  return (
    <section className="lp2-stats reveal" ref={ref}>
      <div className="lp2-stat">
        <div className="lp2-stat-num">{acc.toFixed(2)}<span>%</span></div>
        <div className="lp2-stat-lab">Claim-check accuracy</div>
        <div className="lp2-ring" style={{ ["--p" as string]: `${run ? 97 : 0}` }} />
      </div>
      <div className="lp2-stat">
        <div className="lp2-stat-num">3</div>
        <div className="lp2-stat-lab">Verdicts: verified · review · blocked</div>
        <div className="lp2-minibars">
          <span style={{ height: run ? "70%" : 0, background: "#6fb738" }} />
          <span style={{ height: run ? "45%" : 0, background: "#d7a13a" }} />
          <span style={{ height: run ? "28%" : 0, background: "#e5533c" }} />
        </div>
      </div>
      <div className="lp2-stat">
        <div className="lp2-stat-num">0</div>
        <div className="lp2-stat-lab">Unverifiable claims published</div>
        <div className="lp2-shield">🛡</div>
      </div>
    </section>
  );
}

/* ---- Animated how-it-works flow ---- */
function FlowSection() {
  const ref = useReveal<HTMLDivElement>();
  const steps = [
    { ic: "📄", t: "Upload evidence" },
    { ic: "✨", t: "Generate listing" },
    { ic: "🛡", t: "Verify claims" },
    { ic: "🚀", t: "Publish safely" },
  ];
  return (
    <section className="lp2-flow reveal" ref={ref}>
      <h2 className="lp2-h2">From evidence to published listing</h2>
      <div className="lp2-flow-track">
        {steps.map((s, i) => (
          <div className="lp2-flow-step" key={s.t} style={{ ["--d" as string]: `${i * 120}ms` }}>
            <div className="lp2-flow-ic">{s.ic}</div>
            <span>{s.t}</span>
            {i < steps.length - 1 && <div className="lp2-flow-arrow">→</div>}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---- Feature grid, minimal text ---- */
function FeatureGrid() {
  const ref = useReveal<HTMLDivElement>();
  const feats = [
    { ic: "🛡", t: "Compliance engine", d: "Evidence-verified claims, UK rules." },
    { ic: "✨", t: "AI listings", d: "UK-localised, conversion-focused copy." },
    { ic: "📊", t: "Competitor analysis", d: "Scores, gaps, pricing moves." },
    { ic: "🤖", t: "AI visibility", d: "How often AI recommends your brand." },
    { ic: "📈", t: "What's working", d: "Learns what drives your sales." },
    { ic: "⚖️", t: "Solicitor-reviewed", d: "Rules signed off before use." },
  ];
  return (
    <section className="lp2-feats reveal" ref={ref}>
      <h2 className="lp2-h2">Everything to list with confidence</h2>
      <div className="lp2-feat-grid">
        {feats.map((f, i) => (
          <div className="lp2-feat" key={f.t} style={{ ["--d" as string]: `${i * 70}ms` }}>
            <div className="lp2-feat-ic">{f.ic}</div>
            <h3>{f.t}</h3>
            <p>{f.d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
