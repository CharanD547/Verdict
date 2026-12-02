(() => {
  "use strict";
  const root = document.documentElement;
  root.classList.remove("no-js");
  root.classList.add("js");

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const status = document.querySelector("[data-state-status]");

  function setState(group, button) {
    const stage = document.querySelector(button.dataset.target || ".render-stage");
    if (!stage) return;
    const state = button.dataset.state;
    group.querySelectorAll("button").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    stage.querySelectorAll("img[data-state]").forEach((image) => {
      image.classList.toggle("active", image.dataset.state === state);
    });
    const canvas = stage.querySelector("canvas");
    if (canvas) canvas.dataset.state = state;
    const label = button.textContent.trim();
    if (status) status.textContent = `${label}. Funding never available; independent human authorization required.`;
    stage.dispatchEvent(new CustomEvent("grandprix:state", { detail: { state, label }, bubbles: true }));
    document.documentElement.dataset.grandprixState = state;
  }

  document.querySelectorAll(".state-switch").forEach((group) => {
    group.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (button && group.contains(button)) setState(group, button);
    });
  });

  document.querySelectorAll("[data-motion-reset]").forEach((button) => {
    button.addEventListener("click", () => {
      const group = document.querySelector(".state-switch");
      if (!group) return;
      const first = group.querySelector("button");
      if (first) setState(group, first);
      if (status) status.textContent = "Mechanism replayed. No automatic funding; independent human authorization required.";
    });
  });

  document.querySelectorAll(".skip-link").forEach((link) => {
    link.addEventListener("click", (event) => {
      const target = document.querySelector(link.getAttribute("href") || "#workspace");
      if (!target) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    });
  });

  document.documentElement.dataset.reducedMotion = String(reducedMotion);
})();
