/**
 * The premium left-hand brand panel used on the login and onboarding screens,
 * so the whole entry flow looks consistent. Shows the KleverKlimb logo, a
 * headline, and a set of tick points.
 */
const DEFAULT_POINTS = [
  "Evidence-verified compliance claims",
  "AI visibility & competitor insight",
  "Learns what's working across your category",
];

export default function BrandPanel({
  tagline = "Set up your workspace in under a minute.",
  subtitle = "Your brand context powers everything — AI-written listings, evidence-backed compliance, competitor analysis and cross-marketplace learning.",
  points = DEFAULT_POINTS,
}: {
  tagline?: string;
  subtitle?: string;
  points?: string[];
}) {
  return (
    <aside className="onb-aside">
      <div className="a-brand">Klever<span>Klimb</span></div>
      <div className="a-tag">{tagline}</div>
      <div className="a-sub">{subtitle}</div>
      <div className="a-points">
        {points.map((p) => (
          <div className="a-point" key={p}>
            <span className="a-ic">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M2.5 6.2l2.2 2.2L9.5 3.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span>{p}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
