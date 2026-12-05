# Verdict R18 release frontend handoff

The shipped product is under frontend/. It was compared byte for byte with Verdict's frontend/lab/r18. The baseline already contained the final R18 code, vendored libraries, fonts and film. This release preserves the production dossier link in the landing footer and keeps the legacy workspace available by URL for regression tests. It includes no development or experimental film routes.

The backend source and SQL migrations match Verdict-consolidated. Verdict-integrated is an earlier filesystem snapshot. The backend release baseline is 3c6d333af8f9054ae8fd29e2e75aad1e694fecc1.

The examination keeps missing financial amounts blank until reconciliation supplies them. The server's available operations control correction, including a finance-charge discrepancy when the tolerance cure is already covered. A case request or refresh finishing after navigation cannot replace another case or advance its event cursor. A navigation requested while a route is rendering is processed when that render finishes.

The supported product topology uses one browser origin for the frontend and session-authenticated API. Proxy SSE without buffering. The investigation subscribes from the server's event cursor and rereads the active case after reconnecting. The separate workspace stream regression checks cookie-only requests omit Authorization and cross-origin bearer requests omit cookies.

The release review reruns the 43 R18 browser assertions at 1440 × 900, 1280 × 800, 768 × 1024 and 390 × 844. The restart check requires a successful case reread after reconnection. Its outage exclusion is limited to HTTP 502s from the intended case's SSE URL on the test origin, for requests started during the supervised outage. Synthetic test accounts, databases, transient screenshots and logs belong in local evidence storage.

The old peer_b fixture still returns 401. The browser test uses a fresh task-specific invitation for the independent counterparty, and backend regressions cover shared-membership revocation. Local acceptance uses SQLite and synthetic identities. Agentplace hosting, production-mode settings, external identity and production storage require separate acceptance. Release to funding is disabled.
