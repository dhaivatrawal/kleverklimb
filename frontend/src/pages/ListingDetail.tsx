import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { ListingResult } from "../types";
import { ListingSections } from "../components/ListingSections";
import PublishPanel from "../components/PublishPanel";
import EvidenceTab from "../components/EvidenceTab";
import WhyThisListingPanel from "../components/WhyThisListing";
import { useWorkspace } from "../WorkspaceContext";

export default function ListingDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { workspace } = useWorkspace();
  const [listing, setListing] = useState<ListingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tab = searchParams.get("tab") ?? "listing";

  function setTab(t: string) {
    setSearchParams({ tab: t });
  }

  useEffect(() => {
    if (!id) return;
    api.getListing(Number(id)).then(setListing).catch((e) => setError(String(e)));
  }, [id]);

  if (error) {
    return (
      <div className="content">
        <div className="banner-error"><span className="error">{error}</span></div>
        <button className="secondary" onClick={() => nav("/listing")}>← Back to listings</button>
      </div>
    );
  }

  if (!listing) return <div className="content">Loading listing…</div>;

  return (
    <div className="content">
      <div className="page-eyebrow" style={{ cursor: "pointer" }} onClick={() => nav("/listing")}>
        ← Listing AI
      </div>
      <div className="page-head-row">
        <div className="page-title">{listing.product_name || "Listing"}</div>
        <span className="pill grey">{listing.marketplace || "—"}</span>
      </div>

      {/* Tab bar */}
      <div className="tabbar">
        <button className={tab === "listing" ? "active" : ""} onClick={() => setTab("listing")}>
          <span className="tab-ico">✍</span> Listing
        </button>
        <button className={tab === "evidence" ? "active" : ""} onClick={() => setTab("evidence")}>
          <span className="tab-ico">🛡</span> Evidence
        </button>
      </div>

      {tab === "listing" && (
        <>
          <WhyThisListingPanel listingId={listing.id} />
          <div className="card pad-lg">
            <ListingSections listing={listing} />
          </div>
        </>
      )}

      {tab === "evidence" && workspace && (
        <div className="card pad-lg">
          <EvidenceTab workspaceId={workspace.id} listingId={listing.id} />
        </div>
      )}

      {workspace && <PublishPanel workspaceId={workspace.id} listing={listing} />}
    </div>
  );
}
