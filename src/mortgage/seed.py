"""Bootstrap (migrations, identities, rule packs) and synthetic fixture runs.

Usage:  uv run python -m mortgage.seed            # default run, stable IDs loan-demo-00N
        uv run python -m mortgage.seed --run r2   # additional run, IDs suffixed -r2
"""

from __future__ import annotations

import argparse
import copy
import json
import re
from typing import Any

from sqlalchemy import Connection

from .db import ROOT, Database, Settings, clock, dumps, insert, new_id, one
from .errors import Conflict, Invalid
from .policy import rule_pack
from .policy.firewall import Principal
from .services.loans import Ctx, create_loan

FIXTURES = ROOT / "fixtures" / "synthetic"
RUN_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,30}$")


def bootstrap(db: Database) -> dict[str, Any]:
    applied = db.migrate()
    ident = json.loads((FIXTURES / "identities.json").read_text(encoding="utf-8"))
    with db.tx() as conn:
        for t in ident["tenants"]:
            if not one(conn, "SELECT 1 AS x FROM tenant WHERE tenant_id = :t", t=t["tenant_id"]):
                insert(conn, "tenant", {"tenant_id": t["tenant_id"], "name": t["name"], "created_at": clock.iso()})
        for p in ident["principals"]:
            if not one(conn, "SELECT 1 AS x FROM principal WHERE principal_id = :p", p=p["principal_id"]):
                insert(conn, "principal", {"principal_id": p["principal_id"], "display_name": p["display_name"],
                                           "idp_subject": f"demo:{p['principal_id']}", "kind": p.get("kind", "human"), "created_at": clock.iso()})
                insert(conn, "membership", {"tenant_id": p["tenant_id"], "principal_id": p["principal_id"], "role": p["role"],
                                            "organization_id": p["organization_id"], "loan_scope_json": dumps(p["loan_scope"]), "active": 1})
        packs = rule_pack.load_packs(conn)
    return {"migrations": applied, "rule_packs_loaded": packs}


def _suffix(snapshot: dict[str, Any], run_id: str) -> dict[str, Any]:
    if run_id == "default":
        return snapshot
    s = copy.deepcopy(snapshot)
    s["loan"]["loan_id"] = f"{s['loan']['loan_id']}-{run_id}"
    s["loan"]["external_ref"] = f"{s['loan']['external_ref']}-{run_id}"
    return s


def seed_run_conn(
    conn: Connection,
    db: Database,
    settings: Settings,
    run_id: str = "default",
    tenant_id: str = "tenant-demo",
    *,
    manifest: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if not RUN_ID_RE.match(run_id):
        raise Invalid("run_id must match ^[a-z0-9][a-z0-9-]{0,30}$")
    manifest = manifest or json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
    ctx = Ctx(db, settings, Principal("demo-admin", tenant_id, "demo_admin", "org-lender", (), "seed"), new_id("corr"))
    created = []
    for entry in manifest["loans"]:
        snap = _suffix(json.loads((FIXTURES / entry["fixture"]).read_text(encoding="utf-8")), run_id)
        try:
            create_loan(conn, ctx, snap, run_id)
        except Conflict:
            if run_id != "default":
                raise
            continue  # default run already seeded; history is never deleted
        created.append({"loan_id": snap["loan"]["loan_id"], "scenario": entry["scenario"]})
    return {"run_id": run_id, "created": created}


def seed_run(db: Database, settings: Settings, run_id: str = "default", tenant_id: str = "tenant-demo") -> dict[str, Any]:
    if not RUN_ID_RE.match(run_id):
        raise Invalid("run_id must match ^[a-z0-9][a-z0-9-]{0,30}$")
    manifest = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
    with db.tx() as conn:
        return seed_run_conn(conn, db, settings, run_id, tenant_id, manifest=manifest)


def main() -> None:  # pragma: no cover
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default="default")
    args = ap.parse_args()
    settings = Settings.from_env()
    if not settings.demo_mode:
        raise SystemExit("Synthetic fixture seeding requires DEMO_MODE=true.")
    db = Database(settings.database_url)
    print(json.dumps(bootstrap(db)))
    print(json.dumps(seed_run(db, settings, args.run)))


if __name__ == "__main__":  # pragma: no cover
    main()
