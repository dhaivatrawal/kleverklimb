"""
Tests for the compliance rule review model (draft / checked / legal_reviewed /
retired), source-link requirements, seller visibility, status migration and the
seller-facing disclaimer.

Each test runs against its own temporary SQLite database so it never touches the
developer's working DB. We point DATABASE_URL at a temp file and reload the db +
service modules so their module-level engine binds to it.
"""
import importlib
import os
import tempfile

import pytest
import sqlalchemy as sa


@pytest.fixture()
def rd(tmp_path, monkeypatch):
    """Fresh app.db + app.rd_service bound to an isolated temp SQLite DB."""
    db_file = tmp_path / "compliance_test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")

    # Rebuild config + db + service against the temp DB.
    import app.config as config
    importlib.reload(config)
    import app.db as db
    importlib.reload(db)
    import app.rd_service as rd_service
    importlib.reload(rd_service)

    db.init_db()
    yield rd_service, db

    # Restore the default modules for any later tests.
    monkeypatch.undo()
    importlib.reload(config)
    importlib.reload(db)
    importlib.reload(rd_service)


def _make_rule(db, **overrides):
    session = db.get_session()
    try:
        fields = dict(
            category="Toys & Games",
            rule_text="Toys must carry the correct conformity marking.",
            review_status="draft",
        )
        fields.update(overrides)
        p = db.RuleProposal(**fields)
        session.add(p)
        session.commit()
        return p.id
    finally:
        session.close()


# --- Seeding / default status ---------------------------------------------

def test_seed_creates_checked_rules_with_source(rd):
    rd_service, _db = rd
    n = rd_service.seed_demo_rule_proposals()
    assert n > 0
    groups = rd_service.list_rule_proposals_grouped()
    rule = groups[0]["rules"][0]
    assert rule["review_status"] == "checked"
    assert rule["seller_visible"] is True
    assert rule["source_page"]          # has a page
    assert rule["issuing_body"]         # has an issuing body
    assert rule["source"]["source_quote"] is not None


# --- Seller visibility -----------------------------------------------------

def test_sellers_only_see_checked_or_legal_reviewed(rd):
    rd_service, db = rd
    _make_rule(db, review_status="draft", source_url="https://gov.uk/x", source_page="1")
    _make_rule(db, review_status="retired", source_url="https://gov.uk/x", source_page="1")
    checked = _make_rule(db, review_status="checked", source_url="https://gov.uk/x", source_page="1")
    legal = _make_rule(db, review_status="legal_reviewed", source_url="https://gov.uk/x", source_page="2")

    visible = rd_service.seller_visible_rules_for_category("Toys & Games")
    ids = {r["id"] for r in visible}
    assert ids == {checked, legal}
    for r in visible:
        assert r["review_status"] in ("checked", "legal_reviewed")


def test_approved_rules_alias_matches_seller_visible(rd):
    rd_service, db = rd
    _make_rule(db, review_status="checked", source_url="https://gov.uk/x", source_page="1")
    assert (
        rd_service.approved_rules_for_category("Toys & Games")
        == rd_service.seller_visible_rules_for_category("Toys & Games")
    )


# --- Source + page required before 'checked' -------------------------------

def test_cannot_check_rule_without_source_and_page(rd):
    rd_service, db = rd
    # No source, no page.
    rid = _make_rule(db, review_status="draft", source_url=None, source_page=None)
    with pytest.raises(ValueError) as exc:
        rd_service.review_rule_proposal(rid, "checked", "Tester", None)
    msg = str(exc.value).lower()
    assert "source" in msg and "page" in msg


def test_cannot_check_rule_with_source_but_no_page(rd):
    rd_service, db = rd
    rid = _make_rule(db, review_status="draft", source_url="https://gov.uk/x", source_page=None)
    with pytest.raises(ValueError):
        rd_service.review_rule_proposal(rid, "checked", "Tester", None)


def test_can_check_rule_with_source_and_page(rd):
    rd_service, db = rd
    rid = _make_rule(db, review_status="draft", source_url="https://gov.uk/x", source_page="12")
    out = rd_service.review_rule_proposal(rid, "checked", "Founder", "Matches p.12")
    assert out["review_status"] == "checked"
    assert out["checked_by"] == "Founder"
    assert out["checked_at"] is not None
    assert out["seller_visible"] is True


def test_legal_reviewed_also_requires_source_and_page(rd):
    rd_service, db = rd
    rid = _make_rule(db, review_status="draft", source_url=None, source_page=None)
    with pytest.raises(ValueError):
        rd_service.review_rule_proposal(rid, "legal_reviewed", "Lawyer", None)


# --- Change history --------------------------------------------------------

def test_status_change_is_recorded_in_history(rd):
    rd_service, db = rd
    rid = _make_rule(db, review_status="draft", source_url="https://gov.uk/x", source_page="3")
    rd_service.review_rule_proposal(rid, "checked", "Founder", None)
    rd_service.review_rule_proposal(rid, "retired", "Founder", "superseded")
    history = rd_service.rule_change_history(rid)
    assert len(history) >= 2
    latest = history[0]
    assert latest["change_type"] == "status_change"
    assert latest["new_value"] == "retired"


# --- Status migration ------------------------------------------------------

def test_legacy_status_migration(rd):
    rd_service, db = rd
    # Insert rows carrying the OLD solicitor statuses directly.
    session = db.get_session()
    try:
        for st in ("approved", "pending_solicitor_review", "rejected"):
            session.execute(
                sa.text(
                    "INSERT INTO rule_proposals (category, rule_text, review_status) "
                    "VALUES (:c, :t, :s)"
                ),
                {"c": "X", "t": "rule " + st, "s": st},
            )
        session.commit()
    finally:
        session.close()

    # Re-run the lightweight migrations (idempotent) to remap statuses.
    db.init_db()

    session = db.get_session()
    try:
        rows = session.query(db.RuleProposal).all()
        statuses = sorted(r.review_status for r in rows)
    finally:
        session.close()
    assert statuses == ["checked", "draft", "retired"]
