"""
Authentication: password hashing, JWT issue/verify, and FastAPI dependencies.

Deliberately small and dependency-light (bcrypt + PyJWT). The engine stays
provider-agnostic; this module only concerns identity and ownership.

Decision model:
  * Every workspace-scoped endpoint resolves the current user from a Bearer
    token (get_current_user) and then verifies the user owns the workspace it
    is about to touch (require_workspace / assert_owns_workspace).
  * Legacy workspaces created before auth have user_id = NULL. They are claimed
    by the first authenticated user who accesses them (claim-on-touch), so the
    existing demo data keeps working after auth is switched on.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import settings
from app.db import User, Workspace, get_session

_bearer = HTTPBearer(auto_error=False)


# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------

def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


# ---------------------------------------------------------------------------
# JWT
# ---------------------------------------------------------------------------

def create_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def _decode_token(token: str) -> int:
    try:
        payload = jwt.decode(
            token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM]
        )
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )


# ---------------------------------------------------------------------------
# Dependencies
# ---------------------------------------------------------------------------

def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """Resolve the authenticated user from the Bearer token, or 401."""
    if creds is None or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user_id = _decode_token(creds.credentials)
    session = get_session()
    try:
        user = session.get(User, user_id)
        if user is None:
            raise HTTPException(status_code=401, detail="User no longer exists")
        return {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "is_admin": bool(user.is_admin),
        }
    finally:
        session.close()


def require_admin(current=Depends(get_current_user)) -> dict:
    """Gate R&D infrastructure endpoints behind an admin flag."""
    if not current.get("is_admin"):
        raise HTTPException(status_code=403, detail="Admin access required")
    return current


def assert_owns_workspace(workspace_id: int, user_id: int) -> None:
    """
    Verify the user owns the workspace. Claims legacy (user_id NULL) workspaces
    on first access so pre-auth demo data stays usable. Raises 403/404 otherwise.
    """
    session = get_session()
    try:
        ws = session.get(Workspace, workspace_id)
        if ws is None:
            raise HTTPException(status_code=404, detail="Workspace not found")
        if ws.user_id is None:
            ws.user_id = user_id  # claim-on-touch
            session.commit()
            return
        if ws.user_id != user_id:
            raise HTTPException(status_code=403, detail="You do not own this workspace")
    finally:
        session.close()


def require_workspace(workspace_id: int, current=Depends(get_current_user)) -> dict:
    """Dependency form: use on any /workspaces/{workspace_id}/... route."""
    assert_owns_workspace(workspace_id, current["id"])
    return current
