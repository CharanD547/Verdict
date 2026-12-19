# Public closing desk walkthrough

Captured 2026-12-19T13:48:47.634Z in 161.0.8219.4 at http://127.0.0.1:8100/agent/.

The assistant ran in the browser with the runtime copied from the pinned Cognizant
agentify-website skill. Its tools were GET requests from the browser to the FastAPI
`/v1/public` read-only endpoints; `walkthrough.json` lists every request.

**The model is not a real model.** No provider API key was present in the environment, so the
walkthrough used `tools/scripted_router.py`, a deterministic test router. Every assistant reply
starts with `[scripted test router, not a model]`. The placeholder key typed into the settings
panel is ignored by the local router and never reaches a provider.

`http_errors` lists one requested 404: the runtime probes `isPublishedMockRouter` at
`<router origin>/agent-manifest.json`. The scripted test router is not an agent site, so it
correctly answers 404; the same probe behaves the same way for any non-agent router origin.

Files: `01-landing.png`, `02-settings-scripted-router.png`, `03-status-tolerance-evidence.png`,
`04-outstanding-evidence.png`, `05-review-authorization-audit.png`, `walkthrough.webm`, `walkthrough.json`.
