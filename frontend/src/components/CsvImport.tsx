import { useRef, useState } from "react";
import { api } from "../api/client";
import type { CsvPreview } from "../types";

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
  const [result, setResult] = useState<{ imported: number; unmatched: number } | null>(null);
  const [file, setFile] = useState<File | null>(null);

  async function handleFile(f: File) {
    setFile(f);
    setResult(null);
    setBusy(true);
    try {
      const p = await api.csvPreview(workspaceId, f);
      setPreview(p);
      // Auto-fill column mapping if obvious headers found.
      const headers = p.headers.map((h) => h.toLowerCase());
      const auto: Record<string, string> = {};
      const tries: [string, string[]][] = [
        ["col_date", ["date", "period", "period_start"]],
        ["col_marketplace", ["marketplace", "channel", "platform"]],
        ["col_sku", ["sku", "asin", "listing_id", "product_code"]],
        ["col_units", ["units", "units_sold", "qty", "quantity"]],
        ["col_revenue", ["revenue", "sales", "gross_sales"]],
        ["col_sessions", ["sessions", "visits", "views"]],
      ];
      for (const [key, candidates] of tries) {
        const found = candidates.find((c) => headers.includes(c));
        if (found) auto[key] = p.headers[headers.indexOf(found)];
      }
      setColMap((prev) => ({ ...prev, ...auto }));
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
          <strong>✓ Imported {result.imported} rows</strong>
          {result.unmatched > 0 && (
            <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>
              {result.unmatched} rows could not be matched to a listing (SKU not found or error).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
