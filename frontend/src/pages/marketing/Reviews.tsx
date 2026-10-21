import { useNavigate } from "react-router-dom";
import MarketingLayout from "../../components/MarketingLayout";
import { IStar, IArrow } from "../../components/Icons";

const REVIEWS = [
  { name: "Priya S.", role: "Toys & games seller, Amazon UK", stars: 5, text: "The claim verification caught two safety statements I couldn't back up. It genuinely saved me from a compliance headache." },
  { name: "Daniel M.", role: "Cosmetics brand, Etsy", stars: 5, text: "Listings that used to take an afternoon now take minutes, and I trust that nothing dodgy goes live." },
  { name: "Aisha K.", role: "Electronics, eBay + Shopify", stars: 5, text: "The competitor analysis and GEO scores told me exactly what to fix. Conversion is up noticeably." },
  { name: "Tom R.", role: "Homeware, OnBuy", stars: 4, text: "Clean, fast, and the compliance side is unlike anything else I've tried. Would like more marketplaces next." },
  { name: "Grace W.", role: "Food & drink, own store", stars: 5, text: "Uploading my certificates and having claims checked automatically is brilliant. Very reassuring." },
  { name: "Leon P.", role: "Apparel, Amazon UK", stars: 5, text: "The 'what's working' insights are addictive. Finally I can see which changes actually move sales." },
];

export default function Reviews() {
  const nav = useNavigate();
  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">Reviews</span>
        <h1>Trusted by UK sellers</h1>
        <div className="mk-rating">
          <span className="mk-rating-num">4.8</span>
          <span className="mk-stars">{Array.from({ length: 5 }).map((_, i) => <IStar key={i} size={18} />)}</span>
          <span className="mk-muted">from early-access sellers</span>
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-grid-3">
          {REVIEWS.map((r) => (
            <figure className="mk-card mk-review" key={r.name}>
              <div className="mk-review-stars">
                {Array.from({ length: r.stars }).map((_, i) => <IStar key={i} size={15} />)}
              </div>
              <blockquote>"{r.text}"</blockquote>
              <figcaption>
                <span className="mk-avatar">{r.name.split(" ").map((p) => p[0]).join("")}</span>
                <span><strong>{r.name}</strong><span className="mk-muted">{r.role}</span></span>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="mk-fineprint center">Illustrative testimonials from the early-access programme.</p>
      </section>

      <section className="mk-cta">
        <h2>Join the sellers listing with confidence</h2>
        <button className="mk-btn solid lg light" onClick={() => nav("/login")}>Start free <IArrow size={16} /></button>
      </section>
    </MarketingLayout>
  );
}
