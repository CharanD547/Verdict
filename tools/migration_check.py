"""Upgrade a disposable copy of the previously accepted SQLite database with this candidate.

The accepted release's own file is never opened: it is copied to a temporary directory first, so the check
cannot touch a live or accepted database. The copy is at schema 0014, so opening it here applies 0015 (derived
disclosure hold) and 0016 (task access revocation) exactly once, and a second open must be a no-op.

    uv run python tools/migration_check.py --database ../Verdict/var/demo-runs/<run>/demo.db \
        --report evidence/consolidation/migrations.json
"""

from __future__ import annotations

import argparse
import json
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mortgage.db import Database, Settings  # noqa: E402

EXPECTED_TASK_COLUMNS = {"access_revoked_at"}


def counts(path: Path) -> dict[str, int]:
    """Row counts of the tables a migration must not disturb."""
    with sqlite3.connect(f"file:{path}?mode=ro", uri=True) as conn:
        return {table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                for table in ("loan", "loan_version", "artifact", "audit_event", "task", "membership", "domain_event")}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, help="accepted SQLite database to copy (never opened in place)")
    parser.add_argument("--report", required=True)
    args = parser.parse_args()
    source = Path(args.database).resolve()
    tmp = tempfile.mkdtemp(prefix="verdict-migration-")
    try:
        copy = Path(tmp) / "accepted-copy.db"
        shutil.copyfile(source, copy)
        before = counts(copy)
        with sqlite3.connect(copy) as conn:
            applied_before = [row[0] for row in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]
        settings = Settings(f"sqlite:///{copy}", Path(tmp) / "artifacts", True, b"migration-check")
        db = Database(settings.database_url)
        try:
            applied = db.migrate()
            second = db.migrate()
            with sqlite3.connect(copy) as conn:
                columns = {row[1] for row in conn.execute("PRAGMA table_info(task)")}
                applied_after = [row[0] for row in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]
            after = counts(copy)
        finally:
            db.engine.dispose()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    report = {
        "source": str(source),
        "schema_before": applied_before,
        "migrations_applied": applied,
        "reopen_applied": second,
        "task_columns_added": sorted(EXPECTED_TASK_COLUMNS & columns),
        "schema_after": applied_after,
        "row_counts_before": before,
        "row_counts_after": after,
        "rows_preserved": before == after,
    }
    Path(args.report).parent.mkdir(parents=True, exist_ok=True)
    Path(args.report).write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    ok = (applied == ["0015_disclosure_hold_derived.sqlite.sql", "0016_task_access_revocation.sql"]
          and second == [] and EXPECTED_TASK_COLUMNS <= columns and before == after)
    print(json.dumps(report, sort_keys=True))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
