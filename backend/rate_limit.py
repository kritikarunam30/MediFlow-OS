"""Small in-memory rate limiter.

Counts live in this process, so limits reset on restart and are not shared between
several server instances. That is enough for a single-instance demo; a larger
deployment would keep the counters in Redis.
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from config import config
from database.connection import get_db
from database.models import Account
from security import current_account, require_doctor
from services import ai_usage


class RateLimiter:
    def __init__(self, limit: int, seconds: int, message: str):
        self.limit, self.seconds, self.message = limit, seconds, message
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._hits) > 10_000:  # do not let random keys grow memory forever
                self._hits = defaultdict(
                    deque, {k: v for k, v in self._hits.items() if v and v[-1] > now - self.seconds}
                )
            hits = self._hits[key]
            while hits and hits[0] <= now - self.seconds:
                hits.popleft()
            if len(hits) >= self.limit:
                raise HTTPException(429, self.message, headers={"Retry-After": str(self.seconds)})
            hits.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


login_by_ip = RateLimiter(20, 60, "Too many sign-in attempts. Try again in a minute.")
login_by_user = RateLimiter(10, 300, "Too many sign-in attempts. Try again in a few minutes.")
signup_by_ip = RateLimiter(5, 600, "Too many sign-ups from this address. Try again later.")
demo_by_ip = RateLimiter(20, 60, "Too many demo sign-ins. Try again in a minute.")
demo_reset = RateLimiter(5, 600, "The demo was reset several times recently. Try again in a few minutes.")
ai_by_user = RateLimiter(10, 60, "Too many AI requests. Try again in a minute.")
ai_total = RateLimiter(config.ai_daily_limit, 86_400, "The daily AI limit has been reached.")

ALL_LIMITERS = [login_by_ip, login_by_user, signup_by_ip, demo_by_ip, demo_reset, ai_by_user, ai_total]


def client_ip(request: Request) -> str:
    # On a host, the connection comes from its proxy. X-Forwarded-For is no help: visitors can
    # send their own, and a new made-up address each time would avoid every limit.
    if config.client_ip_header and (address := request.headers.get(config.client_ip_header)):
        return address
    return request.client.host if request.client else "unknown"


def count_ai_request(account: Account, db: Session) -> None:
    ai_usage.check_budget(db)
    ai_by_user.hit(str(account.id))
    ai_total.hit("all")


def ai_unavailable(account: Account, db: Session) -> str | None:
    """Like `count_ai_request`, but a used-up daily allowance is returned as a message instead
    of an error, for work the doctor can finish by hand."""
    ai_by_user.hit(str(account.id))
    try:
        ai_usage.check_budget(db)
        ai_total.hit("all")
    except HTTPException as error:
        return error.detail
    return None


def limit_ai(
    account: Account = Depends(current_account),
    _doctor=Depends(require_doctor),  # first, or anyone signed in could use up the daily allowance
    db: Session = Depends(get_db),
) -> None:
    count_ai_request(account, db)
