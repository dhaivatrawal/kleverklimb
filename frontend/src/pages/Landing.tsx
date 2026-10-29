import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import MarketingLayout from "../components/MarketingLayout";
import { ProgressRow, CHART_COLORS } from "../components/Charts";
import {
  IShield, ISparkle, IChart, IRobot, ITrend, IScale, ICheck, IDoc, IGlobe, IArrow,
} from "../components/Icons";

/* reveal-on-scroll wrapper */
function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.55, ease: [0.22, 0.8, 0.2, 1], delay }}
    >
      {children}
    </motion.div>
  );
}

const MARKETPLACES = ["Amazon", "Etsy", "eBay", "Shopify", "OnBuy", "TikTok Shop"];

export default function Landing() {
  const nav = useNavigate();
  return (
    <MarketingLayout>
      {/* ===== HERO — full-bleed dark ===== */}
      <section className="hero2">
        <div className="hero2-inner">
          <motion.div
            className="hero2-copy"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="hero2-eyebrow"><IShield size={14} /> UK COMPLIANCE-FIRST LISTING ENGINE</span>
            <h1>List fast.<br /><em>Stay compliant.</em></h1>
            <p>Write AI product listings for UK marketplaces — and never publish a claim you can't prove.</p>
            <div className="hero2-cta">
              <button className="mk-btn solid lg light" onClick={() => nav("/login")}>Start free <IArrow size={16} /></button>
              <button className="hero2-ghost" onClick={() => nav("/services")}>Explore services</button>
            </div>
            <div className="hero2-stats">
              <div><strong>6+</strong><span>Marketplaces</span></div>
              <div><strong>100%</strong><span>Claims checked</span></div>
              <div><strong>0</strong><span>Unverified published</span></div>
            </div>
          </motion.div>

          <motion.div
            className="hero2-card-wrap"
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.15 }}
          >
            <ClaimCard />
          </motion.div>
        </div>
        <div className="hero2-marquee">
          <span className="hero2-marquee-label">Built for</span>
          <div className="marquee">
            <div className="marquee-track">
              {MARKETPLACES.concat(MARKETPLACES).map((m, i) => (
                <span className="marquee-item" key={`${m}-${i}`}>{m}<Dot /></span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ===== BEFORE / AFTER (white) ===== */}
      <section className="band band-white">
        <Reveal><SectionHead kicker="See the difference" title="A sharper, safer listing in minutes" /></Reveal>
        <Reveal delay={0.1}>
          <div className="mk-compare">
            <div className="mk-compare-col before">
              <div className="mk-compare-tag before">Before</div>
              <h4>"Wool Socks - Warm Comfortable Hiking Walking Outdoor"</h4>
              <ul>
                <li><IX /> Keyword-stuffed title, no benefit</li>
                <li><IX /> "Clinically proven antibacterial" — no evidence</li>
                <li><IX /> No size guide or care info</li>
                <li><IX /> Generic description, weak keywords</li>
              </ul>
            </div>
            <div className="mk-compare-arrow"><IArrow size={22} /></div>
            <div className="mk-compare-col after">
              <div className="mk-compare-tag after">After</div>
              <h4>"Merino Wool Hiking Socks — Blister-Resistant, Cushioned, UK 4–12"</h4>
              <ul>
                <li><ICheck size={15} /> Benefit-led, readable title</li>
                <li><ICheck size={15} /> Only claims backed by your evidence</li>
                <li><ICheck size={15} /> Size guide + wash care included</li>
                <li><ICheck size={15} /> Buyer-intent keywords woven in</li>
              </ul>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ===== FEATURES (grey) ===== */}
      <section className="band band-grey">
        <Reveal><SectionHead kicker="What we do" title="A complete, compliant listing workspace" /></Reveal>
        <div className="feat-grid2">
          {[
            { icon: <IShield />, title: "Compliance engine", text: "Evidence-linked verification decides what you can claim." },
            { icon: <ISparkle />, title: "AI listing generation", text: "UK-localised copy grounded in your product evidence." },
            { icon: <IChart />, title: "Competitor analysis", text: "Quality scores, market gaps, weaknesses and pricing." },
            { icon: <IRobot />, title: "AI visibility (GEO)", text: "How often AI assistants recommend your brand." },
            { icon: <ITrend />, title: "Outcome learning", text: "Learns which changes actually drive your sales." },
            { icon: <IScale />, title: "Source-linked rules", text: "Every rule traces to official UK government guidance." },
          ].map((f, i) => (
            <Reveal key={f.title} delay={i * 0.05}>
              <div className="feat2">
                <div className="feat2-ic">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ===== TIPS (dark band) ===== */}
      <section className="band band-dark">
        <Reveal><SectionHead kicker="Seller playbook" title="Risky phrases — and what to write instead" dark /></Reveal>
        <div className="tips2">
          {[
            ["Clinically proven", "Formulated with [x], supported by our test report"],
            ["100% safe / non-toxic", "Meets [EN/BS standard] — certificate on file"],
            ["Suitable for ages 3+", "Carries the required age & small-parts warning"],
            ["Eco-friendly", "Made with [x]% recycled material (verified)"],
            ["Cures / treats [condition]", "Describe the product honestly; avoid medical claims"],
            ["UKCA/CE (no proof)", "UKCA marked — Declaration of Conformity on file"],
          ].map(([risky, safe], i) => (
            <Reveal key={risky} delay={i * 0.04}>
              <div className="tip2">
                <span className="tip2-risky"><IX size={13} /> "{risky}"</span>
                <span className="tip2-arrow"><IArrow size={15} /></span>
                <span className="tip2-safe"><ICheck size={13} /> {safe}</span>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ===== SCORECARD split (white, asymmetric) ===== */}
      <section className="band band-white">
        <div className="split2">
          <Reveal className="split2-left">
            <span className="mk-kicker">Listing health check</span>
            <h2 className="split2-h">Know exactly<br />what to fix.</h2>
            <p>Every listing gets a clear scorecard, so you spend time on the changes that actually move the needle.</p>
            <ul className="mk-ticks">
              <li><ICheck size={16} /> Prioritised quick wins, not vague advice</li>
              <li><ICheck size={16} /> Flags unverifiable claims before they cost you</li>
              <li><ICheck size={16} /> Shows what strong competitors include that you don't</li>
            </ul>
          </Reveal>
          <Reveal delay={0.12} className="split2-right">
            <div className="scorecard2">
              <div className="scorecard2-head">Listing scorecard <span>sample</span></div>
              <ProgressRow label="Title quality" value={82} suffix="/100" color={CHART_COLORS.brand} />
              <ProgressRow label="Keyword coverage" value={64} suffix="/100" color={CHART_COLORS.brand} />
              <ProgressRow label="Compliance readiness" value={90} suffix="/100" color={CHART_COLORS.teal} />
              <ProgressRow label="Missing attributes" value={40} suffix="/100" color={CHART_COLORS.amber} />
            </div>
          </Reveal>
        </div>
      </section>

      {/* ===== HOW IT WORKS (grey) ===== */}
      <section className="band band-grey">
        <Reveal><SectionHead kicker="How it works" title="From evidence to published listing" /></Reveal>
        <div className="steps2">
          {[
            { n: "01", icon: <IDoc />, t: "Upload evidence", d: "Certificates, test reports, declarations of conformity." },
            { n: "02", icon: <ISparkle />, t: "Generate listing", d: "AI writes compliant copy grounded in your evidence." },
            { n: "03", icon: <IShield />, t: "Verify claims", d: "Each claim marked verified, review or blocked." },
            { n: "04", icon: <IGlobe />, t: "Publish safely", d: "Unverifiable risk claims are blocked until fixed." },
          ].map((s, i) => (
            <Reveal key={s.n} delay={i * 0.07}>
              <div className="step2">
                <span className="step2-n">{s.n}</span>
                <span className="step2-ic">{s.icon}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ===== CTA (burgundy) ===== */}
      <section className="cta2">
        <Reveal>
          <h2>Ready to list with confidence?</h2>
          <p>Create your workspace in under a minute. No card required.</p>
          <button className="mk-btn solid lg light" onClick={() => nav("/login")}>Get started free <IArrow size={16} /></button>
        </Reveal>
      </section>
    </MarketingLayout>
  );
}

/* claim card */
export function ClaimCard() {
  return (
    <div className="claimcard">
      <div className="claimcard-head">
        <span className="cc-dot r" /><span className="cc-dot a" /><span className="cc-dot g" />
        <span className="claimcard-title">Claim verification</span>
      </div>
      <div className="claimcard-body">
        <ClaimRow verdict="ok" claim="UKCA certified" meta="Matched to certificate" label="Verified" />
        <ClaimRow verdict="warn" claim="Clinically proven" meta="Partial evidence" label="Review" />
        <ClaimRow verdict="bad" claim="Suitable for ages 3+" meta="No evidence" label="Blocked" />
      </div>
      <div className="claimcard-foot">🔒 Publishing gated until claims verify</div>
    </div>
  );
}
function ClaimRow({ verdict, claim, meta, label }: { verdict: "ok" | "warn" | "bad"; claim: string; meta: string; label: string }) {
  return (
    <div className={`cc-claim ${verdict}`}>
      <span className="cc-ic">{verdict === "ok" ? "✓" : verdict === "warn" ? "!" : "✕"}</span>
      <div className="cc-main"><strong>"{claim}"</strong><span>{meta}</span></div>
      <span className={`cc-verdict ${verdict}`}>{label}</span>
    </div>
  );
}
function Dot() { return <span className="hero2-marquee-dot" />; }
function IX({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}
export function SectionHead({ kicker, title, sub, dark }: { kicker: string; title: string; sub?: string; dark?: boolean }) {
  return (
    <div className={`head2 ${dark ? "dark" : ""}`}>
      <span className="mk-kicker">{kicker}</span>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}
