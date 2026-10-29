"""
Listing AI service.

Builds a structured prompt from workspace context + product inputs (plus a
learned-style prefix once the user has enough edit history), asks the AI for a
JSON listing, parses it defensively, and persists the result.
"""
from __future__ import annotations

import json
import re

from app.ai_clients import ask, default_provider
from app.db import Listing, ListingSectionEdit, Workspace, get_session
from app import prompts
from app.prompts import listing as listing_prompt
from app.prompts import refine as refine_prompt
from app.prompts import style as style_prompt


def _approved_rules(category: str | None) -> list[dict]:
    """Seller-visible compliance rules for a category (checked against the
    official source, or legal-reviewed — safe to show sellers)."""
    try:
        from app import rd_service
        return rd_service.seller_visible_rules_for_category(category)
    except Exception:
        return []


def _with_disclaimer(note: str | None) -> str:
    """Ensure the compliance note always ends with the exact disclaimer."""
    from app.uk_rules import COMPLIANCE_DISCLAIMER
    note = (note or "").strip()
    if COMPLIANCE_DISCLAIMER in note:
        return note
    return (note + "\n\n" + COMPLIANCE_DISCLAIMER).strip() if note else COMPLIANCE_DISCLAIMER


def _compliance_block(category: str | None) -> str:
    """Prompt block of approved compliance rules to steer generation."""
    try:
        return listing_prompt.compliance_rules_block(_approved_rules(category))
    except Exception:
        return ""


def _image_block(inputs: dict) -> str:
    """
    Prompt block built from product-image analysis (if the seller uploaded
    photos). Gives the AI the real packaging facts — materials, nutrition,
    warnings, markings — so the listing is grounded in what's on the product.
    """
    ex = inputs.get("image_extraction") or {}
    if not ex or not isinstance(ex, dict):
        return ""
    bits = []
    if ex.get("product_text"):
        bits.append(f"Text on packaging: {ex['product_text']}")
    if ex.get("ingredients"):
        bits.append(f"Ingredients/materials: {ex['ingredients']}")
    if ex.get("nutrition"):
        bits.append(f"Nutrition: {ex['nutrition']}")
    if ex.get("age_suitability"):
        bits.append(f"Age suitability on pack: {ex['age_suitability']}")
    if ex.get("warnings"):
        bits.append("Warnings on pack: " + "; ".join(ex["warnings"]))
    if ex.get("markings"):
        bits.append("Compliance marks on pack: " + ", ".join(ex["markings"]))
    if not bits:
        return ""
    return (
        "\nPRODUCT PACKAGING (read from the seller's uploaded photos — treat as "
        "factual, reflect accurately, and surface any warnings/age limits in the "
        "listing and compliance_note):\n- " + "\n- ".join(bits) + "\n"
    )


def _trigger_claim_extraction(listing_id: int) -> None:
    """Fire-and-forget: extract claims in a background thread after a write."""
    import threading

    def _run():
        try:
            from app import evidence_service
            evidence_service.extract_claims(listing_id)
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()


def _trigger_snapshot(listing_id: int, trigger: str) -> None:
    """Fire-and-forget: snapshot listing version after a write."""
    import threading

    def _run():
        try:
            from app import learning_service
            learning_service.snapshot_version(listing_id, trigger)
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()


# --- Prompt building -------------------------------------------------------

def _workspace_context(ws: Workspace) -> str:
    parts = [
        f"Company: {ws.company_name}",
        f"Brand: {ws.brand_name}",
        f"Marketplace/platform: {ws.platform}",
        f"Country: {ws.country} (write for UK buyers, UK spelling, £ pricing)",
        f"Product category: {ws.category or 'unspecified'}",
        f"Communication style: {ws.communication_style or 'clear and benefit-driven'}",
        f"Budget tier: {ws.budget_tier or 'mid'}",
        f"Target audience: {ws.target_audience or 'general UK shoppers'}",
    ]
    if ws.usp:
        parts.append(f"Unique selling point: {ws.usp}")
    if ws.website:
        parts.append(f"Website: {ws.website}")
    if ws.keywords:
        parts.append(f"Seed keywords: {ws.keywords}")
    if ws.competitors:
        parts.append(f"Known competitors: {ws.competitors}")
    return "\n".join(parts)


def build_listing_prompt(ws: Workspace, inputs: dict, style_prefix: str = "",
                         compliance_block: str = "") -> str:
    """Delegates to the versioned prompt in app/prompts/listing.py."""
    return listing_prompt.build(ws, inputs, style_prefix, compliance_block)


# --- Defensive JSON parsing ------------------------------------------------

def _parse_listing_json(raw: str) -> dict:
    """
    Models sometimes wrap JSON in prose or code fences. Extract the first JSON
    object and parse it; fall back to putting the raw text in the description.
    """
    if not raw:
        return {}
    # Strip code fences if present.
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", raw, flags=re.DOTALL)
    candidate = fenced.group(1) if fenced else raw
    # Otherwise grab the outermost braces.
    if not fenced:
        brace = re.search(r"\{.*\}", candidate, flags=re.DOTALL)
        if brace:
            candidate = brace.group(0)
    try:
        return json.loads(candidate)
    except Exception:
        return {"description": raw.strip()}


# --- Personalization Layer A: learned style prefix -------------------------

def learned_style_prefix(workspace_id: int, min_edits: int = 5) -> str:
    """
    Summarise the user's editing pattern (from ListingSectionEdit history) into
    a prompt prefix. Empty until enough edits exist. Errors degrade to "".
    """
    session = get_session()
    edits = (
        session.query(ListingSectionEdit)
        .filter(ListingSectionEdit.workspace_id == workspace_id)
        .order_by(ListingSectionEdit.created_at.desc())
        .limit(30)
        .all()
    )
    session.close()

    if len(edits) < min_edits:
        return ""

    pairs = "\n\n".join(
        f"INSTRUCTION: {e.instruction or '(direct edit)'}\nBEFORE: {e.before}\nAFTER: {e.after}"
        for e in edits
    )
    prompt = style_prompt.build(pairs)
    try:
        summary = ask(default_provider(), prompt)
    except Exception:
        return ""
    if not summary:
        return ""
    return (
        "Apply these style preferences learned from this user's past edits:\n"
        f"{summary.strip()}\n\n"
    )


# --- Main entry point ------------------------------------------------------

def _build_evidence_summary(listing_id: int) -> str:
    """
    Build a concise evidence block for listing_v2 from confirmed, unexpired
    documents attached to this listing.
    """
    from app.db import EvidenceDocument, get_session as _gs
    from app.claim_logic import is_valid_evidence
    from datetime import date

    session = _gs()
    docs = (
        session.query(EvidenceDocument)
        .filter(EvidenceDocument.listing_id == listing_id, EvidenceDocument.confirmed == 1)
        .all()
    )
    session.close()
    lines = []
    today = date.today()
    for d in docs:
        from app.claim_logic import expiry_status
        exp = d.expires_on
        if hasattr(exp, 'date'):
            exp = exp.date()
        if not is_valid_evidence(True, exp, today):
            continue
        types = ", ".join(d.claim_types_supported or [])
        lines.append(
            f"- {d.doc_type or 'document'} | standard: {d.standard or 'not stated'} "
            f"| scope: {d.scope or 'not stated'} | supports: {types}"
        )
    return "\n".join(lines) if lines else ""


def generate_grounded(workspace_id: int, listing_id: int, inputs: dict) -> dict:
    """
    Generate a listing with listing_v2 (grounded in confirmed evidence).
    Falls back to listing_v1 gracefully if an error occurs.
    """
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise ValueError(f"Workspace {workspace_id} not found")

    evidence_summary = _build_evidence_summary(listing_id)
    prefix = learned_style_prefix(workspace_id)
    from app.prompts.listing import build_v2, VERSION_V2
    prompt = build_v2(ws, inputs, prefix, evidence_summary,
                      compliance_block=_compliance_block(ws.category))

    error = None
    try:
        raw = ask(default_provider(), prompt)
        data = _parse_listing_json(raw)
    except Exception as exc:  # noqa: BLE001
        data = {}
        error = str(exc)

    bullets = data.get("bullets") or []
    if isinstance(bullets, str):
        bullets = [b.strip("-• ").strip() for b in bullets.splitlines() if b.strip()]

    # Update the existing listing in place.
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")
    listing.title = data.get("title", listing.title)
    listing.bullets = bullets or listing.bullets
    listing.description = data.get("description", listing.description)
    listing.keyword_block = data.get("keyword_block", listing.keyword_block)
    listing.compliance_note = _with_disclaimer(data.get("compliance_note", listing.compliance_note))
    listing.prompt_version = VERSION_V2
    listing.evidence_grounded = 1
    listing.listing_version = (listing.listing_version or 1) + 1
    session.commit()
    ws_for_rules = session.get(Workspace, listing.workspace_id)
    ws_category = ws_for_rules.category if ws_for_rules else None
    result = {
        "id": listing.id,
        "title": listing.title,
        "bullets": listing.bullets,
        "description": listing.description,
        "keyword_block": listing.keyword_block,
        "compliance_note": listing.compliance_note,
        "prompt_version": VERSION_V2,
        "evidence_grounded": True,
        "approved_compliance_rules": _approved_rules(ws_category),
    }
    if error:
        result["error"] = error
    session.close()
    _trigger_claim_extraction(listing_id)
    return result


def generate_listing(workspace_id: int, inputs: dict) -> dict:
    """
    Generate and persist a listing. Returns a dict with the sections plus the
    new listing id. Never raises on AI failure — returns an `error` field and
    whatever partial content is available.
    """
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise ValueError(f"Workspace {workspace_id} not found")

    prefix = learned_style_prefix(workspace_id)

    # Use listing_v3 if we have outcome-based patterns; v1 otherwise.
    try:
        from app import learning_service
        from app.prompts.listing import build_v3, VERSION_V3
        patterns = learning_service.top_patterns_for_prompt(
            workspace_id, inputs.get("marketplace") or ws.platform
        )
        compliance_and_image = _compliance_block(ws.category) + _image_block(inputs)
        if patterns:
            patterns_block = learning_service.build_patterns_block(patterns)
            prompt = build_v3(
                ws, inputs, prefix,
                evidence_summary="",
                patterns_block=patterns_block,
                compliance_block=compliance_and_image,
            )
            active_version = VERSION_V3
        else:
            prompt = build_listing_prompt(ws, inputs, prefix, compliance_and_image)
            active_version = listing_prompt.VERSION
    except Exception:
        prompt = build_listing_prompt(ws, inputs, prefix,
                                      _compliance_block(ws.category) + _image_block(inputs))
        active_version = listing_prompt.VERSION
        patterns = []

    error = None
    try:
        raw = ask(default_provider(), prompt)
        data = _parse_listing_json(raw)
    except Exception as exc:  # noqa: BLE001
        data = {}
        error = str(exc)

    bullets = data.get("bullets") or []
    if isinstance(bullets, str):
        bullets = [b.strip("-• ").strip() for b in bullets.splitlines() if b.strip()]

    # Prepend any image-derived compliance ticks to the AI's compliance note.
    compliance_note = data.get("compliance_note", "") or ""
    image_checklist = inputs.get("image_compliance") or []
    if image_checklist:
        from app import image_compliance as _ic
        img_note = _ic.build_compliance_note(inputs.get("image_extraction") or {}, image_checklist)
        if img_note:
            compliance_note = (img_note + ("\n\n" + compliance_note if compliance_note else "")).strip()

    # Always end the seller-facing compliance note with the exact disclaimer.
    compliance_note = _with_disclaimer(compliance_note)

    listing = Listing(
        workspace_id=workspace_id,
        product_name=inputs.get("product_name"),
        sku=inputs.get("sku"),
        marketplace=inputs.get("marketplace") or ws.platform,
        inputs=inputs,
        title=data.get("title", ""),
        bullets=bullets,
        description=data.get("description", ""),
        keyword_block=data.get("keyword_block", ""),
        compliance_note=compliance_note,
        prompt_version=active_version,
    )
    session.add(listing)
    session.commit()
    listing_id_val = listing.id
    ws_category = ws.category
    result = {
        "id": listing_id_val,
        "title": listing.title,
        "bullets": listing.bullets,
        "description": listing.description,
        "keyword_block": listing.keyword_block,
        "compliance_note": listing.compliance_note,
        "personalized": bool(prefix),
        "prompt_version": active_version,
        "patterns_applied": [p["change_feature"] for p in patterns] if patterns else [],
        # Seller-visible compliance rules for this category (tagged in UI).
        # Only checked / legal-reviewed rules reach sellers; draft/retired excluded.
        "approved_compliance_rules": _approved_rules(ws_category),
        # Per-requirement ✓/✗ checklist derived from the uploaded product photos.
        "image_compliance_checklist": inputs.get("image_compliance") or [],
    }
    if error:
        result["error"] = error
    session.close()
    _trigger_claim_extraction(listing_id_val)
    _trigger_snapshot(listing_id_val, "generate")
    return result


def record_section_edit(
    listing_id: int, section: str, before: str, after: str,
    instruction: str | None = None, prompt_version: str | None = None,
) -> None:
    """Log a per-section edit (personalization Layer A)."""
    if (before or "").strip() == (after or "").strip() and not instruction:
        return
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")
    session.add(
        ListingSectionEdit(
            listing_id=listing_id,
            workspace_id=listing.workspace_id,
            section=section,
            before=before,
            after=after,
            instruction=instruction,
            prompt_version=prompt_version,
        )
    )
    _persist_section(session, listing, section, after)
    session.commit()
    listing_id_val = listing_id
    session.close()
    _trigger_snapshot(listing_id_val, "edit")


# Section-format guidance now lives in the versioned refine prompt module.
_SECTION_GUIDE = refine_prompt.SECTION_GUIDE


def _persist_section(session, listing: Listing, section: str, new_text: str) -> None:
    """Write refined/edited text back onto the stored Listing so it persists."""
    if section == "title":
        listing.title = new_text
    elif section == "description":
        listing.description = new_text
    elif section == "keywords":
        listing.keyword_block = new_text
    elif section == "bullets":
        listing.bullets = [
            b.strip("-•* ").strip() for b in new_text.splitlines() if b.strip()
        ]


def refine_section(listing_id: int, section: str, current_text: str, instruction: str) -> dict:
    """
    Rewrite one section per a user instruction (e.g. "make it shorter",
    "use playful wording"), applying the workspace's learned style. Logs the
    instruction + before/after as feedback so future generations remember it.
    Returns {"section", "text"} or {"error"}.
    """
    section = section if section in _SECTION_GUIDE else "description"
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")
    workspace_id = listing.workspace_id
    session.close()

    prefix = learned_style_prefix(workspace_id)
    prompt = refine_prompt.build(section, current_text, instruction, prefix)

    try:
        new_text = ask(default_provider(), prompt).strip()
    except Exception as exc:  # noqa: BLE001
        return {"section": section, "text": current_text, "error": str(exc)}

    # Persist the change and log it as feedback (drives personalization).
    record_section_edit(
        listing_id, section, current_text, new_text, instruction,
        prompt_version=refine_prompt.VERSION,
    )
    _trigger_claim_extraction(listing_id)
    _trigger_snapshot(listing_id, "refine")
    return {"section": section, "text": new_text, "prompt_version": refine_prompt.VERSION}
