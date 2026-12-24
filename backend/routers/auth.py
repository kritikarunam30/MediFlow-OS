"""Sign-in, sign-up and the current session."""

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

import rate_limit
from database.connection import get_db
from database.models import Account
from schemas import LoginRequest, NewPatient
from security import authenticate, current_account
from services import account_service

router = APIRouter()


@router.post("/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    rate_limit.login_by_ip.hit(rate_limit.client_ip(request))
    username = payload.username.strip().lower()
    rate_limit.login_by_user.hit(username)
    account = authenticate(db, payload.username, payload.password)
    if account is None:
        raise HTTPException(401, "Incorrect username or password")
    # Several people can share an account, so only wrong passwords count against it.
    rate_limit.login_by_user.undo(username)
    return account_service.session_for(account)


@router.post("/signup", status_code=201)
def signup(payload: NewPatient, request: Request, db: Session = Depends(get_db)):
    """Public sign-up creates patients only, and nobody is signed in before Administration approves."""
    rate_limit.signup_by_ip.hit(rate_limit.client_ip(request))
    account_service.create_patient(db, payload, approved=False)
    return {"status": "waiting", "message": "An administrator checks every new profile before it can be used"}


@router.get("/me")
def me(account: Account = Depends(current_account)):
    return account_service.describe(account)
