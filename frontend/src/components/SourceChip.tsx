import { useState } from "react";
import type { RuleSource } from "../types";

const API_ORIGIN = (import.meta.env.VITE_API_BASE ?? "http://localhost:8000/api").replace(/\/api$/, "");

/** Resolve a document_url (which is API-relative like /api/...) to an absolute URL. */
function docHref(src: RuleSource): string | null {
  if (!src.document_url) return null;
  const page = src.source_page ? `#page=${String(src.source_page).split(/[-,\s]/)[0]}` : "";
  const base = src.document_url.startsWith("http") ? src.document_url : API_ORIGIN + src.document_url;
  return base + page;
}

const REVIEW_BADGE: Record<string, { label: string; cls: string }> = {
  checked: { label: "Checked against official guidance", cls: "src-badge-ok" },
  legal_reviewed: { label: "Reviewed by a legal professional", cls: "src-badge-legal" },
};

/**
 * "Source" chip that opens a drawer with the rule's full provenance plus
 * "View document" and "Open official source" buttons. Used on every seller-
 * facing rule / advisory / compliance result.
 */
export default function SourceChip({
  source,
  reviewStatus,
  lastChecked,
}: {
  source: RuleSource;
  reviewStatus?: string | null;
  lastChecked?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const doc = docHref(source);
  const badge = reviewStatus ? REVIEW_BADGE[reviewStatus] : undefined;

  return (
    <>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          className="src-chip"
          onClick={() => setOpen(true)}
          title="View the official source for this rule"
        >
          🔗 Source
        </button>
        {badge && <span className={`src-badge ${badge.cls}`}>{badge.label}</span>}
        {lastChecked && (
          <span className="src-lastchecked">Last checked {fmtDate(lastChecked)}</span>
        )}
      </span>

      {open && (
        <div className="src-drawer-overlay" onClick={() => setOpen(false)}>
          <aside className="src-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Rule source">
            <div className="src-drawer-head">
              <strong>Source</strong>
              <button className="src-drawer-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
            </div>
            <dl className="src-dl">
              <Row label="Document" value={source.source_title} />
              <Row label="Issuing body" value={source.issuing_body} />
              <Row label="Page(s)" value={source.source_page} />
              <Row label="Published / version" value={source.source_published_date} />
              <Row label="Accessed / uploaded" value={source.source_accessed_date} />
            </dl>
            {source.source_quote && (
              <blockquote className="src-quote">“{source.source_quote}”</blockquote>
            )}
            <div className="src-drawer-actions">
              {doc && (
                <a className="btn-sm" href={doc} target="_blank" rel="noreferrer">View document</a>
              )}
              {source.source_url && (
                <a className="btn-sm ghost" href={source.source_url} target="_blank" rel="noreferrer">
                  Open official source ↗
                </a>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="src-dl-row">
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
