// The Agents tab's AI model panel: choose a provider, test it without inference, and hand
// the setup to the runtime. The key field is never prefilled, never logged, and the key goes
// only to the router entered here.

import { h, mount, mono, toast } from "../dom.js";
import { getSelectedByokProfile, loadTabByokSetup } from "../../runtime/byok.js";
import { binding } from "./binding.js";
import { Inference, PROVIDERS } from "./inference.js";

function where(setup, saved) {
  if (!setup.key) return "no key";
  return saved && saved.key === setup.key ? "key set (remembered for this site in this browser)" : "key set (this tab only)";
}

export function modelSetupPanel({ engine, defaultModel }) {
  const saved = getSelectedByokProfile();
  const setup = loadTabByokSetup(saved);
  const activeRouter = engine?.userRouter?.baseUrl || engine?.top?.llm?.baseUrl || setup.router || PROVIDERS[0].router;
  const activeModel = engine?.modelOverride || setup.model || defaultModel || "";
  const scripted = /neuro-san-mock/.test(activeModel) || engine?.mockLLM;

  const provider = h("select", { id: "ms-provider" }, PROVIDERS.map((p) => h("option", { value: p.id }, p.name)));
  const router = h("input", { id: "ms-router", type: "url", autocomplete: "off", spellcheck: "false" });
  const model = h("input", { id: "ms-model", autocomplete: "off", spellcheck: "false" });
  const key = h("input", { id: "ms-key", type: "password", autocomplete: "off", spellcheck: "false",
    placeholder: setup.key ? "Leave empty to keep the key this tab uses" : "Paste your API key" });
  const remember = h("input", { id: "ms-remember", type: "checkbox" });
  const results = h("ul", { class: "plain ms-results", "aria-live": "polite" });
  const keysLink = h("a", { target: "_blank", rel: "noopener noreferrer" });

  const fill = (p) => {
    if (p.router) router.value = p.router;
    if (p.model) model.value = p.model;
    keysLink.hidden = !p.keysUrl;
    if (p.keysUrl) { keysLink.href = p.keysUrl; keysLink.textContent = `Create or revoke ${p.name.split(" (")[0]} keys`; }
  };
  provider.value = Inference.guessProvider(activeRouter).id;
  fill(Inference.provider(provider.value));
  router.value = activeRouter;
  model.value = activeModel;
  provider.addEventListener("change", () => fill(Inference.provider(provider.value)));
  key.addEventListener("input", () => {
    const k = key.value.trim();
    const match = [...PROVIDERS].filter((p) => p.keyPrefix && k.startsWith(p.keyPrefix)).sort((a, b) => b.keyPrefix.length - a.keyPrefix.length)[0];
    if (match && match.id !== provider.value) { provider.value = match.id; fill(match); }
  });

  const draft = () => ({ router: router.value.trim().replace(/\/$/, ""), model: model.value.trim(), key: key.value.trim() || setup.key,
    remember: remember.checked, name: Inference.provider(provider.value).name });
  const show = (checks) => mount(results, checks.map((c) =>
    h("li", { class: c.ok === true ? "t-ok" : c.ok === false ? "t-block" : "hint" }, c.ok === true ? "✓ " : c.ok === false ? "✗ " : "• ", c.text)));
  const refuse = (d) => {
    const why = Inference.routerRefusal(d.router);
    if (why) { show([{ ok: false, text: why }]); return true; }
    return false;
  };

  async function test() {
    const d = draft();
    if (refuse(d)) return;
    show([{ ok: null, text: "Testing…" }]);
    show(await Inference.test(d));
  }
  async function toolTest() {
    const d = draft();
    if (refuse(d) || !d.key) { if (!d.key) show([{ ok: false, text: "No key entered." }]); return; }
    if (!window.confirm(`This sends one short chat request with a test tool to ${new URL(d.router).host}. It is inference: it counts against your provider's quota and may cost money. Send it?`)) return;
    show([{ ok: null, text: "Sending one test request…" }]);
    show([await Inference.testToolCall(d)]);
  }
  function apply() {
    const d = draft();
    if (refuse(d)) return;
    if (!d.key) { show([{ ok: false, text: "Paste your API key first." }]); return; }
    if (!d.model) { show([{ ok: false, text: "Enter a model that supports tool calls." }]); return; }
    const run = binding.active;
    if (run && !run.cancelled) { show([{ ok: false, text: "Finish or cancel the bound run first: applying a setup reloads the page, and the run's credential lives only in this page." }]); return; }
    Inference.apply(d);
    key.value = "";
    toast("AI model setup applied. Reloading the coordinator…", "ok");
    location.reload();
  }
  function forget() {
    const count = Inference.savedSetups();
    if (!window.confirm(`Remove every AI provider key this site keeps in this browser (${count} remembered setup${count === 1 ? "" : "s"} and this tab's setup)?`)) return;
    Inference.forget();
    location.reload();
  }

  return h("details", { class: "model-setup", open: setup.key && !scripted ? null : "" },
    h("summary", {}, "AI model: ", mono(new URL(activeRouter, location.href).host), " · ", mono(activeModel || "network default"), " · ", where(setup, saved),
      scripted ? h("span", { class: "t-block" }, " · scripted test router, not a model") : null),
    h("p", { class: "hint" }, "Your browser sends the key only to the router below. It is not sent to the control plane, to the partner sites, or stored in any run, invocation, audit or trace record. By default it stays in this tab's session storage and is gone when the tab closes."),
    Inference.foreignKeyCookie ? h("p", { class: "notice notice-warn" }, "Another app on this computer's address left an AI-setup cookie for this host. This page ignores it and never writes one.") : null,
    h("div", { class: "ms-grid" },
      h("label", {}, "Provider", provider),
      h("label", {}, "Router base URL", router),
      h("label", {}, "Model (must support tool calls)", model),
      h("label", {}, "API key", key)),
    h("label", { class: "ms-check" }, remember, " Remember this key for this site in this browser (local storage of ", mono(location.origin), " only)"),
    h("div", { class: "ms-actions" },
      h("button", { type: "button", class: "btn btn-sm", id: "ms-test", onclick: test }, "Test connection"),
      h("button", { type: "button", class: "btn btn-sm", id: "ms-tooltest", onclick: toolTest }, "Send a test request (uses inference)"),
      h("button", { type: "button", class: "btn btn-primary btn-sm", id: "ms-apply", onclick: apply }, "Use this setup"),
      h("button", { type: "button", class: "btn btn-sm", id: "ms-forget", onclick: forget }, "Forget saved keys"),
      keysLink),
    results);
}
