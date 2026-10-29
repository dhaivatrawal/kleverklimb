import { useState } from "react";
import { useNavigate } from "react-router-dom";
import MarketingLayout from "../../components/MarketingLayout";
import DemoBanner from "../../components/DemoBanner";
import { ICheck, IPlus, IArrow } from "../../components/Icons";
import {
  PLANS, COMPARISON, PRICING_FAQ, TRIAL_DAYS,
  monthlyPrice, annualTotal, annualSaving, formatGBP,
  type BillingInterval, type CellValue,
} from "../../pricing";

export default function Pricing() {
  const nav = useNavigate();
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const annual = interval === "annual";

  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">Pricing</span>
        <h1>Simple pricing for UK sellers</h1>
        <p className="mk-lead center">
          Start with a {TRIAL_DAYS}-day free trial. No contract, cancel whenever you like.
        </p>
        <DemoBanner />

        <div className="pr-toggle" role="group" aria-label="Billing interval">
          <button
            type="button"
            className={!annual ? "active" : ""}
            aria-pressed={!annual}
            onClick={() => setInterval("monthly")}
          >
            Monthly
          </button>
          <button
            type="button"
            className={annual ? "active" : ""}
            aria-pressed={annual}
            onClick={() => setInterval("annual")}
          >
            Annual <span className="pr-save">2 months free</span>
          </button>
        </div>
      </section>

      {/* Plan cards */}
      <section className="mk-section pr-section">
        <div className="pr-grid">
          {PLANS.map((p) => (
            <article key={p.id} className={`pr-card ${p.popular ? "popular" : ""}`}>
              {p.popular && <span className="pr-badge">Most popular</span>}
              <h2 className="pr-name">{p.name}</h2>
              <p className="pr-tagline">{p.tagline}</p>

              <div className="pr-price">
                <span className="pr-amount">{formatGBP(monthlyPrice(p, interval))}</span>
                <span className="pr-per">/mo</span>
              </div>
              <p className="pr-billing">
                {annual
                  ? `Billed ${formatGBP(annualTotal(p))} a year. Save ${formatGBP(annualSaving(p))}.`
                  : "Billed monthly."}
                {" "}Ex VAT.
              </p>

              <ul className="pr-features">
                {p.highlights.map((h) => (
                  <li key={h}><ICheck size={16} /> <span>{h}</span></li>
                ))}
              </ul>

              <button
                type="button"
                className={`mk-btn lg ${p.popular ? "solid" : "ghost"} pr-cta`}
                onClick={() => nav(`/signup?plan=${p.id}`)}
              >
                Start free trial <IArrow size={16} />
              </button>
            </article>
          ))}
        </div>
        <p className="mk-fineprint center">
          All prices exclude VAT. {TRIAL_DAYS}-day free trial on every plan.
        </p>
      </section>

      {/* Comparison table */}
      <section className="mk-section">
        <div className="mk-head">
          <span className="mk-kicker">Compare plans</span>
          <h2>Everything side by side</h2>
        </div>
        <div className="pr-table-wrap">
          <table className="pr-table">
            <thead>
              <tr>
                <th scope="col">Feature</th>
                {PLANS.map((p) => (
                  <th scope="col" key={p.id} className={p.popular ? "popular" : ""}>{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.values.map((v, i) => (
                    <td key={i} className={PLANS[i].popular ? "popular" : ""}>
                      <Cell value={v} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ */}
      <section className="mk-section mk-faq-wrap">
        <div className="mk-head">
          <span className="mk-kicker">FAQ</span>
          <h2>Pricing questions</h2>
        </div>
        <div className="mk-faq-list">
          {PRICING_FAQ.map((f, i) => (
            <div className={`mk-faq ${openFaq === i ? "open" : ""}`} key={f.q}>
              <button
                type="button"
                className="mk-faq-q"
                aria-expanded={openFaq === i}
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
              >
                <span>{f.q}</span>
                <span className="mk-faq-ic" style={{ transform: openFaq === i ? "rotate(45deg)" : "none" }}>
                  <IPlus size={18} />
                </span>
              </button>
              {openFaq === i && <div className="mk-faq-a">{f.a}</div>}
            </div>
          ))}
        </div>
      </section>

      <section className="mk-cta">
        <h2>Try KleverKlimb free for {TRIAL_DAYS} days</h2>
        <p>Every feature is unlocked in the demo. No card required.</p>
        <button className="mk-btn solid lg light" onClick={() => nav("/signup?plan=growth")}>
          Start free trial <IArrow size={16} />
        </button>
      </section>
    </MarketingLayout>
  );
}

function Cell({ value }: { value: CellValue }) {
  if (value === true) return <span className="pr-yes" aria-label="Included"><ICheck size={16} /></span>;
  if (value === false) return <span className="pr-no" aria-label="Not included">—</span>;
  return <span>{value}</span>;
}
