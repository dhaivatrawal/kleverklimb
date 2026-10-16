import type { ReactNode } from "react";

/**
 * Consistent premium page header used across pages: a coloured eyebrow, a large
 * display title, an optional subtitle, and an optional right-hand actions slot.
 */
export default function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head-row" style={{ marginBottom: 20 }}>
      <div style={{ minWidth: 0 }}>
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <div className="page-title" style={{ margin: "4px 0 0" }}>{title}</div>
        {subtitle && (
          <p className="muted" style={{ margin: "8px 0 0", fontSize: 14, maxWidth: 640 }}>{subtitle}</p>
        )}
      </div>
      {actions && <div style={{ display: "flex", gap: 10, flexShrink: 0, flexWrap: "wrap" }}>{actions}</div>}
    </div>
  );
}
