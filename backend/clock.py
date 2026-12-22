"""Hospital-local time.

Appointments are stored as naive local times. Cloud servers run in UTC, so using
the server clock would make "today" wrong for five and a half hours each day.
"""

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from config import config

_ZONE = ZoneInfo(config.timezone)


def now() -> datetime:
    return datetime.now(_ZONE).replace(tzinfo=None)


def today() -> date:
    return now().date()


def local_date(utc: datetime) -> date:
    """The hospital-local date of a naive UTC timestamp, such as `created_at`."""
    return utc.replace(tzinfo=timezone.utc).astimezone(_ZONE).date()
