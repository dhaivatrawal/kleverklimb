import { useNavigate } from "react-router-dom";
import MarketingLayout from "../components/MarketingLayout";
import { DistributionDonut, ProgressRow } from "../components/Charts";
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

        {/* Hero stat card with a real donut */}
        <div className="mk-hero-card">
          <div className="mk-hero-card-head">
            <span>Claim verification</span>
            <span className="mk-badge-ok"><ICheck size={13} /> Live</span>
          </div>
          <div className="mk-hero-card-body">
            <DistributionDonut
              size={150}
              centerValue="97%"
              centerLabel="accuracy"
              segments={[
                { label: "Verified", value: 62, color: "#7a1f2b" },
                { label: "Review", value: 24, color: "#a8803a" },
                { label: "Blocked", value: 14, color: "#1a1a1a" },
              ]}
            />
            <div className="mk-hero-legend">
              <LegendRow c="#7a1f2b" k="Verified" v="matched to evidence" />
              <LegendRow c="#a8803a" k="Review" v="partial evidence" />
              <LegendRow c="#1a1a1a" k="Blocked" v="no evidence" />
            </div>
          </div>
        </div>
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

      {/* KPI band */}
      <section className="mk-section mk-kpis">
        <KPI big="96.97%" small="Claim-check accuracy" />
        <KPI big="0" small="Unverifiable claims published" />
        <KPI big="6+" small="Marketplaces supported" />
        <KPI big="70" small="Automated tests passing" />
      </section>

      {/* What we do — feature cards with icons */}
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

      {/* Compliance engine spotlight with progress bars (data viz) */}
      <section className="mk-section mk-split">
        <div>
          <SectionHead
            kicker="The core engine"
            title="Compliant by design"
            sub="A deterministic verification layer decides every claim's status. Not a guess from a language model."
            left
          />
          <ul className="mk-ticks">
            <li><ICheck size={16} /> Upload certificates and test reports as evidence</li>
            <li><ICheck size={16} /> Only confirmed, unexpired evidence can back a claim</li>
            <li><ICheck size={16} /> Risk claims without evidence are blocked from publishing</li>
            <li><ICheck size={16} /> Every UK rule held for solicitor sign-off</li>
          </ul>
        </div>
        <div className="mk-card mk-pad">
          <h4 className="mk-card-title">Claim coverage for a sample listing</h4>
          <div style={{ marginTop: 14 }}>
            <ProgressRow label="Certification" value={100} suffix="% verified" color="#7a1f2b" />
            <ProgressRow label="Safety" value={100} suffix="% verified" color="#7a1f2b" />
            <ProgressRow label="Health / cosmetic" value={55} suffix="% review" color="#a8803a" />
            <ProgressRow label="Environmental" value={20} suffix="% blocked" color="#1a1a1a" />
          </div>
          <p className="mk-fineprint">Illustrative. Real coverage is computed from your uploaded evidence.</p>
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

/* ---- small building blocks ---- */
function LegendRow({ c, k, v }: { c: string; k: string; v: string }) {
  return (
    <div className="mk-legend-row">
      <span className="mk-dot" style={{ background: c }} />
      <strong>{k}</strong>
      <span className="mk-muted">{v}</span>
    </div>
  );
}
function KPI({ big, small }: { big: string; small: string }) {
  return (
    <div className="mk-kpi">
      <div className="mk-kpi-big">{big}</div>
      <div className="mk-kpi-small">{small}</div>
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
