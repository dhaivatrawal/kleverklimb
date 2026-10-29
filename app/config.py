"""
Central place for settings. Reads from environment variables (via .env),
so no keys are ever hardcoded in the codebase.
"""
import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    PERPLEXITY_API_KEY = os.getenv("PERPLEXITY_API_KEY", "")
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")

    # Which Gemini model to call. Override in .env if your key gets access
    # to a different one (check: GET /v1beta/models?key=YOUR_KEY).
    GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.6-flash")

    # Which Claude model to call. Override in .env if needed.
    ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-4-5-20250929")

    # Provider used when a caller doesn't pass one explicitly. Falls back to
    # whatever key is actually configured (see ai_clients.default_provider).
    DEFAULT_PROVIDER = os.getenv("DEFAULT_PROVIDER", "anthropic")

    DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///kleverklimb.db")

    # --- Auth ---
    # Secret used to sign JWTs. MUST be overridden in production via env.
    # A random default is generated per-process if unset, which means tokens
    # won't survive a restart in dev — fine locally, set it in prod.
    JWT_SECRET = os.getenv("JWT_SECRET") or os.urandom(32).hex()
    JWT_ALGORITHM = "HS256"
    JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "240"))  # 4 hours; override in env
    # Comma-separated list of allowed CORS origins for the frontend. In prod set
    # this to your deployed frontend URL(s).
    CORS_ORIGINS = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )

    # Phase 1 §5: when DEMO_MODE is OFF (default), fabricated/sample competitor
    # data (estimated sales trends, surge reasons, sentiment, revenue) is hidden
    # and replaced by an honest empty state. When ON, sample values are shown
    # but must carry a visible "Sample data" watermark in the UI.
    DEMO_MODE = os.getenv("DEMO_MODE", "false").lower() in ("1", "true", "yes", "on")

    # --- Billing / plans ---
    # Payments are not live yet. While BILLING_DEMO_MODE is on (default), every
    # plan unlocks every feature and no paywall is applied. Separate from
    # DEMO_MODE above, which only governs sample competitor data.
    BILLING_DEMO_MODE = os.getenv("BILLING_DEMO_MODE", "true").lower() in ("1", "true", "yes", "on")

    # --- Seeded admin account ---
    # The admin gets full access to every plan and feature. The password MUST
    # come from the environment (never hardcoded). If ADMIN_PASSWORD is unset,
    # no admin is seeded (and a warning is logged).
    ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@kleverklimb.com")
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")


settings = Settings()
