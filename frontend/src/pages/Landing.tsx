import { useNavigate } from "react-router-dom";
import { useTheme } from "../ThemeContext";

/**
 * Public marketing landing page (shown before login). Leads with the
 * compliance-verification engine — the core innovation — then the supporting
 * features. Fully responsive.
 */
export default function Landing() {
  const nav = useNavigate();
  const { theme, toggle } = useTheme();

  return (
    <div className="lp">
      {/* Top nav */}
      <header className="lp-nav">
        <div className="lp-logo">Klever<span>Klimb</span></div>
        <nav className="lp-nav-links">
          <a href="#compliance">Compliance engine</a>
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
        </nav>
        <div className="lp-nav-actions">
          <button className="lp-icon-btn" onClick={toggle} title="Toggle theme" aria-label="Toggle theme">
            {theme === "dark" ? "🌙" : "☀️"}
          </button>
          <button className="ghost" onClick={() => nav("/login")}>Sign in</button>
          <button onClick={() => nav("/login")}>Get started</button>
        </div>
      </header>

      {/* Hero — compliance-first */}
      <section className="lp-hero">
        <div className="lp-hero-text">
          <span className="lp-badge">🛡 UK compliance-first listing engine</span>
          <h1>
            Sell with confidence.<br />
            <span className="lp-grad">Every claim, verified.</span>
          </h1>
          <p className="lp-sub">
            KleverKlimb writes high-converting product listings for UK marketplaces — and
            won't let you publish a safety, certification or health claim you can't back up.
            Evidence-linked verification keeps every listing compliant by design.
          </p>
          <div className="lp-cta">
            <button className="lp-cta-primary" onClick={() => nav("/login")}>Start free →</button>
            <a className="lp-cta-secondary" href="#compliance">See the compliance engine</a>
          </div>
          <div className="lp-trust">
            <span>✓ Evidence-verified claims</span>
            <span>✓ Solicitor-reviewed UK rules</span>
            <span>✓ No credit card needed</span>
          </div>
        </div>

        {/* Hero visual — a compliance verdict mock */}
        <div className="lp-hero-visual">
          <div className="lp-mock">
            <div className="lp-mock-head">
              <span className="lp-dot r" /><span className="lp-dot a" /><span className="lp-dot g" />
              <span className="lp-mock-title">Claim verification</span>
            </div>
            <div className="lp-claim ok">
              <span className="lp-claim-ic">✓</span>
              <div><strong>"UKCA certified"</strong><div className="lp-claim-meta">Supported · matched to uploaded certificate</div></div>
              <span className="lp-tag g">Supported</span>
            </div>
            <div className="lp-claim warn">
              <span className="lp-claim-ic">!</span>
              <div><strong>"Clinically proven"</strong><div className="lp-claim-meta">Needs confirmation · partial evidence</div></div>
              <span className="lp-tag a">Review</span>
            </div>
            <div className="lp-claim bad">
              <span className="lp-claim-ic">✕</span>
              <div><strong>"Suitable for ages 3+"</strong><div className="lp-claim-meta">Unsupported · blocks publishing</div></div>
              <span className="lp-tag r">Blocked</span>
            </div>
            <div className="lp-mock-foot">🔒 Publishing blocked until risk claims are verified</div>
          </div>
        </div>
      </section>

      {/* Compliance engine — the highlighted core */}
      <section className="lp-section lp-compliance" id="compliance">
        <div className="lp-section-head">
          <span className="lp-eyebrow">The core innovation</span>
          <h2>The UK compliance engine</h2>
          <p>
            Most AI tools happily invent certifications and safety claims. KleverKlimb is
            built the opposite way — a deterministic verification layer decides what you're
            allowed to say, grounded in real evidence and solicitor-reviewed UK rules.
          </p>
        </div>
        <div className="lp-pillars">
          <div className="lp-pillar">
            <div className="lp-pillar-ic">📄</div>
            <h3>Evidence-linked</h3>
            <p>Upload certificates and test reports. AI extracts the facts; only confirmed, unexpired evidence can back a claim.</p>
          </div>
          <div className="lp-pillar">
            <div className="lp-pillar-ic">⚖️</div>
            <h3>Deterministic gating</h3>
            <p>A pure, auditable rule — not a language model — decides each claim's status and blocks publishing of unverifiable risk claims.</p>
          </div>
          <div className="lp-pillar">
            <div className="lp-pillar-ic">👩‍⚖️</div>
            <h3>Solicitor-reviewed</h3>
            <p>Every UK compliance rule is held for solicitor sign-off before it reaches sellers. Nothing shown is unreviewed guesswork.</p>
          </div>
          <div className="lp-pillar">
            <div className="lp-pillar-ic">🎯</div>
            <h3>96.97% accuracy</h3>
            <p>Measured on a labelled evaluation set, the claim-verification decision logic is reproducible and independently testable.</p>
          </div>
        </div>
      </section>

      {/* Supporting features */}
      <section className="lp-section" id="features">
        <div className="lp-section-head">
          <span className="lp-eyebrow">Everything else, included</span>
          <h2>A full listing workspace</h2>
        </div>
        <div className="lp-features">
          <FeatureCard icon="✨" title="AI listing generation" text="UK-localised titles, bullets, descriptions and keywords for Amazon, Etsy, eBay, Shopify and more — grounded in your evidence." />
          <FeatureCard icon="📊" title="Competitor analysis" text="Quality & AI-readiness scores, market gaps, competitor weaknesses and pricing strategy." />
          <FeatureCard icon="🤖" title="AI visibility (GEO)" text="See how often AI assistants recommend your brand for buyer questions — and track it over time." />
          <FeatureCard icon="📈" title="Cross-seller learning" text="Learns what listing changes actually drive sales across opted-in sellers, and feeds it back into generation." />
        </div>
      </section>

      {/* How it works */}
      <section className="lp-section lp-how" id="how">
        <div className="lp-section-head">
          <span className="lp-eyebrow">How it works</span>
          <h2>From evidence to published listing</h2>
        </div>
        <div className="lp-steps">
          <LpStep n={1} title="Upload evidence" text="Add certificates, test reports or declarations of conformity." />
          <LpStep n={2} title="Generate listing" text="AI writes a compliant, conversion-focused listing grounded in your evidence." />
          <LpStep n={3} title="Verify claims" text="Each claim is matched to evidence and marked supported, review, or blocked." />
          <LpStep n={4} title="Publish safely" text="Risk claims without evidence are blocked until fixed — compliant by design." />
        </div>
      </section>

      {/* Final CTA */}
      <section className="lp-final">
        <h2>Start selling compliantly today.</h2>
        <p>Create your workspace in under a minute. No credit card required.</p>
        <button className="lp-cta-primary lg" onClick={() => nav("/login")}>Get started free →</button>
      </section>

      <footer className="lp-footer">
        <div className="lp-logo">Klever<span>Klimb</span></div>
        <span className="muted">UK compliance-first AI listing engine</span>
      </footer>
    </div>
  );
}

function FeatureCard({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="lp-feature">
      <div className="lp-feature-ic">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function LpStep({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <div className="lp-step">
      <div className="lp-step-n">{n}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
