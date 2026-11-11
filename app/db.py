"""
Database models. Designed so that every check, diagnostic, and edit is
stored with enough structure to later support:
  - per-seller trend charts (Feature 3)
  - cross-seller pattern analysis (Feature 4 - the "moat")
  - per-user style learning (Feature 5)
without needing a schema rewrite later.
"""
from datetime import datetime
from sqlalchemy import (
    create_engine, Column, Integer, Float, String, Text, Boolean,
    DateTime, ForeignKey, JSON, Date
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

from app.config import settings

Base = declarative_base()


class Seller(Base):
    __tablename__ = "sellers"

    id = Column(Integer, primary_key=True)
    brand_name = Column(String, nullable=False)
    category = Column(String, nullable=False)   # e.g. "Apparel & Clothing"
    region = Column(String, default="United Kingdom")
    created_at = Column(DateTime, default=datetime.utcnow)

    products = relationship("Product", back_populates="seller")


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True)
    seller_id = Column(Integer, ForeignKey("sellers.id"), nullable=False)
    name = Column(String, nullable=False)
    sku = Column(String)
    listing_text = Column(Text)   # most recent generated/edited listing text

    seller = relationship("Seller", back_populates="products")
    checks = relationship("VisibilityCheck", back_populates="product")
    edits = relationship("ListingEdit", back_populates="product")


class VisibilityCheck(Base):
    """
    One row = one (product, query, AI model, point in time) result.
    Storing it this granularly is what makes trend charts (Feature 3)
    and later cross-seller analysis (Feature 4) possible.
    """
    __tablename__ = "visibility_checks"

    id = Column(Integer, primary_key=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    query_text = Column(String, nullable=False)
    ai_model = Column(String, nullable=False)     # "openai" | "perplexity" | "gemini"
    was_mentioned = Column(Integer, default=0)    # 0/1 boolean-as-int for portability
    mention_rank = Column(Integer, nullable=True) # position in the answer, if detectable
    raw_response = Column(Text)                   # keep the full text for later re-analysis
    checked_at = Column(DateTime, default=datetime.utcnow)

    product = relationship("Product", back_populates="checks")


class ListingEdit(Base):
    """
    Captures what the user changed after a generation. This is the raw
    material for Feature 5 (edit-learning) — store both versions so we
    can compute a diff and summarize the user's pattern later.
    """
    __tablename__ = "listing_edits"

    id = Column(Integer, primary_key=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    field_name = Column(String)          # e.g. "title", "bullet_2", "description"
    original_text = Column(Text)
    edited_text = Column(Text)
    edited_at = Column(DateTime, default=datetime.utcnow)

    product = relationship("Product", back_populates="edits")


class GapDiagnostic(Base):
    __tablename__ = "gap_diagnostics"

    id = Column(Integer, primary_key=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    competitor_listing_text = Column(Text, nullable=False)  # user-pasted, never scraped
    diagnosis = Column(Text)             # the AI's explanation of the gap
    created_at = Column(DateTime, default=datetime.utcnow)


# ---------------------------------------------------------------------------
# KleverKlimb SaaS models (workspace-scoped; auth can be layered on later).
# ---------------------------------------------------------------------------


class User(Base):
    """
    An authenticated account. A user owns one or more workspaces. Added as an
    additive layer: workspaces gain a nullable user_id so pre-auth data keeps
    working, and every workspace-scoped endpoint checks ownership.
    """
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    email = Column(String, nullable=False, unique=True, index=True)
    password_hash = Column(String, nullable=False)
    full_name = Column(String)
    is_admin = Column(Integer, default=0)   # 1 = may access R&D infrastructure
    # Selected plan id (starter | growth | pro | agency). In demo mode every plan
    # unlocks every feature — this records the plan the user signed up on.
    plan = Column(String, default="growth")
    created_at = Column(DateTime, default=datetime.utcnow)


class Workspace(Base):
    """
    One workspace = one seller's brand/company context. Every listing and
    analysis is scoped to a workspace. A workspace is owned by a user
    (user_id); nullable so legacy pre-auth rows still load.
    """
    __tablename__ = "workspaces"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    company_name = Column(String, nullable=False)
    platform = Column(String, nullable=False)          # amazon | etsy | ebay | ...
    country = Column(String, default="United Kingdom")
    brand_name = Column(String, nullable=False)
    website = Column(String)
    usp = Column(Text)                                  # unique selling point
    communication_style = Column(String)                # benefit_driven | premium | ...
    budget_tier = Column(String)                        # budget | mid | premium
    target_audience = Column(String)
    category = Column(String)                           # primary category
    keywords = Column(Text)                             # comma-separated
    competitors = Column(Text)                          # freeform / comma-separated
    your_unit_price = Column(Float)                     # your product's price per unit (£), for comparison
    pooling_opt_in = Column(Integer, default=0)         # 1 = opted in to cross-seller learning (B4)
    created_at = Column(DateTime, default=datetime.utcnow)

    listings = relationship("Listing", back_populates="workspace")
    categories = relationship("WorkspaceCategory", back_populates="workspace")


class WorkspaceCategory(Base):
    """Custom categories a user adds beyond the built-in list."""
    __tablename__ = "workspace_categories"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    name = Column(String, nullable=False)

    workspace = relationship("Workspace", back_populates="categories")


class Listing(Base):
    """A generated marketplace listing plus the inputs that produced it."""
    __tablename__ = "listings"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    product_name = Column(String)
    sku = Column(String)
    marketplace = Column(String)
    inputs = Column(JSON)                 # raw form inputs, for regeneration
    title = Column(Text)
    bullets = Column(JSON)                # list[str]
    description = Column(Text)
    keyword_block = Column(Text)
    compliance_note = Column(Text)
    # --- Marketplace publish fields (needed by Amazon SP-API etc.) ---
    product_type = Column(String)         # Amazon product type, e.g. "SHOES"
    barcode = Column(String)              # GTIN / UPC / EAN
    barcode_type = Column(String)         # GTIN | UPC | EAN | exempt
    price_gbp = Column(Float)             # listing price
    quantity = Column(Integer)            # stock quantity
    images = Column(JSON)                 # list[str] image URLs
    prompt_version = Column(String)       # version of the generation prompt used
    listing_version = Column(Integer, default=1)   # bumped on every generate/refine/edit
    evidence_grounded = Column(Integer, default=0) # 1 = generated with listing_v2
    created_at = Column(DateTime, default=datetime.utcnow)

    workspace = relationship("Workspace", back_populates="listings")
    section_edits = relationship("ListingSectionEdit", back_populates="listing")
    outcomes = relationship("ListingOutcome", back_populates="listing")


class ListingSectionEdit(Base):
    """
    Personalization Layer A: before/after text when a user edits a generated
    section. Feeds the learned-style summary.
    """
    __tablename__ = "listing_section_edits"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    section = Column(String)              # title | bullets | description | keywords
    before = Column(Text)
    after = Column(Text)
    instruction = Column(Text)            # the user's refine command, if any
    prompt_version = Column(String)       # refine prompt version, if AI-refined
    created_at = Column(DateTime, default=datetime.utcnow)

    listing = relationship("Listing", back_populates="section_edits")


class ListingVersion(Base):
    """
    Snapshot of listing content at each write (generate, refine, edit, rewrite,
    publish). Enables before/after attribution and change-feature tracking.
    """
    __tablename__ = "listing_versions"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    version = Column(Integer, nullable=False)       # monotonically increasing per listing
    marketplace = Column(String)
    trigger = Column(String)                        # generate | refine | edit | rewrite | publish
    content = Column(JSON)                          # {title, bullets, description, keyword_block}
    prompt_version = Column(String)
    change_features = Column(JSON)                  # list[str] diff vs previous version
    created_at = Column(DateTime, default=datetime.utcnow)


class ListingOutcome(Base):
    """
    Personalization Layer B: user-recorded performance for a listing. Never
    fabricated — entered manually now, or via a marketplace API later. Drives
    the winners-vs-losers / "missing spark" analysis.
    """
    __tablename__ = "listing_outcomes"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    units_sold = Column(Integer, default=0)
    views = Column(Integer, default=0)
    conversion_rate = Column(Float)       # optional; else derived from sold/views
    period_label = Column(String)         # e.g. "Sep 2026"
    # Extended for B2 — cross-marketplace learning
    marketplace = Column(String)
    period_start = Column(Date)
    period_end = Column(Date)
    units = Column(Integer, default=0)    # canonical units (prefer over units_sold for B3)
    revenue = Column(Float)
    sessions = Column(Integer)            # nullable
    source = Column(String, default="manual")  # manual | csv | sample
    recorded_at = Column(DateTime, default=datetime.utcnow)

    listing = relationship("Listing", back_populates="outcomes")


class PublishConnection(Base):
    """
    A seller's connection to a marketplace for publishing (e.g. Amazon SP-API).
    For the MVP this is a DEMO connection — no real OAuth tokens. When real
    SP-API is wired later, refresh_token/seller_id get populated by the OAuth
    flow and `is_demo` flips to False.
    """
    __tablename__ = "publish_connections"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    marketplace = Column(String, nullable=False)   # amazon | ebay | etsy | ...
    seller_id = Column(String)                      # real seller id (later)
    refresh_token = Column(String)                  # real OAuth token (later)
    account_label = Column(String)                  # display name for the connection
    is_demo = Column(Integer, default=1)            # 1 = simulated, 0 = live
    connected_at = Column(DateTime, default=datetime.utcnow)


class PublishRecord(Base):
    """History of publish attempts for a listing to a marketplace."""
    __tablename__ = "publish_records"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    marketplace = Column(String, nullable=False)
    status = Column(String)                         # submitted | accepted | error | needs_fields
    external_id = Column(String)                    # ASIN / SKU / feed id (mock now)
    detail = Column(Text)                           # message / validation notes
    is_demo = Column(Integer, default=1)
    created_at = Column(DateTime, default=datetime.utcnow)


class ProductRecord(Base):
    """
    Structured product attributes per listing — used by the claim-verification
    engine to ground generation in confirmed facts about the product.
    """
    __tablename__ = "product_records"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False, unique=True)
    category = Column(String)
    materials = Column(Text)                     # free text, e.g. "80% merino wool, 20% nylon"
    age_range = Column(String)                   # e.g. "36 months+", "adult"
    markings = Column(JSON)                      # list[str] e.g. ["UKCA", "CE"]
    manufacturer_address_on_pack = Column(Integer, default=0)  # bool as int
    uk_responsible_person = Column(String)
    notes = Column(Text)
    updated_at = Column(DateTime, default=datetime.utcnow)


class EvidenceDocument(Base):
    """
    A certificate, test report, or other document uploaded by the seller to
    back their product claims. Only counts as evidence once confirmed=true.
    """
    __tablename__ = "evidence_documents"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=True)
    file_path = Column(String, nullable=False)   # relative to ./data/evidence/
    file_hash = Column(String, nullable=False)   # SHA-256 hex
    doc_type = Column(String)                    # certificate | test_report | declaration_of_conformity
                                                 # | safety_report | specification | other
    standard = Column(String)                    # e.g. "EN 71", "BS 8888"
    issuer = Column(String)
    issued_on = Column(Date)
    expires_on = Column(Date)                    # None = no expiry
    scope = Column(Text)                         # what products / models are covered
    claim_types_supported = Column(JSON)         # list[str] of supported claim types
    confirmed = Column(Integer, default=0)       # 0 = unconfirmed, 1 = seller confirmed
    extracted_json = Column(JSON)                # fields extracted by evidence_extract_v1
    raw_text = Column(Text)                      # full text extracted from the file (PDF/image)
                                                 # stored so re-extraction works even if the file
                                                 # is gone (e.g. Render ephemeral disk wipe)
    prompt_version = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)


class ListingClaim(Base):
    """
    An atomic claim extracted from a listing section. Matched against evidence
    to produce a status. Status is decided by a pure function, never the LLM.
    blocks_publish = risk AND status != 'supported'.
    """
    __tablename__ = "listing_claims"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    listing_version = Column(Integer, default=1)
    section = Column(String)                     # title | bullets | description
    text = Column(Text, nullable=False)          # the verbatim claim text
    claim_type = Column(String, nullable=False)  # certification | safety | age_suitability |
                                                 # material | environmental | health_or_cosmetic_effect
                                                 # | performance | comparative
    risk = Column(Integer, default=0)            # 1 if this type blocks publish when unsupported
    status = Column(String, default="unsupported")  # supported | needs_confirmation | unsupported
    evidence_id = Column(Integer, ForeignKey("evidence_documents.id"), nullable=True)
    match_reason = Column(Text)                  # one-line reason from claim_match_v1
    rewritten_text = Column(Text)                # safe rewrite offered by claim_rewrite_v1
    pre_rewrite_text = Column(Text)              # original text before an accepted rewrite (for undo)
    pre_rewrite_status = Column(String)          # status before the rewrite (for undo)
    created_at = Column(DateTime, default=datetime.utcnow)


class TrainingDocument(Base):
    """
    R&D infrastructure — an official source document (GOV.UK / OPSS / CMA
    guidance PDF, regulation, standards extract) uploaded to the guidance
    library. AI extracts candidate rules from these documents; it is NOT a
    training process. Separate from EvidenceDocument (which is seller product
    evidence).

    The founder checks each extracted rule against this source before release;
    expert legal review is added later once the business has revenue.

    NOTE: extraction is NOT executed from the running web app. The "Run
    extraction" action records an intent/timestamp; the actual extraction job
    runs offline in the R&D infrastructure (behind separate auth, added later).

    Table name kept as "training_documents" for backward compatibility with
    existing rows; conceptually these are SOURCE / GUIDANCE documents.
    """
    __tablename__ = "training_documents"

    id = Column(Integer, primary_key=True)
    file_path = Column(String, nullable=False)       # relative to ./data/training/
    file_hash = Column(String, nullable=False)
    original_filename = Column(String, nullable=False)
    title = Column(String)                           # human label
    source_type = Column(String)                     # regulation | govuk_guidance | opss_guidance | cma_guidance | standard | other
    issuing_body = Column(String)                     # e.g. OPSS, CMA, GOV.UK, HMRC
    jurisdiction = Column(String, default="United Kingdom")
    category = Column(String)                         # which rule category it informs
    notes = Column(Text)
    # Provenance of the source document itself
    source_url = Column(String)                       # official source URL the PDF came from
    published_date = Column(String)                   # publication / version date of the document
    accessed_date = Column(String)                    # date we downloaded / uploaded it
    # Timeline / lifecycle
    status = Column(String, default="uploaded")       # uploaded | queued_for_extraction | extracted | superseded
    uploaded_at = Column(DateTime, default=datetime.utcnow)
    queued_at = Column(DateTime)
    extracted_at = Column(DateTime)
    extraction_run_id = Column(String)                # id of the (offline) extraction run
    # Team check (founder checks each source against its rules; legal review later)
    review_status = Column(String, default="draft")   # draft | checked | legal_reviewed | retired
    reviewed_by = Column(String)
    reviewed_at = Column(DateTime)
    review_note = Column(Text)


class RuleProposal(Base):
    """
    A candidate compliance rule extracted by AI from an official UK government
    guidance document in the source library. The founder checks each rule
    against its source before release; expert legal review is added later.

    This table is the auditable record of how rules are built — what was
    extracted, from which source document, page and quote, with what
    confidence. The LLM never decides pass/fail; it only proposes text.
    """
    __tablename__ = "rule_proposals"

    id = Column(Integer, primary_key=True)
    category = Column(String, nullable=False)         # e.g. "Toys & Games"
    rule_text = Column(Text, nullable=False)          # the plain-text advisory
    rationale = Column(Text)                          # why the rule was extracted
    # --- Source link / provenance (shown to sellers via the Source chip) ---
    source_document_id = Column(Integer, ForeignKey("training_documents.id"), nullable=True)
    source_title = Column(String)                     # title of the source document
    issuing_body = Column(String)                     # e.g. OPSS, CMA, GOV.UK, HMRC
    source_url = Column(String)                       # official source URL
    source_page = Column(String)                      # page number(s), e.g. "12" or "12-14"
    source_quote = Column(Text)                       # short quote from source (<= 25 words)
    source_published_date = Column(String)            # publication / version date of the source
    source_accessed_date = Column(String)             # date we accessed / uploaded the source
    legal_basis = Column(String)                      # regulation/act referenced
    confidence = Column(Float)                        # model confidence 0..1
    model_version = Column(String)                    # which model/prompt produced it
    status = Column(String, default="draft")          # draft | proposed | published | archived
    # --- Review (team check now; legal review later) ---
    review_status = Column(String, default="draft")   # draft | checked | legal_reviewed | retired
    checked_by = Column(String)                       # name of the person who checked it
    checked_at = Column(DateTime)                     # when it was checked against the source
    check_note = Column(Text)                         # optional note from the check
    # Back-compat review fields (kept so existing rows/readers don't break)
    reviewed_by = Column(String)
    reviewed_at = Column(DateTime)
    review_note = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


class RuleChange(Base):
    """
    Append-only change history for a compliance rule proposal: who changed it,
    when, and what changed. Gives the R&D area a full audit trail.
    """
    __tablename__ = "rule_changes"

    id = Column(Integer, primary_key=True)
    rule_id = Column(Integer, ForeignKey("rule_proposals.id"), nullable=False)
    changed_by = Column(String)                       # who made the change
    change_type = Column(String)                      # e.g. status_change | edit | created
    field = Column(String)                            # field changed (if applicable)
    old_value = Column(Text)
    new_value = Column(Text)
    note = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


class GeoVisibilityRun(Base):
    """
    One GEO / AI-visibility measurement run for a listing.

    From the listing we generate several varied buyer queries, ask the AI what
    products/brands it recommends for each, and record whether the seller's
    brand/product appears. Stored as a time series so refreshes show change
    (stock-ticker style). This measures visibility across AI MODEL responses —
    not live search-engine rankings (labelled as such in the UI).
    """
    __tablename__ = "geo_visibility_runs"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=True)
    queries = Column(JSON)                 # list[str] buyer queries used
    results = Column(JSON)                 # per-query: [{query, recommendations[], seller_found, seller_rank}]
    top_products = Column(JSON)            # aggregated ranked recommendations across queries
    share_of_recommendation = Column(Float)  # % of queries where seller appeared
    seller_appearances = Column(Integer)   # count of queries where seller appeared
    query_count = Column(Integer)
    provider = Column(String)              # which AI model produced the run
    prompt_version = Column(String)
    source = Column(String, default="ai_model")  # ai_model | search_api (later)
    created_at = Column(DateTime, default=datetime.utcnow)


class Competitor(Base):
    """
    A discovered or user-added competitor, curated per workspace. Discovery is
    AI-suggested (free, no live search); the user keeps relevant ones and
    removes irrelevant ones. Removals are a feedback signal for future
    discovery. Estimated metrics are AI-modelled and labelled as such in the UI.
    """
    __tablename__ = "competitors"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    name = Column(String, nullable=False)
    product = Column(String)              # the competing product/type
    marketplace = Column(String)
    url = Column(String)                  # if user pasted one
    why_competes = Column(Text)           # AI reasoning / user note
    source = Column(String)               # ai_discovered | user_added
    status = Column(String, default="kept")  # kept | removed
    est_metrics = Column(JSON)            # cached AI-estimated profile (labelled)
    created_at = Column(DateTime, default=datetime.utcnow)


class CompetitorAnalysis(Base):
    """Stored result of a competitor analysis run."""
    __tablename__ = "competitor_analyses"

    id = Column(Integer, primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=False)
    your_text = Column(Text)
    competitor_texts = Column(JSON)       # list[str]
    competitor_source = Column(String)    # pasted | ai_suggested | search_api
    seo_score = Column(Integer)
    geo_score = Column(Integer)
    gaps = Column(JSON)                   # list[str]
    steps = Column(JSON)                  # list[str]
    projected_score = Column(Integer)
    market_table = Column(JSON)           # list[dict] illustrative keyword rows
    created_at = Column(DateTime, default=datetime.utcnow)


# --- Engine + session setup ---

def _normalise_db_url(url: str) -> str:
    """
    Normalise Postgres URLs so they work regardless of how the host formats them:
      * Some hosts (Supabase/Render/Heroku) hand out a bare 'postgres://' scheme,
        but SQLAlchemy expects 'postgresql://'.
      * SQLAlchemy 2.1+ defaults the plain 'postgresql://' scheme to the psycopg
        (v3) driver. We ship psycopg2-binary, so pin the driver explicitly with
        'postgresql+psycopg2://' to avoid a 'No module named psycopg' error.
    """
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


_DB_URL = _normalise_db_url(settings.DATABASE_URL)

# For SQLite we need check_same_thread=False (background tasks use threads).
# For Postgres, pool_pre_ping avoids stale-connection errors on free tiers.
if _DB_URL.startswith("sqlite"):
    engine = create_engine(
        _DB_URL, echo=False, connect_args={"check_same_thread": False}
    )
else:
    engine = create_engine(_DB_URL, echo=False, pool_pre_ping=True)

SessionLocal = sessionmaker(bind=engine)


def init_db():
    Base.metadata.create_all(engine)
    _run_lightweight_migrations()


def _run_lightweight_migrations():
    """
    Minimal additive migrations for SQLite (create_all won't add new columns to
    existing tables). Safe to run on every startup — each check is idempotent.
    """
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    try:
        cols = {c["name"] for c in inspector.get_columns("listing_section_edits")}
    except Exception:
        return  # table doesn't exist yet; create_all handled it
    if "instruction" not in cols:
        with engine.begin() as conn:
            conn.execute(
                text("ALTER TABLE listing_section_edits ADD COLUMN instruction TEXT")
            )
    if cols and "prompt_version" not in cols:
        with engine.begin() as conn:
            conn.execute(
                text("ALTER TABLE listing_section_edits ADD COLUMN prompt_version VARCHAR")
            )

    try:
        ws_cols = {c["name"] for c in inspector.get_columns("workspaces")}
    except Exception:
        ws_cols = set()
    if ws_cols and "your_unit_price" not in ws_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE workspaces ADD COLUMN your_unit_price REAL"))

    # Auth: workspace ownership.
    if ws_cols and "user_id" not in ws_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE workspaces ADD COLUMN user_id INTEGER"))

    # New publish fields on listings.
    try:
        listing_cols = {c["name"] for c in inspector.get_columns("listings")}
    except Exception:
        listing_cols = set()
    _add = {
        "product_type": "VARCHAR",
        "barcode": "VARCHAR",
        "barcode_type": "VARCHAR",
        "price_gbp": "REAL",
        "quantity": "INTEGER",
        "images": "JSON",
        "prompt_version": "VARCHAR",
    }
    for col, typ in _add.items():
        if listing_cols and col not in listing_cols:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE listings ADD COLUMN {col} {typ}"))

    # Evidence-linked verification columns on listings (Part A).
    _evidence_listing_cols = {
        "listing_version": "INTEGER DEFAULT 1",
        "evidence_grounded": "INTEGER DEFAULT 0",
    }
    for col, typedef in _evidence_listing_cols.items():
        if listing_cols and col not in listing_cols:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE listings ADD COLUMN {col} {typedef}"))

    # Part B: workspace pooling opt-in.
    if ws_cols and "pooling_opt_in" not in ws_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE workspaces ADD COLUMN pooling_opt_in INTEGER DEFAULT 0"))

    # Part B: extended outcome columns.
    try:
        outcome_cols = {c["name"] for c in inspector.get_columns("listing_outcomes")}
    except Exception:
        outcome_cols = set()
    _outcome_add = {
        "marketplace": "VARCHAR",
        "period_start": "DATE",
        "period_end": "DATE",
        "units": "INTEGER DEFAULT 0",
        "revenue": "REAL",
        "sessions": "INTEGER",
        "source": "VARCHAR DEFAULT 'manual'",
    }
    for col, typ in _outcome_add.items():
        if outcome_cols and col not in outcome_cols:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE listing_outcomes ADD COLUMN {col} {typ}"))

    # Claim rewrite undo columns.
    try:
        claim_cols = {c["name"] for c in inspector.get_columns("listing_claims")}
    except Exception:
        claim_cols = set()
    for col in ("pre_rewrite_text", "pre_rewrite_status"):
        if claim_cols and col not in claim_cols:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE listing_claims ADD COLUMN {col} TEXT"))

    # raw_text on evidence_documents: stores the full extracted file text so
    # re-extraction works even after the physical file is gone.
    try:
        ev_cols = {c["name"] for c in inspector.get_columns("evidence_documents")}
    except Exception:
        ev_cols = set()
    if ev_cols and "raw_text" not in ev_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE evidence_documents ADD COLUMN raw_text TEXT"))

    # Plan column on users (demo-mode billing; everything unlocked regardless).
    try:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
    except Exception:
        user_cols = set()
    if user_cols and "plan" not in user_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN plan VARCHAR DEFAULT 'growth'"))

    # Compliance review-model update: source-link provenance + check metadata on
    # rule_proposals, and source provenance on training_documents.
    try:
        rp_cols = {c["name"] for c in inspector.get_columns("rule_proposals")}
    except Exception:
        rp_cols = set()
    _rp_add = {
        "source_title": "VARCHAR",
        "issuing_body": "VARCHAR",
        "source_page": "VARCHAR",
        "source_quote": "TEXT",
        "source_published_date": "VARCHAR",
        "source_accessed_date": "VARCHAR",
        "checked_by": "VARCHAR",
        "checked_at": "TIMESTAMP",
        "check_note": "TEXT",
    }
    for col, typ in _rp_add.items():
        if rp_cols and col not in rp_cols:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE rule_proposals ADD COLUMN {col} {typ}"))

    try:
        td_cols = {c["name"] for c in inspector.get_columns("training_documents")}
    except Exception:
        td_cols = set()
    _td_add = {
        "issuing_body": "VARCHAR",
        "source_url": "VARCHAR",
        "published_date": "VARCHAR",
        "accessed_date": "VARCHAR",
        "extracted_at": "TIMESTAMP",
        "extraction_run_id": "VARCHAR",
    }
    for col, typ in _td_add.items():
        if td_cols and col not in td_cols:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE training_documents ADD COLUMN {col} {typ}"))

    # Migrate legacy solicitor review_status values to the new review model:
    #   approved -> checked, pending_solicitor_review -> draft, rejected -> retired.
    # Idempotent: only rows still holding a legacy value are touched.
    _status_map = {
        "approved": "checked",
        "pending_solicitor_review": "draft",
        "rejected": "retired",
    }
    for table, present in (("rule_proposals", rp_cols), ("training_documents", td_cols)):
        if not present or "review_status" not in present:
            continue
        for old, new in _status_map.items():
            with engine.begin() as conn:
                conn.execute(
                    text(
                        f"UPDATE {table} SET review_status = :new "
                        f"WHERE review_status = :old"
                    ),
                    {"new": new, "old": old},
                )
    # For rule_proposals, backfill checked_by/checked_at from the legacy
    # reviewed_* fields where a row is now 'checked' but has no check metadata.
    if rp_cols and "checked_by" in rp_cols:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE rule_proposals SET checked_by = reviewed_by, "
                    "checked_at = reviewed_at WHERE review_status = 'checked' "
                    "AND checked_by IS NULL"
                )
            )


def get_session():
    return SessionLocal()
