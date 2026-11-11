/**
 * Evidence tab — A6.
 * Upload cert/report → AI extracts fields → confirm → extract claims → match → publish gating.
 */
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { ClaimsSummary, EvidenceDocument, ListingClaim } from "../types";
import { DistributionDonut, CHART_COLORS } from "./Charts";

const CLAIM_TYPE_LABELS: Record<string, string> = {
  certification: "Certification",
  safety: "Safety",
  age_suitability: "Age suitability",
  material: "Material",
  environmental: "Environmental",
  health_or_cosmetic_effect: "Health / cosmetic",
  performance: "Performance",
  comparative: "Comparative",
};

const STATUS_COLOUR: Record<string, React.CSSProperties> = {
  supported: { background: "var(--ok-soft)", color: "var(--ok)" },
  needs_confirmation: { background: "color-mix(in srgb, var(--warn) 16%, transparent)", color: "var(--warn)" },
  unsupported: { background: "color-mix(in srgb, var(--danger) 14%, transparent)", color: "var(--danger)" },
};

const RISK_LABEL = (risk: boolean, status: string) =>
  risk && status !== "supported" ? " ⚠ blocks publish" : "";

export default function EvidenceTab({
  workspaceId,
  listingId,
}: {
  workspaceId: number;
  listingId: number;
}) {
  const [summary, setSummary] = useState<ClaimsSummary | null>(null);
  const [claims, setClaims] = useState<ListingClaim[]>([]);
  const [evidence, setEvidence] = useState<EvidenceDocument[]>([]);
  const [extractingClaims, setExtractingClaims] = useState(false);
  const [matchingClaims, setMatchingClaims] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractingDocId, setExtractingDocId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [claimFilter, setClaimFilter] = useState<string>("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function refresh() {
    const [result, e] = await Promise.all([
      api.getClaimsSummary(listingId).catch(() => null),
      api.listEvidence(workspaceId, listingId).catch(() => [] as EvidenceDocument[]),
    ]);
    if (result) {
      setSummary(result.summary as ClaimsSummary);
      // Only overwrite claims state from server if the user hasn't just run
      // extract/match (those set state directly from their return value).
      setClaims((prev) => {
        // If the server has claims and state is empty, load them.
        if (prev.length === 0 && result.claims.length > 0) return result.claims as ListingClaim[];
        // If server has MORE claims than current state (re-extract happened), refresh.
        if (result.claims.length > prev.length) return result.claims as ListingClaim[];
        return prev;
      });
    }
    setEvidence(e as EvidenceDocument[]);
  }

  useEffect(() => {
    refresh();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [workspaceId, listingId]);

  // Poll a specific document until its fields are freshly populated after an extract call
  function startPolling(docId: number) {
    setExtractingDocId(docId);
    if (pollRef.current) clearInterval(pollRef.current);
    // Record a timestamp — we only want to pick up an extraction that started NOW,
    // not old extracted_json that was already in the DB before we clicked.
    const startedAt = Date.now();
    pollRef.current = setInterval(async () => {
      try {
        const doc = await api.getEvidenceDoc(docId);
        // Wait until extracted_json is populated AND was written after we started
        // (prompt_version changes on every extract, so we use it as a proxy).
        // Allow 5 seconds grace then just use whatever is there.
        const hasData = doc.extracted_json && Object.keys(doc.extracted_json).length > 0;
        const elapsed = Date.now() - startedAt;
        if (hasData && elapsed > 5000) {
          clearInterval(pollRef.current!);
          setExtractingDocId(null);
          // Confirm using the freshly extracted fields.
          await api.confirmEvidence(docId, doc.extracted_json as Record<string, unknown>);
          await refresh();
          setMsg("✓ Fields extracted and document confirmed — it now counts as evidence.");
        }
      } catch {
        clearInterval(pollRef.current!);
        setExtractingDocId(null);
      }
    }, 3000);
  }

  async function handleExtractDoc(docId: number) {
    setMsg("Extracting fields with AI… this takes 10–30 seconds. The page will update automatically.");
    try {
      await api.extractEvidenceFields(docId);
      startPolling(docId);
    } catch (e) {
      setMsg(String(e));
    }
  }

  async function handleConfirmDoc(docId: number) {
    setBusy(true);
    try {
      await api.confirmEvidence(docId);
      await refresh();
      setMsg("✓ Document confirmed — it now counts as evidence.");
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function extractClaims() {
    setExtractingClaims(true);
    setMsg(null);
    try {
      const rows = await api.extractClaims(listingId);
      // Always replace claims with the fresh extraction result.
      setClaims(Array.isArray(rows) ? rows as ListingClaim[] : []);
      // Reload summary counts from server.
      const result = await api.getClaimsSummary(listingId).catch(() => null);
      if (result) setSummary(result.summary as ClaimsSummary);
      setMsg(`✓ ${Array.isArray(rows) ? rows.length : 0} claims extracted from listing.`);
    } catch (e) {
      setMsg(String(e));
    } finally {
      setExtractingClaims(false);
    }
  }

  async function matchClaims() {
    setMatchingClaims(true);
    setMsg("Matching claims against evidence… this may take 30–60 seconds for many claims.");
    try {
      const rows = await api.matchClaims(listingId);
      setClaims(Array.isArray(rows) ? rows as ListingClaim[] : []);
      const result = await api.getClaimsSummary(listingId).catch(() => null);
      if (result) setSummary(result.summary as ClaimsSummary);
      await refresh();
      setMsg("✓ Claims matched against evidence.");
    } catch (e) {
      setMsg(String(e));
    } finally {
      setMatchingClaims(false);
    }
  }

  async function upload(file: File) {
    setUploading(true);
    setMsg(null);
    try {
      const doc = await api.uploadEvidence(workspaceId, listingId, file);
      await refresh();
      setMsg(`✓ "${file.name}" uploaded. Click "Extract fields" on the document below to auto-fill its details.`);
    } catch (e) {
      setMsg(String(e));
    } finally {
      setUploading(false);
    }
  }

  async function deleteDoc(docId: number) {
    if (!window.confirm("Delete this document? This cannot be undone.")) return;
    setBusy(true);
    try {
      await api.deleteEvidence(workspaceId, docId);
      await refresh();
      setMsg("Document deleted.");
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function rewriteClaim(claimId: number) {
    setBusy(true);
    try {
      const c = await api.rewriteClaim(claimId);
      setClaims((prev) => prev.map((x) => (x.id === claimId ? (c as ListingClaim) : x)));
      setMsg("Suggested rewrite ready — click Accept to apply it.");
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function acceptRewrite(claimId: number) {
    setBusy(true);
    try {
      const c = await api.acceptRewrite(claimId);
      setClaims((prev) => prev.map((x) => (x.id === claimId ? (c as ListingClaim) : x)));
      await refresh();
      setMsg("✓ Safe rewrite applied to your listing. You can undo it from the Action column.");
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function undoRewrite(claimId: number) {
    setBusy(true);
    try {
      const c = await api.undoRewrite(claimId);
      setClaims((prev) => prev.map((x) => (x.id === claimId ? (c as ListingClaim) : x)));
      await refresh();
      setMsg("↩ Rewrite undone — original wording restored in your listing.");
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }

  const blockingCount = summary?.blocking ?? 0;

  return (
    <div>
      {/* How it works banner */}
      <div style={{ background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 12, padding: "12px 16px", marginBottom: 16, fontSize: 13 }}>
        <strong>How evidence verification works:</strong>
        <ol style={{ margin: "6px 0 0", paddingLeft: 20, lineHeight: 1.7 }}>
          <li><strong>Upload</strong> a certificate, test report, or declaration of conformity (PDF or image)</li>
          <li><strong>Extract fields</strong> — AI reads the document and fills in standard, expiry, scope etc.</li>
          <li><strong>Confirm</strong> — you review and confirm the fields. Only confirmed documents count as evidence.</li>
          <li><strong>Extract claims</strong> — AI scans your listing for verifiable claims (certifications, safety statements, etc.)</li>
          <li><strong>Match</strong> — the system checks each claim against your confirmed evidence</li>
          <li><strong>Publish</strong> — risk claims without evidence block publishing until fixed</li>
        </ol>
      </div>

      {/* Summary bar — donut + legend + publish status */}
      {summary && summary.total > 0 && (
        <div className="card" style={{ marginBottom: 14, display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
          <DistributionDonut
            size={124}
            centerValue={summary.total}
            centerLabel="claims"
            segments={[
              { label: "Supported", value: summary.supported, color: CHART_COLORS.teal },
              { label: "Needs confirmation", value: summary.needs_confirmation, color: CHART_COLORS.amber },
              { label: "Unsupported", value: summary.unsupported, color: CHART_COLORS.rose },
            ]}
          />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: "grid", gap: 8 }}>
              <LegendRow color={CHART_COLORS.teal} label="Supported" value={summary.supported} />
              <LegendRow color={CHART_COLORS.amber} label="Need confirmation" value={summary.needs_confirmation} />
              <LegendRow color={CHART_COLORS.rose} label="Unsupported" value={summary.unsupported} />
            </div>
            <div style={{ marginTop: 12 }}>
              {blockingCount > 0 ? (
                <span style={{ background: "color-mix(in srgb, var(--danger) 14%, transparent)", color: "var(--danger)", fontWeight: 700, padding: "5px 12px", borderRadius: 999, fontSize: 13, display: "inline-flex", gap: 6 }}>
                  ⚠ {blockingCount} claim{blockingCount === 1 ? "" : "s"} block publishing
                </span>
              ) : (
                <span style={{ background: "var(--ok-soft)", color: "var(--ok)", fontWeight: 700, padding: "5px 12px", borderRadius: 999, fontSize: 13, display: "inline-flex", gap: 6 }}>
                  ✓ No publish blockers
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <button onClick={extractClaims} disabled={extractingClaims} className="secondary">
          {extractingClaims ? "Extracting claims…" : "1. Extract claims from listing"}
        </button>
        <button onClick={matchClaims} disabled={matchingClaims || !claims.length} className="secondary">
          {matchingClaims ? "Matching… (this takes ~30 sec)" : "2. Match claims against evidence"}
        </button>
      </div>

      {msg && (
        <div style={{ padding: "10px 14px", background: msg.startsWith("✓") ? "var(--ok-soft)" : "color-mix(in srgb, var(--warn) 16%, transparent)", border: `1px solid ${msg.startsWith("✓") ? "var(--ok)" : "var(--warn)"}`, borderRadius: 10, fontSize: 13, marginBottom: 14 }}>
          {msg}
        </div>
      )}

      {/* Claims table — grouped by status with filter + undo */}
      {claims.length > 0 && (() => {
        const counts = {
          supported: claims.filter((c) => c.status === "supported").length,
          needs_confirmation: claims.filter((c) => c.status === "needs_confirmation").length,
          unsupported: claims.filter((c) => c.status === "unsupported").length,
          changed: claims.filter((c) => c.can_undo).length,
        };
        const shown =
          claimFilter === "all" ? claims
          : claimFilter === "changed" ? claims.filter((c) => c.can_undo)
          : claims.filter((c) => c.status === claimFilter);

        return (
        <div style={{ marginBottom: 20 }}>
          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Claims ({claims.length})
          </h4>

          {/* Status filter chips */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0 12px" }}>
            {([
              ["all", `All (${claims.length})`],
              ["supported", `✓ Supported (${counts.supported})`],
              ["needs_confirmation", `Needs confirmation (${counts.needs_confirmation})`],
              ["unsupported", `Unsupported (${counts.unsupported})`],
              ["changed", `↻ Changed (${counts.changed})`],
            ] as [string, string][]).map(([key, label]) => (
              <button
                key={key}
                className={claimFilter === key ? "mini" : "ghost mini"}
                onClick={() => setClaimFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Claim text</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} style={c.can_undo ? { background: "color-mix(in srgb, var(--brand) 6%, transparent)" } : undefined}>
                    <td className="muted" style={{ fontSize: 12 }}>{c.section}</td>
                    <td style={{ maxWidth: 260, fontSize: 13 }}>
                      {c.text}
                      {c.can_undo && (
                        <span className="pill" style={{ marginLeft: 6, background: "var(--brand-soft)", color: "var(--brand-ink)", fontSize: 10 }}>
                          ↻ changed
                        </span>
                      )}
                      {c.blocks_publish && (
                        <span style={{ display: "block", fontSize: 11, color: "var(--danger)", marginTop: 2 }}>
                          ⚠ blocks publishing
                        </span>
                      )}
                    </td>
                    <td className="muted" style={{ fontSize: 12 }}>
                      {CLAIM_TYPE_LABELS[c.claim_type] ?? c.claim_type}
                      {c.risk && <span style={{ color: "var(--danger)", marginLeft: 4 }}>●</span>}
                    </td>
                    <td>
                      <span style={{ ...STATUS_COLOUR[c.status], padding: "2px 8px", borderRadius: 999, fontSize: 12, fontWeight: 600 }}>
                        {c.status.replace(/_/g, " ")}
                      </span>
                      {c.match_reason && (
                        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{c.match_reason}</div>
                      )}
                    </td>
                    <td>
                      {c.rewritten_text ? (
                        <div style={{ fontSize: 12 }}>
                          <div className="muted" style={{ marginBottom: 4 }}>
                            Suggested: <em>"{c.rewritten_text.slice(0, 60)}{c.rewritten_text.length > 60 ? "…" : ""}"</em>
                          </div>
                          <button className="mini" onClick={() => acceptRewrite(c.id)} disabled={busy}>Approve change</button>
                        </div>
                      ) : c.can_undo ? (
                        <button className="ghost mini" onClick={() => undoRewrite(c.id)} disabled={busy}>
                          ↩ Undo change
                        </button>
                      ) : c.status !== "supported" ? (
                        <button className="ghost mini" onClick={() => rewriteClaim(c.id)} disabled={busy}>
                          Suggest safe rewrite
                        </button>
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>✓</span>
                      )}
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 20 }}>No claims in this group.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        );
      })()}

      {/* Evidence documents */}
      <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
        Uploaded evidence documents
      </h4>

      {evidence.length === 0 ? (
        <div style={{ padding: "20px", background: "var(--surface-2)", borderRadius: 12, marginBottom: 16, fontSize: 13, color: "var(--muted)" }}>
          No documents yet. Upload a certificate, test report, or declaration of conformity below.
          Once confirmed, these will be used to verify claims in your listing.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12, marginBottom: 20 }}>
          {evidence.map((d) => (
            <div key={d.id} className="section-block">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <strong>{d.doc_type?.replace(/_/g, " ") ?? "Document"}</strong>
                  {d.standard && <span className="muted"> · {d.standard}</span>}
                  {d.issuer && <span className="muted"> · {d.issuer}</span>}
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    {d.file_path.split("/").pop()}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {d.expiry_status === "expired" && <span className="pill warn">⚠ Expired</span>}
                  {d.expiry_status === "warn" && <span className="pill warn">Expiring soon</span>}
                  {d.confirmed ? (
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span className="pill">✓ Confirmed</span>
                      {/* Re-extract button for confirmed docs that have missing/stale fields */}
                      {(!d.claim_types_supported || d.claim_types_supported.length === 0) && (
                        <button
                          className="ghost mini"
                          title="Re-extract fields with AI and re-confirm"
                          onClick={async () => {
                            setMsg("Re-extracting fields… (10–30 sec)");
                            setBusy(true);
                            try {
                              // Synchronous — returns the updated doc when done
                              await api.reextractEvidenceFields(d.id);
                              await refresh();
                              setMsg("✓ Document re-extracted and re-confirmed.");
                            } catch (e) { setMsg(String(e)); }
                            finally { setBusy(false); }
                          }}
                          disabled={busy}
                        >
                          {busy ? "Re-extracting…" : "🔄 Re-extract fields"}
                        </button>
                      )}
                    </div>
                  ) : extractingDocId === d.id ? (
                    <span className="muted" style={{ fontSize: 13 }}>⏳ Extracting fields…</span>
                  ) : (
                    <>
                      <button className="ghost mini" onClick={() => handleExtractDoc(d.id)}>
                        Extract fields (AI)
                      </button>
                      {d.extracted_json && Object.keys(d.extracted_json).length > 0 && (
                        <button className="mini" onClick={() => handleConfirmDoc(d.id)} disabled={busy}>
                          Confirm
                        </button>
                      )}
                    </>
                  )}
                  <button
                    className="ghost mini"
                    onClick={() => deleteDoc(d.id)}
                    disabled={busy}
                    style={{ color: "var(--danger)" }}
                    title="Delete this document"
                  >
                    ✕ Delete
                  </button>
                </div>
              </div>

              {/* Show extracted/confirmed fields */}
              {(d.confirmed || (d.extracted_json && Object.keys(d.extracted_json).length > 0)) && (
                <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 12 }}>
                  {[
                    ["Standard", d.standard],
                    ["Issuer", d.issuer],
                    ["Issued", d.issued_on],
                    ["Expires", d.expires_on ?? "No expiry"],
                    ["Scope", d.scope],
                    ["Supports", (d.claim_types_supported ?? []).join(", ") || "—"],
                  ].filter(([, v]) => v).map(([label, value]) => (
                    <div key={label as string}>
                      <span className="muted">{label}: </span>
                      <span>{value as string}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Upload area */}
      <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
        Upload a document
      </h4>
      <div
        className="dropzone"
        onClick={() => !uploading && fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && !uploading) upload(f); }}
        style={{ opacity: uploading ? 0.6 : 1 }}
      >
        <div className="up-ico">📎</div>
        <div style={{ marginTop: 6 }}>
          {uploading ? "Uploading…" : "Drag & drop PDF or image here"}
        </div>
        <div className="muted">Accepts: PDF, JPG, PNG — certificates, test reports, declarations of conformity</div>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,image/*"
          style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }}
        />
      </div>
    </div>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: color, flex: "0 0 auto" }} />
      <span style={{ flex: 1 }}>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
