// Runs before first paint: choose light (parchment) or dark counterpart. ?theme=dark|light wins, then the saved choice,
// then the OS preference. Does not play the film; the workspace never replays it.
(function () {
  var t = null;
  try { t = new URLSearchParams(location.search).get("theme") || localStorage.getItem("b-theme"); } catch (e) { /* ignore */ }
  if (t !== "dark" && t !== "light") t = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = t;
})();
