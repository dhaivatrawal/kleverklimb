import { useEffect, useState } from "react";
import { api } from "../api/client";

/**
 * "Demo version. Payments are not live yet." banner.
 * Follows the backend BILLING_DEMO_MODE flag. If the config can't be loaded we
 * show the banner anyway (safe default: never imply payments are live).
 */
export default function DemoBanner({ compact = false }: { compact?: boolean }) {
  const [demo, setDemo] = useState(true);

  useEffect(() => {
    api.billingConfig().then((c) => setDemo(c.demo_mode)).catch(() => setDemo(true));
  }, []);

  if (!demo) return null;
  return (
    <div className={`demo-banner ${compact ? "compact" : ""}`} role="status">
      <span className="demo-banner-dot" aria-hidden="true" />
      Demo version. Payments are not live yet.
    </div>
  );
}
