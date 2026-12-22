"""One-click demo sign-in and reset. Answers 404 unless DEMO_MODE is on."""

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

import rate_limit
from config import config
from database.connection import get_db
from schemas import DemoLogin
from security import current_account, require_admin
from services import demo_service

router = APIRouter()


def demo_only() -> None:
    if not config.demo_mode:
        raise HTTPException(404, "Demo mode is off")


@router.get("")
def demo_status():
    return {"enabled": config.demo_mode, "accounts": demo_service.ACCOUNTS if config.demo_mode else []}


@router.post("/login", dependencies=[Depends(demo_only)])
def demo_login(payload: DemoLogin, request: Request, db: Session = Depends(get_db)):
    rate_limit.demo_by_ip.hit(rate_limit.client_ip(request))
    return demo_service.sign_in(db, payload.username)


@router.post("/reset", dependencies=[Depends(require_admin("Administration")), Depends(demo_only)])
def demo_reset(account=Depends(current_account), db: Session = Depends(get_db)):
    """Rebuild the fictional data. Ends every session, so the caller gets a new one."""
    rate_limit.demo_reset.hit("all")
    return demo_service.reset(db, account.username, account.is_demo)
