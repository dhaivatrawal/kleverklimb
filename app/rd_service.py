"""
R&D infrastructure service — training-document management and AI rule proposals.

This backs the R&D Metrics page used to demonstrate (to innovator-visa
assessors and a reviewing solicitor) how the compliance-rule model is trained
and audited. Two record types:

  * TrainingDocument — source material (regulations, HMRC guidance, standards,
    solicitor memos) uploaded to inform the rule model. Has a lifecycle
    timeline (uploaded → queued → trained) and a solicitor review status.

  * RuleProposal — an AI-generated candidate compliance rule, with full
    provenance (source document, legal basis, confidence, model version) and a
    solicitor review status.

IMPORTANT: training is NOT executed from the running web app. `queue_training`
only records intent + a timestamp; the real training job runs offline in the
R&D infrastructure, which will sit behind separate authentication added later.
"""
from __future__ import annotations

import hashlib
import os
import uuid
from datetime import datetime

from app.db import RuleProposal, TrainingDocument, get_session

TRAINING_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "training")


def _ensure_dirs() -> None:
    os.makedirs(TRAINING_DIR, exist_ok=True)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _fmt(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


# ---------------------------------------------------------------------------
# Training documents
# ---------------------------------------------------------------------------

def _doc_dict(d: TrainingDocument) -> dict:
    return {
        "id": d.id,
        "title": d.title or d.original_filename,
        "original_filename": d.original_filename,
        "source_type": d.source_type,
        "jurisdiction": d.jurisdiction,
        "category": d.category,
        "notes": d.notes,
        "status": d.status,
        "uploaded_at": _fmt(d.uploaded_at),
        "queued_at": _fmt(d.queued_at),
        "trained_at": _fmt(d.trained_at),
        "trained_run_id": d.trained_run_id,
        "review_status": d.review_status,
        "reviewed_by": d.reviewed_by,
        "reviewed_at": _fmt(d.reviewed_at),
        "review_note": d.review_note,
        "timeline": _timeline(d),
    }


def _timeline(d: TrainingDocument) -> list[dict]:
    """Ordered lifecycle events for display."""
    events = [{"label": "Uploaded", "at": _fmt(d.uploaded_at), "done": bool(d.uploaded_at)}]
    events.append({"label": "Queued for training", "at": _fmt(d.queued_at), "done": bool(d.queued_at)})
    events.append({"label": "Trained", "at": _fmt(d.trained_at), "done": bool(d.trained_at)})
    review_at = _fmt(d.reviewed_at)
    review_label = {
        "approved": "Solicitor approved",
        "rejected": "Solicitor rejected",
    }.get(d.review_status, "Pending solicitor review")
    events.append({"label": review_label, "at": review_at, "done": d.review_status in ("approved", "rejected")})
    return events


def list_training_documents() -> list[dict]:
    session = get_session()
    try:
        rows = session.query(TrainingDocument).order_by(TrainingDocument.uploaded_at.desc()).all()
        return [_doc_dict(d) for d in rows]
    finally:
        session.close()


def upload_training_document(
    file_bytes: bytes,
    filename: str,
    title: str | None = None,
    source_type: str | None = None,
    category: str | None = None,
    notes: str | None = None,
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
            category=category,
            notes=notes,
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
            raise ValueError(f"Training document {doc_id} not found")
        for key in ("title", "source_type", "category", "notes", "jurisdiction"):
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
            raise ValueError(f"Training document {doc_id} not found")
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
    if review_status not in ("pending_solicitor_review", "approved", "rejected"):
        raise ValueError("Invalid review_status")
    session = get_session()
    try:
        doc = session.get(TrainingDocument, doc_id)
        if doc is None:
            raise ValueError(f"Training document {doc_id} not found")
        doc.review_status = review_status
        doc.reviewed_by = reviewed_by
        doc.review_note = note
        doc.reviewed_at = datetime.utcnow() if review_status != "pending_solicitor_review" else None
        session.commit()
        return _doc_dict(doc)
    finally:
        session.close()


def queue_training(doc_ids: list[int] | None = None) -> dict:
    """
    Record an intent to (re)train on the given documents (or all uploaded ones).

    This does NOT run a training job in the web process. It flips documents to
    'queued_for_training' and returns a run id. The actual training happens
    offline in the R&D infrastructure, behind separate auth.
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
            d.status = "queued_for_training"
            d.queued_at = now
            d.trained_run_id = run_id
        session.commit()
        return {
            "run_id": run_id,
            "queued_count": len(docs),
            "queued_at": _fmt(now),
            "note": (
                "Training queued. This does not run inside the web app — the "
                "offline R&D training job (behind separate authentication) picks "
                "up queued documents. This is a demo placeholder for innovator-visa review."
            ),
        }
    finally:
        session.close()


# ---------------------------------------------------------------------------
# Rule proposals
# ---------------------------------------------------------------------------

def _proposal_dict(p: RuleProposal) -> dict:
    return {
        "id": p.id,
        "category": p.category,
        "rule_text": p.rule_text,
        "rationale": p.rationale,
        "source_document_id": p.source_document_id,
        "source_url": p.source_url,
        "legal_basis": p.legal_basis,
        "confidence": p.confidence,
        "model_version": p.model_version,
        "status": p.status,
        "review_status": p.review_status,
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
    Shape: [{category, counts:{pending,approved,rejected,total}, rules:[...]}].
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
                 "counts": {"pending": 0, "approved": 0, "rejected": 0, "total": 0},
                 "rules": []},
            )
            g["rules"].append(_proposal_dict(p))
            g["counts"]["total"] += 1
            if p.review_status == "approved":
                g["counts"]["approved"] += 1
            elif p.review_status == "rejected":
                g["counts"]["rejected"] += 1
            else:
                g["counts"]["pending"] += 1
        return list(groups.values())
    finally:
        session.close()


def approved_rules_for_category(category: str | None) -> list[dict]:
    """
    Solicitor-APPROVED compliance rules for a category — the only rules that
    may be shown to sellers / used in listing generation. Rejected and pending
    proposals are excluded. Returns a lightweight shape for the UI/prompt.
    """
    session = get_session()
    try:
        q = session.query(RuleProposal).filter(
            RuleProposal.review_status == "approved"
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
                "reviewed_by": p.reviewed_by,
                "reviewed_at": _fmt(p.reviewed_at),
                "review_status": "approved",
            }
            for p in rows
        ]
    finally:
        session.close()


def review_rule_proposal(proposal_id: int, review_status: str, reviewed_by: str | None, note: str | None) -> dict:
    if review_status not in ("pending_solicitor_review", "approved", "rejected"):
        raise ValueError("Invalid review_status")
    session = get_session()
    try:
        p = session.get(RuleProposal, proposal_id)
        if p is None:
            raise ValueError(f"Rule proposal {proposal_id} not found")
        p.review_status = review_status
        p.reviewed_by = reviewed_by
        p.review_note = note
        p.reviewed_at = datetime.utcnow() if review_status != "pending_solicitor_review" else None
        if review_status == "approved":
            p.status = "published"
        elif review_status == "rejected":
            p.status = "archived"
        else:
            p.status = "proposed"
        session.commit()
        return _proposal_dict(p)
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

        seeded = 0
        confidences = {0: 0.92, 1: 0.86, 2: 0.78}
        for category, entries in UK_RULES_TABLE.items():
            for idx, (text, url) in enumerate(entries):
                p = RuleProposal(
                    category=category,
                    rule_text=text,
                    rationale=(
                        "Derived from the authoritative source and the UK rules "
                        "knowledge base. Flagged for solicitor confirmation before "
                        "being shown to sellers."
                    ),
                    source_url=url,
                    legal_basis=_legal_basis_for(category),
                    confidence=confidences.get(idx, 0.75),
                    model_version="rule_propose_v1",
                    status="proposed",
                    review_status="pending_solicitor_review",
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
