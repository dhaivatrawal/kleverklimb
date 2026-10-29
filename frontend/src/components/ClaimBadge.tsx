/**
 * Inline claim badge — wraps a fragment of listing text with a colour that
 * reflects its verification status:
 *   green   = supported (evidence confirmed)
 *   amber   = needs_confirmation (partial evidence)
 *   red     = unsupported AND risk type (blocks publishing)
 */
import type { ListingClaim } from "../types";

function claimStyle(status: string, risk: boolean): React.CSSProperties {
  if (status === "supported") {
    return { borderBottom: "2px solid var(--ok)", color: "var(--ok)", cursor: "help" };
  }
  if (status === "needs_confirmation") {
    return { borderBottom: "2px solid var(--gold)", color: "var(--warn)", cursor: "help" };
  }
  // unsupported
  if (risk) {
    return { borderBottom: "2px solid var(--danger)", color: "var(--danger)", cursor: "help" };
  }
  return { borderBottom: "2px dashed var(--gold)", color: "var(--warn)", cursor: "help" };
}

export function ClaimBadge({
  claim,
  children,
}: {
  claim: ListingClaim;
  children: React.ReactNode;
}) {
  const tooltip = [
    `Type: ${claim.claim_type}`,
    `Status: ${claim.status}`,
    claim.match_reason ? `Reason: ${claim.match_reason}` : null,
    claim.blocks_publish ? "⚠ Blocks publishing" : null,
  ]
    .filter(Boolean)
    .join(" | ");

  return (
    <span
      style={{ ...claimStyle(claim.status, claim.risk), display: "inline" }}
      title={tooltip}
      role="mark"
      aria-label={tooltip}
    >
      {children}
    </span>
  );
}
