// "The Closing Engine" film, ~7 s, homepage only. The film is a pure function of time: apply(t).
// Beats: masthead 0-1 | count-up $495 -> $120 -> $615 (1-3.4) | lead 3.4-5.2 | ledger + halftone plate 5.2-7.
// Count-up lives ONLY here. The workspace ledger never animates a figure. Reduced motion = settled static page.
import { fmtCents, sum, MINUS, esc } from "../workspace/js/money.js";
import { computeTolerances } from "../workspace/js/compute.js";
import { drawInstrument, drawHalftone } from "../assets/instrument.js";
import { stateMark } from "../workspace/js/marks.js";

const DUR = 7.0;
const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const still = q.get("still");                                   // "first" | "settled" (deterministic captures)
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrow = matchMedia("(max-width: 960px)");
const body = document.body;
if (reduced) body.dataset.motion = "reduced";
if (still) body.dataset.still = still;

// ---- safe return path for "Replay intro" from the workspace ------------------------------------------------
function returnPath() {
  let r = q.get("return");
  try { r = r || sessionStorage.getItem("b-return"); } catch { /* ignore */ }
  if (r && /^\/[^/\\]/.test(r) && r.includes("/workspace/")) return r;
  return null;
}
const ret = returnPath();
if (ret) { $("#open").href = ret; $("#open").textContent = "Back to where you were →"; }

// ---- figures come from fixtures through the same code as the workspace -----------------------------------------
let F = null, mount = null, shaderMode = "none";
const ease = (x) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
const clamp01 = (x) => Math.min(Math.max(x, 0), 1);

async function load() {
  const data = await fetch("data/loans.json").then((r) => r.json());
  const loan = data.loans.find((l) => l.id === "loan-demo-001");
  const c = computeTolerances(loan);
  F = { c, loan };
  // typeset LE vs CD mini-table (real <table>)
  const o = loan.fee_lines.find((l) => l.tolerance === "zero");
  const rows = [
    ["Origination (Box A)", o.le_cents, o.cd_cents],
    ["10% bucket, three lines", c.bucketLe, c.bucketCd],
  ];
  $("#f-tbody").innerHTML = rows.map((r, i) => `<tr class="rv" data-at="${5.5 + i * 0.4}"><td>${r[0]}</td><td class="num fig">${fmtCents(r[1])}</td><td class="num fig">${fmtCents(r[2])}</td><td class="num fig neg">${fmtCents(r[2] - r[1], { plus: true })}</td></tr>`).join("")
    + `<tr class="rv total" data-at="6.3"><td>Cure held</td><td class="num fig" colspan="3">${fmtCents(c.boxA)} + ${fmtCents(c.bucketExcess)} = ${fmtCents(c.cureTotal)}</td></tr>`;
  $("#f-slugs").innerHTML = [["LE-V1", "observed"], ["CD-V2", "observed"], ["CURE-HELD", "awaiting_authorization"]]
    .map(([s, st], i) => `<li class="rv" data-at="${6.0 + i * 0.3}"><span class="slug">${s}</span>${stateMark(st)}</li>`).join("");
  $("#f-fc").textContent = fmtCents(c.fcUnderstatement);
}

// ---- halftone plate: Paper Shaders dot screen over our own instrument drawing ------------------------------------
async function setupPlate() {
  const host = $("#shader");
  const dark = false; /* shader dots follow darkness of the source: always draw black-on-white, colours map to ink/ground */
  const cs = getComputedStyle(document.documentElement);
  const ink = cs.getPropertyValue("--ink").trim(), ground = cs.getPropertyValue("--paper-2").trim();
  try {
    const src = document.createElement("canvas"); src.width = 840; src.height = 650;
    drawInstrument(src.getContext("2d"), src.width, src.height, { ink: "#000", paper: "#fff" });
    const img = new Image(); img.src = src.toDataURL("image/png"); await img.decode();
    if (!window.PaperHalftone) throw new Error("paper shaders bundle missing");
    mount = window.PaperHalftone.mount(host, img, { colorFront: ink, colorBack: ground, size: 0.19, radius: 1.15, contrast: 0.85, grid: "hex" });
    shaderMode = "paper-shaders";
  } catch (e) {
    console.warn("Paper Shaders unavailable, using canvas halftone", e);
    const cv = document.createElement("canvas"); cv.style.width = "100%"; cv.style.height = "100%"; host.appendChild(cv);
    drawHalftone(cv, { cell: 7, dot: ink, ground }); shaderMode = "canvas-fallback";
  }
  body.dataset.plate = shaderMode;
}

// ---- timeline -------------------------------------------------------------------------------------------------
const revealers = () => [...document.querySelectorAll(".rv")];
let lastSize = -1, lastBeat = "";
function apply(t) {
  if (!F) return;
  const c = F.c;
  const fig = (name, to, t0, d) => {
    const el = $(`[data-fig="${name}"]`), p = clamp01((t - t0) / d);
    el.textContent = fmtCents(Math.round(to * ease(p)));          // integer cents at every frame
    el.classList.toggle("pending", p === 0); el.classList.toggle("done", p === 1);
  };
  fig("a", c.boxA, 1.0, 0.9); fig("b", c.bucketExcess, 1.9, 0.7); fig("c", c.cureTotal, 2.6, 0.8);
  const sumEl = $("#f-sum");
  sumEl.innerHTML = t >= 3.5 ? `${fmtCents(c.boxA)} + ${fmtCents(c.bucketExcess)} = ${fmtCents(sum(c.boxA, c.bucketExcess))}` : "&nbsp;";
  $("#f-sep").classList.toggle("rv", true); $("#f-sep").dataset.at = "4.0";
  // lead: kicker is always there; headline 3.4, deck 4.2, byline 4.8
  for (const [id, at] of [["#h-lead", 3.4], ["#d-lead", 4.2], ["#b-lead", 4.8]]) { const el = $(id); el.classList.add("rv", "ghost"); el.dataset.at = at; }
  for (const el of revealers()) el.classList.toggle("in", t >= Number(el.dataset.at || 0));
  if (mount) { const size = 0.19 - 0.115 * ease(clamp01(t / DUR)); if (Math.abs(size - lastSize) > 0.002 || t >= DUR) { mount.set({ size }); lastSize = size; } }
  // narrow screens: follow the story down the page (never when reduced motion or the reader has taken over)
  const beat = t < 3.4 ? "figs" : t < 5.2 ? "lead" : "ledger";
  if (beat !== lastBeat) { lastBeat = beat; if (narrow.matches && !reduced && !userScrolled && !still && t > 0.5) followBeat(beat); }
  body.dataset.t = t.toFixed(2);
}
let userScrolled = false;
["wheel", "touchstart", "keydown"].forEach((ev) => addEventListener(ev, () => { userScrolled = true; }, { passive: true }));
function followBeat(beat) {
  const target = beat === "figs" ? $(".f-figs") : beat === "lead" ? $(".f-lead") : $("#f-table");
  const y = target.getBoundingClientRect().top + scrollY - 70;
  scrollTo({ top: Math.max(0, y), behavior: "smooth" });
}

let raf = 0, t0 = 0;
function play() {
  cancelAnimationFrame(raf);
  userScrolled = false; scrollTo(0, 0);
  body.dataset.state = "playing";
  $("#replay").disabled = false;
  t0 = performance.now();
  const tick = (now) => {
    const t = (now - t0) / 1000;
    apply(Math.min(t, DUR));
    if (t < DUR) raf = requestAnimationFrame(tick); else settle();
  };
  apply(0); raf = requestAnimationFrame(tick);
}
function settle() {
  cancelAnimationFrame(raf);
  apply(DUR + 1);
  body.dataset.state = "settled";
}
function first() { cancelAnimationFrame(raf); apply(0); body.dataset.state = "first"; }

$("#skip").addEventListener("click", settle);
$("#replay").addEventListener("click", () => { if (reduced) return; apply(0); play(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && body.dataset.state === "playing") settle(); });

(async function boot() {
  await Promise.all([load(), document.fonts ? document.fonts.ready : Promise.resolve()]);
  await setupPlate();
  if (reduced || still === "settled") { settle(); if (reduced) { $("#replay").disabled = true; $("#replay").title = "Replay is unavailable while reduced motion is on"; $("#replay").textContent = "Replay (motion off)"; } return; }
  if (still === "first") return first();
  play();
})();
