import { useNavigate } from "react-router-dom";
import MarketingLayout from "../components/MarketingLayout";
import { ProgressRow } from "../components/Charts";
import {
  IShield, ISparkle, IChart, IRobot, ITrend, IScale, ICheck, IDoc, IGlobe, IArrow,
} from "../components/Icons";

export default function Landing() {
  const nav = useNavigate();
  return (
    <MarketingLayout>
      {/* Hero */}
      <section className="mk-hero">
        <div className="mk-hero-text">
          <span className="mk-eyebrow"><IShield size={15} /> UK compliance-first</span>
          <h1>
            List fast.<br />
            <span className="mk-accent-text">Stay compliant.</span>
          </h1>
          <p className="mk-lead">
            KleverKlimb writes AI product listings for UK marketplaces and verifies every
            safety, certification and health claim against real evidence before you publish.
          </p>
          <div className="mk-hero-cta">
            <button className="mk-btn solid lg" onClick={() => nav("/login")}>
              Start free <IArrow size={16} />
            </button>
            <button className="mk-btn ghost lg" onClick={() => nav("/services")}>
              Explore services
            </button>
          </div>
          <div className="mk-hero-trust">
            <span><ICheck size={15} /> Evidence-verified claims</span>
            <span><ICheck size={15} /> Solicitor-reviewed rules</span>
            <span><ICheck size={15} /> No card required</span>
          </div>
        </div>

        {/* Claim verification card (as requested) */}
        <ClaimCard />
      </section>

      {/* Marketplaces */}
      <section className="mk-logos">
        <span className="mk-logos-label">Built for UK marketplaces</span>
        <div className="mk-logos-row">
          {["Amazon", "Etsy", "eBay", "Shopify", "OnBuy", "TikTok Shop"].map((m) => (
            <span key={m} className="mk-logo-chip">{m}</span>
          ))}
        </div>
      </section>

      {/* VALUE 1 — Before / after listing comparison */}
      <section className="mk-section">
        <SectionHead
          kicker="See the difference"
          title="A sharper, safer listing in minutes"
          sub="Here's a real-world before and after for a pair of hiking socks."
        />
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
      </section>

      {/* VALUE 2 — Risky claims → safe alternatives (genuinely useful) */}
      <section className="mk-section mk-tips-sec">
        <SectionHead
          kicker="Seller playbook"
          title="Risky phrases — and what to write instead"
          sub="Common claims that trip UK sellers up, with compliant alternatives you can use today."
        />
        <div className="mk-tips">
          <TipRow risky="Clinically proven" safe="Formulated with [ingredient], supported by our test report" note="Only use 'clinically proven' if you hold a clinical study." />
          <TipRow risky="100% safe / non-toxic" safe="Meets [EN/BS standard]; see our certificate" note="Absolute safety claims are hard to defend; cite the standard." />
          <TipRow risky="Suitable for ages 3+" safe="Carries the required age warning and small-parts guidance" note="Age suitability needs toy-safety evidence behind it." />
          <TipRow risky="Eco-friendly / sustainable" safe="Made with [x]% recycled material (verified)" note="Vague green claims breach CMA guidance; be specific." />
          <TipRow risky="Cures / treats [condition]" safe="Describe the product honestly; avoid medical claims" note="Medical claims require MHRA-level substantiation." />
          <TipRow risky="UKCA/CE certified (no proof)" safe="UKCA marked — Declaration of Conformity on file" note="Only state marks you can evidence with a DoC." />
        </div>
      </section>

      {/* What we do — feature cards */}
      <section className="mk-section">
        <SectionHead
          kicker="What we do"
          title="A complete, compliant listing workspace"
          sub="Everything to write, verify and publish listings that hold up to UK scrutiny."
        />
        <div className="mk-grid-3">
          <Feature icon={<IShield />} title="Compliance engine" text="Evidence-linked verification decides what you can claim, grounded in solicitor-reviewed UK rules." />
          <Feature icon={<ISparkle />} title="AI listing generation" text="UK-localised titles, bullets, descriptions and keywords, grounded in your product evidence." />
          <Feature icon={<IChart />} title="Competitor analysis" text="Quality and AI-readiness scores, market gaps, weaknesses and pricing strategy." />
          <Feature icon={<IRobot />} title="AI visibility (GEO)" text="See how often AI assistants recommend your brand for buyer questions, tracked over time." />
          <Feature icon={<ITrend />} title="Outcome learning" text="Learns which listing changes drive sales across opted-in sellers and feeds it back in." />
          <Feature icon={<IScale />} title="Solicitor-reviewed" text="Every compliance rule is signed off by a solicitor before it reaches sellers." />
        </div>
      </section>

      {/* VALUE 3 — Listing health check (visual, useful) */}
      <section className="mk-section mk-split">
        <div>
          <SectionHead
            kicker="Listing health check"
            title="Know exactly what to fix"
            sub="Every listing gets a clear scorecard so you spend time on the changes that matter."
            left
          />
          <ul className="mk-ticks">
            <li><ICheck size={16} /> Prioritised quick wins, not vague advice</li>
            <li><ICheck size={16} /> Flags unverifiable claims before they cost you</li>
            <li><ICheck size={16} /> Shows what strong competitors include that you don't</li>
          </ul>
        </div>
        <div className="mk-card mk-pad">
          <h4 className="mk-card-title">Example listing scorecard</h4>
          <div style={{ marginTop: 16 }}>
            <ProgressRow label="Title quality" value={82} suffix="/100" color="#7a1f2b" />
            <ProgressRow label="Keyword coverage" value={64} suffix="/100" color="#7a1f2b" />
            <ProgressRow label="Compliance readiness" value={90} suffix="/100" color="#2f7d4f" />
            <ProgressRow label="Missing attributes" value={40} suffix="/100" color="#a8803a" />
          </div>
          <p className="mk-fineprint">Illustrative. Your real scorecard is generated from your listing.</p>
        </div>
      </section>

      {/* How it works */}
      <section className="mk-section">
        <SectionHead kicker="How it works" title="From evidence to published listing" />
        <div className="mk-steps">
          <Step n="01" icon={<IDoc />} t="Upload evidence" d="Add certificates, test reports and declarations of conformity." />
          <Step n="02" icon={<ISparkle />} t="Generate listing" d="AI writes compliant, conversion-focused copy grounded in your evidence." />
          <Step n="03" icon={<IShield />} t="Verify claims" d="Each claim is matched to evidence and marked verified, review or blocked." />
          <Step n="04" icon={<IGlobe />} t="Publish safely" d="Unverifiable risk claims are blocked until fixed." />
        </div>
      </section>

      {/* CTA */}
      <section className="mk-cta">
        <h2>Ready to list with confidence?</h2>
        <p>Create your workspace in under a minute.</p>
        <button className="mk-btn solid lg light" onClick={() => nav("/login")}>
          Get started free <IArrow size={16} />
        </button>
      </section>
    </MarketingLayout>
  );
}

/* ---------- Claim verification card (matches the requested design) ---------- */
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

/* ---------- small building blocks ---------- */
function IX({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}
function TipRow({ risky, safe, note }: { risky: string; safe: string; note: string }) {
  return (
    <div className="mk-tip">
      <div className="mk-tip-risky"><span className="mk-tip-x"><IX size={13} /></span> "{risky}"</div>
      <div className="mk-tip-arrow"><IArrow size={16} /></div>
      <div className="mk-tip-safe">
        <div className="mk-tip-safe-head"><span className="mk-tip-check"><ICheck size={13} /></span> {safe}</div>
        <p>{note}</p>
      </div>
    </div>
  );
}
function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="mk-card mk-feature">
      <div className="mk-feature-ic">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function Step({ n, icon, t, d }: { n: string; icon: React.ReactNode; t: string; d: string }) {
  return (
    <div className="mk-step">
      <div className="mk-step-top"><span className="mk-step-n">{n}</span><span className="mk-step-ic">{icon}</span></div>
      <h3>{t}</h3>
      <p>{d}</p>
    </div>
  );
}
export function SectionHead({ kicker, title, sub, left }: { kicker: string; title: string; sub?: string; left?: boolean }) {
  return (
    <div className={`mk-head ${left ? "left" : ""}`}>
      <span className="mk-kicker">{kicker}</span>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}
