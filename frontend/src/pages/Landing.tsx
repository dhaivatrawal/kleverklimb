import { useNavigate } from "react-router-dom";
import { useTheme } from "../ThemeContext";
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
  useMotionValue,
  useInView,
} from "framer-motion";
import { useRef, useState, useEffect, lazy, Suspense } from "react";
import SafeBoundary from "../components/SafeBoundary";

// 3D WebGL background, lazy-loaded so Three.js only downloads on the landing.
const Scene3D = lazy(() => import("../components/Scene3D"));

/* ------------------------------------------------------------------ */
/*  Crazy scroll-driven landing (Framer Motion + Tailwind, Vite-safe) */
/* ------------------------------------------------------------------ */

export default function Landing() {
  const nav = useNavigate();
  const { theme, toggle } = useTheme();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.3 });

  return (
    <div className="lp3">
      {/* top scroll-progress bar */}
      <motion.div className="lp3-progress" style={{ scaleX: progress }} />

      {/* animated backdrop: 3D scene + grid + aurora glow */}
      <div className="lp3-bg" aria-hidden>
        <div className="lp3-grid" />
        <div className="lp3-aurora" />
        <SafeBoundary>
          <Suspense fallback={null}>
            <Scene3D />
          </Suspense>
        </SafeBoundary>
      </div>

      {/* all content sits above the fixed galaxy backdrop */}
      <div className="lp3-content">
      {/* nav */}
      <header className="lp3-nav">
        <div className="lp3-logo">Klever<span>Klimb</span></div>
        <div className="lp3-nav-actions">
          <button className="lp3-ghost" onClick={toggle} aria-label="Toggle theme">
            {theme === "dark" ? "🌙" : "☀️"}
          </button>
          <button className="lp3-ghost" onClick={() => nav("/login")}>Sign in</button>
          <button className="lp3-primary sm" onClick={() => nav("/login")}>Get started</button>
        </div>
      </header>

      <Hero onStart={() => nav("/login")} />
      <MarqueeStrip />
      <StickyVerify />
      <StatsSection />
      <TiltFeatures />
      <FinalCTA onStart={() => nav("/login")} />

      <footer className="lp3-footer">
        <div className="lp3-logo sm">Klever<span>Klimb</span></div>
        <span>UK compliance-first listing engine</span>
      </footer>
      </div>
    </div>
  );
}

/* ---------------- Hero with cursor spotlight ---------------- */
function Hero({ onStart }: { onStart: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(50);
  const my = useMotionValue(50);

  function onMove(e: React.MouseEvent) {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    mx.set(((e.clientX - r.left) / r.width) * 100);
    my.set(((e.clientY - r.top) / r.height) * 100);
  }

  // Single-value useTransform reading both motion values (the multi-value
  // array signature isn't supported in framer-motion v14 and crashes at runtime).
  const spotlight = useTransform(mx, (x) =>
    `radial-gradient(600px circle at ${x}% ${my.get()}%, rgba(139,123,255,0.20), transparent 60%)`
  );

  return (
    <section ref={ref} onMouseMove={onMove} className="lp3-hero">
      <motion.div className="lp3-spotlight" style={{ background: spotlight }} aria-hidden />
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
        className="lp3-hero-inner"
      >
        <motion.span
          className="lp3-pill"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
        >
          🛡 Compliance-first · UK marketplaces
        </motion.span>

        <h1 className="lp3-title">
          {"List fast.".split("").map((c, i) => (
            <motion.span key={`a${i}`} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.03 }}>
              {c === " " ? "\u00A0" : c}
            </motion.span>
          ))}
          <br />
          <span className="lp3-grad">
            {"Stay compliant.".split("").map((c, i) => (
              <motion.span key={`b${i}`} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 + i * 0.03 }}>
                {c === " " ? "\u00A0" : c}
              </motion.span>
            ))}
          </span>
        </h1>

        <motion.p
          className="lp3-sub"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9 }}
        >
          AI listings that verify every claim against real evidence.
        </motion.p>

        <motion.div
          className="lp3-cta"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.05 }}
        >
          <button className="lp3-primary" onClick={onStart}>Start free</button>
          <button className="lp3-ghost lg" onClick={onStart}>See it live ↓</button>
        </motion.div>

        <motion.div
          className="lp3-scrollhint"
          animate={{ y: [0, 8, 0] }}
          transition={{ repeat: Infinity, duration: 1.6 }}
        >
          ↓ scroll
        </motion.div>
      </motion.div>
    </section>
  );
}

/* ---------------- Infinite marquee of marketplaces ---------------- */
function MarqueeStrip() {
  const items = ["Amazon", "Etsy", "eBay", "Shopify", "OnBuy", "TikTok Shop", "Not on the High Street"];
  const row = [...items, ...items];
  return (
    <div className="lp3-marquee">
      <span className="lp3-marquee-label">Built for</span>
      <div className="lp3-marquee-mask">
        <motion.div
          className="lp3-marquee-track"
          animate={{ x: ["0%", "-50%"] }}
          transition={{ repeat: Infinity, ease: "linear", duration: 22 }}
        >
          {row.map((m, i) => <span className="lp3-chip" key={i}>{m}</span>)}
        </motion.div>
      </div>
    </div>
  );
}

/* ---------------- Sticky scroll-telling verification ---------------- */
function StickyVerify() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  const claims = [
    { text: "UKCA certified", verdict: "ok", label: "Verified", meta: "Matched to certificate" },
    { text: "Clinically proven", verdict: "warn", label: "Review", meta: "Partial evidence" },
    { text: "Suitable for ages 3+", verdict: "bad", label: "Blocked", meta: "No evidence" },
  ] as const;

  const [active, setActive] = useState(0);
  const isMobile = typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches;
  useEffect(() => {
    if (isMobile) { setActive(claims.length); return; }  // reveal all; no sticky on mobile
    return scrollYProgress.on("change", (v) => {
      setActive(Math.min(claims.length, Math.floor(v * (claims.length + 0.4))));
    });
  }, [scrollYProgress, isMobile]);

  return (
    <section ref={ref} className="lp3-sticky">
      <div className="lp3-sticky-inner">
        <div className="lp3-sticky-copy">
          <span className="lp3-eyebrow">The engine</span>
          <h2>Every claim, checked<br />before it ships.</h2>
          <p>Scroll to watch the verification decide each claim from real evidence.</p>
          <div className="lp3-sticky-dots">
            {claims.map((_, i) => (
              <span key={i} className={`lp3-dot ${i < active ? "on" : ""}`} />
            ))}
          </div>
        </div>
        <div className="lp3-sticky-card">
          <div className="lp3-card-head">
            <span className="d r" /><span className="d a" /><span className="d g" />
            <span className="lp3-card-title">Claim verification</span>
          </div>
          <div className="lp3-card-body">
            {claims.map((c, i) => {
              const revealed = i < active;
              return (
                <motion.div
                  key={c.text}
                  className={`lp3-claim ${revealed ? `show ${c.verdict}` : ""}`}
                  animate={{ opacity: revealed ? 1 : 0.35, scale: revealed ? 1 : 0.98 }}
                  transition={{ type: "spring", stiffness: 200, damping: 22 }}
                >
                  <span className="lp3-claim-ic">
                    {revealed ? (c.verdict === "ok" ? "✓" : c.verdict === "warn" ? "!" : "✕") : i + 1}
                  </span>
                  <div className="lp3-claim-main">
                    <strong>"{c.text}"</strong>
                    <span>{revealed ? c.meta : "Waiting…"}</span>
                  </div>
                  {revealed && <span className={`lp3-verdict ${c.verdict}`}>{c.label}</span>}
                </motion.div>
              );
            })}
          </div>
          <div className="lp3-card-foot">🔒 Publishing gated until claims verify</div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Count-up stats ---------------- */
function StatsSection() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  return (
    <section ref={ref} className="lp3-stats">
      <CountStat run={inView} to={96.97} decimals={2} suffix="%" label="Claim-check accuracy" />
      <CountStat run={inView} to={0} label="Unverifiable claims published" shield />
      <CountStat run={inView} to={6} label="Marketplaces supported" />
      <CountStat run={inView} to={70} label="Automated tests passing" />
    </section>
  );
}

function CountStat({ run, to, decimals = 0, suffix = "", label, shield }: {
  run: boolean; to: number; decimals?: number; suffix?: string; label: string; shield?: boolean;
}) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return;
    let raf = 0; const start = performance.now(); const ms = 1400;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, to]);
  return (
    <motion.div
      className="lp3-stat"
      initial={{ opacity: 0, y: 24 }}
      animate={run ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.5 }}
    >
      <div className="lp3-stat-num">
        {shield ? "🛡" : v.toFixed(decimals)}<span>{suffix}</span>
      </div>
      <div className="lp3-stat-lab">{label}</div>
    </motion.div>
  );
}

/* ---------------- 3D tilt feature cards ---------------- */
function TiltFeatures() {
  const feats = [
    { ic: "🛡", t: "Compliance engine", d: "Evidence-verified claims, UK rules." },
    { ic: "✨", t: "AI listings", d: "UK-localised, conversion-focused copy." },
    { ic: "📊", t: "Competitor analysis", d: "Scores, gaps, pricing moves." },
    { ic: "🤖", t: "AI visibility", d: "How often AI recommends your brand." },
    { ic: "📈", t: "What's working", d: "Learns what drives your sales." },
    { ic: "⚖️", t: "Solicitor-reviewed", d: "Rules signed off before use." },
  ];
  return (
    <section className="lp3-feats">
      <SectionTitle>Everything to list with confidence</SectionTitle>
      <div className="lp3-feat-grid">
        {feats.map((f, i) => <TiltCard key={f.t} {...f} index={i} />)}
      </div>
    </section>
  );
}

function TiltCard({ ic, t, d, index }: { ic: string; t: string; d: string; index: number }) {
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 300, damping: 20 });
  const sry = useSpring(ry, { stiffness: 300, damping: 20 });

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    ry.set(px * 14);
    rx.set(-py * 14);
  }
  function reset() { rx.set(0); ry.set(0); }

  return (
    <motion.div
      className="lp3-feat"
      onMouseMove={onMove}
      onMouseLeave={reset}
      style={{ rotateX: srx, rotateY: sry, transformPerspective: 800 }}
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ delay: index * 0.06 }}
    >
      <div className="lp3-feat-ic">{ic}</div>
      <h3>{t}</h3>
      <p>{d}</p>
    </motion.div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <motion.h2
      className="lp3-h2"
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.6 }}
      transition={{ duration: 0.5 }}
    >
      {children}
    </motion.h2>
  );
}

/* ---------------- Final CTA ---------------- */
function FinalCTA({ onStart }: { onStart: () => void }) {
  return (
    <motion.section
      className="lp3-final"
      initial={{ opacity: 0, scale: 0.96 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true, amount: 0.5 }}
      transition={{ duration: 0.6 }}
    >
      <h2>Ready to list with confidence?</h2>
      <button className="lp3-primary lg" onClick={onStart}>Get started free</button>
      <span className="lp3-note">No card required</span>
    </motion.section>
  );
}
