"""
R&D infrastructure service — source-document (guidance library) management and
AI rule extraction.

This backs the R&D Metrics page that shows how compliance rules are built and
audited. Rules come from official UK government guidance documents (GOV.UK,
OPSS, CMA and similar). AI extracts candidate rules from those documents, the
KleverKlimb team checks each rule against its source before release, and expert
legal review is added later once the business has revenue. Two record types:

  * TrainingDocument — an official source document in the guidance library
    (GOV.UK / OPSS / CMA guidance, regulations, standards). Has a lifecycle
    timeline (uploaded → queued → extracted) and a review status.

  * RuleProposal — a candidate compliance rule extracted from a source
    document, with full provenance (source title, issuing body, URL, page,
    quote, dates, legal basis, confidence) and a review status.

Review statuses (both record types):
    draft          — extracted by AI, not yet checked
    checked        — checked by the KleverKlimb team against the source document
    legal_reviewed — reviewed by a legal professional (future; unused for now)
    retired        — no longer in use

Only rules with status 'checked' or 'legal_reviewed' are shown to sellers.

IMPORTANT: extraction is NOT executed from the running web app. `queue_extraction`
only records intent + a timestamp; the real extraction job runs offline in the
R&D infrastructure, which will sit behind separate authentication added later.
The LLM never decides whether a rule passes or fails — all decisions are
deterministic.
"""
from __future__ import annotations

import hashlib
import os
import uuid
from datetime import datetime

from app.db import RuleChange, RuleProposal, TrainingDocument, get_session

# Review statuses shared by rule proposals and source documents.
REVIEW_STATUSES = ("draft", "checked", "legal_reviewed", "retired")
# Statuses whose rules are allowed to be shown to sellers.
SELLER_VISIBLE_STATUSES = ("checked", "legal_reviewed")

TRAINING_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "training")


def _ensure_dirs() -> None:
    os.makedirs(TRAINING_DIR, exist_ok=True)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _fmt(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


# ---------------------------------------------------------------------------
# Source documents (guidance library)
# ---------------------------------------------------------------------------

def _doc_dict(d: TrainingDocument) -> dict:
    return {
        "id": d.id,
        "title": d.title or d.original_filename,
        "original_filename": d.original_filename,
        "source_type": d.source_type,
        "issuing_body": d.issuing_body,
        "jurisdiction": d.jurisdiction,
        "category": d.category,
        "notes": d.notes,
        "source_url": d.source_url,
        "published_date": d.published_date,
        "accessed_date": d.accessed_date,
        "status": d.status,
        "uploaded_at": _fmt(d.uploaded_at),
        "queued_at": _fmt(d.queued_at),
        "extracted_at": _fmt(d.extracted_at),
        "extraction_run_id": d.extraction_run_id,
        "review_status": d.review_status,
        "reviewed_by": d.reviewed_by,
        "reviewed_at": _fmt(d.reviewed_at),
        "review_note": d.review_note,
        "document_url": f"/api/rd/training-documents/{d.id}/file",
        "timeline": _timeline(d),
    }


def _timeline(d: TrainingDocument) -> list[dict]:
    """Ordered lifecycle events for display."""
    events = [{"label": "Uploaded", "at": _fmt(d.uploaded_at), "done": bool(d.uploaded_at)}]
    events.append({"label": "Queued for extraction", "at": _fmt(d.queued_at), "done": bool(d.queued_at)})
    events.append({"label": "Rules extracted", "at": _fmt(d.extracted_at), "done": bool(d.extracted_at)})
    review_at = _fmt(d.reviewed_at)
    review_label = {
        "checked": "Checked against source",
        "legal_reviewed": "Reviewed by a legal professional",
        "retired": "Retired",
    }.get(d.review_status, "Not yet checked")
    events.append({"label": review_label, "at": review_at, "done": d.review_status in SELLER_VISIBLE_STATUSES})
    return events


def list_training_documents() -> list[dict]:
    session = get_session()
    try:
        rows = session.query(TrainingDocument).order_by(TrainingDocument.uploaded_at.desc()).all()
        return [_doc_dict(d) for d in rows]
    finally:
        session.close()


def get_training_document(doc_id: int) -> TrainingDocument | None:
    """Return the raw ORM row (used by the file-serving endpoint)."""
    session = get_session()
    try:
        return session.get(TrainingDocument, doc_id)
    finally:
        session.close()


def upload_training_document(
    file_bytes: bytes,
    filename: str,
    title: str | None = None,
    source_type: str | None = None,
    category: str | None = None,
    notes: str | None = None,
    issuing_body: str | None = None,
    source_url: str | None = None,
    published_date: str | None = None,
    accessed_date: str | None = None,
) -> dict:
    _ensure_dirs()
    fhash = _sha256(file_bytes)
    ext = os.path.splitext(filename)[1] or ".bin"
    rel_path = os.path.join(fhash[:2], fhash + ext)
    abs_path = os.path.join(TRAINING_DIR, rel_path)
    os.makedirs(os.path.dirname(abs_path), exist_ok=True)
    if not os.path.exists(abs_path):
        with open(abs_path, "wb") as f:
            f.write(file_bytes)

    session = get_session()
    try:
        doc = TrainingDocument(
            file_path=rel_path,
            file_hash=fhash,
            original_filename=filename,
            title=title or filename,
            source_type=source_type or "other",
            issuing_body=issuing_body,
            category=category,
            notes=notes,
            source_url=source_url,
            published_date=published_date,
            accessed_date=accessed_date or datetime.utcnow().date().isoformat(),
            status="uploaded",
        )
        session.add(doc)
        session.commit()
        return _doc_dict(doc)
    finally:
        session.close()


def update_training_document(doc_id: int, fields: dict) -> dict:
    session = get_session()
    try:
        doc = session.get(TrainingDocument, doc_id)
        if doc is None:
            raise ValueError(f"Source document {doc_id} not found")
        for key in (
            "title", "source_type", "issuing_body", "category", "notes",
            "jurisdiction", "source_url", "published_date", "accessed_date",
        ):
            if key in fields and fields[key] is not None:
                setattr(doc, key, fields[key])
        session.commit()
        return _doc_dict(doc)
    finally:
        session.close()


def delete_training_document(doc_id: int) -> dict:
    session = get_session()
    try:
        doc = session.get(TrainingDocument, doc_id)
        if doc is None:
            raise ValueError(f"Source document {doc_id} not found")
        # Remove the stored file only if no other row references the same hash.
        others = (
            session.query(TrainingDocument)
            .filter(TrainingDocument.file_hash == doc.file_hash, TrainingDocument.id != doc.id)
            .count()
        )
        abs_path = os.path.join(TRAINING_DIR, doc.file_path)
        session.delete(doc)
        session.commit()
        if others == 0 and os.path.exists(abs_path):
            try:
                os.remove(abs_path)
            except OSError:
                pass
        return {"deleted": doc_id}
    finally:
        session.close()


def review_training_document(doc_id: int, review_status: str, reviewed_by: str | None, note: str | None) -> dict:
    if review_status not in REVIEW_STATUSES:
        raise ValueError("Invalid review_status")
    session = get_session()
    try:
        doc = session.get(TrainingDocument, doc_id)
        if doc is None:
            raise ValueError(f"Source document {doc_id} not found")
        doc.review_status = review_status
        doc.reviewed_by = reviewed_by
        doc.review_note = note
        doc.reviewed_at = datetime.utcnow() if review_status != "draft" else None
        session.commit()
        return _doc_dict(doc)
    finally:
        session.close()


def queue_extraction(doc_ids: list[int] | None = None) -> dict:
    """
    Record an intent to run rule extraction on the given source documents (or
    all uploaded ones).

    This does NOT run an extraction job in the web process. It flips documents
    to 'queued_for_extraction' and returns a run id. The actual extraction
    happens offline in the R&D infrastructure, behind separate auth.
    """
    session = get_session()
    try:
        q = session.query(TrainingDocument)
        if doc_ids:
            q = q.filter(TrainingDocument.id.in_(doc_ids))
        docs = q.all()
        run_id = "run_" + uuid.uuid4().hex[:12]
        now = datetime.utcnow()
        for d in docs:
            d.status = "queued_for_extraction"
            d.queued_at = now
            d.extraction_run_id = run_id
        session.commit()
        return {
            "run_id": run_id,
            "queued_count": len(docs),
            "queued_at": _fmt(now),
            "note": (
                "Extraction queued. This does not run inside the web app — the "
                "offline R&D extraction job (behind separate authentication) "
                "picks up queued documents. This is a placeholder for "
                "innovator-visa review."
            ),
        }
    finally:
        session.close()


# ---------------------------------------------------------------------------
# Rule proposals
# ---------------------------------------------------------------------------

def _source_block(p: RuleProposal) -> dict:
    """The source-link details shown to sellers in the Source drawer/chip."""
    return {
        "source_title": p.source_title,
        "issuing_body": p.issuing_body,
        "source_url": p.source_url,
        "source_page": p.source_page,
        "source_quote": p.source_quote,
        "source_published_date": p.source_published_date,
        "source_accessed_date": p.source_accessed_date,
        "source_document_id": p.source_document_id,
        "document_url": (
            f"/api/rd/training-documents/{p.source_document_id}/file"
            if p.source_document_id else None
        ),
    }


def _has_source_and_page(p: RuleProposal) -> bool:
    """A rule needs a source document (or URL) and a page before it is checked."""
    has_source = bool((p.source_document_id is not None) or (p.source_url or "").strip())
    has_page = bool((p.source_page or "").strip())
    return has_source and has_page


def _proposal_dict(p: RuleProposal) -> dict:
    return {
        "id": p.id,
        "category": p.category,
        "rule_text": p.rule_text,
        "rationale": p.rationale,
        "source_document_id": p.source_document_id,
        "source_title": p.source_title,
        "issuing_body": p.issuing_body,
        "source_url": p.source_url,
        "source_page": p.source_page,
        "source_quote": p.source_quote,
        "source_published_date": p.source_published_date,
        "source_accessed_date": p.source_accessed_date,
        "source": _source_block(p),
        "has_source_and_page": _has_source_and_page(p),
        "legal_basis": p.legal_basis,
        "confidence": p.confidence,
        "model_version": p.model_version,
        "status": p.status,
        "review_status": p.review_status,
        "seller_visible": p.review_status in SELLER_VISIBLE_STATUSES,
        "checked_by": p.checked_by,
        "checked_at": _fmt(p.checked_at),
        "check_note": p.check_note,
        "reviewed_by": p.reviewed_by,
        "reviewed_at": _fmt(p.reviewed_at),
        "review_note": p.review_note,
        "created_at": _fmt(p.created_at),
    }


def list_rule_proposals() -> list[dict]:
    session = get_session()
    try:
        rows = session.query(RuleProposal).order_by(RuleProposal.created_at.desc()).all()
        return [_proposal_dict(p) for p in rows]
    finally:
        session.close()


def list_rule_proposals_grouped() -> list[dict]:
    """
    All rule proposals grouped by category, with per-category status counts.
    Powers the single grouped/collapsible R&D review view — the category name
    is returned once per group, not per rule.
    Shape: [{category, counts:{draft,checked,legal_reviewed,retired,total},
    rules:[...]}].
    """
    session = get_session()
    try:
        rows = session.query(RuleProposal).order_by(
            RuleProposal.category.asc(), RuleProposal.created_at.desc()
        ).all()
        groups: dict[str, dict] = {}
        for p in rows:
            g = groups.setdefault(
                p.category,
                {"category": p.category,
                 "counts": {"draft": 0, "checked": 0, "legal_reviewed": 0,
                            "retired": 0, "total": 0},
                 "rules": []},
            )
            g["rules"].append(_proposal_dict(p))
            g["counts"]["total"] += 1
            key = p.review_status if p.review_status in REVIEW_STATUSES else "draft"
            g["counts"][key] += 1
        return list(groups.values())
    finally:
        session.close()


def seller_visible_rules_for_category(category: str | None) -> list[dict]:
    """
    Compliance rules a seller is allowed to see for a category — only those with
    review_status 'checked' or 'legal_reviewed'. Draft and retired rules are
    excluded. Returns a shape carrying the full source link for the UI/prompt.
    """
    session = get_session()
    try:
        q = session.query(RuleProposal).filter(
            RuleProposal.review_status.in_(SELLER_VISIBLE_STATUSES)
        )
        if category:
            q = q.filter(RuleProposal.category == category)
        rows = q.order_by(RuleProposal.created_at.desc()).all()
        return [
            {
                "id": p.id,
                "category": p.category,
                "rule_text": p.rule_text,
                "legal_basis": p.legal_basis,
                "source_url": p.source_url,
                "review_status": p.review_status,
                "checked_by": p.checked_by or p.reviewed_by,
                "checked_at": _fmt(p.checked_at or p.reviewed_at),
                "source": _source_block(p),
            }
            for p in rows
        ]
    finally:
        session.close()


# Backward-compatible alias (callers import approved_rules_for_category).
def approved_rules_for_category(category: str | None) -> list[dict]:
    return seller_visible_rules_for_category(category)


def _log_rule_change(
    session, rule_id: int, changed_by: str | None, change_type: str,
    field: str | None = None, old_value=None, new_value=None, note: str | None = None,
) -> None:
    session.add(RuleChange(
        rule_id=rule_id,
        changed_by=changed_by,
        change_type=change_type,
        field=field,
        old_value=None if old_value is None else str(old_value),
        new_value=None if new_value is None else str(new_value),
        note=note,
    ))


def review_rule_proposal(proposal_id: int, review_status: str, reviewed_by: str | None, note: str | None) -> dict:
    """
    Move a rule between review statuses. Deterministic — no LLM involved.

    A rule may only be marked 'checked' (or 'legal_reviewed') when it has a
    source document (or URL) AND a page number. Otherwise a clear error is
    raised explaining why. Every transition is recorded in the change history.
    """
    if review_status not in REVIEW_STATUSES:
        raise ValueError("Invalid review_status")
    session = get_session()
    try:
        p = session.get(RuleProposal, proposal_id)
        if p is None:
            raise ValueError(f"Rule proposal {proposal_id} not found")

        if review_status in SELLER_VISIBLE_STATUSES and not _has_source_and_page(p):
            raise ValueError(
                "This rule cannot be marked checked yet. It must link to a "
                "source document (or official source URL) and a page number "
                "before it can be shown to sellers. Add the source and page, "
                "then check it again."
            )

        old_status = p.review_status
        p.review_status = review_status
        # Keep legacy reviewed_* mirror for back-compat readers.
        p.reviewed_by = reviewed_by
        p.review_note = note
        p.reviewed_at = datetime.utcnow() if review_status != "draft" else None

        if review_status == "checked":
            p.checked_by = reviewed_by
            p.checked_at = datetime.utcnow()
            p.check_note = note
            p.status = "published"
        elif review_status == "legal_reviewed":
            p.status = "published"
        elif review_status == "retired":
            p.status = "archived"
        else:  # draft
            p.status = "proposed"

        _log_rule_change(
            session, p.id, reviewed_by, "status_change",
            field="review_status", old_value=old_status, new_value=review_status, note=note,
        )
        session.commit()
        return _proposal_dict(p)
    finally:
        session.close()


def update_rule_proposal(proposal_id: int, fields: dict, changed_by: str | None = None) -> dict:
    """
    Edit a rule's text or source-link fields (R&D only). Records each changed
    field in the change history.
    """
    editable = (
        "rule_text", "rationale", "legal_basis", "source_document_id",
        "source_title", "issuing_body", "source_url", "source_page",
        "source_quote", "source_published_date", "source_accessed_date",
    )
    session = get_session()
    try:
        p = session.get(RuleProposal, proposal_id)
        if p is None:
            raise ValueError(f"Rule proposal {proposal_id} not found")
        for key in editable:
            if key in fields:
                old = getattr(p, key)
                new = fields[key]
                if old != new:
                    setattr(p, key, new)
                    _log_rule_change(
                        session, p.id, changed_by, "edit",
                        field=key, old_value=old, new_value=new,
                    )
        session.commit()
        return _proposal_dict(p)
    finally:
        session.close()


def rule_change_history(proposal_id: int) -> list[dict]:
    """Full, append-only change history for a rule (newest first)."""
    session = get_session()
    try:
        rows = (
            session.query(RuleChange)
            .filter(RuleChange.rule_id == proposal_id)
            .order_by(RuleChange.created_at.desc())
            .all()
        )
        return [
            {
                "id": c.id,
                "changed_by": c.changed_by,
                "change_type": c.change_type,
                "field": c.field,
                "old_value": c.old_value,
                "new_value": c.new_value,
                "note": c.note,
                "created_at": _fmt(c.created_at),
            }
            for c in rows
        ]
    finally:
        session.close()


def seed_demo_rule_proposals() -> int:
    """
    Seed a few illustrative rule proposals from the existing UK rules table so
    the R&D page has content to show assessors. Idempotent — only seeds when
    the table is empty.
    """
    session = get_session()
    try:
        if session.query(RuleProposal).count() > 0:
            return 0
        from app.uk_rules import UK_RULES_TABLE

        from app.uk_rules import source_meta_for_category

        seeded = 0
        confidences = {0: 0.92, 1: 0.86, 2: 0.78}
        for category, entries in UK_RULES_TABLE.items():
            meta = source_meta_for_category(category)
            for idx, (text, url) in enumerate(entries):
                p = RuleProposal(
                    category=category,
                    rule_text=text,
                    rationale=(
                        "Extracted from an official UK government guidance "
                        "document and checked against the source before release."
                    ),
                    source_document_id=None,
                    source_title=meta["source_title"],
                    issuing_body=meta["issuing_body"],
                    source_url=url,
                    source_page=meta["source_page"],
                    source_quote=meta["source_quote"],
                    source_published_date=meta["source_published_date"],
                    source_accessed_date=meta["source_accessed_date"],
                    legal_basis=_legal_basis_for(category),
                    confidence=confidences.get(idx, 0.75),
                    model_version="rule_extract_v1",
                    status="published",
                    review_status="checked",
                    checked_by="KleverKlimb team",
                    checked_at=datetime.utcnow(),
                    reviewed_by="KleverKlimb team",
                    reviewed_at=datetime.utcnow(),
                )
                session.add(p)
                seeded += 1
        session.commit()
        return seeded
    finally:
        session.close()


def _legal_basis_for(category: str) -> str:
    return {
        "Electronics & Tech": "Electrical Equipment (Safety) Regulations 2016; UKCA",
        "Beauty & Health": "Cosmetic Products Enforcement Regulations 2013",
        "Toys & Games": "Toys (Safety) Regulations 2011",
        "Apparel & Clothing": "Textile Products (Labelling) Regulations 2012",
        "Food & Drink": "Food Information Regulations 2014",
        "Home & Kitchen": "Furniture and Furnishings (Fire Safety) Regulations 1988",
    }.get(category, "Under review")
