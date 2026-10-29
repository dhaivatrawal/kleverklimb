import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import MarketingLayout from "../../components/MarketingLayout";
import DemoBanner from "../../components/DemoBanner";
import { IArrow } from "../../components/Icons";
import { getPaymentProvider, type CheckoutResult } from "../../payments";
import { PLANS, isPlanId, type BillingInterval } from "../../pricing";

/**
 * Checkout placeholder. Payments are not live, so this goes through the
 * PaymentProvider interface (demo provider) and shows "Payments coming soon".
 */
export default function Checkout() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const planParam = params.get("plan");
  const plan = isPlanId(planParam) ? planParam : "growth";
  const interval: BillingInterval = params.get("interval") === "annual" ? "annual" : "monthly";
  const planName = PLANS.find((p) => p.id === plan)?.name ?? "Growth";

  const [result, setResult] = useState<CheckoutResult | null>(null);

  useEffect(() => {
    getPaymentProvider().startCheckout(plan, interval).then(setResult);
  }, [plan, interval]);

  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">Checkout</span>
        <h1>Payments coming soon</h1>
        <p className="mk-lead center">
          You selected the <strong>{planName}</strong> plan ({interval}).{" "}
          {result?.message ?? "Payments are not live yet."}
        </p>
        <DemoBanner />
        <div className="co-actions">
          <button className="mk-btn solid lg" onClick={() => nav("/pricing")}>Back to pricing</button>
          <button className="mk-btn ghost lg" onClick={() => nav(`/signup?plan=${plan}`)}>
            Start free trial <IArrow size={16} />
          </button>
        </div>
      </section>
    </MarketingLayout>
  );
}
