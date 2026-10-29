/**
 * Compliance Rules page — shows the UK compliance rule table and VAT rules.
 * Rules are extracted from official UK government guidance documents and
 * checked against their source before release. Data comes from
 * app/uk_rules.py and rules/uk/vat.yaml.
 */
import { useEffect, useState } from "react";
import SourceChip from "../components/SourceChip";
import type { RuleSource } from "../types";

const BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000/api";

const DISCLAIMER =
  "Based on official UK government guidance. This is not legal advice. Check the requirements for your own products with your own solicitor.";

interface ComplianceData {
  categories: string[];
  rules: Record<string, { flags: { text: string; url: string }[]; review_status: string; source: RuleSource }>;
  vat_rules: {
    rule_id: string;
    title: string;
    requirement_detail: string;
    severity: string;
    legal_reference: string;
    source_url: string;
    review_status: string;
    threshold_gbp?: number | null;
  }[];
  disclaimer: string;
  vat_disclaimer: string;
}

function ComplianceDisclaimer() {
  return (
    <div className="compliance-disclaimer">
      <span>ℹ️</span>
      <span>{DISCLAIMER}</span>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  checked: "Checked against official guidance",
  legal_reviewed: "Reviewed by a legal professional",
  draft: "Draft",
  retired: "Retired",
};

export default function ComplianceRules() {
  const [data, setData] = useState<ComplianceData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${BASE}/compliance/rules`)
      .then((r) => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const categoryCount = data ? Object.keys(data.rules ?? {}).length : 0;
  const ruleCount = data
    ? Object.values(data.rules ?? {}).reduce((n, r) => n + (r.flags?.length ?? 0), 0)
    : 0;
  const vatCount = data ? (data.vat_rules?.length ?? 0) : 0;

  return (
    <div className="content">
      {/* Compliance engine hero */}
      <div className="compliance-hero">
        <span className="ce-badge">🛡 The core engine</span>
        <h1>UK Compliance Engine</h1>
        <p>
          The heart of KleverKlimb. Every listing is checked against UK product-safety,
          labelling and VAT rules — and no unverifiable safety, certification or health
          claim can be published. Rules are extracted from official UK government guidance
          and checked against their source. Deterministic gating, evidence-linked.
        </p>
        <div className="ce-stats">
          <div className="ce-stat"><div className="ce-num">{categoryCount}</div><div className="ce-lab">Rule categories</div></div>
          <div className="ce-stat"><div className="ce-num">{ruleCount}</div><div className="ce-lab">Compliance rules</div></div>
          <div className="ce-stat"><div className="ce-num">{vatCount}</div><div className="ce-lab">VAT rules</div></div>
          <div className="ce-stat"><div className="ce-num">100%</div><div className="ce-lab">Source-linked</div></div>
        </div>
      </div>

      <ComplianceDisclaimer />

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Where these rules come from</h2>
        <p className="muted">
          Rules are <strong>extracted from official UK government guidance documents</strong>
          {" "}(GOV.UK, OPSS, CMA and similar). AI proposes candidate rules from those
          documents; the KleverKlimb team checks each rule against its source before release.
          Expert legal review is added later. Every rule links back to its source document,
          page and a short quote.
        </p>
        <p className="muted">
          <strong>Product compliance rules</strong> live in <code>app/uk_rules.py</code>;
          <strong> VAT rules</strong> live in <code>rules/uk/vat.yaml</code>. Each carries a
          review status: <code>draft</code> → <code>checked</code> → <code>legal_reviewed</code>.
          Only <code>checked</code> and <code>legal_reviewed</code> rules are shown to sellers.
        </p>
        <p className="muted">
          <strong>Where these appear in the product:</strong> In Competitor Analysis → UK Compliance section.
          The claim-verification engine (Evidence tab) also uses the claim types from these rules
          to decide which claims are "risk" types that block publishing.
        </p>
      </div>

      {loading && <p className="muted">Loading rules…</p>}

      {data && (
        <>
          {/* Category compliance rules */}
          <h2 style={{ fontSize: 18, margin: "10px 0 14px" }}>Category compliance rules</h2>
          {data.rules && Object.entries(data.rules).map(([category, info]) => (
            <div key={category} className="card" style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>{category}</h3>
                <SourceChip source={info.source} reviewStatus={info.review_status} lastChecked={info.source?.source_accessed_date} />
              </div>
              <div style={{ marginTop: 12 }}>
                {info.flags.map((flag, i) => (
                  <div key={i} style={{ padding: "10px 0", borderBottom: "1px solid var(--line-2)", fontSize: 13 }}>
                    <p style={{ margin: "0 0 4px" }}>{flag.text}</p>
                    <a href={flag.url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                      {flag.url}
                    </a>
                  </div>
                ))}
              </div>
              <ComplianceDisclaimer />
            </div>
          ))}

          {/* VAT rules */}
          <h2 style={{ fontSize: 18, margin: "24px 0 14px" }}>VAT rules</h2>
          <p className="muted" style={{ marginBottom: 14, fontSize: 13 }}>
            {data.vat_disclaimer}
          </p>
          {(data.vat_rules ?? []).map((rule) => (
            <div key={rule.rule_id} className="card" style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15 }}>{rule.title}</h3>
                  <code style={{ fontSize: 11, color: "var(--muted)" }}>{rule.rule_id}</code>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <span className={`pill ${rule.severity === "high" ? "" : "grey"}`}>
                    {rule.severity}
                  </span>
                  <span className="pill warn">{rule.review_status.replace(/_/g, " ")}</span>
                </div>
              </div>
              <p style={{ margin: "10px 0 6px", fontSize: 13 }}>{rule.requirement_detail}</p>
              {rule.threshold_gbp != null && rule.threshold_gbp > 0 && (
                <p className="muted" style={{ fontSize: 12 }}>Threshold: £{rule.threshold_gbp.toLocaleString()}</p>
              )}
              <p className="muted" style={{ fontSize: 12 }}>
                Legal reference: {rule.legal_reference} ·{" "}
                <a href={rule.source_url} target="_blank" rel="noreferrer">gov.uk source</a>
              </p>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
