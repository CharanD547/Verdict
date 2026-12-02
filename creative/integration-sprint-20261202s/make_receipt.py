#!/usr/bin/env python3
"""Generate sanitized local receipt; writes only receipts/mortgage-integration-sprint-20261202s.json."""
from __future__ import annotations
import datetime
import hashlib
import json
from pathlib import Path

H = Path(__file__).resolve().parent
REL_FILES = [
    "README.md", "INTEGRATION-CONTRACT.md", "index.html", "landing.js", "style.css",
    "launch.ps1", "launch.cmd", "smoke-browser.mjs", "smoke-actual-backend.mjs",
    "fixtures/m495-synthetic.json", "make_receipt.py", "verify_receipt.py",
]

artifacts = []
for rel in REL_FILES:
    data = (H / rel).read_bytes()
    artifacts.append({"path": "integration-sprint-20261202s/" + rel, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})

receipt = {
    "schema_version": 1,
    "task_id": "mortgage-integration-sprint-20261202s",
    "generated_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "status": "LOCAL_HARNESS_COMPLETE_TESTS_PASS_WITH_UNRESOLVED_LIVE_BLOCKERS",
    "overall": "PASS_WITH_UNRESOLVED",
    "pass": [
        "node syntax checks", "no-dependency Chrome headless isolated ready render",
        "no-dependency Chrome headless isolated explicit failure render", "accessible navigation checks",
        "no synthetic token rendered", "real synthetic backend read-only smoke on disposable in-harness SQLite",
        "launcher CheckOnly", "Prepare-Cursor-Target supported-argument -Plan", "cursor_runner byte-identical SHA-256 check",
        "sanitized JSON receipt verification",
    ],
    "fail": [],
    "unresolved": [
        "Replace-Mortgage-Tunnel -Plan exit=1; no live reload; no evidence written; no active tunnel/operator-only state changed",
        "Herdr/server_not_running in earlier read-only evidence; no active tunnel or enrollment verified",
        "actual worker readiness remains independently unavailable in isolated real-backend smoke",
        "actual current-evaluation correction-preview remains EVALUATION_REQUIRED in isolated real-backend smoke; no synthetic server-cure fallback",
        "rendered actual backend browser screenshot/accessibility/screen-reader/independent acceptance not claimed",
        "B1-B4, original PRD/RFC-001, PostgreSQL, real counterparties, live model/title/insurance, production approval, independent visual 90+, NOT SAFE TO PROMOTE residuals unresolved",
        "no independent Jury/image-input visual acceptance; no production/funding",
    ],
    "not_self_accepted": True, "production": False, "production_ready": False, "safe": False,
    "independent_acceptance": False, "live_promotion": False, "tunnel_reloaded": False,
    "active_tunnel_or_operator_state_changed": False, "existing_worktrees_modified": False,
    "backend_modified": False, "cinematic_modified": False, "bridge_poc_modified": False,
    "git_commits_or_push": False, "permissions_changed": False, "agents_added": False, "new_agent": False,
    "paid_api_or_inference": False, "installs_or_downloads": False, "secrets_accessed_or_recorded": False,
    "sanitized_receipt": True, "no_auth_data": True, "no_account_identifiers": True,
    "no_credentials_or_tokens": True, "no_env_dump": True, "no_secret_like_strings": True,
    "scope": {"writes_only": "<mortgage>/integration-sprint-20261202s", "existing_work_preserved": True, "no_cross_workspace_writes": True},
    "synthetic_data": {
        "scenario": "M-495", "server_backed_synthetic_loan": "loan-demo-001", "M495_is_not_server_state": True,
        "cure_formula": "$495.00 Box A + $120.00 = $615.00 held cure", "box_a_minor": 49500,
        "ten_percent_excess_minor": 12000, "held_cure_minor": 61500,
        "separate_finance_charge_understatement": "$495.00", "separate_finance_charge_understatement_minor": 49500,
        "apr_original_pct": "7.1163", "apr_computed_pct": "7.1288", "apr_display": "APR 7.1163% → 7.1288%",
        "review_status": "PENDING_REVIEW", "decision_values": ["APPROVE", "REJECT"], "independent_human_authorization_required": True,
        "intent_hash_required": True, "expected_version_required": True, "Idempotency-Key_required": True,
        "calibrated_ledger": True, "release_allowed": False, "funding": "NEVER AVAILABLE",
        "payment_allowed": False, "disclosure_delivery_allowed": False, "no_production_or_real_counterparty": True,
        "no_pending_human_review": True, "excluded": ["$1,261→$800", "M-512", "M-488"], "no_local_approve_reject": True,
        "post_decision_states_not_created": ["APPROVED", "REJECTED", "STALE", "EXPIRED"],
    },
    "backend_contract_observed_read_only": {
        "source": "mortgage-backend FastAPI app.py/gateway.py/services read-only; no backend writes", "demo_mode_synthetic": True,
        "healthz": "GET /healthz status=alive", "readyz": "GET /readyz status=ready synthetic rule pack",
        "worker_health": "GET /healthz/worker independent; 503=not healthy",
        "session": "POST /v1/demo/sessions isolated synthetic; no token rendered; no domain mutation by harness",
        "me": "GET /v1/me human kind", "portfolio": "GET /v1/portfolio items + release_allowed=false",
        "loan": "GET /v1/loans/loan-demo-001 release_allowed=false demo_mode=true",
        "proposals": "GET proposals items; PENDING_REVIEW counted; no decision",
        "correction_preview": "GET read-only; actual current evaluation required; 422 EVALUATION_REQUIRED warn; no synthetic fallback; no stored changes",
        "audit": "GET audit/verify valid!=false; tamper evidence not legal authorization", "release_allowed": False,
    },
    "actual_isolated_real_backend_smoke": {
        "status": "PASS_WITH_UNRESOLVED", "database": "disposable in-harness SQLite created and removed; existing backend DB untouched; no backend code writes",
        "health": "alive", "ready": "ready", "worker_status": "unavailable", "session_created": True, "me_kind": "human",
        "portfolio_items": 4, "portfolio_release_allowed": False, "loan_release_allowed": False, "loan_demo_mode": True,
        "readiness_observed": "COLLECTING", "cure": {"status": "warn_current_evaluation_required", "no_synthetic_fallback": True},
        "pending_review_count": 0, "audit_valid": True, "production": False, "funding": "NEVER AVAILABLE", "no_identifiers_or_tokens_printed": True,
    },
    "bridge_validation": {
        "status": "PASS_WITH_UNRESOLVED", "bridge": "<bridge-poc>", "no_bridge_modification": True,
        "cursor_runner_sha256": "f5d4c7e04398c0da7c1fb8331c6a111c2e1c0f5374411ea91b61e151a934255e",
        "cursor_runner_byte_identical": True, "cursor_runner_in_ten_file_promotion_list": False,
        "supported_visual_target": "cursor-visual", "supported_visual_terminal": "cursor-visual-runner", "not_cursor_visual_terminal": True,
        "Prepare-Cursor-Target_params": ["Target", "TerminalName", "Plan"], "Prepare-Cursor-Target_targets": ["cursor-mortgage", "cursor-visual"],
        "prepare_plan_exit": 0, "activates_dispatch": False, "prepare_plan_read_only": True, "no_create_chat_in_plan": True,
        "Replace-Mortgage-Tunnel_params": ["EnableSend", "ConfirmMessaging", "EnableCursor", "ConfirmCursor", "Plan", "EvidencePath"],
        "replace_plan_exit": 1, "replace_plan_status": "UNRESOLVED", "replace_plan_read_only_attempted": True, "evidence_written": False,
        "required_tunnel_confirmations": ["EnableSend", "ConfirmMessaging", "EnableCursor", "ConfirmCursor"],
        "plan_not_live_reload_verification": True, "no_guard_bypass": True, "no_operator_only_command_run": True,
        "no_tunnel_replacement_or_reload": True, "no_live_claim": True,
        "herdr_mcp_supported_deadline": "--cursor-max-deadline-minutes", "activation_flag": "--cursor-activate", "daily_cap_flag": "--cursor-daily-cap",
        "full_operator_activation_not_run": True, "no_mortgage_cli_install": True, "server_not_running_or_readiness_blocked": True,
    },
    "minimal_operator_commands_not_run": {
        "variables": ["$BridgeDir", "$MortgageRoot", "$Python", "$Hc"],
        "prepare_plan": 'powershell -NoProfile -File "$BridgeDir\\Prepare-Cursor-Target.ps1" -Target cursor-visual -TerminalName cursor-visual-runner -Plan',
        "tunnel_plan": 'powershell -NoProfile -File "$BridgeDir\\Replace-Mortgage-Tunnel.ps1" -EnableSend -ConfirmMessaging -EnableCursor -ConfirmCursor -Plan -EvidencePath "$MortgageRoot\\integration-sprint-20261202s\\receipts\\bridge-tunnel-plan-unused.json"',
        "prepare_full": 'powershell -NoProfile -File "$BridgeDir\\Prepare-Cursor-Target.ps1" -Target cursor-visual -TerminalName cursor-visual-runner',
        "activate_full": '$Python "$BridgeDir\\herdr_mcp.py" --hc "$Hc" --production --cursor-target cursor-visual --cursor-terminal-name cursor-visual-runner --cursor-activate --acknowledge-usage-unverified --cursor-daily-cap 30 --cursor-max-deadline-minutes 30',
        "tunnel_full": 'powershell -NoProfile -File "$BridgeDir\\Replace-Mortgage-Tunnel.ps1" -EnableSend -ConfirmMessaging -EnableCursor -ConfirmCursor',
        "plan_no_secret_needed": True, "full_requires_independent_review_and_local_restricted_secret": True, "full_not_run": True,
        "operator_prerequisites": [
            "existing local runner/python/browser/tool binaries", "no conflicting live terminal", "not already enrolled/activated for full sequence",
            "idle/foreground/ready provider-auth targets", "Cursor Auto route", "local acceptance read_only passed",
            "exactly one approved tunnel client and MCP child", "independent messaging verification", "separate explicit confirmation flags",
            "retained tunnel identity and restricted local secret only for full cutover", "actual reload verification required",
        ],
    },
    "next_steps": [
        'powershell -NoProfile -File .\\launch.ps1 -Port 8787 -ApiUrl http://127.0.0.1:8000 -NoOpen',
        "node .\\smoke-browser.mjs", "node .\\smoke-actual-backend.mjs", "node --check .\\landing.js",
        "powershell -NoProfile -File .\\launch.ps1 -CheckOnly -NoOpen", "read INTEGRATION-CONTRACT.md",
        "operator-only bridge commands in README.md are not authorized/run by this sprint",
    ],
    "visual": {"cinematic_landing": "local visual-prototypes/cinematic-product-sprint-20261202q unmodified", "harness": "accessible local", "not_production": True, "independent_90_plus": "UNRESOLVED"},
    "artifacts": artifacts,
}

out = H / "receipts" / "mortgage-integration-sprint-20261202s.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(out.relative_to(H.parent))
