// Boots the agent runtime on the public closing desk and fills the static case overview.
// The runtime runs in this browser on the visitor's own model key; it is copied unchanged from
// the pinned Cognizant agentify-website skill (see runtime/README.md and LICENSE.txt).

const siteBase = new URL("./", import.meta.url).href;

export class AssistantMount {
  static engine = null;

  /**
   * True when the chat needs the visitor's own key before it can answer. Same test as the
   * runtime's "API key required" badge.
   */
  static needsKey(engine) {
    return !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  }

  static async start() {
    const status = document.querySelector("#assistant-status");
    void AssistantMount.loadOverview();
    try {
      // Load the runtime here, so a missing or broken runtime is reported too.
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      status.textContent = AssistantMount.needsKey(booted.engine)
        ? "Assistant needs your AI provider key. Add it in AI model settings below. Your key stays in this browser."
        : "Assistant connected. It reads synthetic cases from this server and cannot change anything.";
      return booted.engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = "The assistant could not load. You can still read the synthetic case overview above.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /** Fills the case list and capability list from the public read-only endpoints. */
  static async loadOverview() {
    const casesList = document.querySelector("#public-cases");
    const capsList = document.querySelector("#public-capabilities");
    try {
      const [casesRes, capsRes] = await Promise.all([
        fetch(new URL("../v1/public/cases", siteBase), { cache: "no-store", credentials: "omit" }),
        fetch(new URL("../v1/public/capabilities", siteBase), { cache: "no-store", credentials: "omit" }),
      ]);
      const cases = await casesRes.json();
      const caps = await capsRes.json();
      AssistantMount.fillCases(casesList, cases.items || []);
      AssistantMount.fillCapabilities(capsList, caps.items || []);
    } catch (error) {
      if (casesList) AssistantMount.replaceChildren(casesList, [AssistantMount.note("Case list unavailable. Start the server with the synthetic demo data.")]);
      if (capsList) AssistantMount.replaceChildren(capsList, [AssistantMount.note("Capability list unavailable.")]);
      console.error("Public case overview failed", error);
    }
  }

  static fillCases(list, items) {
    if (!list) return;
    if (!items.length) {
      AssistantMount.replaceChildren(list, [AssistantMount.note("No synthetic cases are loaded on this server. Start it with the synthetic demo data.")]);
      return;
    }
    AssistantMount.replaceChildren(list, items.map((item) => {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = item.case_ref;
      const meta = document.createElement("span");
      meta.textContent = `${item.readiness} · v${item.version}`;
      li.append(code, meta);
      return li;
    }));
  }

  static fillCapabilities(list, items) {
    if (!list) return;
    if (!items.length) {
      AssistantMount.replaceChildren(list, [AssistantMount.note("No public capabilities are available without synthetic case data.")]);
      return;
    }
    AssistantMount.replaceChildren(list, items.map((item) => {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = item.name;
      li.append(code);
      return li;
    }));
  }

  static note(text) {
    const li = document.createElement("li");
    li.className = "note-item";
    li.textContent = text;
    return li;
  }

  static replaceChildren(node, children) {
    if (node) node.replaceChildren(...children);
  }
}

window.AssistantMount = AssistantMount;
await AssistantMount.start();
