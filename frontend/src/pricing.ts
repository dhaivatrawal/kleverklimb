/**
 * KleverKlimb pricing — single source of truth for plans.
 * All prices are in GBP and EXCLUDE VAT. Annual billing = 2 months free.
 */

export type PlanId = "starter" | "growth" | "pro" | "agency";
export type BillingInterval = "monthly" | "annual";

export interface Plan {
  id: PlanId;
  name: string;
  monthly: number; // £ per month, ex VAT
  tagline: string;
  popular?: boolean;
  /** Headline limits, shown on the plan card. */
  highlights: string[];
}

export const TRIAL_DAYS = 14;
export const ANNUAL_MONTHS_PAID = 10; // 12 months for the price of 10 = 2 months free
export const PILOT_DISCOUNT = "50% off Growth for 6 months";

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    monthly: 29,
    tagline: "For sellers getting started",
    highlights: [
      "25 products",
      "1 marketplace",
      "AI listings",
      "Claim checks",
      "UK rule checks with source links",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    monthly: 79,
    tagline: "For growing UK sellers",
    popular: true,
    highlights: [
      "150 products",
      "All marketplaces",
      "Evidence vault",
      "Sales insights",
      "Publishing",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    monthly: 199,
    tagline: "For established brands",
    highlights: [
      "750 products",
      "Pooled category insights",
      "AI recommendation tracking",
      "Audit export",
    ],
  },
  {
    id: "agency",
    name: "Agency",
    monthly: 499,
    tagline: "For agencies managing clients",
    highlights: [
      "10 client workspaces",
      "Client reporting",
      "Partner support",
    ],
  },
];

/** Price per month for a plan at the chosen interval (annual is shown per month). */
export function monthlyPrice(plan: Plan, interval: BillingInterval): number {
  if (interval === "monthly") return plan.monthly;
  return Math.round((plan.monthly * ANNUAL_MONTHS_PAID) / 12);
}

/** Total billed per year on the annual plan. */
export function annualTotal(plan: Plan): number {
  return plan.monthly * ANNUAL_MONTHS_PAID;
}

/** Saving versus paying monthly for 12 months. */
export function annualSaving(plan: Plan): number {
  return plan.monthly * 12 - annualTotal(plan);
}

export function isPlanId(v: string | null | undefined): v is PlanId {
  return v === "starter" || v === "growth" || v === "pro" || v === "agency";
}

export function formatGBP(n: number): string {
  return `£${n.toLocaleString("en-GB")}`;
}

/* ---------- Comparison table ---------- */

export type CellValue = string | boolean;

export interface ComparisonRow {
  label: string;
  /** Value for each plan, in PLANS order: starter, growth, pro, agency. */
  values: [CellValue, CellValue, CellValue, CellValue];
}

export const COMPARISON: ComparisonRow[] = [
  { label: "Products", values: ["25", "150", "750", "Unlimited per client"] },
  { label: "Marketplaces", values: ["1", "All", "All", "All"] },
  { label: "AI listings", values: [true, true, true, true] },
  { label: "Claim checks", values: [true, true, true, true] },
  { label: "UK rule checks with source links", values: [true, true, true, true] },
  { label: "Evidence vault", values: [false, true, true, true] },
  { label: "Sales insights", values: [false, true, true, true] },
  { label: "Publishing", values: [false, true, true, true] },
  { label: "Pooled category insights", values: [false, false, true, true] },
  { label: "AI recommendation tracking", values: [false, false, true, true] },
  { label: "Audit export", values: [false, false, true, true] },
  { label: "Client workspaces", values: [false, false, false, "10"] },
  { label: "Client reporting", values: [false, false, false, true] },
  { label: "Partner support", values: [false, false, false, true] },
];

/* ---------- Pricing FAQ ---------- */

export const PRICING_FAQ: { q: string; a: string }[] = [
  {
    q: "Can I change plan?",
    a: "Yes. You can move up or down at any time and the change applies from your next billing date.",
  },
  {
    q: "Is there a contract?",
    a: "No contract. Plans are rolling, so you can cancel whenever you like.",
  },
  {
    q: "Is the compliance guidance legal advice?",
    a: "No. Based on official UK government guidance. This is not legal advice. Check the requirements for your own products with your own solicitor.",
  },
  {
    q: "Is there a pilot offer?",
    a: `Yes. Pilot sellers get ${PILOT_DISCOUNT}. Contact us to join the pilot.`,
  },
  {
    q: "Do prices include VAT?",
    a: "No. All prices are shown excluding VAT, which is added at checkout where applicable.",
  },
];
