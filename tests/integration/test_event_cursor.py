"""The snapshot cursor: every read model reports the point in the event log its snapshot reflects.

A client that paints a case and then subscribes must not be able to miss a commit made in between, and must not
replay a commit the snapshot already contains. The server already keeps one monotonic sequence per loan and
stamps every row it returns; these tests hold that contract across the read models, the stream, resumption by
`cursor` and by `Last-Event-ID`, reconnection, and duplicate replay.
"""

from __future__ import annotations

import base64
import json
import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from mortgage import organizations
from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, clock
from mortgage.worker.main import Worker

REF = "SYN-CURSOR-0001"
FIXTURE = ROOT / "fixtures" / "synthetic" / "scenario_a"


def auth(identity: dict, key: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {identity['token']}"}
    if key is not None:
        headers["Idempotency-Key"] = key
    return headers


def read(response, status: int = 200):
    assert response.status_code == status, response.text
    return response.json()


def disclosure(settlement_minor: int) -> dict:
    document = json.loads((FIXTURE / "closing_disclosure.json").read_bytes())
    document["loan_external_ref"] = REF
    for fee in document["closing_disclosure"]["fees"]:
        if fee["fee_key"] == "title_settlement_fee":
            fee["amount_minor"] = settlement_minor
    return {"kind": "closing_disclosure", "mime": "application/json", "filename": "cd.json",
            "content_base64": base64.b64encode(json.dumps(document).encode()).decode()}


@pytest.fixture
def world(tmp_path):
    clock.offset = timedelta(0)
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"test-only")
    db = Database(settings.database_url)
    db.migrate()
    tenant = organizations.initialize(db, "Synthetic cursor office")["tenant_id"]
    closer = organizations.enroll(db, tenant, "closer", "Casey Closer", "closer", 1)
    app = create_app(settings, db)
    with TestClient(app) as client:
        sample = json.loads((FIXTURE / "loan.json").read_bytes())
        terms = {key: sample["loan"][key] for key in
                 ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}
        loan = read(client.post("/v1/loans", headers=auth(closer, "loan"),
                                json={"external_ref": REF, "terms": terms,
                                      "loan_estimate": sample["disclosures"]["le"]}), 201)
        yield {"client": client, "db": db, "settings": settings, "tenant": tenant, "closer": closer,
               "loan_id": loan["loan_id"]}
    db.engine.dispose()


def settle(world) -> None:
    Worker(world["db"], world["settings"]).run_until_idle()


def event_ids(text: str) -> list[int]:
    return [int(match) for match in re.findall(r"^id: (\d+)$", text, flags=re.MULTILINE)]


def stream(world, *, cursor: int | None = None, last_event_id: int | None = None) -> list[int]:
    headers = {"Last-Event-ID": str(last_event_id)} if last_event_id is not None else {}
    params = {"wait": 0} if cursor is None else {"wait": 0, "cursor": cursor}
    response = world["client"].get(f"/v1/loans/{world['loan_id']}/events", params=params,
                                   headers={**auth(world["closer"]), **headers})
    assert response.status_code == 200, response.text
    return event_ids(response.text)


def test_every_read_model_reports_the_cursor_of_its_own_snapshot(world):
    detail = read(world["client"].get(f"/v1/loans/{world['loan_id']}", headers=auth(world["closer"])))
    assert isinstance(detail["event_cursor"], int)
    replay = stream(world)
    assert detail["event_cursor"] == (max(replay) if replay else 0)
    listing = read(world["client"].get("/v1/loans", headers=auth(world["closer"])))
    row = next(item for item in listing["items"] if item["loan_id"] == world["loan_id"])
    assert row["event_cursor"] == detail["event_cursor"], (row, detail["event_cursor"])
    assert row["version"] == detail["version"]

    # A commit after the snapshot moves the cursor, and the row read at the new snapshot reflects it.
    read(world["client"].post(f"/v1/loans/{world['loan_id']}/artifacts", headers=auth(world["closer"]), json=disclosure(95000)), 202)
    settle(world)
    after = read(world["client"].get(f"/v1/loans/{world['loan_id']}", headers=auth(world["closer"])))
    assert after["event_cursor"] > detail["event_cursor"]
    assert after["version"] == detail["version"] + 1
    row_after = next(item for item in read(world["client"].get("/v1/loans", headers=auth(world["closer"])))["items"]
                     if item["loan_id"] == world["loan_id"])
    assert row_after["event_cursor"] == after["event_cursor"]


def test_stream_from_a_snapshot_cursor_covers_every_commit_without_gaps(world):
    before = read(world["client"].get(f"/v1/loans/{world['loan_id']}", headers=auth(world["closer"])))
    cursor = before["event_cursor"]
    read(world["client"].post(f"/v1/loans/{world['loan_id']}/artifacts", headers=auth(world["closer"]), json=disclosure(95000)), 202)
    settle(world)
    after = read(world["client"].get(f"/v1/loans/{world['loan_id']}", headers=auth(world["closer"])))
    ids = stream(world, cursor=cursor)
    assert ids, "a commit after the snapshot cursor produced no events"
    assert min(ids) == cursor + 1, (cursor, ids[:3])
    assert ids == list(range(cursor + 1, max(ids) + 1)), "the sequence has a gap"
    assert max(ids) <= after["event_cursor"]
    assert after["event_cursor"] == max(ids), (after["event_cursor"], ids[-3:])
    assert stream(world, cursor=after["event_cursor"]) == []


def test_last_event_id_resume_matches_the_cursor_parameter(world):
    cursor = read(world["client"].get(f"/v1/loans/{world['loan_id']}", headers=auth(world["closer"])))["event_cursor"]
    read(world["client"].post(f"/v1/loans/{world['loan_id']}/artifacts", headers=auth(world["closer"]), json=disclosure(94000)), 202)
    settle(world)
    by_query = stream(world, cursor=cursor)
    by_header = stream(world, last_event_id=cursor)
    assert by_query == by_header
    assert by_query == sorted(set(by_query)), "an event was delivered twice in one window"


def test_reconnection_from_the_last_seen_id_neither_repeats_nor_skips(world):
    first = read(world["client"].get(f"/v1/loans/{world['loan_id']}", headers=auth(world["closer"])))
    read(world["client"].post(f"/v1/loans/{world['loan_id']}/artifacts", headers=auth(world["closer"]), json=disclosure(93000)), 202)
    settle(world)
    window_one = stream(world, cursor=first["event_cursor"])
    assert window_one
    # The client drops after window one; a second commit lands, then it reconnects from the last id it saw.
    read(world["client"].post(f"/v1/loans/{world['loan_id']}/artifacts", headers=auth(world["closer"]), json=disclosure(92000)), 202)
    settle(world)
    window_two = stream(world, cursor=window_one[-1])
    assert window_two and min(window_two) == window_one[-1] + 1
    assert not set(window_one) & set(window_two)
    # Replaying the same window is idempotent for the reader (same seq set), and duplicates are only ever the
    # caller asking twice, never the server inventing an id.
    assert stream(world, cursor=window_one[-1]) == window_two
