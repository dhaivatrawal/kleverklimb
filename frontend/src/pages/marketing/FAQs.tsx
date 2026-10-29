import { useState } from "react";
import { useNavigate } from "react-router-dom";
import MarketingLayout from "../../components/MarketingLayout";
import { IPlus, IArrow } from "../../components/Icons";

const FAQS = [
  { q: "How does claim verification actually work?", a: "You upload evidence (certificates, test reports). The AI extracts the details and you confirm them. Each claim in your listing is then matched against that evidence by a deterministic rule — not a language model guess — and marked verified, review, or blocked. Risk claims without evidence cannot be published." },
  { q: "Which marketplaces are supported?", a: "Listings are tailored for Amazon, Etsy, eBay, Shopify, OnBuy and TikTok Shop, with UK spelling and £ pricing. Live publishing integrations are rolling out; demo publishing is available today." },
  { q: "Is the compliance guidance legal advice?", a: "No. Our UK rules are extracted from official UK government guidance documents (GOV.UK, OPSS, CMA and similar) and checked by our team against the source before they reach sellers. Every rule links back to its source. This is not a substitute for professional legal or tax advice — check the requirements for your own products with your own solicitor." },
  { q: "Do you need my sales data?", a: "Only if you choose to share it. Outcome learning is opt-in and anonymised, and pooled insights are only shown to sellers who contribute. You can use everything else without sharing sales." },
  { q: "What does it cost?", a: "There is a free tier to get started with no card required. Paid tiers unlock higher limits and the advanced compliance and cross-seller features." },
  { q: "Will AI invent fake certifications?", a: "No — that's the entire point of KleverKlimb. The engine only lets you state certification, safety, health and environmental claims that are backed by confirmed, unexpired evidence." },
];

export default function FAQs() {
  const nav = useNavigate();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">FAQs</span>
        <h1>Questions, answered</h1>
        <p className="mk-lead center">Everything you need to know about how KleverKlimb works.</p>
      </section>

      <section className="mk-section mk-faq-wrap">
        <div className="mk-faq-list">
          {FAQS.map((f, i) => (
            <div className={`mk-faq ${open === i ? "open" : ""}`} key={i}>
              <button className="mk-faq-q" onClick={() => setOpen(open === i ? null : i)}>
                <span>{f.q}</span>
                <span className="mk-faq-ic" style={{ transform: open === i ? "rotate(45deg)" : "none" }}><IPlus size={18} /></span>
              </button>
              {open === i && <div className="mk-faq-a">{f.a}</div>}
            </div>
          ))}
        </div>
      </section>

      <section className="mk-cta">
        <h2>Still have a question?</h2>
        <p>Our team is happy to help.</p>
        <button className="mk-btn solid lg light" onClick={() => nav("/contact")}>Contact us <IArrow size={16} /></button>
      </section>
    </MarketingLayout>
  );
}
