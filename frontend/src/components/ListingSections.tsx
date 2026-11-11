import React, { useMemo, useState } from "react";
import { api } from "../api/client";
import type { ListingResult } from "../types";
import SourceChip from "./SourceChip";

const COMPLIANCE_DISCLAIMER =
  "Based on official UK government guidance. This is not legal advice. Check the requirements for your own products with your own solicitor.";

const RULE_STATUS_LABEL: Record<string, string> = {
  checked: "Checked against official guidance",
  legal_reviewed: "Reviewed by a legal professional",
};

// Rough marketplace length guidance (chars) for the Title, so word count is
// meaningful. Extend per marketplace as needed.
const TITLE_HINT: Record<string, number> = {
  amazon: 200,
  etsy: 140,
  ebay: 80,
  shopify: 70,
};

const QUICK_CHIPS = [
  "Make it shorter",
  "Make it more persuasive",
  "More premium / luxury tone",
  "Friendlier & casual",
  "Add more keywords",
  "Simplify the language",
];

function counts(text: string) {
  const t = (text ?? "").trim();
  const words = t ? t.split(/\s+/).length : 0;
  return { words, chars: (text ?? "").length };
}

export function ListingSections({ listing }: { listing: ListingResult }) {
  const [copiedAll, setCopiedAll] = useState(false);

  // Local editable state per section so refines/edits reflect immediately.
  const [title, setTitle] = useState(listing.title ?? "");
  const [bullets, setBullets] = useState((listing.bullets ?? []).join("\n"));
  const [description, setDescription] = useState(listing.description ?? "");
  const [keywords, setKeywords] = useState(listing.keyword_block ?? "");

  async function copyAll() {
    const text = [
      `TITLE:\n${title}`,
      `BULLETS:\n${bullets}`,
      `DESCRIPTION:\n${description}`,
      `KEYWORDS:\n${keywords}`,
    ].join("\n\n");
    await navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  }

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        {listing.personalized ? (
          <span className="pill">✦ Personalised from your past edits</span>
        ) : (
          <span className="muted">Refine any section — the AI remembers your preferences for next time.</span>
        )}
        <button className="secondary" onClick={copyAll} style={{ padding: "8px 14px" }}>
          {copiedAll ? "Copied all ✓" : "⧉ Copy all"}
        </button>
      </div>

      <SectionCard
        listingId={listing.id}
        section="title"
        label="Title"
        value={title}
        onChange={setTitle}
        hint={TITLE_HINT[listing.marketplace ?? ""]}
      />
      <SectionCard
        listingId={listing.id}
        section="bullets"
        label="Bullet points"
        value={bullets}
        onChange={setBullets}
        multiline
        renderView={(v) => (
          <ul className="clean">
            {v.split("\n").filter((b) => b.trim()).map((b, i) => (
              <li key={i}>{b.replace(/^[-•*]\s*/, "")}</li>
            ))}
          </ul>
        )}
      />
      <SectionCard
        listingId={listing.id}
        section="description"
        label="Description"
        value={description}
        onChange={setDescription}
        multiline
      />
      <KeywordEditor
        listingId={listing.id}
        value={keywords}
        onChange={setKeywords}
      />

      {listing.compliance_note && (
        <div className="section-block">
          <h4>UK compliance note</h4>
          <p className="muted">{listing.compliance_note}</p>
          <div className="compliance-disclaimer">
            <span>ℹ️</span>
            <span>{COMPLIANCE_DISCLAIMER}</span>
          </div>
        </div>
      )}

      {listing.approved_compliance_rules && listing.approved_compliance_rules.length > 0 && (
        <div className="section-block">
          <h4>UK compliance rules for this category</h4>
          <p className="muted" style={{ marginTop: -4, fontSize: 12 }}>
            Rules extracted from official UK government guidance, relevant to your product category.
          </p>
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {listing.approved_compliance_rules.map((r) => (
              <div
                key={r.id}
                style={{
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  padding: "10px 12px",
                  background: "color-mix(in srgb, var(--ok) 6%, transparent)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                  <span className="st-badge good">
                    {RULE_STATUS_LABEL[r.review_status] ?? "Checked against official guidance"}
                  </span>
                  <SourceChip source={r.source} reviewStatus={r.review_status} lastChecked={r.checked_at} />
                </div>
                <p style={{ margin: 0, fontSize: 13 }}>{r.rule_text}</p>
                {r.legal_basis && (
                  <p className="muted" style={{ margin: "4px 0 0", fontSize: 11 }}>{r.legal_basis}</p>
                )}
              </div>
            ))}
          </div>
          <div className="compliance-disclaimer">
            <span>ℹ️</span>
            <span>{COMPLIANCE_DISCLAIMER}</span>
          </div>
        </div>
      )}
    </>
  );
}

function SectionCard({
  listingId,
  section,
  label,
  value,
  onChange,
  multiline,
  hint,
  renderView,
}: {
  listingId: number;
  section: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  hint?: number;
  renderView?: (v: string) => JSX.Element;
}) {
  const [editing, setEditing] = useState(false);
  const [refineOpen, setRefineOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prev, setPrev] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Snapshot the value when editing begins so we can send a clean before→after diff.
  const editStartRef = React.useRef<string>(value);

  const { words, chars } = useMemo(() => counts(value), [value]);
  const overHint = hint ? chars > hint : false;

  function startEditing() {
    editStartRef.current = value;
    setEditing(true);
  }

  async function saveManualEdit(newVal: string) {
    const before = editStartRef.current;
    if (newVal === before) return;        // nothing changed — skip the API call
    onChange(newVal);
    await api.recordEdit(listingId, section, before, newVal);
    editStartRef.current = newVal;        // prevent double-save on a second Done click
  }

  async function handleDone() {
    setEditing(false);
    // Always save on Done click — onBlur alone is unreliable when the Done
    // button immediately takes focus from the input/textarea.
    await saveManualEdit(value);
  }

  async function runRefine(cmd: string) {
    const text = cmd.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.refineSection(listingId, section, value, text);
      if (r.error) {
        setError(r.error);
      } else {
        setPrev(value);
        onChange(r.text);
        setInstruction("");
        setRefineOpen(false);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function undo() {
    if (prev === null) return;
    onChange(prev);
    setPrev(null);
  }

  return (
    <div className="section-block" style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h4 style={{ margin: 0 }}>{label}</h4>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ghost mini" onClick={copy}>{copied ? "Copied ✓" : "⧉ Copy"}</button>
          <button className="ghost mini" onClick={editing ? handleDone : startEditing}>
            {editing ? "Done" : "✎ Edit"}
          </button>
          <button className="mini" onClick={() => setRefineOpen((o) => !o)} disabled={busy}>
            ✨ Refine with AI
          </button>
        </div>
      </div>

      <div style={{ marginTop: 10, opacity: busy ? 0.5 : 1, transition: "opacity .2s" }}>
        {editing ? (
          multiline ? (
            <textarea value={value} onChange={(e) => onChange(e.target.value)} />
          ) : (
            <input value={value} onChange={(e) => onChange(e.target.value)} />
          )
        ) : renderView ? (
          renderView(value)
        ) : (
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{value}</p>
        )}
      </div>

      {/* word / char count */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <span className="count-chip">{words} words</span>
        <span className={`count-chip ${overHint ? "over" : ""}`}>
          {chars} chars{hint ? ` / ~${hint}` : ""}
        </span>
        {overHint && <span className="muted" style={{ fontSize: 12 }}>Longer than typical for this marketplace</span>}
        {prev !== null && (
          <button className="ghost mini" style={{ marginLeft: "auto" }} onClick={undo}>↩ Undo</button>
        )}
      </div>

      {refineOpen && (
        <div className="refine-box">
          <div className="chip-row">
            {QUICK_CHIPS.map((c) => (
              <button key={c} className="chip" disabled={busy} onClick={() => runRefine(c)}>
                {c}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <input
              placeholder={`Tell the AI how to change the ${label.toLowerCase()}… e.g. "make it shorter", "use playful wording"`}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") runRefine(instruction); }}
              disabled={busy}
            />
            <button onClick={() => runRefine(instruction)} disabled={busy || !instruction.trim()}>
              {busy ? "Refining…" : "Apply"}
            </button>
          </div>
          {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
        </div>
      )}
    </div>
  );
}


const KEYWORD_CHIPS = [
  "Add more long-tail keywords",
  "Focus on UK buyer terms",
  "Remove weak / generic keywords",
  "Add seasonal keywords",
];

function splitKeywords(raw: string): string[] {
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

function KeywordEditor({
  listingId,
  value,
  onChange,
}: {
  listingId: number;
  value: string;
  onChange: (v: string) => void;
}) {
  const keywords = useMemo(() => splitKeywords(value), [value]);
  const [draft, setDraft] = useState("");
  const [refineOpen, setRefineOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prev, setPrev] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function commit(next: string[], instr?: string) {
    const joined = next.join(", ");
    const before = value;
    onChange(joined);
    // Log the change as feedback so the AI learns which keywords are kept/dropped.
    api.recordEdit(listingId, "keywords", before, joined, instr).catch(() => {});
  }

  function addFromDraft() {
    const parts = splitKeywords(draft);
    if (!parts.length) return;
    const set = new Set(keywords.map((k) => k.toLowerCase()));
    const merged = [...keywords];
    for (const p of parts) {
      if (!set.has(p.toLowerCase())) merged.push(p);
    }
    commit(merged);
    setDraft("");
  }

  function removeAt(idx: number) {
    const next = keywords.filter((_, i) => i !== idx);
    commit(next);
  }

  async function runRefine(cmd: string) {
    const text = cmd.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.refineSection(listingId, "keywords", value, text);
      if (r.error) setError(r.error);
      else {
        setPrev(value);
        onChange(r.text);
        setInstruction("");
        setRefineOpen(false);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function undo() {
    if (prev === null) return;
    onChange(prev);
    setPrev(null);
  }

  return (
    <div className="section-block">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h4 style={{ margin: 0 }}>Keywords</h4>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ghost mini" onClick={copy}>{copied ? "Copied ✓" : "⧉ Copy"}</button>
          <button className="mini" onClick={() => setRefineOpen((o) => !o)} disabled={busy}>
            ✨ Refine with AI
          </button>
        </div>
      </div>

      <div className="kw-wrap" style={{ opacity: busy ? 0.5 : 1 }}>
        {keywords.length === 0 && <span className="muted">No keywords yet — add some below.</span>}
        {keywords.map((k, i) => (
          <span className="kw-tag" key={`${k}-${i}`}>
            {k}
            <button className="kw-x" onClick={() => removeAt(i)} title="Remove keyword" aria-label={`Remove ${k}`}>
              ×
            </button>
          </span>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <input
          placeholder="Add a keyword and press Enter (or paste comma-separated)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addFromDraft();
            }
          }}
        />
        <button className="secondary" onClick={addFromDraft} disabled={!draft.trim()}>
          + Add
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
        <span className="count-chip">{keywords.length} keywords</span>
        <span className="count-chip">{value.length} chars</span>
        {prev !== null && (
          <button className="ghost mini" style={{ marginLeft: "auto" }} onClick={undo}>↩ Undo</button>
        )}
      </div>

      {refineOpen && (
        <div className="refine-box">
          <div className="chip-row">
            {KEYWORD_CHIPS.map((c) => (
              <button key={c} className="chip" disabled={busy} onClick={() => runRefine(c)}>
                {c}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <input
              placeholder='Tell the AI how to change the keywords… e.g. "add long-tail terms for gifting"'
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") runRefine(instruction); }}
              disabled={busy}
            />
            <button onClick={() => runRefine(instruction)} disabled={busy || !instruction.trim()}>
              {busy ? "Refining…" : "Apply"}
            </button>
          </div>
          {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
        </div>
      )}
    </div>
  );
}
