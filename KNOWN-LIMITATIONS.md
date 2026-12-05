# Known limitations

Written to be read before anyone relies on this tree. Each line distinguishes *verified here* from
*implemented but not exercised* from *not built*.

## Product scope

* **Synthetic, sandbox-only.** `release_allowed` is false in every path. No Closing Disclosure is
  delivered to a borrower, no funds move, no external system is called. The finance engine is real
  arithmetic; the surrounding policy is a fixture.
* **Not legal approval.** The rule pack is the regular equal-period APR subset: TRID zero / 10% / cure,
  fee classifications and the DTI threshold are fixture values (`demo-fixed-v1`). A legally reviewed
  pack is required before any real use.
* **No OCR or PDF text extraction.** Uploaded documents are screened (malformed, executable, active
  content), stored and classified through the server's accepted sets; text is not parsed out of them.

## Verification baseline

* **What the 360 figures mean.** `uv run pytest` collects 360 tests and this release ran them green
  (exit 0) on Windows 11 with Python 3.13. The acceptance driver, the two legacy workspace drivers,
  the OpenAPI comparison and the migration check also passed; their reports are in
  `evidence/release/`. A sixth check installed the release archive from scratch with `uv sync --locked`
  and started it from a new data directory. Those six gates are the whole of what was verified.

## Configuration

* **`APP_ENV=production` does not start the released product.** The validator requires
  `DEMO_MODE=true` in production, while the invite-only workspace needs `DEMO_MODE=false`. Verified
  configurations are `APP_ENV=local` and `APP_ENV=staging`, behind TLS. Resolving this is a product
  decision that was deliberately not taken here (see `PORTABILITY.md` §5).
* **PostgreSQL is not verified.** Dialect-specific migrations and the `psycopg` extra exist; no server
  was run in this release. Do not claim PostgreSQL compatibility.
* **The S3 artifact adapter is not verified.** Only the local artifact directory was exercised.

## Identity

* **No identity provider.** The only credential is a single-use invitation code (24 h). No MFA, no
  password, no reset flow, no email delivery — an administrator hands codes over out of band. Sessions
  are server-side and revocable; there is no SSO, SCIM or directory sync.
* **No row-level security.** Tenant isolation is enforced in the service layer and tested, not by the
  database.

## Platform and scale

* **Single node.** SQLite with one API process and one worker process. There is no horizontal scaling
  on SQLite, no read replica, no shared cache.
* **Verified on Windows 11 + Chrome only**, over loopback, with disposable SQLite databases. Linux,
  macOS and Safari/Firefox were not exercised. The code contains no absolute paths or drive letters,
  but that is a design property, not a test result.
* **Backups are not verified.** `deploy/backup.sh` exists; it was not run against a real volume.
* **Load and timing** were measured only for the 200-read API path and the pure arbiter (recorded in
  `docs/CONSOLIDATION-REPORT.md`); there is no load test for the workspace with several concurrent users.

## Audit and evidence

* **Tamper-evident, not WORM.** The per-loan hash chain detects modification and truncation; it does
  not prevent it, and there are no signed external checkpoints or off-site anchors.
* **Verification is local.** `GET /v1/loans/{id}/audit/verify` and `tools/verify_audit.py` re-walk the
  chain in this database; nothing attests the chain to a third party.

## Interface

* **No build step, no unit tests for the frontend.** `frontend/` is static ES modules; its coverage is
  the three browser drivers in `tools/`. There is no component test suite, no visual regression suite,
  and no i18n.
* **One viewport per driver path.** The acceptance driver renders at 1440×900; the legacy workspace
  driver also uses a mobile viewport. Other sizes were not reviewed.
* **`/workspace/` is a testing fixture.** It is served by URL and linked from no product screen. It
  exists because two acceptance drivers assert against it; removing it means removing those tests.
* **Expected console noise.** A signed-out `401` on `/v1/me`, a `404` for `/favicon.ico`, the
  deliberately refused `403` (segregation of duties) and the revoked-counterparty `401`. They are
  recorded in `evidence/release/release-acceptance.json` and are not defects.

## Delivery

* **Nothing was deployed.** No push, no remote transfer, no platform account was touched. The Agentplace
  process/disk/proxy behaviour is unknown (`AGENTPLACE-HANDOFF.md`).
* **Not built:** OCR, email, payments, LOS or vendor integrations, MCP/A2A surfaces, mobile apps,
  document delivery, e-signature, and multi-region anything.
