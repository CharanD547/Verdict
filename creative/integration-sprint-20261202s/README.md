# mortgage-integration-sprint-20261202s

Independent, local-only integration harness. Connects an accessible cinematic landing to the real server-backed synthetic **Calibrated Ledger** workspace (`loan-demo-001`) without modifying `mortgage`, cinematic `cinematic-product-sprint-20261202q`, `mortgage-backend`, `bridge-poc`, agents, permissions, sessions/terminals, tunnel, SQLite/enrollment/runtime state, production, or Git. Synthetic **M-495** is explicitly separate; no paid API/inference, downloads/installs, secrets, real title/insurance, live model, proposal decision, payment, disclosure delivery, human authorization, publication/deployment, or funding. `PENDING_REVIEW`, `APPROVE/REJECT`, independent human authorization, `intent_hash`, `expected_version`, `Idempotency-Key`, `release_allowed=false`, `FUNDING: NEVER AVAILABLE`. `PENDING_HUMAN_REVIEW` is not substituted. No `M-512`/`M-488`; no `$1,261→$800`. See `INTEGRATION-CONTRACT.md`.

## Files

- `index.html`, `landing.js`, `style.css`: accessible local harness; no remote assets; explicit failure state; no token rendering; configurable local URLs.
- `launch.ps1`, `launch.cmd`: read-only Python local static server + read-only preflight; no backend start/install.
- `smoke-browser.mjs`: no-dependency installed Chrome/Edge headless rendered smoke; isolated synthetic API fixture; ready + failure + accessibility + synthetic invariants; **not real backend**.
- `smoke-actual-backend.mjs`: no-dependency read-only real synthetic backend smoke; isolated session only; no identifiers/tokens printed; no domain mutations; **worker/cure warnings remain**.
- `fixtures/m495-synthetic.json`: explicit synthetic M-495 display data; **not server state**.
- `fixtures/isolated-backend.db` (if present): disposable in-harness test DB from my run; not production; not required for launch; remove when no longer needed.
- `receipts/mortgage-integration-sprint-20261202s.json`: sanitized durable `PASS`/`FAIL`/`UNRESOLVED`, evidence, hashes, exact next commands; no credentials/account/auth data.
- `INTEGRATION-CONTRACT.md`: API/accessibility/failure/merge contract.

## Run harness

```powershell
# optional backend first, separately in mortgage-backend (already-installed environment; synthetic isolated DB)
# ... start actual synthetic backend on http://127.0.0.1:8000 ...

powershell -NoProfile -File .\launch.ps1 -Port 8787 -ApiUrl http://127.0.0.1:8000 -NoOpen
# read-only config check:
powershell -NoProfile -File .\launch.ps1 -CheckOnly -NoOpen
# or: .\launch.cmd -Port 8787 -ApiUrl http://127.0.0.1:8000 -NoOpen
```

Open printed URL. `-ApiUrl`, `-WorkspaceUrl`, `-CinematicUrl`, `-Port`, `-NoOpen` configure local loopback only. Default `workspace=<api>/workspace/#/ledger/loan-demo-001`; `api=<loopback>` is passed to workspace; **no token**. `cinematic` defaults to local `visual-prototypes/cinematic-product-sprint-20261202q/index.html`. No `mortgage-backend` changes; backend must be running separately. Ctrl+C / close spawned server to stop. `powershell` 5.1 works; no `pwsh`, no install.

## Supported local tests (no install/download; preserve existing work)

```powershell
node --check .\landing.js
node --check .\smoke-browser.mjs
node --check .\smoke-actual-backend.mjs
node .\smoke-browser.mjs
powershell -NoProfile -File .\launch.ps1 -CheckOnly -NoOpen

# requires actual synthetic backend already listening on 127.0.0.1:8765; read-only + isolated session
$env:MORTGAGE_API = 'http://127.0.0.1:8765'
node .\smoke-actual-backend.mjs
```

`smoke-actual-backend.mjs` expects real backend `GET /healthz`, `/readyz`, `POST /v1/demo/sessions`, `/v1/me`, `/v1/portfolio`, `/v1/loans/loan-demo-001`, `/correction-preview`, `/proposals`, `/audit/verify`; `422 EVALUATION_REQUIRED` cure and `503` worker are `UNRESOLVED/warn`, not pass. No worker started. `node --check` is syntax only. Isolated fixture tests are not real-service tests. **No production acceptance/accessibility/security/funding claim.**

## Promoted bridge: supported visual runner + tunnel cutover `-Plan`

Read-only validation was run in this sprint where prerequisites permitted. `Prepare-Cursor-Target.ps1` supports exactly `-Target`, `-TerminalName`, `-Plan` (`ValidateSet`: `cursor-mortgage`, `cursor-visual`). `Replace-Mortgage-Tunnel.ps1` supports `-EnableSend`, `-ConfirmMessaging`, `-EnableCursor`, `-ConfirmCursor`, `-Plan`, `-EvidencePath`. `herdr_mcp.py` uses `--cursor-max-deadline-minutes` (not `--cursor-max-deadline`). `Prepare-Cursor-Target.ps1` has no `ChatId`, `AskChatId`, `ReplaceExisting`, `Chat`; it creates two Cursor chats itself **only without `-Plan`**. No `mortgage.cli` installation. `MIGRATION-RUNBOOK.md` Phase C/D stale parameters are not supported. `pwsh` not required; use `powershell`.

Set local variables **without outputting secrets** (`$Hc` points to existing `hc.exe`; `$Python` existing python; no `CONTROL_PLANE_API_KEY` needed for `-Plan`):

```powershell
$BridgeDir = '<promoted bridge-poc directory>'  # not printed/changed
$MortgageRoot = '<approved mortgage project directory>' # output/evidence stays local
$Python = '<existing python.exe>'                 # not printed/changed
$Hc = '<existing hc.exe>'                         # not printed/changed
```

### Minimal read-only Plan commands (not run by harness; no tunnel/operator-state changes)

```powershell
powershell -NoProfile -File "$BridgeDir\Prepare-Cursor-Target.ps1" -Target cursor-visual -TerminalName cursor-visual-runner -Plan

powershell -NoProfile -File "$BridgeDir\Replace-Mortgage-Tunnel.ps1" `
  -EnableSend -ConfirmMessaging -EnableCursor -ConfirmCursor `
  -Plan -EvidencePath "$MortgageRoot\integration-sprint-20261202s\receipts\bridge-tunnel-plan-unused.json"
```

Use a **local output path** for `-EvidencePath` if overriding; `-Plan` exits before evidence write. `-Plan` still checks required files, local acceptance report `read_only.status=passed`, Herdr readiness, provider authorization, Cursor activation/model, exactly one tunnel/child; `Replace-Mortgage-Tunnel -Plan` **still runs `--check-ready`**. `-Plan` is not live reload verification. Do not supply `CONTROL_PLANE_TUNNEL_ID`, `CONTROL_PLANE_API_KEY`, tokens, `agent login`, `--force/--yolo/--trust/--approve-mcps`, or operator-only commands to this sprint. No guard is bypassed.

### Minimal full operator-only sequence (NOT run/authorized here; requires separate review/approval)

```powershell
# 1. creates two Cursor chats, one terminal, enrollment; does not activate dispatch
powershell -NoProfile -File "$BridgeDir\Prepare-Cursor-Target.ps1" -Target cursor-visual -TerminalName cursor-visual-runner

# 2. separate explicit activation; no bypass flags; retain no output secrets
$Python "$BridgeDir\herdr_mcp.py" --hc "$Hc" --production `
  --cursor-target cursor-visual --cursor-terminal-name cursor-visual-runner `
  --cursor-activate --acknowledge-usage-unverified `
  --cursor-daily-cap 30 --cursor-max-deadline-minutes 30

# 3. controlled tunnel cutover; restricted key via hidden prompt/local secret store, never recorded here
powershell -NoProfile -File "$BridgeDir\Replace-Mortgage-Tunnel.ps1" `
  -EnableSend -ConfirmMessaging -EnableCursor -ConfirmCursor
```

Prerequisites: `cursor-visual` project `mortgage`; `cursor-visual-runner` not already live/`cursor-visual`; existing approved runtime python + `hc.exe`; existing local Cursor CLI `node.exe/index.js`, local Cursor login; no model/inference call; no active conflicting terminal; **not** already enrolled/activated for full sequence; `opencode-mortgage`, `antigravity-mortgage` idle + `foreground_verified` + `ready_for_send` + `provider_auth.verified`; Cursor `Auto`; active Cursor target; local acceptance `read_only.status=passed`; exactly one approved `tunnel-client.exe` + exactly one `herdr_mcp.py` child; `CONTROL_PLANE_TUNNEL_ID` valid retained identity and restricted `CONTROL_PLANE_API_KEY` for full cutover only; `CONTROL_PLANE_API_KEY` not needed for `-Plan`; separate independent messaging verification before `-ConfirmMessaging`. Full cutover additionally checks `loaded_current_bridge`, health, lists Cursor, and requires independent remote verification. `-ConfirmMessaging`/`-ConfirmCursor` are explicit guards, not silent approval.

**Promoted bridge `cursor_runner.py` SHA-256** `f5d4c7e04398c0da7c1fb8331c6a111c2e1c0f5374411ea91b61e151a934255e`; byte-identical; not in 10-file promotion list. **No `NOT LIVE`, no tunnel reload, no live smoke, no production, no `SAFE`, no proposed permissions installed, no active tunnel/operator-only state changed.** `server_not_running`/`Herdr` blockers remain `UNRESOLVED`. Preserve `NOT SAFE TO PROMOTE` residuals (`TOCTOU`, no OS sandbox, binary digest/version, hardlinks/Windows aliases, mutable imports, actual CLI matcher e2e, scene-pass smoke, `B1-B4`, `original PRD/RFC-001`, PostgreSQL, real counterparties, independent visual `90+` unavailable). `DEVELOPMENT_CODE_PROMOTED_UNIT_TESTS_PASS` ≠ `SAFE`/live.
