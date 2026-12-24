"""Index every consultation note for the assistant. Safe to run again: only changes are sent to Gemini.

    python scripts/index_notes.py
"""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import config  # noqa: E402
from database.connection import SessionLocal  # noqa: E402
from services import note_index  # noqa: E402


def main() -> int:
    if not config.is_gemini_configured():
        print("Set GEMINI_API_KEYS first.")
        return 1
    with SessionLocal() as db:
        for attempt in range(5):
            result = note_index.sync(db)
            print(f"embedded {result.embedded}, reused {result.reused}, unchanged {result.unchanged}, "
                  f"removed {result.removed}, invalid {result.invalid}, still to do {result.pending}")
            if not result.pending:
                return 0
            if attempt < 4:
                print("Waiting a minute for the Gemini limit to reset...")
                time.sleep(61)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
