"""
KleverKlimb API — FastAPI app.

Reuses the existing engine in `app/` (AI provider layer, DB models, scoring,
listing/analysis/performance services). No auth for MVP; all data is
workspace-scoped so auth can be added later.

Run:  venv/bin/uvicorn api.main:app --reload --port 8000
"""
from __future__ import annotations

import os

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware

from app import (
    analysis_service,
    competitor_service,
    evidence_service,
    geo_service,
    listing_service,
    performance_service,
    publisher,
    rd_service,
)
from app import auth
from app.config import settings
from app.db import (
    CompetitorAnalysis,
    Listing,
    ListingOutcome,
    ListingSectionEdit,
    User,
    Workspace,
    WorkspaceCategory,
    get_session,
    init_db,
)
from app.uk_rules import UK_RULES_TABLE
from api.schemas import (
    AnalysisRequest,
    AuthResponse,
    CategoryCreate,
    CompetitorAdd,
    CompetitorStatus,
    ConnectRequest,
    ListingGenerate,
    LoginRequest,
    PublishFields,
    OutcomeCreate,
    RegisterRequest,
    SectionEdit,
    SectionRefine,
    WorkspaceCreate,
    WorkspaceOut,
)
from fastapi import Depends

app = FastAPI(title="KleverKlimb API", version="0.1.0")

# Frontend runs on a different origin; allow configured origins (CORS_ORIGINS).
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup():
    init_db()
    try:
        rd_service.seed_demo_rule_proposals()
    except Exception:
        pass
    # Seed the admin account (full access to every plan). Password comes from
    # the ADMIN_PASSWORD env var; if unset, no admin is seeded.
    try:
        import logging
        result = auth.seed_admin()
        if result == "skipped":
            logging.getLogger("kleverklimb").warning(
                "ADMIN_PASSWORD is not set; admin account was not seeded."
            )
    except Exception:  # never block startup on seeding
        pass


# --- Meta ------------------------------------------------------------------

PLATFORMS = [
    {"id": "amazon", "label": "Amazon"},
    {"id": "etsy", "label": "Etsy"},
    {"id": "ebay", "label": "eBay"},
    {"id": "shopify", "label": "Shopify"},
    {"id": "shein", "label": "Shein"},
    {"id": "notonthehighstreet", "label": "Notonthehighstreet"},
    {"id": "onbuy", "label": "OnBuy"},
    {"id": "tiktok_shop", "label": "TikTok Shop"},
    {"id": "own_website", "label": "Your own website"},
    {"id": "other_uk", "label": "Other UK marketplace"},
]

STYLES = [
    {"id": "benefit_driven", "label": "Benefit-driven"},
    {"id": "premium_luxury", "label": "Premium / luxury"},
    {"id": "friendly_casual", "label": "Friendly / casual"},
    {"id": "technical", "label": "Technical"},
    {"id": "storytelling", "label": "Storytelling"},
]

BUDGETS = [
    {"id": "budget", "label": "Budget"},
    {"id": "mid", "label": "Mid-range"},
    {"id": "premium", "label": "Premium"},
]

COUNTRIES = [
    {"id": "uk", "label": "United Kingdom", "enabled": True},
    {"id": "de", "label": "Germany", "enabled": False},
    {"id": "fr", "label": "France", "enabled": False},
    {"id": "es", "label": "Spain", "enabled": False},
    {"id": "it", "label": "Italy", "enabled": False},
    {"id": "nl", "label": "Netherlands", "enabled": False},
    {"id": "ie", "label": "Ireland", "enabled": False},
]


@app.get("/api/health")
def health():
    return {"status": "ok"}


# --- Auth ------------------------------------------------------------------

def _user_out(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "full_name": u.full_name,
        "is_admin": bool(u.is_admin),
        "plan": u.plan or "growth",
    }


@app.post("/api/auth/register", response_model=AuthResponse)
def register(body: RegisterRequest):
    email = body.email.strip().lower()
    session = get_session()
    try:
        if session.query(User).filter(User.email == email).first():
            raise HTTPException(409, "An account with that email already exists")
        valid_plans = {"starter", "growth", "pro", "agency"}
        plan = (body.plan or "growth").strip().lower()
        if plan not in valid_plans:
            plan = "growth"
        user = User(
            email=email,
            password_hash=auth.hash_password(body.password),
            full_name=body.full_name,
            plan=plan,
        )
        session.add(user)
        session.commit()
        token = auth.create_token(user.id)
        return {"access_token": token, "token_type": "bearer", "user": _user_out(user)}
    finally:
        session.close()


@app.post("/api/auth/login", response_model=AuthResponse)
def login(body: LoginRequest):
    email = body.email.strip().lower()
    session = get_session()
    try:
        user = session.query(User).filter(User.email == email).first()
        if user is None or not auth.verify_password(body.password, user.password_hash):
            raise HTTPException(401, "Incorrect email or password")
        token = auth.create_token(user.id)
        return {"access_token": token, "token_type": "bearer", "user": _user_out(user)}
    finally:
        session.close()


@app.get("/api/auth/me")
def me(current=Depends(auth.get_current_user)):
    return current


# --- Billing (demo: payments not live) -------------------------------------

@app.get("/api/billing/config")
def billing_config_endpoint():
    """Public billing config: demo-mode flag, trial length. No auth needed."""
    from app import payments
    return payments.billing_config()


@app.post("/api/billing/checkout")
def billing_checkout(body: dict, current=Depends(auth.get_current_user)):
    """
    Start a checkout. Payments are not live, so this returns an 'unavailable'
    session with a friendly message and takes no money.
    """
    from app import payments
    plan = str(body.get("plan", "")).lower()
    interval = str(body.get("interval", "monthly")).lower()
    if plan not in payments.VALID_PLANS:
        raise HTTPException(400, "Unknown plan")
    if interval not in payments.VALID_INTERVALS:
        interval = "monthly"
    session = payments.get_payment_provider().create_checkout_session(
        current["id"], plan, interval
    )
    return session.__dict__


@app.post("/api/billing/select-plan")
def billing_select_plan(body: dict, current=Depends(auth.get_current_user)):
    """
    Record the plan a user chose. In demo mode this just stores the choice
    (everything is unlocked regardless); no payment is taken.
    """
    from app import payments
    plan = str(body.get("plan", "")).lower()
    if plan not in payments.VALID_PLANS:
        raise HTTPException(400, "Unknown plan")
    session = get_session()
    try:
        user = session.get(User, current["id"])
        # The admin account always stays on the top plan with full access.
        if not user.is_admin:
            user.plan = plan
            session.commit()
        return _user_out(user)
    finally:
        session.close()


@app.get("/api/meta/platforms")
def meta_platforms():
    return PLATFORMS


@app.get("/api/meta/styles")
def meta_styles():
    return STYLES


@app.get("/api/meta/budgets")
def meta_budgets():
    return BUDGETS


@app.get("/api/meta/countries")
def meta_countries():
    return COUNTRIES


@app.get("/api/meta/categories")
def meta_categories():
    """Built-in categories (from the UK rules table) available to everyone."""
    return list(UK_RULES_TABLE.keys())


# --- Workspaces ------------------------------------------------------------

def _ws_out(ws: Workspace) -> dict:
    return WorkspaceOut(
        id=ws.id,
        company_name=ws.company_name,
        platform=ws.platform,
        country=ws.country,
        brand_name=ws.brand_name,
        website=ws.website,
        usp=ws.usp,
        communication_style=ws.communication_style,
        budget_tier=ws.budget_tier,
        target_audience=ws.target_audience,
        category=ws.category,
        keywords=ws.keywords,
        competitors=ws.competitors,
        your_unit_price=ws.your_unit_price,
    ).model_dump()


@app.post("/api/workspaces")
def create_workspace(body: WorkspaceCreate, current=Depends(auth.get_current_user)):
    session = get_session()
    ws = Workspace(**body.model_dump(), user_id=current["id"])
    session.add(ws)
    session.commit()
    out = _ws_out(ws)
    session.close()
    return out


@app.get("/api/workspaces")
def list_workspaces(current=Depends(auth.get_current_user)):
    """Only workspaces owned by the current user (plus unclaimed legacy ones)."""
    session = get_session()
    rows = (
        session.query(Workspace)
        .filter(
            (Workspace.user_id == current["id"]) | (Workspace.user_id.is_(None))
        )
        .order_by(Workspace.created_at.desc())
        .all()
    )
    out = [_ws_out(w) for w in rows]
    session.close()
    return out


@app.get("/api/workspaces/{workspace_id}")
def get_workspace(workspace_id: int, current=Depends(auth.get_current_user)):
    auth.assert_owns_workspace(workspace_id, current["id"])
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise HTTPException(404, "Workspace not found")
    out = _ws_out(ws)
    session.close()
    return out


@app.patch("/api/workspaces/{workspace_id}")
def update_workspace(workspace_id: int, body: dict, current=Depends(auth.get_current_user)):
    """Partial update of a workspace (e.g. set your_unit_price)."""
    auth.assert_owns_workspace(workspace_id, current["id"])
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise HTTPException(404, "Workspace not found")
    allowed = {
        "your_unit_price", "usp", "keywords", "competitors", "target_audience",
        "communication_style", "budget_tier",
    }
    for k, v in (body or {}).items():
        if k in allowed:
            setattr(ws, k, v)
    session.commit()
    out = _ws_out(ws)
    session.close()
    return out


@app.delete("/api/workspaces/{workspace_id}")
def delete_workspace(workspace_id: int, current=Depends(auth.get_current_user)):
    """Delete a workspace and all its dependent rows (listings, edits, outcomes,
    analyses, custom categories). Cleans up children first to avoid orphans."""
    auth.assert_owns_workspace(workspace_id, current["id"])
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise HTTPException(404, "Workspace not found")

    listing_ids = [
        row.id
        for row in session.query(Listing.id).filter(Listing.workspace_id == workspace_id).all()
    ]
    if listing_ids:
        session.query(ListingSectionEdit).filter(
            ListingSectionEdit.listing_id.in_(listing_ids)
        ).delete(synchronize_session=False)
        session.query(ListingOutcome).filter(
            ListingOutcome.listing_id.in_(listing_ids)
        ).delete(synchronize_session=False)
    session.query(Listing).filter(Listing.workspace_id == workspace_id).delete(
        synchronize_session=False
    )
    session.query(CompetitorAnalysis).filter(
        CompetitorAnalysis.workspace_id == workspace_id
    ).delete(synchronize_session=False)
    session.query(WorkspaceCategory).filter(
        WorkspaceCategory.workspace_id == workspace_id
    ).delete(synchronize_session=False)
    session.delete(ws)
    session.commit()
    session.close()
    return {"status": "deleted", "id": workspace_id}


@app.post("/api/workspaces/{workspace_id}/categories")
def add_category(workspace_id: int, body: CategoryCreate, current=Depends(auth.get_current_user)):
    auth.assert_owns_workspace(workspace_id, current["id"])
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise HTTPException(404, "Workspace not found")
    cat = WorkspaceCategory(workspace_id=workspace_id, name=body.name)
    session.add(cat)
    session.commit()
    result = {"id": cat.id, "name": cat.name}
    session.close()
    return result


# --- Listings --------------------------------------------------------------

@app.post("/api/workspaces/{workspace_id}/listings")
def generate_listing(workspace_id: int, body: ListingGenerate, current=Depends(auth.require_workspace)):
    try:
        return listing_service.generate_listing(workspace_id, body.model_dump())
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/workspaces/{workspace_id}/listings/analyze-images")
async def analyze_product_images(
    workspace_id: int,
    files: list[UploadFile] = File(...),
    current=Depends(auth.require_workspace),
):
    """
    Read product packaging photos with vision (text, nutrition, warnings,
    markings) and check them against the category's approved compliance rules.
    Returns {extraction, compliance_checklist, compliance_note} which the
    wizard then passes into listing generation for a personalised listing.
    """
    from app import image_compliance, rd_service
    images: list[tuple[str, bytes]] = []
    for f in files[:4]:
        data = await f.read()
        if data:
            images.append((f.content_type or "image/jpeg", data))
    if not images:
        raise HTTPException(400, "No images provided")

    extraction = image_compliance.extract_from_images(images)
    if extraction.get("error"):
        raise HTTPException(400, f"Image analysis failed: {extraction['error']}")

    session = get_session()
    ws = session.get(Workspace, workspace_id)
    category = ws.category if ws else None
    session.close()

    approved = rd_service.approved_rules_for_category(category)
    checklist = image_compliance.match_requirements(extraction, category, approved)
    note = image_compliance.build_compliance_note(extraction, checklist)
    return {
        "extraction": extraction,
        "compliance_checklist": checklist,
        "compliance_note": note,
    }


@app.get("/api/workspaces/{workspace_id}/listings")
def list_listings(workspace_id: int, current=Depends(auth.require_workspace)):
    session = get_session()
    rows = (
        session.query(Listing)
        .filter(Listing.workspace_id == workspace_id)
        .order_by(Listing.created_at.desc())
        .all()
    )
    out = [
        {
            "id": l.id,
            "product_name": l.product_name,
            "title": l.title,
            "bullets": l.bullets,
            "description": l.description,
            "keyword_block": l.keyword_block,
            "compliance_note": l.compliance_note,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in rows
    ]
    session.close()
    return out


@app.get("/api/listings/{listing_id}")
def get_listing(listing_id: int):
    session = get_session()
    l = session.get(Listing, listing_id)
    if l is None:
        session.close()
        raise HTTPException(404, "Listing not found")
    ws = session.get(Workspace, l.workspace_id)
    ws_category = ws.category if ws else None
    out = {
        "id": l.id,
        "workspace_id": l.workspace_id,
        "product_name": l.product_name,
        "sku": l.sku,
        "marketplace": l.marketplace,
        "title": l.title,
        "bullets": l.bullets,
        "description": l.description,
        "keyword_block": l.keyword_block,
        "compliance_note": l.compliance_note,
        "product_type": l.product_type,
        "barcode": l.barcode,
        "barcode_type": l.barcode_type,
        "price_gbp": l.price_gbp,
        "quantity": l.quantity,
        "images": l.images,
        "created_at": l.created_at.isoformat() if l.created_at else None,
        # Seller-visible compliance rules for this category, so the box shows
        # consistently whether the listing was just generated or re-opened later.
        "approved_compliance_rules": rd_service.seller_visible_rules_for_category(ws_category),
    }
    session.close()
    return out


@app.patch("/api/listings/{listing_id}/publish-fields")
def set_publish_fields(listing_id: int, body: PublishFields):
    session = get_session()
    l = session.get(Listing, listing_id)
    if l is None:
        session.close()
        raise HTTPException(404, "Listing not found")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(l, k, v)
    session.commit()
    session.close()
    return {"status": "saved"}


@app.get("/api/workspaces/{workspace_id}/publish/connection")
def publish_connection(workspace_id: int, marketplace: str = "amazon", current=Depends(auth.require_workspace)):
    return publisher.connection_status(workspace_id, marketplace)


@app.post("/api/workspaces/{workspace_id}/publish/connect")
def publish_connect(workspace_id: int, body: ConnectRequest, current=Depends(auth.require_workspace)):
    try:
        return publisher.connect(workspace_id, body.marketplace, body.account_label)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/workspaces/{workspace_id}/publish/disconnect")
def publish_disconnect(workspace_id: int, marketplace: str = "amazon", current=Depends(auth.require_workspace)):
    return publisher.disconnect(workspace_id, marketplace)


@app.post("/api/listings/{listing_id}/publish")
def publish_listing(listing_id: int, marketplace: str = "amazon"):
    try:
        return publisher.publish(listing_id, marketplace)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/listings/{listing_id}/publish-history")
def publish_history(listing_id: int):
    return publisher.publish_history(listing_id)


@app.post("/api/listings/{listing_id}/edits")
def record_edit(listing_id: int, body: SectionEdit):
    try:
        listing_service.record_section_edit(
            listing_id, body.section, body.before, body.after, body.instruction
        )
    except ValueError as exc:
        raise HTTPException(404, str(exc))
    return {"status": "recorded"}


@app.post("/api/listings/{listing_id}/refine")
def refine_listing_section(listing_id: int, body: SectionRefine):
    try:
        return listing_service.refine_section(
            listing_id, body.section, body.current_text, body.instruction
        )
    except ValueError as exc:
        raise HTTPException(404, str(exc))


# --- Evidence vault & claim verification (Part A) -------------------------

from fastapi import UploadFile, File


@app.post("/api/listings/{listing_id}/evidence/upload")
async def upload_evidence(listing_id: int, workspace_id: int, file: UploadFile = File(...)):
    data = await file.read()
    try:
        return evidence_service.upload_evidence(workspace_id, listing_id, data, file.filename or "upload")
    except Exception as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/evidence/{doc_id}/extract")
def extract_evidence_fields(doc_id: int):
    """
    Run AI field extraction synchronously and return the updated document.
    Synchronous so the UI gets the result immediately without polling.
    """
    from app.db import EvidenceDocument
    session = get_session()
    doc = session.get(EvidenceDocument, doc_id)
    session.close()
    if doc is None:
        raise HTTPException(404, "Evidence document not found")
    result = evidence_service.extract_fields(doc_id)
    if "error" in result:
        raise HTTPException(500, f"Extraction failed: {result['error']}")
    return result


@app.delete("/api/evidence/{doc_id}")
def delete_evidence(doc_id: int, workspace_id: int):
    try:
        return evidence_service.delete_evidence(doc_id, workspace_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/evidence/{doc_id}/reextract")
async def reextract_evidence_fields(doc_id: int):
    """
    Re-run AI extraction on an existing document (even if already confirmed) and
    re-confirm it synchronously. Returns the updated document so the UI can
    immediately show the new fields.
    """
    from app.db import EvidenceDocument
    session = get_session()
    doc = session.get(EvidenceDocument, doc_id)
    session.close()
    if doc is None:
        raise HTTPException(404, "Evidence document not found")

    # Run extraction synchronously so we can return the result immediately.
    result = evidence_service.extract_fields(doc_id)
    if "error" in result:
        raise HTTPException(500, f"Extraction failed: {result['error']}")

    # Re-confirm using the freshly extracted fields.
    s2 = get_session()
    doc2 = s2.get(EvidenceDocument, doc_id)
    fields = doc2.extracted_json or {}
    s2.close()
    if fields:
        confirmed = evidence_service.confirm_document(doc_id, fields)
        return confirmed
    return result


@app.get("/api/evidence/{doc_id}")
def get_evidence_doc(doc_id: int):
    """Get the current state of an evidence document (use to poll after extraction)."""
    from app.db import EvidenceDocument
    from app.claim_logic import expiry_status
    from datetime import date
    session = get_session()
    doc = session.get(EvidenceDocument, doc_id)
    if doc is None:
        session.close()
        raise HTTPException(404, "Evidence document not found")
    from app.evidence_service import _doc_dict
    out = _doc_dict(doc)
    session.close()
    return out


@app.post("/api/evidence/{doc_id}/confirm")
def confirm_evidence(doc_id: int, body: dict = {}):
    """Confirm an evidence document. Pass edited fields in the body, or empty body to confirm as-is."""
    try:
        # If no fields provided, confirm using what was already extracted
        if not body:
            from app.db import EvidenceDocument
            session = get_session()
            doc = session.get(EvidenceDocument, doc_id)
            if doc is None:
                session.close()
                raise ValueError(f"Document {doc_id} not found")
            fields = doc.extracted_json or {}
            session.close()
        else:
            fields = body
        return evidence_service.confirm_document(doc_id, fields)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/listings/{listing_id}/evidence")
def list_evidence(listing_id: int, workspace_id: int):
    return evidence_service.list_evidence(workspace_id, listing_id)


@app.post("/api/listings/{listing_id}/claims/extract")
def extract_claims(listing_id: int):
    try:
        return evidence_service.extract_claims(listing_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/listings/{listing_id}/claims/match")
def match_claims(listing_id: int):
    try:
        return evidence_service.match_claims(listing_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/listings/{listing_id}/claims")
def get_claims(listing_id: int):
    try:
        return {
            "claims": evidence_service.get_claims(listing_id),
            "summary": evidence_service.claims_summary(listing_id),
        }
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/claims/{claim_id}/rewrite")
def rewrite_claim(claim_id: int):
    try:
        return evidence_service.rewrite_claim(claim_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/claims/{claim_id}/accept-rewrite")
def accept_rewrite(claim_id: int):
    try:
        return evidence_service.accept_rewrite(claim_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/claims/{claim_id}/undo-rewrite")
def undo_rewrite(claim_id: int):
    try:
        return evidence_service.undo_rewrite(claim_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/listings/{listing_id}/generate-grounded")
def generate_grounded(listing_id: int, workspace_id: int, body: dict = {}):
    try:
        return listing_service.generate_grounded(workspace_id, listing_id, body)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/rdmetrics")
def rdmetrics():
    """Latest eval results for the R&D metrics page."""
    import glob
    results_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "eval_results")
    os.makedirs(results_dir, exist_ok=True)
    files = sorted(glob.glob(os.path.join(results_dir, "*.json")), reverse=True)
    out = {}
    for f in files[:10]:
        try:
            import json as _json
            with open(f) as fh:
                out[os.path.basename(f)] = _json.load(fh)
        except Exception:
            pass
    return out


# --- R&D infrastructure: source documents + rule proposals -----------------

@app.get("/api/rd/training-documents")
def rd_list_training_documents(current=Depends(auth.require_admin)):
    return rd_service.list_training_documents()


@app.post("/api/rd/training-documents/upload")
async def rd_upload_training_document(
    file: UploadFile = File(...),
    title: str | None = None,
    source_type: str | None = None,
    category: str | None = None,
    notes: str | None = None,
    issuing_body: str | None = None,
    source_url: str | None = None,
    published_date: str | None = None,
    accessed_date: str | None = None,
    current=Depends(auth.require_admin),
):
    data = await file.read()
    try:
        return rd_service.upload_training_document(
            data, file.filename or "upload",
            title=title, source_type=source_type, category=category, notes=notes,
            issuing_body=issuing_body, source_url=source_url,
            published_date=published_date, accessed_date=accessed_date,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, str(exc))


@app.get("/api/rd/training-documents/{doc_id}/file")
def rd_get_training_document_file(doc_id: int):
    """
    Serve the uploaded source PDF so the Source drawer can open it (the browser
    may append #page=N). Public so seller-facing source links resolve without an
    admin token; only the stored file is returned, nothing sensitive.
    """
    import os as _os
    from fastapi.responses import FileResponse

    doc = rd_service.get_training_document(doc_id)
    if doc is None:
        raise HTTPException(404, "Source document not found")
    abs_path = _os.path.join(rd_service.TRAINING_DIR, doc.file_path)
    if not _os.path.exists(abs_path):
        raise HTTPException(404, "File missing on disk")
    return FileResponse(
        abs_path,
        filename=doc.original_filename,
        media_type="application/pdf" if abs_path.lower().endswith(".pdf") else None,
    )


@app.patch("/api/rd/training-documents/{doc_id}")
def rd_update_training_document(doc_id: int, body: dict, current=Depends(auth.require_admin)):
    try:
        return rd_service.update_training_document(doc_id, body)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.delete("/api/rd/training-documents/{doc_id}")
def rd_delete_training_document(doc_id: int, current=Depends(auth.require_admin)):
    try:
        return rd_service.delete_training_document(doc_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/rd/training-documents/{doc_id}/review")
def rd_review_training_document(doc_id: int, body: dict, current=Depends(auth.require_admin)):
    try:
        return rd_service.review_training_document(
            doc_id,
            body.get("review_status", ""),
            body.get("reviewed_by"),
            body.get("note"),
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/rd/extract")
def rd_queue_extraction(body: dict = {}, current=Depends(auth.require_admin)):
    """
    Queue a rule-extraction run over the source documents. Does NOT execute
    extraction in the web process — it records intent and returns a run id.
    Real extraction runs offline in the R&D infrastructure (separate auth,
    added later).
    """
    doc_ids = body.get("doc_ids")
    return rd_service.queue_extraction(doc_ids)


# Backward-compatible alias for the old /rd/train path.
@app.post("/api/rd/train")
def rd_queue_training_legacy(body: dict = {}, current=Depends(auth.require_admin)):
    doc_ids = body.get("doc_ids")
    return rd_service.queue_extraction(doc_ids)


@app.get("/api/rd/rule-proposals")
def rd_list_rule_proposals(current=Depends(auth.require_admin)):
    return rd_service.list_rule_proposals()


@app.get("/api/rd/rule-proposals/grouped")
def rd_list_rule_proposals_grouped(current=Depends(auth.require_admin)):
    """Rule proposals grouped by category (for the collapsible R&D review view)."""
    return rd_service.list_rule_proposals_grouped()


@app.post("/api/rd/rule-proposals/{proposal_id}/review")
def rd_review_rule_proposal(proposal_id: int, body: dict, current=Depends(auth.require_admin)):
    try:
        return rd_service.review_rule_proposal(
            proposal_id,
            body.get("review_status", ""),
            body.get("reviewed_by"),
            body.get("note"),
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.patch("/api/rd/rule-proposals/{proposal_id}")
def rd_update_rule_proposal(proposal_id: int, body: dict, current=Depends(auth.require_admin)):
    """Edit a rule's text or source-link fields (records change history)."""
    try:
        changed_by = body.pop("changed_by", None)
        return rd_service.update_rule_proposal(proposal_id, body, changed_by=changed_by)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/rd/rule-proposals/{proposal_id}/history")
def rd_rule_proposal_history(proposal_id: int, current=Depends(auth.require_admin)):
    """Full change history for a rule (who, when, what changed)."""
    return rd_service.rule_change_history(proposal_id)


@app.post("/api/listings/{listing_id}/outcomes")
def record_outcome(listing_id: int, body: OutcomeCreate):
    try:
        return performance_service.record_outcome(
            listing_id,
            units_sold=body.units_sold,
            views=body.views,
            conversion_rate=body.conversion_rate,
            period_label=body.period_label,
        )
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/workspaces/{workspace_id}/performance")
def performance(workspace_id: int, current=Depends(auth.require_workspace)):
    return performance_service.analyze_performance(workspace_id)


# --- Competitor analysis ---------------------------------------------------

@app.post("/api/workspaces/{workspace_id}/analysis")
def run_analysis(workspace_id: int, body: AnalysisRequest, current=Depends(auth.require_workspace)):
    try:
        return analysis_service.analyze(
            workspace_id, body.your_text, body.competitor_texts
        )
    except ValueError as exc:
        raise HTTPException(404, str(exc))


# --- Competitor discovery & curation --------------------------------------

@app.post("/api/workspaces/{workspace_id}/competitors/discover")
def discover_competitors(workspace_id: int, listing_id: int | None = None, current=Depends(auth.require_workspace)):
    try:
        return competitor_service.discover_competitors(workspace_id, listing_id=listing_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/workspaces/{workspace_id}/competitors")
def list_competitors(workspace_id: int, only_kept: bool = False, current=Depends(auth.require_workspace)):
    return competitor_service.list_competitors(workspace_id, only_kept=only_kept)


@app.post("/api/workspaces/{workspace_id}/competitors")
def add_competitor(workspace_id: int, body: CompetitorAdd, current=Depends(auth.require_workspace)):
    try:
        return competitor_service.add_competitor(
            workspace_id, body.name, body.url, body.note
        )
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.patch("/api/competitors/{competitor_id}")
def set_competitor_status(competitor_id: int, body: CompetitorStatus):
    try:
        return competitor_service.set_status(competitor_id, body.status)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/competitors/{competitor_id}/profile")
def competitor_profile(competitor_id: int):
    try:
        return competitor_service.competitor_profile(competitor_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


# --- GEO / AI-visibility measurement ---------------------------------------

@app.post("/api/workspaces/{workspace_id}/geo/run")
def geo_run(workspace_id: int, listing_id: int | None = None, current=Depends(auth.require_workspace)):
    try:
        return geo_service.run_measurement(workspace_id, listing_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.get("/api/workspaces/{workspace_id}/geo/history")
def geo_history(workspace_id: int, listing_id: int | None = None, current=Depends(auth.require_workspace)):
    return geo_service.history(workspace_id, listing_id)


@app.post("/api/competitors/{competitor_id}/refetch")
def refetch_competitor(competitor_id: int):
    try:
        return competitor_service.refetch(competitor_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


# --- Cross-marketplace learning (Part B) -----------------------------------

from app import learning_service as _learning


@app.post("/api/listings/{listing_id}/outcomes")
def record_outcome_v2(listing_id: int, body: dict):
    """Record a sales outcome — extended version supporting marketplace, dates, source."""
    from datetime import date as _date
    def _d(v):
        if v is None:
            return None
        if isinstance(v, _date):
            return v
        try:
            return _date.fromisoformat(str(v)[:10])
        except Exception:
            return None
    try:
        return _learning.record_outcome(
            listing_id=listing_id,
            marketplace=body.get("marketplace"),
            period_start=_d(body.get("period_start")),
            period_end=_d(body.get("period_end")),
            units=int(body.get("units") or body.get("units_sold") or 0),
            revenue=body.get("revenue"),
            sessions=body.get("sessions"),
            source=body.get("source", "manual"),
            period_label=body.get("period_label"),
        )
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.post("/api/workspaces/{workspace_id}/outcomes/csv-preview")
async def csv_preview(workspace_id: int, file: UploadFile = File(...), current=Depends(auth.require_workspace)):
    """
    Parse a CSV and return a preview plus an AUTO-DETECTED column mapping.
    Sellers upload exports from different marketplaces (Amazon/Etsy/eBay/
    Shopify/own sheets) with different headers; we guess the mapping from a
    dictionary of known aliases and let the UI confirm/override it.
    """
    import csv, io
    from app import csv_mapping
    data = await file.read()
    text = data.decode("utf-8-sig", errors="replace")  # -sig strips Excel BOM
    reader = csv.DictReader(io.StringIO(text))
    rows = [row for row in reader][:200]  # cap preview at 200 rows
    headers = reader.fieldnames or []

    mapping = csv_mapping.suggest_mapping(headers)
    return {
        "headers": headers,
        "preview": rows[:5],
        "total_rows": len(rows),
        "rows": rows,
        "detected_format": csv_mapping.detect_format(headers),
        "suggested_mapping": mapping,
        "mapping_summary": csv_mapping.mapping_confidence(mapping),
    }


@app.post("/api/workspaces/{workspace_id}/outcomes/csv-import")
async def csv_import(workspace_id: int, file: UploadFile = File(...),
                     col_date: str = "date", col_marketplace: str = "marketplace",
                     col_sku: str = "sku", col_units: str = "units",
                     col_revenue: str = "revenue", col_sessions: str = "sessions",
                     current=Depends(auth.require_workspace)):
    """Import outcomes from CSV with column mapping."""
    import csv, io
    from datetime import date as _date
    from app.db import Listing, get_session as _gs

    data = await file.read()
    text = data.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows = list(reader)

    session = _gs()
    # Build the SKU -> listing map from THIS workspace's KleverKlimb-generated
    # listings only. A sale is counted toward learning ONLY if its SKU matches
    # a listing that was created in KleverKlimb. Sales for products sold
    # elsewhere (no matching KleverKlimb SKU) are skipped and reported, so it's
    # transparent that the engine only learns from KleverKlimb listings.
    kk_listings = session.query(Listing).filter(
        Listing.workspace_id == workspace_id, Listing.sku.isnot(None)
    ).all()
    sku_to_id = {(l.sku or "").strip().lower(): l.id for l in kk_listings if (l.sku or "").strip()}
    session.close()

    imported = 0
    skipped_no_sku = 0
    skipped_not_kk = 0
    errored = 0
    skipped_rows = []

    for row in rows:
        sku = (row.get(col_sku) or "").strip()
        if not sku:
            skipped_no_sku += 1
            if len(skipped_rows) < 20:
                skipped_rows.append({**row, "_reason": "No SKU in row"})
            continue
        listing_id = sku_to_id.get(sku.lower())
        if not listing_id:
            # SKU present but doesn't match any KleverKlimb listing → not ours.
            skipped_not_kk += 1
            if len(skipped_rows) < 20:
                skipped_rows.append({**row, "_reason": "SKU is not a KleverKlimb-generated listing"})
            continue
        try:
            d_str = row.get(col_date, "")
            period_start = _date.fromisoformat(d_str[:10]) if d_str else None
            _learning.record_outcome(
                listing_id=listing_id,
                marketplace=row.get(col_marketplace),
                period_start=period_start,
                period_end=period_start,
                units=int(float(row.get(col_units) or 0)),
                revenue=float(row.get(col_revenue) or 0),
                sessions=int(float(row.get(col_sessions))) if row.get(col_sessions) else None,
                source="csv",
            )
            imported += 1
        except Exception as e:
            errored += 1
            if len(skipped_rows) < 20:
                skipped_rows.append({**row, "_reason": f"Error: {e}"})

    total_skipped = skipped_no_sku + skipped_not_kk + errored
    return {
        "imported": imported,
        "matched_kleverklimb_listings": imported,
        "skipped": total_skipped,
        "skipped_no_sku": skipped_no_sku,
        "skipped_not_kleverklimb": skipped_not_kk,
        "errored": errored,
        "kleverklimb_listings_available": len(sku_to_id),
        "skipped_rows": skipped_rows,
        "message": (
            f"{imported} sales row(s) matched your KleverKlimb listings and were imported. "
            f"{total_skipped} row(s) were skipped "
            f"({skipped_not_kk} not KleverKlimb listings, {skipped_no_sku} missing SKU, {errored} errors). "
            "Only sales for KleverKlimb-generated listings (matched by SKU) feed the learning engine."
        ),
    }


@app.get("/api/workspaces/{workspace_id}/whats-working")
def whats_working(workspace_id: int, current=Depends(auth.require_workspace)):
    return _learning.whats_working(workspace_id)


@app.get("/api/workspaces/{workspace_id}/patterns")
def patterns(workspace_id: int, marketplace: str | None = None, current=Depends(auth.require_workspace)):
    return _learning.pooled_patterns(workspace_id)


@app.post("/api/admin/seed-toy-sellers")
def seed_toy_sellers(current=Depends(auth.require_admin)):
    """
    One-shot admin endpoint: seeds 5 sample Toys & Games sellers on the live DB
    so the category-patterns threshold (5 sellers) is met. Safe to call multiple
    times — existing workspaces are skipped. Removed after seeding is confirmed.
    """
    import sys, os
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    # Run the same logic as scripts/seed_toy_sellers.py but captured as a response.
    from datetime import date as _date, datetime as _dt
    import csv as _csv
    from app.db import (
        Listing as _Listing, ListingOutcome as _Outcome,
        ListingVersion as _Ver, Workspace as _Ws, get_session as _gs,
    )
    from app import change_features as _cf, learning_service as _ls

    SAMPLES_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                               "data", "samples", "sellers")
    CATEGORY   = "Toys & Games"
    SAMPLE_USP = "SAMPLE DATA — not a real seller"
    SELLERS = [
        {"company": "Tiny Tots Toys",      "csv": "seller_A_Tiny_Tots_Toys_sales.csv",     "change_date": _date(2026, 8, 10)},
        {"company": "Meadow Play Co",      "csv": "seller_B_Meadow_Play_Co_sales.csv",     "change_date": _date(2026, 8, 18)},
        {"company": "Bramble Kids",        "csv": "seller_C_Bramble_Kids_sales.csv",        "change_date": _date(2026, 8,  5)},
        {"company": "Pebble and Pine",     "csv": "seller_D_Pebble_and_Pine_sales.csv",    "change_date": _date(2026, 8, 22)},
        {"company": "Little Harbour Toys", "csv": "seller_E_Little_Harbour_Toys_sales.csv","change_date": _date(2026, 8, 12)},
    ]
    _MP = {"amazon uk":"amazon","amazon":"amazon","etsy":"etsy","ebay uk":"ebay","ebay":"ebay",
           "shopify":"shopify","onbuy":"onbuy","tiktok shop":"tiktok_shop"}
    def _nm(r): return _MP.get(r.strip().lower(), r.strip().lower())
    def _v2(t): return f"Calm, screen-free play for toddlers: {t}"

    session = _gs()
    log = []

    # Update real workspaces to Toys & Games + opt-in
    real_ws = session.query(_Ws).filter(_Ws.usp.notlike("%SAMPLE%")).all()
    for ws in real_ws:
        changed = False
        if ws.category != CATEGORY: ws.category = CATEGORY; changed = True
        if not ws.pooling_opt_in: ws.pooling_opt_in = 1; changed = True
        if changed: log.append(f"updated own ws {ws.company_name!r}")
    session.commit()

    seeded_ws_id = None
    for s in SELLERS:
        csv_path = os.path.join(SAMPLES_DIR, s["csv"])
        existing = session.query(_Ws).filter_by(company_name=s["company"]).first()
        if existing:
            log.append(f"skip {s['company']} (ws_id={existing.id})")
            seeded_ws_id = seeded_ws_id or existing.id
            continue
        if not os.path.exists(csv_path):
            log.append(f"skip {s['company']}: CSV not found at {csv_path}")
            continue

        with open(csv_path, newline="", encoding="utf-8-sig") as f:
            rows = list(_csv.DictReader(f))

        sku = next((r["sku"].strip() for r in rows if r.get("sku","").strip()), None)
        v1_title = next((r["listing_title"].strip() for r in rows if r.get("sku","").strip()==sku), "")
        if not sku:
            log.append(f"skip {s['company']}: no SKU in CSV"); continue

        v2_title = _v2(v1_title)
        mp = _nm(rows[0].get("marketplace","amazon") if rows else "amazon")

        ws = _Ws(company_name=s["company"], brand_name=s["company"], platform=mp,
                 country="United Kingdom", category=CATEGORY, pooling_opt_in=1, usp=SAMPLE_USP)
        session.add(ws); session.flush()

        lst = _Listing(workspace_id=ws.id, product_name=v1_title, sku=sku,
                       marketplace=mp, title=v2_title, bullets=[], description="",
                       keyword_block="", listing_version=2, prompt_version="seed_v1")
        session.add(lst); session.flush()

        v1c = {"title":v1_title,"bullets":[],"description":"","keyword_block":""}
        v2c = {**v1c,"title":v2_title}
        feats = _cf.extract_features(v1c, v2c, [], []) or ["benefit_led_title"]

        for ver_n, title, trigger, dt, f_list in [
            (1, v1_title, "generate", _dt(2026,7,1,10,0), []),
            (2, v2_title, "edit",     _dt(s["change_date"].year,s["change_date"].month,s["change_date"].day,12,0), feats),
        ]:
            session.add(_Ver(listing_id=lst.id, version=ver_n, marketplace=mp, trigger=trigger,
                             content={"title":title,"bullets":[],"description":"","keyword_block":""},
                             prompt_version="seed_v1", change_features=f_list, created_at=dt))

        imported = 0
        for row in rows:
            if (row.get("sku","")).strip().lower() != sku.lower(): continue
            try:
                d = row.get("date","").strip()
                p = _date.fromisoformat(d[:10]) if d else None
                u = int(float(row.get("units") or 0))
                rv = float(row.get("revenue_gbp") or 0)
                sess_r = (row.get("sessions") or "").strip()
                sess = int(float(sess_r)) if sess_r else None
                session.add(_Outcome(listing_id=lst.id, workspace_id=ws.id,
                                     units_sold=u, units=u, revenue=rv, sessions=sess,
                                     marketplace=_nm(row.get("marketplace",mp)),
                                     period_start=p, period_end=p, source="sample"))
                imported += 1
            except Exception: pass

        session.commit()
        seeded_ws_id = seeded_ws_id or ws.id
        log.append(f"seeded {s['company']} ws={ws.id} outcomes={imported} features={feats}")

    # Category patterns
    patterns_out = []
    if seeded_ws_id:
        pats = _ls.pooled_patterns(seeded_ws_id, min_sellers=5, include_sample=True)
        patterns_out = [p for p in pats if p.get("available")]

    session.close()
    return {"log": log, "patterns": patterns_out}


@app.patch("/api/workspaces/{workspace_id}/pooling-opt-in")
def pooling_opt_in(workspace_id: int, opt_in: bool, current=Depends(auth.require_workspace)):
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise HTTPException(404, "Workspace not found")
    ws.pooling_opt_in = 1 if opt_in else 0
    session.commit()
    session.close()
    return {"pooling_opt_in": opt_in}


@app.get("/api/listings/{listing_id}/why-this-listing")
def why_this_listing(listing_id: int):
    """Patterns that influenced this listing's generation."""
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise HTTPException(404, "Listing not found")
    workspace_id = listing.workspace_id
    marketplace = listing.marketplace
    session.close()
    patterns = _learning.top_patterns_for_prompt(workspace_id, marketplace, 5)
    return {"patterns": patterns, "prompt_version": listing.prompt_version if listing else None}


@app.get("/api/listings/{listing_id}/versions")
def listing_versions(listing_id: int):
    """Version history with change features."""
    session = get_session()
    from app.db import ListingVersion
    versions = (
        session.query(ListingVersion)
        .filter(ListingVersion.listing_id == listing_id)
        .order_by(ListingVersion.version.asc())
        .all()
    )
    out = [
        {
            "id": v.id,
            "version": v.version,
            "trigger": v.trigger,
            "marketplace": v.marketplace,
            "change_features": v.change_features,
            "prompt_version": v.prompt_version,
            "created_at": v.created_at.isoformat() if v.created_at else None,
        }
        for v in versions
    ]
    session.close()
    return out


# --- Compliance rules (view the table) ------------------------------------

@app.get("/api/compliance/rules")
def get_compliance_rules():
    """Return all compliance rules + VAT rules so the UI can display them."""
    from app.uk_rules import (
        UK_RULES_TABLE, COMPLIANCE_REVIEW_STATUS, COMPLIANCE_DISCLAIMER,
        source_meta_for_category,
    )
    from app import vat_rules

    rules_out = {}
    for category, entries in UK_RULES_TABLE.items():
        meta = source_meta_for_category(category)
        rules_out[category] = {
            "flags": [{"text": text, "url": url} for text, url in entries],
            "review_status": COMPLIANCE_REVIEW_STATUS.get(category, "draft"),
            "source": {
                "source_title": meta["source_title"],
                "issuing_body": meta["issuing_body"],
                "source_page": meta["source_page"],
                "source_quote": meta["source_quote"],
                "source_published_date": meta["source_published_date"],
                "source_accessed_date": meta["source_accessed_date"],
            },
        }

    vat_result = vat_rules.evaluate_vat(
        establishment_status=vat_rules.UK_ESTABLISHED, sells_via_marketplace=True
    )

    return {
        "categories": list(UK_RULES_TABLE.keys()),
        "rules": rules_out,
        "vat_rules": vat_result.get("applicable", []),
        "vat_disclaimer": vat_result.get("disclaimer", ""),
        # Canonical seller-facing compliance disclaimer (exact wording).
        "disclaimer": COMPLIANCE_DISCLAIMER,
    }


@app.get("/api/compliance/approved-rules")
def get_approved_rules(category: str | None = None):
    """
    Seller-visible compliance rules only — those checked by the team against
    their official source (status 'checked') or reviewed by a legal
    professional ('legal_reviewed'). Draft and retired rules are never returned.
    """
    from app.uk_rules import COMPLIANCE_DISCLAIMER
    return {
        "approved_rules": rd_service.seller_visible_rules_for_category(category),
        "disclaimer": COMPLIANCE_DISCLAIMER,
    }
