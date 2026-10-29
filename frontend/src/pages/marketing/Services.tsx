import { useNavigate } from "react-router-dom";
import MarketingLayout from "../../components/MarketingLayout";
import { SectionHead } from "../Landing";
import { IShield, ISparkle, IChart, IRobot, ITrend, IScale, ICheck, IArrow } from "../../components/Icons";

const SERVICES = [
  { icon: <IShield />, t: "Compliance verification engine", d: "Upload evidence; our deterministic engine decides which claims you can make and blocks unverifiable risk claims from publishing.", points: ["Evidence-linked claim matching", "Rules from official UK government guidance", "Publish gating for risk claims"] },
  { icon: <ISparkle />, t: "AI listing generation", d: "Conversion-focused, UK-localised listings for every major marketplace, grounded in your confirmed evidence.", points: ["Titles, bullets, descriptions, keywords", "UK spelling and £ pricing", "Marketplace-aware formatting"] },
  { icon: <IChart />, t: "Competitor & market analysis", d: "Understand where you stand and where the gaps are, with clear scores and prioritised next steps.", points: ["Listing quality & AI-readiness scores", "Market gaps and competitor weaknesses", "Pricing strategy guidance"] },
  { icon: <IRobot />, t: "AI visibility (GEO)", d: "Measure how often AI assistants recommend your brand for real buyer questions and track it over time.", points: ["Share-of-recommendation score", "Query-by-query breakdown", "Trend history"] },
  { icon: <ITrend />, t: "Outcome learning", d: "We learn which listing changes actually drive sales across opted-in sellers and feed it back into generation.", points: ["Per-change sales attribution", "Anonymised cross-seller insights", "Reciprocity-gated access"] },
  { icon: <IScale />, t: "UK compliance library", d: "A maintained library of UK product-safety, labelling and VAT guidance, every entry reviewed before use.", points: ["Category-specific rules", "VAT guidance", "Pending-review transparency"] },
];

export default function Services() {
  const nav = useNavigate();
  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">Services</span>
        <h1>Everything to list with confidence</h1>
        <p className="mk-lead center">One workspace for compliant, high-performing marketplace listings.</p>
      </section>

      <section className="mk-section">
        <div className="mk-grid-2">
          {SERVICES.map((s) => (
            <div className="mk-card mk-service" key={s.t}>
              <div className="mk-feature-ic">{s.icon}</div>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              <ul className="mk-ticks sm">
                {s.points.map((p) => <li key={p}><ICheck size={15} /> {p}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mk-cta">
        <h2>See it on your products</h2>
        <p>Create a free workspace and generate your first compliant listing.</p>
        <button className="mk-btn solid lg light" onClick={() => nav("/login")}>Start free <IArrow size={16} /></button>
      </section>
    </MarketingLayout>
  );
}
