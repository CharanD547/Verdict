import { boot } from "./core/shell.js";
import { esc } from "./core/components.js";

boot().catch((error) => {
  console.error(error);
  document.body.innerHTML = `<main class="main"><div class="notice notice--danger"><h3>The workspace failed to start</h3><p>${esc(error.message)}</p></div></main>`;
});
