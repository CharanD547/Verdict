# Quickstart

Everything below runs on the loopback interface with a disposable SQLite database. No network access,
no paid service and no external account is involved.

## 1 · Install

```bash
uv sync --locked          # Python 3.13 + the exact locked dependency set (dev group included)
```

`uv sync --locked` refuses to change `uv.lock`. If it fails on a machine without Python 3.13, install
3.13 first rather than editing the lockfile.

## 2 · Create the first organization

```bash
uv run python tools/provision_workspace.py "Synthetic closing office"
```

Expected output (identifiers differ per run):

```json
{
  "organization": {"tenant_id": "org-…", "name": "Synthetic closing office"},
  "administrator_invitation": "inv-…",
  "principal_id": "usr-…"
}
```

Copy the `administrator_invitation` code. Provisioning is the only operator step; everything else
happens through the product's screens. Use the same `DATABASE_URL` for this command and the server —
both default to `sqlite:///./var/data/verdict.db` only when `--data` is not passed to the launcher, so
be consistent. The simplest way to be consistent: let both read the same `.env` (see
[.env.example](.env.example)) or pass the same `DATABASE_URL`.

## 3 · Start the release

```bash
uv run python tools/serve.py                    # http://127.0.0.1:8100/
# or, with a chosen data directory and port:
uv run python tools/serve.py --port 8100 --data var/data
```

Expected output:

```
worker: pid 12345 (separate process, same database)
verdict: http://127.0.0.1:8100  (frontend /, api /v1, health /healthz, readiness /readyz)
database: sqlite:///./var/data/verdict.db
artifacts: var/data/artifacts
```

`--no-worker` runs the API alone (then start `uv run python -m mortgage.worker.main` yourself).
The launcher applies the migrations at startup, so there is no separate migrate command.

## 4 · Sign in

1. Open <http://127.0.0.1:8100/> — the landing page and its introduction film.
2. **Enter the workspace** → `/signin.html` → **Accept invitation** → paste the administrator code.
   An invitation is single use and expires within 24 hours.
3. You land in the workspace as `org_admin`. Invite a closer and an approver from **People**; each
   invitation appears once and is shown only to the administrator who created it.

## 5 · Walk the closing path

1. As the closer, **Loans → New closing file**. Enter `SYN-2026-0001`, principal `400000.00`, rate
   `7.000`, payment `2661.21`, term `360`, issued `2026-10-20`, disclosed APR `7.1163`, finance charge
   `562686.28`, amount financed `395349.32`. The five template fees can stay at zero.
2. Open the case → **Documents** → **Use the sample disclosure** → **Upload**. The server quarantines,
   ingests and evaluates it; the case moves to version 2 and the examination screen shows the findings
   (14 in this fixture), a `HELD` state, and `release_allowed: false`.
3. **Request evidence** for the counterparty, then open the generated credential in a separate context
   and submit from the scoped form. The receipt is recorded server-side.
4. As the closer, **prepare a correction**; the proposal is `PENDING_REVIEW`. Approving it from the same
   account is refused (`403`, segregation of duties).
5. Sign in as the approver, approve, and open the audit tab — the chain verifies.

The acceptance driver performs exactly this sequence and writes screenshots to `evidence/release/`.

## 6 · Check health

```bash
curl -s http://127.0.0.1:8100/healthz          # {"status": "alive"}
curl -s http://127.0.0.1:8100/readyz           # database, migrations, rule pack
uv run python -m mortgage.worker.main --check  # exit 0 only if a worker heartbeat is fresh
```

## 7 · Reset

Stop the server and delete the data directory (`var/data/` by default). The next start recreates the
database and applies the migrations; provision an organization again. Nothing outside that directory
holds state.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `Address already in use` | Another instance owns the port; pass `--port`. |
| Sign-in says the invitation is invalid | It was already accepted, or it expired (24 h). Invite again from **People**. |
| A browser write returns `403 ORIGIN_MISMATCH` | `PUBLIC_ORIGIN` does not match the address in the address bar. Use one host name per instance: `localhost` and `127.0.0.1` are different sites. |
| `provisioning requires DEMO_MODE=false` | `DEMO_MODE=true` is in the environment or `.env`; the workspace products needs `false` (the launcher's default). |
| `/readyz` reports the worker is stale | The worker process is not running; check `--no-worker` was not used, or start it manually. |
| Uploads never finish | The worker is not running, so the queued job is never leased; check `/healthz/worker`. |
