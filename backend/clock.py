"""Hospital-local time.

Appointments are stored as naive local times. Cloud servers run in UTC, so using
the server clock would make "today" wrong for five and a half hours each day.
"""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from config import config

_ZONE = ZoneInfo(config.timezone)


def now() -> datetime:
    return datetime.now(_ZONE).replace(tzinfo=None)


def today() -> date:
    return now().date()
