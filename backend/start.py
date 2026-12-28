"""Starts the live server: first the database migrations, then the API. The Docker image runs this.

Both happen in one process, because loading the libraries twice would add several seconds to
every wake-up on a free host. If a migration fails, the server does not start, and the host
keeps the old version running.
"""

import logging
import os
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory

from database.connection import engine
from main import app

logger = logging.getLogger("start")


def migrate() -> None:
    settings = Config(str(Path(__file__).resolve().parent / "alembic.ini"))
    known = {step.revision for step in ScriptDirectory.from_config(settings).walk_revisions()}
    with engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_revision()
    if current and current not in known:
        # After a rollback the database is ahead of the code. Alembic would stop here with an error,
        # but old code runs on newer tables, because migrations only add things.
        logger.warning("The database is at migration %s, which this version does not know. Leaving it as it is.", current)
        return
    command.upgrade(settings, "head")


if __name__ == "__main__":
    logging.getLogger("alembic.runtime.plugins").setLevel(logging.WARNING)  # seven lines at every start
    migrate()
    # One process: the request limits are kept in its memory. No proxy headers: visitors can write
    # X-Forwarded-For themselves (see CLIENT_IP_HEADER). No log settings: main.py has made its own.
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT") or 10000), proxy_headers=False, log_config=None)
