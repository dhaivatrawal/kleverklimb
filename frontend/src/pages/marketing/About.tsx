import { useNavigate } from "react-router-dom";
import MarketingLayout from "../../components/MarketingLayout";
import { IShield, IScale, ITrend, ICheck, IArrow, IMail, ILinkedIn } from "../../components/Icons";

export default function About() {
  const nav = useNavigate();
  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">About us</span>
        <h1>Compliance should be built in,<br />not bolted on.</h1>
        <p className="mk-lead center">
          KleverKlimb exists because AI copy tools happily invent claims that put UK sellers at risk.
          We built the opposite: a listing engine where every claim is verified against real evidence.
        </p>
      </section>

      <section className="mk-section mk-split">
        <div>
          <span className="mk-kicker">Our mission</span>
          <h2 className="mk-h2">Make compliant selling the easy default</h2>
          <p className="mk-body">
            Marketplaces are tightening enforcement and UK product rules are only getting stricter.
            Sellers shouldn't have to choose between fast listings and staying on the right side of
            the law. Our engine makes the compliant path the fast path.
          </p>
          <p className="mk-body">
            We separate the language model from the decision. The AI drafts and reads documents; a
            deterministic, auditable layer decides what can actually be claimed. Our rules are
            extracted from official UK government guidance and checked against the source before
            they reach you, with expert legal review added as we grow.
          </p>
        </div>
        <div className="mk-card mk-pad mk-values">
          <Value icon={<IShield />} t="Evidence over assertion" d="A claim is only as good as the evidence behind it." />
          <Value icon={<IScale />} t="Auditable by design" d="Every compliance decision is deterministic and explainable." />
          <Value icon={<ITrend />} t="Better with scale" d="The more sellers contribute, the smarter the guidance for everyone." />
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-head"><span className="mk-kicker">Principles</span><h2>How we operate</h2></div>
        <div className="mk-grid-3">
          <Principle t="Honest by default" d="We clearly label estimates, demos and pending-review items. No overstated claims." />
          <Principle t="UK-first" d="Built around UK marketplaces, UKCA/labelling rules and UK VAT from day one." />
          <Principle t="Privacy-respecting" d="Cross-seller learning is anonymised, opt-in and only shown to contributors." />
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-head"><span className="mk-kicker">Founder</span><h2>Who's behind KleverKlimb</h2></div>
        <div className="mk-founder">
          <div className="mk-founder-avatar">DR</div>
          <div className="mk-founder-body">
            <h3>Dhaivat Rawal</h3>
            <p className="mk-founder-role">Founder</p>
            <p className="mk-body">
              KleverKlimb is built and led by Dhaivat Rawal, combining AI engineering with a
              compliance-first approach to help UK sellers list faster without cutting corners.
            </p>
            <div className="mk-founder-links">
              <a className="mk-btn ghost sm" href="mailto:therawal13@gmail.com">
                <IMail size={15} /> therawal13@gmail.com
              </a>
              <a className="mk-btn ghost sm" href="https://www.linkedin.com/in/dhaivat-rawal" target="_blank" rel="noreferrer">
                <ILinkedIn size={15} /> LinkedIn
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="mk-cta">
        <h2>Build on a compliant foundation</h2>
        <button className="mk-btn solid lg light" onClick={() => nav("/login")}>Get started <IArrow size={16} /></button>
      </section>
    </MarketingLayout>
  );
}

function Value({ icon, t, d }: { icon: React.ReactNode; t: string; d: string }) {
  return (
    <div className="mk-value">
      <span className="mk-value-ic">{icon}</span>
      <div><strong>{t}</strong><p>{d}</p></div>
    </div>
  );
}
function Principle({ t, d }: { t: string; d: string }) {
  return (
    <div className="mk-card mk-feature">
      <div className="mk-feature-ic"><ICheck /></div>
      <h3>{t}</h3>
      <p>{d}</p>
    </div>
  );
}
