"""
Tests for demo billing: payment provider seam, plan on signup, and the seeded
admin account (password from the environment, never hardcoded).

Each DB test runs against its own temporary SQLite database.
"""
import importlib

import pytest


@pytest.fixture()
def env(tmp_path, monkeypatch):
    """Fresh config + db + auth bound to an isolated temp SQLite DB."""
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'billing_test.db'}")
    monkeypatch.setenv("ADMIN_EMAIL", "admin@kleverklimb.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "test-only-password-123")

    import app.config as config
    importlib.reload(config)
    import app.db as db
    importlib.reload(db)
    import app.auth as auth
    importlib.reload(auth)

    db.init_db()
    yield config, db, auth

    monkeypatch.undo()
    importlib.reload(config)
    importlib.reload(db)
    importlib.reload(auth)


# --- Payment provider seam (no DB) ----------------------------------------

def test_demo_provider_takes_no_payment():
    from app import payments

    provider = payments.get_payment_provider()
    assert provider.name == "demo"
    result = provider.create_checkout_session(1, "growth", "monthly")
    assert result.url is None
    assert result.status == "unavailable"
    assert "coming soon" in result.message.lower()


def test_demo_provider_cannot_cancel():
    from app import payments

    assert payments.get_payment_provider().cancel_subscription(1) is False


def test_billing_config_reports_demo_and_trial():
    from app import payments

    cfg = payments.billing_config()
    assert cfg["trial_days"] == 14
    assert cfg["provider"] == "demo"
    assert cfg["all_features_unlocked"] == cfg["demo_mode"]


def test_valid_plans_match_pricing():
    from app import payments

    assert payments.VALID_PLANS == ("starter", "growth", "pro", "agency")


# --- Admin seeding ---------------------------------------------------------

def test_admin_is_created_from_env_password(env):
    _config, db, auth = env
    assert auth.seed_admin() == "created"

    session = db.get_session()
    try:
        admin = session.query(db.User).filter_by(email="admin@kleverklimb.com").one()
        assert admin.is_admin == 1
        assert admin.plan == "agency"
        # The password is stored hashed and verifies against the env value.
        assert admin.password_hash != "test-only-password-123"
        assert auth.verify_password("test-only-password-123", admin.password_hash)
    finally:
        session.close()


def test_admin_seeding_is_idempotent(env):
    _config, _db, auth = env
    assert auth.seed_admin() == "created"
    assert auth.seed_admin() == "unchanged"


def test_admin_is_repaired_if_demoted(env):
    _config, db, auth = env
    auth.seed_admin()
    session = db.get_session()
    try:
        admin = session.query(db.User).filter_by(email="admin@kleverklimb.com").one()
        admin.is_admin = 0
        admin.plan = "starter"
        session.commit()
    finally:
        session.close()

    assert auth.seed_admin() == "updated"
    session = db.get_session()
    try:
        admin = session.query(db.User).filter_by(email="admin@kleverklimb.com").one()
        assert admin.is_admin == 1
        assert admin.plan == "agency"
    finally:
        session.close()


def test_admin_password_follows_env(env, monkeypatch):
    config, db, auth = env
    auth.seed_admin()

    monkeypatch.setenv("ADMIN_PASSWORD", "rotated-password-456")
    importlib.reload(config)
    importlib.reload(auth)
    assert auth.seed_admin() == "updated"

    session = db.get_session()
    try:
        admin = session.query(db.User).filter_by(email="admin@kleverklimb.com").one()
        assert auth.verify_password("rotated-password-456", admin.password_hash)
        assert not auth.verify_password("test-only-password-123", admin.password_hash)
    finally:
        session.close()


def test_no_admin_seeded_without_env_password(env, monkeypatch):
    config, db, auth = env
    monkeypatch.setenv("ADMIN_PASSWORD", "")
    importlib.reload(config)
    importlib.reload(auth)

    assert auth.seed_admin() == "skipped"
    session = db.get_session()
    try:
        assert session.query(db.User).filter_by(email="admin@kleverklimb.com").count() == 0
    finally:
        session.close()


def test_admin_password_default_is_empty():
    """The admin password must come from the environment; the code default is empty."""
    import ast
    import pathlib

    root = pathlib.Path(__file__).resolve().parent.parent
    tree = ast.parse((root / "app/config.py").read_text())
    for node in ast.walk(tree):
        # Look for: ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", <default>)
        if (
            isinstance(node, ast.Assign)
            and any(getattr(t, "id", "") == "ADMIN_PASSWORD" for t in node.targets)
            and isinstance(node.value, ast.Call)
        ):
            default = node.value.args[1]
            assert isinstance(default, ast.Constant) and default.value == ""
            return
    pytest.fail("ADMIN_PASSWORD setting not found in app/config.py")


# --- Plan on the user model ------------------------------------------------

def test_user_plan_defaults_to_growth(env):
    _config, db, _auth = env
    session = db.get_session()
    try:
        u = db.User(email="seller@example.com", password_hash="x")
        session.add(u)
        session.commit()
        assert u.plan == "growth"
    finally:
        session.close()


# --- Register / select-plan endpoints --------------------------------------

@pytest.fixture()
def api(env):
    """api.main reloaded so it binds to the temp DB from the `env` fixture."""
    config, db, auth = env
    import app.rd_service as rd_service
    importlib.reload(rd_service)
    import api.main as main
    importlib.reload(main)
    yield main, db, auth
    importlib.reload(main)


def _register(main, email, plan=None):
    from api.schemas import RegisterRequest

    return main.register(RegisterRequest(email=email, password="a-long-password", plan=plan))


def test_register_stores_chosen_plan(api):
    main, _db, _auth = api
    out = _register(main, "a@example.com", plan="pro")
    assert out["user"]["plan"] == "pro"


def test_register_defaults_to_growth_without_plan(api):
    main, _db, _auth = api
    out = _register(main, "b@example.com", plan=None)
    assert out["user"]["plan"] == "growth"


def test_register_ignores_unknown_plan(api):
    main, _db, _auth = api
    out = _register(main, "c@example.com", plan="enterprise-platinum")
    assert out["user"]["plan"] == "growth"


def test_select_plan_updates_normal_user(api):
    main, _db, _auth = api
    out = _register(main, "d@example.com", plan="starter")
    current = {"id": out["user"]["id"]}
    updated = main.billing_select_plan({"plan": "agency"}, current=current)
    assert updated["plan"] == "agency"


def test_select_plan_rejects_unknown_plan(api):
    from fastapi import HTTPException

    main, _db, _auth = api
    out = _register(main, "e@example.com", plan="starter")
    with pytest.raises(HTTPException) as exc:
        main.billing_select_plan({"plan": "nonsense"}, current={"id": out["user"]["id"]})
    assert exc.value.status_code == 400


def test_admin_plan_is_not_downgraded_by_select_plan(api):
    main, db, auth = api
    auth.seed_admin()
    session = db.get_session()
    try:
        admin_id = session.query(db.User).filter_by(email="admin@kleverklimb.com").one().id
    finally:
        session.close()

    updated = main.billing_select_plan({"plan": "starter"}, current={"id": admin_id})
    assert updated["plan"] == "agency"
    assert updated["is_admin"] is True


def test_checkout_endpoint_is_unavailable_in_demo(api):
    main, _db, _auth = api
    out = _register(main, "f@example.com", plan="growth")
    result = main.billing_checkout(
        {"plan": "growth", "interval": "annual"}, current={"id": out["user"]["id"]}
    )
    assert result["status"] == "unavailable"
    assert result["url"] is None
    assert result["interval"] == "annual"


def test_checkout_rejects_unknown_plan(api):
    from fastapi import HTTPException

    main, _db, _auth = api
    out = _register(main, "g@example.com")
    with pytest.raises(HTTPException) as exc:
        main.billing_checkout({"plan": "bogus"}, current={"id": out["user"]["id"]})
    assert exc.value.status_code == 400


# --- Migration SQL must work on Postgres as well as SQLite -----------------

def test_migrations_use_portable_column_types():
    """
    Production runs on Postgres. SQLite accepts DATETIME, Postgres does not
    (it needs TIMESTAMP), which crashed startup once. Keep ALTER TABLE column
    types portable.
    """
    import pathlib
    import re

    src = (pathlib.Path(__file__).resolve().parent.parent / "app/db.py").read_text()
    migrations = src[src.index("def _run_lightweight_migrations"):]
    types = set(re.findall(r'"(?:[A-Za-z_]+)":\s*"([A-Z]+)(?:\s[^"]*)?"', migrations))
    types |= set(re.findall(r"ADD COLUMN \w+ ([A-Z]+)", migrations))
    assert "DATETIME" not in types, "use TIMESTAMP (Postgres has no DATETIME type)"
