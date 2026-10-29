/**
 * Payment provider seam (frontend).
 *
 * Payments are NOT live yet. The app talks to payments only through this
 * interface, so wiring up a real provider (e.g. Stripe) later means adding one
 * implementation here and returning it from getPaymentProvider(). No UI changes.
 */
import type { BillingInterval, PlanId } from "./pricing";

export interface CheckoutResult {
  provider: string;
  plan: PlanId;
  interval: BillingInterval;
  /** Where to send the customer. null when checkout is unavailable (demo). */
  url: string | null;
  status: "unavailable" | "ready";
  message: string;
}

export interface PaymentProvider {
  readonly name: string;
  startCheckout(plan: PlanId, interval: BillingInterval): Promise<CheckoutResult>;
}

/** No-op provider: never takes money, never leaves the app. */
export class DemoPaymentProvider implements PaymentProvider {
  readonly name = "demo";

  async startCheckout(plan: PlanId, interval: BillingInterval): Promise<CheckoutResult> {
    return {
      provider: this.name,
      plan,
      interval,
      url: null,
      status: "unavailable",
      message: "Payments coming soon. This is a demo version; no payment is taken.",
    };
  }
}

export function getPaymentProvider(): PaymentProvider {
  return new DemoPaymentProvider();
}
