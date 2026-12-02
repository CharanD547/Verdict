// Mounts the runtime for the interop lab caller. Derived from the agentify-website skill's
// templates/site.js: this page has no actions of its own, so there are no dialogs.

export class AssistantMount {
  static GREETING = "Ask about rooms or stays. I pass the question to the Tidewhistle Guesthouse reference site's agents, which run in this browser on the built-in mock model.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      status.textContent = booted.engine.mockLLM
        ? "Assistant connected. It uses the runtime's built-in mock model."
        : "Assistant connected.";
      const first = document.querySelector("#ns-msgs .ns-msg.bot");
      if (first) first.textContent = AssistantMount.GREETING;
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
