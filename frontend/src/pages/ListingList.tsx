import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useWorkspace } from "../WorkspaceContext";
import type { ListingSummary } from "../types";

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ListingList() {
  const { workspace } = useWorkspace();
  const nav = useNavigate();
  const [listings, setListings] = useState<ListingSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!workspace) return;
    api
      .listListings(workspace.id)
      .then(setListings)
      .finally(() => setLoading(false));
  }, [workspace]);

  return (
    <div className="content">
      <div className="page-eyebrow">Listing AI</div>
      <div className="page-head-row">
        <div className="page-title">Product Architect</div>
        <button className="dark" onClick={() => nav("/listing/new")}>
          + New listing task
        </button>
      </div>

      <div className="table-wrap">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
          <button className="ghost" style={{ padding: "7px 12px", fontWeight: 600 }}>⌕ Filter</button>
          <span className="muted">{listings.length} listing{listings.length === 1 ? "" : "s"} found</span>
        </div>

        {loading ? (
          <div className="empty-state">Loading…</div>
        ) : listings.length === 0 ? (
          <div className="empty-state">
            <div className="e-ico">📄</div>
            <h3>No listings yet</h3>
            <p>Generate your first listing with the tool above.</p>
            <button style={{ marginTop: 12 }} onClick={() => nav("/listing/new")}>
              Create first listing
            </button>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Creation date</th>
                <th>Product</th>
                <th>Market channel</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {listings.map((l) => (
                <tr key={l.id} className="clickable" onClick={() => nav(`/listing/${l.id}`)}>
                  <td className="muted">{fmtDate(l.created_at)}</td>
                  <td>
                    <strong>{l.product_name || "Untitled"}</strong>
                    <div className="muted" style={{ maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {l.title}
                    </div>
                  </td>
                  <td><span className="pill grey">{l.marketplace || "—"}</span></td>
                  <td style={{ textAlign: "right" }}><span className="tool-link">Open →</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
