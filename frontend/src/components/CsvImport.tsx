import { useRef, useState } from "react";
import { api } from "../api/client";
import type { CsvPreview, CsvImportResult } from "../types";

const FORMAT_LABELS: Record<string, string> = {
  amazon: "Amazon",
  etsy: "Etsy",
  ebay: "eBay",
  shopify: "Shopify",
};

export default function CsvImport({ workspaceId, onImported }: { workspaceId: number; onImported?: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [colMap, setColMap] = useState<Record<string, string>>({
    col_date: "date",
    col_marketplace: "marketplace",
    col_sku: "sku",
    col_units: "units",
    col_revenue: "revenue",
    col_sessions: "sessions",
  });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [file, setFile] = useState<File | null>(null);

  async function handleFile(f: File) {
    setFile(f);
    setResult(null);
    setBusy(true);
    try {
      const p = await api.csvPreview(workspaceId, f);
      setPreview(p);
      // Use the server's auto-detected mapping (recognises Amazon/Etsy/eBay/
      // Shopify/own-sheet headers). Fall back to current values if a field
      // wasn't detected.
      const sm = p.suggested_mapping ?? {};
      setColMap((prev) => ({
        col_date: sm.date ?? prev.col_date,
        col_marketplace: sm.marketplace ?? prev.col_marketplace,
        col_sku: sm.sku ?? prev.col_sku,
        col_units: sm.units ?? prev.col_units,
        col_revenue: sm.revenue ?? prev.col_revenue,
        col_sessions: sm.sessions ?? prev.col_sessions,
      }));
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    if (!file) return;
    setBusy(true);
    try {
      const r = await api.csvImport(workspaceId, file, colMap);
      setResult(r);
      onImported?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h3 style={{ margin: "0 0 12px" }}>Import sales data from CSV</h3>
      <p className="muted">
        Upload a CSV with at minimum: date, marketplace, SKU, units. Revenue and sessions are optional.
      </p>

      <div
        className="dropzone"
        style={{ marginBottom: 16 }}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
      >
        <div className="up-ico">📊</div>
        <div>{file ? file.name : "Drag & drop CSV or click to browse"}</div>
        <input ref={fileRef} type="file" accept=".csv,.tsv,text/csv" style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
      </div>

      {preview && (
        <>
          {preview.detected_format && (
            <div style={{ background: "var(--ok-soft)", border: "1px solid var(--ok)", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 13 }}>
              ✓ Detected <strong>{FORMAT_LABELS[preview.detected_format] ?? preview.detected_format}</strong> export
              format — columns mapped automatically. Check the mapping below and adjust if needed.
            </div>
          )}
          {!preview.detected_format && (
            <div style={{ background: "color-mix(in srgb, var(--warn) 16%, transparent)", border: "1px solid var(--warn)", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 13 }}>
              Unrecognised format — we guessed the column mapping from the headers.
              Please double-check it below before importing.
            </div>
          )}
          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Map columns — {preview.total_rows} rows found
          </h4>
          <div className="row" style={{ flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
            {[
              ["col_date", "Date column"],
              ["col_marketplace", "Marketplace column"],
              ["col_sku", "SKU / listing column"],
              ["col_units", "Units sold column"],
              ["col_revenue", "Revenue column"],
              ["col_sessions", "Sessions column (optional)"],
            ].map(([key, label]) => (
              <div key={key} style={{ minWidth: 160 }}>
                <label style={{ marginTop: 0 }}>{label}</label>
                <select value={colMap[key]} onChange={(e) => setColMap((m) => ({ ...m, [key]: e.target.value }))}>
                  <option value="">— skip —</option>
                  {preview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            ))}
          </div>

          <h4 style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Preview (first 5 rows)</h4>
          <div className="table-wrap" style={{ marginBottom: 16, overflowX: "auto" }}>
            <table>
              <thead><tr>{preview.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {preview.preview.map((row, i) => (
                  <tr key={i}>
                    {preview.headers.map((h) => <td key={h} className="muted">{row[h]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button onClick={doImport} disabled={busy}>
            {busy ? "Importing…" : `Import ${preview.total_rows} rows`}
          </button>
        </>
      )}

      {result && (
        <div className={`publish-result ${result.imported > 0 ? "submitted" : ""}`} style={{ marginTop: 12 }}>
          <strong>✓ Imported {result.imported} sales row{result.imported === 1 ? "" : "s"} for your KleverKlimb listings</strong>
          {(result.skipped ?? 0) > 0 && (
            <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>
              <div>{result.skipped} row(s) skipped:</div>
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {(result.skipped_not_kleverklimb ?? 0) > 0 && (
                  <li>{result.skipped_not_kleverklimb} — SKU is not a KleverKlimb-generated listing</li>
                )}
                {(result.skipped_no_sku ?? 0) > 0 && (
                  <li>{result.skipped_no_sku} — no SKU in the row</li>
                )}
                {(result.errored ?? 0) > 0 && (
                  <li>{result.errored} — could not be parsed</li>
                )}
              </ul>
            </div>
          )}
          <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
            Only sales matched to KleverKlimb listings (by SKU) feed the learning engine.
            You currently have {result.kleverklimb_listings_available ?? 0} KleverKlimb listing(s) with a SKU to match against.
          </p>
        </div>
      )}
    </div>
  );
}
