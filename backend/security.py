"""Passwords, login tokens and role checks.

Every protected endpoint gets its identity from `require_doctor`, `require_patient`
or `require_admin`. The identity comes from a signed token plus a database lookup,
never from an id the browser sends.
"""

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from config import config
from database.connection import get_db
from database.models import Account, AdminUser, Doctor, Patient

_ALGORITHM = "HS256"
_SCRYPT = {"n": 2**14, "r": 8, "p": 1}
_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, expected = stored.split("$")
        digest = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), **_SCRYPT)
        return hmac.compare_digest(digest, base64.b64decode(expected))
    except ValueError:
        return False


_DUMMY_HASH = hash_password(secrets.token_hex(8))


def authenticate(db: Session, username: str, password: str) -> Account | None:
    account = db.query(Account).filter(Account.username == username.strip().lower()).first()
    # Always do the slow hash, so response time does not reveal which usernames exist.
    matches = verify_password(password, account.password_hash if account else _DUMMY_HASH)
    return account if account and matches and account.is_active else None


def _password_version(account: Account) -> str:
    """Changes whenever the password hash does, which ends every older session.

    Resetting the demo can also give an old account's id to somebody new, and this
    stops a token from before the reset from opening the new person's account.
    """
    return hashlib.sha256(account.password_hash.encode()).hexdigest()[:16]


def create_token(account: Account, demo: bool = False) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": str(account.id),
            "iat": now,
            "exp": now + timedelta(hours=config.token_hours),
            "ver": _password_version(account),
            "demo": demo,
        },
        config.secret_key,
        algorithm=_ALGORITHM,
    )


def account_from_token(db: Session, token: str) -> Account:
    try:
        payload = jwt.decode(
            token, config.secret_key, algorithms=[_ALGORITHM], options={"require": ["exp", "sub", "ver"]}
        )
        account = db.get(Account, int(payload["sub"]))
    except (jwt.PyJWTError, ValueError):
        account = None
    demo = account is not None and payload.get("demo") is True
    if (
        account is None
        or not account.is_active
        or payload["ver"] != _password_version(account)
        or (demo and not config.demo_mode)
    ):
        raise HTTPException(401, "Please sign in again", headers={"WWW-Authenticate": "Bearer"})
    account.is_demo = demo
    return account


def current_account(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> Account:
    if credentials is None:
        raise HTTPException(401, "Please sign in", headers={"WWW-Authenticate": "Bearer"})
    return account_from_token(db, credentials.credentials)


def require_doctor(account: Account = Depends(current_account)) -> Doctor:
    if account.role != "doctor":
        raise HTTPException(403, "Doctor access required")
    return account.doctor


def require_patient(account: Account = Depends(current_account)) -> Patient:
    if account.role != "patient":
        raise HTTPException(403, "Patient access required")
    return account.patient


def require_admin(*departments: str):
    """Allow any admin, or only admins from the given departments."""

    def check(account: Account = Depends(current_account)) -> AdminUser:
        if account.role != "admin":
            raise HTTPException(403, "Admin access required")
        if departments and account.admin.department not in departments:
            raise HTTPException(403, f"{' or '.join(departments)} access required")
        return account.admin

    return check


def not_in_demo(account: Account = Depends(current_account)) -> None:
    """Refuse one-click demo visitors, who are strangers sharing one account."""
    if account.is_demo:
        raise HTTPException(403, "This is turned off in the demo")
