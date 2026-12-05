// The coordinator network's single mount. The runtime boots once per page load; the Agents
// tab borrows the mount while it is shown and returns it to a hidden dock when the route
// changes, so a running turn, its consent card and its chat survive navigation.

import { binding } from "./binding.js";

const NETWORK_FILE = new URL("../../closing_coordinator.network.json", import.meta.url).href;
const MANIFEST_FILE = new URL("../../agent-manifest.json", import.meta.url).href;

let dock = null;
let mountEl = null;
let booted = null;
let booting = null;
let network = null;
const listeners = new Set();

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children) node.append(child);
  return node;
}

/** The assistant section from templates/assistant-section.html, built once. */
function ensureMount() {
  if (mountEl) return mountEl;
  dock = el("div", { id: "agent-dock", hidden: "" });
  const app = el("div", { id: "agent-app" },
    el("div", { "data-ns-slot": "header" }),
    el("div", { class: "assistant-panels" }, el("div", { "data-ns-slot": "chat" }), el("div", { "data-ns-slot": "agents" })),
    el("div", { "data-ns-slot": "settings" }));
  mountEl = el("section", { id: "assistant", class: "assistant", "aria-labelledby": "assistant-heading" },
    el("h3", { id: "assistant-heading" }, "Coordinator chat"),
    el("p", { class: "assistant-note" }, "Your messages and this loan's tool results go to the AI provider you choose in AI model settings. Actions that cannot be undone ask you first. Approval always happens in Decide, by someone else."),
    el("p", { id: "assistant-status", role: "status" }, "Connecting the coordinator network…"),
    app);
  dock.append(mountEl);
  document.body.append(dock);
  return mountEl;
}

/** What this page publishes: the network's name, digest, partner origins and its default model. */
export async function publishedNetwork() {
  if (network) return network;
  const [text, manifest] = await Promise.all([
    fetch(NETWORK_FILE, { cache: "no-store", credentials: "omit" }).then((r) => { if (!r.ok) throw new Error(`network file HTTP ${r.status}`); return r.text(); }),
    fetch(MANIFEST_FILE, { cache: "no-store", credentials: "omit" }).then((r) => r.json()),
  ]);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
    (b) => b.toString(16).padStart(2, "0")).join("");
  const parsed = JSON.parse(text);
  network = {
    name: manifest.networks[0].name,
    frontMan: manifest.networks[0].front_man,
    digest: `sha256:${digest}`,
    origin: new URL("../../", import.meta.url).href.replace(/\/$/, ""),
    partners: manifest.allowed_peers || [],
    labels: parsed.link_labels || {},
    agents: (parsed.tools || []).map((t) => t.name),
    defaultModel: parsed.llm_config?.model_name || "",
    tools: manifest.actions?.agentTools || [],
  };
  return network;
}

/** Boot the runtime once. Resolves to {engine, trace} or null when it could not load. */
export function bootOnce(humanApi) {
  if (booted) return Promise.resolve(booted);
  if (booting) return booting;
  const root = ensureMount();
  booting = (async () => {
    const { AssistantMount } = await import("../../site.js");
    AssistantMount.humanApi = humanApi;
    AssistantMount.onRecord = (item) => emit({ kind: "record", item });
    const result = await AssistantMount.start(root);
    if (result) {
      booted = { ...result, mount: AssistantMount };
      binding.setTrace(result.trace);
      result.trace.addEventListener("event", (e) => emit({ kind: "trace", event: e.detail }));
    }
    booting = null;
    return booted;
  })();
  return booting;
}

export function runtime() { return booted; }

/** Show the mount inside a container; returns the function that gives it back to the dock. */
export function attach(container) {
  const root = ensureMount();
  container.append(root);
  return () => { if (dock && root.parentNode === container) dock.append(root); };
}

/** The router, model and mode the runtime will use, without any key. */
export function inferenceLabel() {
  const engine = booted?.engine;
  if (!engine) return {};
  const router = engine.userRouter?.baseUrl || engine.top?.llm?.baseUrl || "";
  let provider = "";
  try { provider = new URL(router).host; } catch { provider = router.slice(0, 60); }
  const model = String(engine.modelOverride || network?.defaultModel || "").slice(0, 120);
  const scripted = /neuro-san-mock/.test(model) || engine.mockLLM;
  return { provider, model, mode: scripted ? "deterministic test router (not a model)" : engine.publisherFundedLLM ? "publisher-funded" : "bring your own key" };
}

export function onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function emit(message) {
  for (const fn of listeners) {
    try { fn(message); } catch (e) { console.error(e); }
  }
}
