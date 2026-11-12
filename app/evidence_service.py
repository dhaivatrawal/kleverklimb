"""
Evidence vault and claim-verification service.

Orchestrates: file upload → field extraction (LLM) → seller confirmation →
claim extraction (LLM) → candidate selection (pure) → LLM fit check →
status resolution (pure) → publish-gate check (pure).

Only this module (and api/main.py) may call into claim_logic and evidence prompts.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import date

from app.ai_clients import ask, default_provider
from app.claim_logic import (
    blocks_publish,
    claim_status_from_candidates,
    expiry_status,
    is_risk_type,
    select_candidates,
)
from app.db import EvidenceDocument, Listing, ListingClaim, engine, get_session
from app.prompts import evidence as ev_prompts

EVIDENCE_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "evidence")


def _ensure_dirs() -> None:
    os.makedirs(EVIDENCE_DIR, exist_ok=True)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _parse_json(raw: str, fallback):
    if not raw:
        return fallback
    fenced = re.search(r"```(?:json)?\s*([\[{].*[\]}])\s*```", raw, flags=re.DOTALL)
    candidate = fenced.group(1) if fenced else raw
    if not fenced:
        m = re.search(r"[\[{].*[\]}]", candidate, flags=re.DOTALL)
        if m:
            candidate = m.group(0)
    try:
        return json.loads(candidate)
    except Exception:
        return fallback


# ---------------------------------------------------------------------------
# Evidence vault (A2)
# ---------------------------------------------------------------------------

def upload_evidence(
    workspace_id: int,
    listing_id: int,
    file_bytes: bytes,
    filename: str,
) -> dict:
    """Store the file and create an unconfirmed evidence_documents row."""
    _ensure_dirs()
    fhash = _sha256(file_bytes)
    ext = os.path.splitext(filename)[1] or ".bin"
    rel_path = os.path.join(fhash[:2], fhash + ext)
    abs_path = os.path.join(EVIDENCE_DIR, rel_path)
    os.makedirs(os.path.dirname(abs_path), exist_ok=True)
    if not os.path.exists(abs_path):
        with open(abs_path, "wb") as f:
            f.write(file_bytes)

    session = get_session()
    doc = EvidenceDocument(
        workspace_id=workspace_id,
        listing_id=listing_id,
        file_path=rel_path,
        file_hash=fhash,
        confirmed=0,
    )
    session.add(doc)
    session.commit()
    out = _doc_dict(doc)
    session.close()
    return out


def extract_fields(doc_id: int) -> dict:
    """
    Use evidence_extract_v1 to pull structured fields from the stored file.
    Updates extracted_json and prompt_version; leaves confirmed=0.
    Returns the updated doc dict.
    """
    session = get_session()
    doc = session.get(EvidenceDocument, doc_id)
    if doc is None:
        session.close()
        raise ValueError(f"Evidence document {doc_id} not found")

    abs_path = os.path.join(EVIDENCE_DIR, doc.file_path)
    raw_text = _read_file_text(abs_path)

    # If the physical file is gone (Render ephemeral disk wipe between deploys),
    # use the raw_text we stored last time — but only if it's real text, not
    # cached binary garbage from before pymupdf was installed.
    if not raw_text and doc.raw_text and not doc.raw_text.strip().startswith("%PDF"):
        raw_text = doc.raw_text

    if not raw_text and doc.extracted_json:
        ej = doc.extracted_json
        parts = []
        if ej.get("standard"):   parts.append(f"Standards tested: {ej['standard']}")
        if ej.get("scope"):       parts.append(f"Scope / Product: {ej['scope']}")
        if ej.get("doc_type"):    parts.append(f"Document type: {ej['doc_type']}")
        if ej.get("issuer"):      parts.append(f"Issuer: {ej['issuer']}")
        if ej.get("issued_on"):   parts.append(f"Date of issue: {ej['issued_on']}")
        raw_text = "\n".join(parts)

    if not raw_text:
        session.close()
        return {"error": "No text could be extracted from the document file."}

    prompt = ev_prompts.build_evidence_extract(raw_text, os.path.basename(doc.file_path))

    try:
        raw = ask(default_provider(), prompt, temperature=0.0)
        fields = _parse_json(raw, {})
    except Exception as exc:  # noqa: BLE001
        session.close()
        return {"error": str(exc)}

    import copy
    doc.extracted_json = copy.deepcopy(fields) or {}
    doc.prompt_version = ev_prompts.EVIDENCE_EXTRACT_VERSION
    # Persist the raw text so future re-extractions work even without the file.
    if raw_text and not doc.raw_text:
        doc.raw_text = raw_text[:40000]   # cap at 40k chars — plenty for any compliance doc
    # Also write the flat columns immediately so the data is visible even
    # before confirm_document is called, and so re-extraction is idempotent.
    if fields.get("doc_type"):
        doc.doc_type = fields["doc_type"]
    if fields.get("standard"):
        doc.standard = fields["standard"]
    if fields.get("issuer"):
        doc.issuer = fields["issuer"]
    if fields.get("issued_on"):
        doc.issued_on = _parse_date(fields["issued_on"])
    if fields.get("expires_on"):
        doc.expires_on = _parse_date(fields["expires_on"])
    if fields.get("scope"):
        doc.scope = fields["scope"]
    if fields.get("claim_types_supported"):
        doc.claim_types_supported = fields["claim_types_supported"]
    session.commit()
    out = _doc_dict(doc)
    session.close()
    return out


def confirm_document(doc_id: int, fields: dict) -> dict:
    """
    Seller confirms the extracted fields (editing them first). Sets confirmed=1.
    If claim_types_supported is not provided but extracted_json has it, use that.
    """
    session = get_session()
    doc = session.get(EvidenceDocument, doc_id)
    if doc is None:
        session.close()
        raise ValueError(f"Evidence document {doc_id} not found")

    # Explicit None-checks instead of `or` so an empty list from extraction
    # doesn't silently fall back to the old value.
    if fields.get("doc_type") is not None:
        doc.doc_type = fields["doc_type"]
    if fields.get("standard") is not None:
        doc.standard = fields["standard"]
    if fields.get("issuer") is not None:
        doc.issuer = fields["issuer"]
    doc.issued_on = _parse_date(fields.get("issued_on"))
    doc.expires_on = _parse_date(fields.get("expires_on"))
    if fields.get("scope") is not None:
        doc.scope = fields["scope"]

    # Store raw_text if provided (used as a durable fallback when the file is gone)
    if fields.get("raw_text"):
        doc.raw_text = fields["raw_text"][:40000]

    # claim_types_supported: use the value from fields if present and non-empty,
    # otherwise fall back to what extraction put in extracted_json.
    new_types = fields.get("claim_types_supported")
    if new_types:
        doc.claim_types_supported = new_types
    elif not doc.claim_types_supported:
        # Fall back to extracted_json if flat column was never populated.
        ej = doc.extracted_json or {}
        doc.claim_types_supported = ej.get("claim_types_supported") or []

    doc.confirmed = 1
    session.commit()
    out = _doc_dict(doc)
    session.close()
    return out


# ---------------------------------------------------------------------------
# Claim extraction and matching (A3)
# ---------------------------------------------------------------------------

def extract_claims(listing_id: int) -> list[dict]:
    """
    Extract atomic claims from the listing using claim_extract_v1.
    Clears old claims for the same (listing_id, listing_version) and inserts new ones.
    """
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")

    version = listing.listing_version or 1
    bullets = listing.bullets or []
    if isinstance(bullets, list):
        bullets_text = bullets
    else:
        bullets_text = [bullets]

    from app.prompts.evidence import build_claim_extract, CLAIM_EXTRACT_VERSION
    prompt = build_claim_extract(listing.title or "", bullets_text, listing.description or "")

    try:
        raw = ask(default_provider(), prompt, temperature=0.1)
        rows = _parse_json(raw, [])
    except Exception as exc:  # noqa: BLE001
        session.close()
        return [{"error": str(exc)}]

    if not isinstance(rows, list):
        rows = []

    # Remove ALL old claims for this listing regardless of version — a fresh
    # extraction replaces everything. This prevents stale version-N claims from
    # showing alongside fresh version-N+1 claims after a listing edit.
    from sqlalchemy import delete as sql_delete
    session.execute(
        sql_delete(ListingClaim).where(
            ListingClaim.listing_id == listing_id,
        )
    )

    saved = []
    for r in rows:
        if not isinstance(r, dict) or not r.get("text") or not r.get("claim_type"):
            continue
        claim = ListingClaim(
            listing_id=listing_id,
            listing_version=version,
            section=r.get("section", "description"),
            text=str(r["text"]).strip(),
            claim_type=str(r["claim_type"]).strip(),
            risk=1 if r.get("risk") else 0,
            status="unsupported",
        )
        session.add(claim)
        session.flush()
        saved.append(_claim_dict(claim))
    session.commit()
    session.close()
    return saved


def match_claims(listing_id: int) -> list[dict]:
    """
    For each unsupported/unmatched claim:
    1. Pure candidate selection from confirmed, unexpired evidence.
    2. LLM fit check per candidate.
    3. Pure status resolution.
    Updates status, evidence_id, match_reason in DB.
    """
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")

    version = listing.listing_version or 1
    claims = (
        session.query(ListingClaim)
        .filter(
            ListingClaim.listing_id == listing_id,
            ListingClaim.listing_version == version,
        )
        .all()
    )
    evidence_docs_raw = (
        session.query(EvidenceDocument)
        .filter(
            EvidenceDocument.listing_id == listing_id,
            EvidenceDocument.workspace_id == listing.workspace_id,  # workspace isolation
        )
        .all()
    )

    # For confirmed documents with empty claim_types_supported, try to fix them.
    # First attempt: re-run extraction if the file exists.
    # Fallback: re-run the extraction prompt using text already in extracted_json.
    for d in evidence_docs_raw:
        if d.confirmed and not (d.claim_types_supported or []):
            try:
                abs_path = os.path.join(EVIDENCE_DIR, d.file_path)
                raw_text = _read_file_text(abs_path)

                # Fallback chain: stored raw_text (if real text, not binary) → extracted_json fields
                if not raw_text and d.raw_text and not d.raw_text.strip().startswith("%PDF"):
                    raw_text = d.raw_text
                if not raw_text and d.extracted_json:
                    ej = d.extracted_json
                    parts = []
                    if ej.get("standard"): parts.append(f"Standards tested: {ej['standard']}")
                    if ej.get("scope"): parts.append(f"Scope / Product: {ej['scope']}")
                    if ej.get("doc_type"): parts.append(f"Document type: {ej['doc_type']}")
                    if ej.get("issuer"): parts.append(f"Issuer: {ej['issuer']}")
                    raw_text = "\n".join(parts)

                if not raw_text:
                    continue

                from app.prompts.evidence import build_evidence_extract
                prompt = build_evidence_extract(raw_text, d.original_filename if hasattr(d, 'original_filename') else os.path.basename(d.file_path))
                import copy as _copy
                raw_resp = ask(default_provider(), prompt, temperature=0.0)
                new_fields = _parse_json(raw_resp, {})
                if new_fields and isinstance(new_fields, dict):
                    types = new_fields.get("claim_types_supported") or []
                    if types:
                        with engine.begin() as conn:
                            from sqlalchemy import text as sql_text
                            import json as _json
                            conn.execute(
                                sql_text(
                                    "UPDATE evidence_documents SET "
                                    "claim_types_supported=:types, "
                                    "doc_type=COALESCE(NULLIF(doc_type,''), :dt), "
                                    "standard=COALESCE(NULLIF(standard,''), :std), "
                                    "scope=COALESCE(NULLIF(scope,''), :scope), "
                                    "extracted_json=:ej "
                                    "WHERE id=:id"
                                ),
                                {
                                    "types": _json.dumps(types),
                                    "dt": new_fields.get("doc_type") or "",
                                    "std": new_fields.get("standard") or "",
                                    "scope": new_fields.get("scope") or "",
                                    "ej": _json.dumps(new_fields),
                                    "id": d.id,
                                },
                            )
                        session.expire(d)
            except Exception:
                pass  # never block matching because re-extraction failed

    # Build dict list for pure functions.
    def _doc_for_pure(d: EvidenceDocument) -> dict:
        from datetime import date as dt_date
        expires = None
        if d.expires_on:
            expires = d.expires_on if isinstance(d.expires_on, dt_date) else None
        # Build a readable summary of the evidence to pass to the match prompt.
        summary_parts: list[str] = []
        ej = d.extracted_json or {}
        if d.scope:
            summary_parts.append(f"Scope: {d.scope}")
        elif ej.get("scope"):
            summary_parts.append(f"Scope: {ej['scope']}")
        if ej.get("standard"):
            summary_parts.append(f"Standards tested: {ej['standard']}")
        # Use stored raw_text first (most informative), then fall back to file.
        stored_text = d.raw_text or ""
        if stored_text and not stored_text.strip().startswith("%PDF"):
            summary_parts.append(f"Document text excerpt:\n{stored_text[:800]}")
        else:
            abs_path = os.path.join(EVIDENCE_DIR, d.file_path)
            try:
                file_snippet = _read_file_text(abs_path)[:800]
                if file_snippet:
                    summary_parts.append(f"Document text excerpt:\n{file_snippet}")
            except Exception:
                pass
        return {
            "id": d.id,
            "confirmed": bool(d.confirmed),
            "expires_on": expires,
            "claim_types_supported": d.claim_types_supported or [],
            "scope": d.scope or "",
            "standard": d.standard or "",
            "doc_type": d.doc_type or "",
            "evidence_text": "\n".join(summary_parts),
        }

    docs_pure = [_doc_for_pure(d) for d in evidence_docs_raw]

    results = []
    for claim in claims:
        candidates = select_candidates(claim.claim_type, docs_pure)
        match_results = []
        best_candidate_id = None
        best_reason = None

        for cand in candidates:
            from app.prompts.evidence import build_claim_match, CLAIM_MATCH_VERSION
            prompt = build_claim_match(
                claim.text, claim.claim_type,
                cand["scope"], cand["standard"], cand["doc_type"],
                evidence_text=cand.get("evidence_text", ""),
            )
            try:
                raw = ask(default_provider(), prompt, temperature=0.0)
                parsed = _parse_json(raw, {})
                supports = str(parsed.get("supports", "no")).lower()
                reason = parsed.get("reason", "")
            except Exception:
                supports = "no"
                reason = "Error during fit check."

            match_results.append(supports)
            if supports in ("yes", "partial") and best_candidate_id is None:
                best_candidate_id = cand["id"]
                best_reason = reason

        status = claim_status_from_candidates(candidates, match_results)
        claim.status = status
        claim.evidence_id = best_candidate_id
        claim.match_reason = best_reason
        results.append(_claim_dict(claim))

    session.commit()
    session.close()
    return results


def rewrite_claim(claim_id: int) -> dict:
    """Generate a safe rewrite for an unsupported claim. Stores rewritten_text."""
    session = get_session()
    claim = session.get(ListingClaim, claim_id)
    if claim is None:
        session.close()
        raise ValueError(f"Claim {claim_id} not found")

    from app.prompts.evidence import build_claim_rewrite
    prompt = build_claim_rewrite(claim.text, claim.claim_type, claim.section)
    try:
        rewritten = ask(default_provider(), prompt, temperature=0.0).strip()
    except Exception as exc:
        session.close()
        return {"error": str(exc)}

    claim.rewritten_text = rewritten
    session.commit()
    out = _claim_dict(claim)
    session.close()
    return out


def accept_rewrite(claim_id: int) -> dict:
    """
    Accept the rewritten_text for a claim: apply it to the listing section,
    mark status needs_confirmation (safe rewrite, no evidence — not yet supported).
    """
    session = get_session()
    claim = session.get(ListingClaim, claim_id)
    if claim is None:
        session.close()
        raise ValueError(f"Claim {claim_id} not found")
    if not claim.rewritten_text:
        session.close()
        raise ValueError("No rewritten text available for this claim")

    listing = session.get(Listing, claim.listing_id)
    # Save the pre-rewrite state so the user can undo.
    claim.pre_rewrite_text = claim.text
    claim.pre_rewrite_status = claim.status
    if listing:
        _apply_rewrite_to_section(listing, claim.section, claim.text, claim.rewritten_text)
        listing.listing_version = (listing.listing_version or 1) + 1
    claim.text = claim.rewritten_text
    claim.status = "needs_confirmation"
    claim.rewritten_text = None
    session.commit()
    out = _claim_dict(claim)
    session.close()
    return out


def undo_rewrite(claim_id: int) -> dict:
    """
    Undo an accepted rewrite: restore the claim's original text and status, and
    revert the change in the listing section. Only works while pre_rewrite_text
    is present (i.e. the most recent accepted rewrite).
    """
    session = get_session()
    claim = session.get(ListingClaim, claim_id)
    if claim is None:
        session.close()
        raise ValueError(f"Claim {claim_id} not found")
    if not claim.pre_rewrite_text:
        session.close()
        raise ValueError("Nothing to undo for this claim")

    listing = session.get(Listing, claim.listing_id)
    if listing:
        # Swap the current (rewritten) text back to the original in the listing.
        _apply_rewrite_to_section(listing, claim.section, claim.text, claim.pre_rewrite_text)
        listing.listing_version = (listing.listing_version or 1) + 1
    claim.text = claim.pre_rewrite_text
    claim.status = claim.pre_rewrite_status or "unsupported"
    claim.pre_rewrite_text = None
    claim.pre_rewrite_status = None
    session.commit()
    out = _claim_dict(claim)
    session.close()
    return out


def blocking_claims(listing_id: int) -> list[dict]:
    """Pure gate check: return all claims that block publishing. No LLM."""
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        return []
    version = listing.listing_version or 1
    claims = (
        session.query(ListingClaim)
        .filter(
            ListingClaim.listing_id == listing_id,
            ListingClaim.listing_version == version,
        )
        .all()
    )
    blocked = [
        _claim_dict(c) for c in claims
        if blocks_publish(c.claim_type, c.status)
    ]
    session.close()
    return blocked


def get_claims(listing_id: int) -> list[dict]:
    """Return claims for the current listing version (for loading on page open)."""
    session = get_session()
    listing = session.get(Listing, listing_id)
    version = (listing.listing_version or 1) if listing else 1
    claims = (
        session.query(ListingClaim)
        .filter(
            ListingClaim.listing_id == listing_id,
            ListingClaim.listing_version == version,
        )
        .order_by(ListingClaim.id)
        .all()
    )
    out = [_claim_dict(c) for c in claims]
    session.close()
    return out


def claims_summary(listing_id: int) -> dict:
    """Summary counts for the Evidence tab header bar."""
    session = get_session()
    listing = session.get(Listing, listing_id)
    version = (listing.listing_version or 1) if listing else 1
    claims = (
        session.query(ListingClaim)
        .filter(
            ListingClaim.listing_id == listing_id,
            ListingClaim.listing_version == version,
        )
        .all()
    )
    session.close()
    total = len(claims)
    supported = sum(1 for c in claims if c.status == "supported")
    blocking = sum(1 for c in claims if blocks_publish(c.claim_type, c.status))
    return {
        "total": total,
        "supported": supported,
        "needs_confirmation": sum(1 for c in claims if c.status == "needs_confirmation"),
        "unsupported": sum(1 for c in claims if c.status == "unsupported"),
        "blocking": blocking,
    }


def delete_evidence(doc_id: int, workspace_id: int) -> dict:
    """
    Delete an evidence document. Clears any claim references first to avoid
    FK constraint violations on Postgres, then removes the physical file.
    """
    session = get_session()
    doc = session.get(EvidenceDocument, doc_id)
    if doc is None:
        session.close()
        raise ValueError(f"Evidence document {doc_id} not found")
    if doc.workspace_id != workspace_id:
        session.close()
        raise ValueError("You can only delete documents from your own workspace")

    # Null out evidence_id on any claims that reference this document so the
    # FK constraint doesn't block the delete (Postgres enforces this strictly).
    session.query(ListingClaim).filter(
        ListingClaim.evidence_id == doc_id
    ).update({"evidence_id": None, "match_reason": None}, synchronize_session=False)

    # Remove physical file if it exists.
    abs_path = os.path.join(EVIDENCE_DIR, doc.file_path)
    try:
        if os.path.exists(abs_path):
            os.remove(abs_path)
    except Exception:
        pass  # Don't block deletion if file is missing

    session.delete(doc)
    session.commit()
    session.close()
    return {"deleted": True, "id": doc_id}


def list_evidence(workspace_id: int, listing_id: int) -> list[dict]:
    session = get_session()
    docs = (
        session.query(EvidenceDocument)
        .filter(
            EvidenceDocument.workspace_id == workspace_id,
            EvidenceDocument.listing_id == listing_id,
        )
        .all()
    )
    out = [_doc_dict(d) for d in docs]
    session.close()
    return out


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _read_file_text(path: str) -> str:
    if not os.path.exists(path):
        return ""
    try:
        if path.lower().endswith(".pdf"):
            try:
                import pymupdf as fitz  # newer API (pymupdf >= 1.24)
            except ImportError:
                import fitz  # legacy package name
            doc = fitz.open(path)
            text = "\n".join(page.get_text() for page in doc)
            # If the text starts with binary PDF markers the import silently
            # failed and we got raw bytes decoded as UTF-8 — discard it.
            if text.strip().startswith("%PDF"):
                return ""
            return text
    except Exception:
        pass
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            text = f.read()
        # Same guard: raw PDF binary decoded as text is useless
        if text.strip().startswith("%PDF"):
            return ""
        return text
    except Exception:
        return ""


def _parse_date(val) -> date | None:
    if val is None:
        return None
    if isinstance(val, date):
        return val
    try:
        from datetime import datetime
        return datetime.strptime(str(val)[:10], "%Y-%m-%d").date()
    except Exception:
        return None


def _apply_rewrite_to_section(listing, section: str, original: str, replacement: str):
    """Replace original text in the listing section with the rewrite."""
    if section == "title":
        listing.title = (listing.title or "").replace(original, replacement, 1)
    elif section == "description":
        listing.description = (listing.description or "").replace(original, replacement, 1)
    elif section == "bullets":
        listing.bullets = [
            b.replace(original, replacement, 1) if original in b else b
            for b in (listing.bullets or [])
        ]


def _doc_dict(d: EvidenceDocument) -> dict:
    today = date.today()
    exp = d.expires_on if isinstance(d.expires_on, date) else _parse_date(d.expires_on)
    return {
        "id": d.id,
        "workspace_id": d.workspace_id,
        "listing_id": d.listing_id,
        "file_path": d.file_path,
        "file_hash": d.file_hash,
        "doc_type": d.doc_type,
        "standard": d.standard,
        "issuer": d.issuer,
        "issued_on": str(d.issued_on) if d.issued_on else None,
        "expires_on": str(exp) if exp else None,
        "scope": d.scope,
        "claim_types_supported": d.claim_types_supported or [],
        "confirmed": bool(d.confirmed),
        "extracted_json": d.extracted_json or {},
        "raw_text": d.raw_text or "",
        "prompt_version": d.prompt_version,
        "expiry_status": expiry_status(exp, today),
    }


def _claim_dict(c: ListingClaim) -> dict:
    return {
        "id": c.id,
        "listing_id": c.listing_id,
        "listing_version": c.listing_version,
        "section": c.section,
        "text": c.text,
        "claim_type": c.claim_type,
        "risk": bool(c.risk),
        "status": c.status,
        "evidence_id": c.evidence_id,
        "match_reason": c.match_reason,
        "rewritten_text": c.rewritten_text,
        "can_undo": bool(c.pre_rewrite_text),   # an accepted rewrite can be reverted
        "blocks_publish": blocks_publish(c.claim_type, c.status),
    }
