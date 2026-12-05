// The release stays invite-only. A local launcher may point to a separate synthetic workspace.
const loopbacks = new Set(["localhost", "127.0.0.1", "[::1]"]);
const configured = window.VERDICT_CONFIG?.demoWorkspaceUrl;
if (configured && loopbacks.has(location.hostname)) {
  try {
    const demo = new URL(configured);
    if (["http:", "https:"].includes(demo.protocol) && loopbacks.has(demo.hostname)
        && !demo.username && !demo.password && demo.pathname === "/workspace/"
        && !demo.search && !demo.hash && demo.origin !== location.origin) {
      document.querySelectorAll("[data-local-demo]").forEach((link) => {
        link.href = demo.href;
        link.hidden = false;
      });
    }
  } catch { /* Invalid local configuration leaves the demo link hidden. */ }
}
