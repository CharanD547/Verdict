"use strict";

const root = document.documentElement;
const stage = document.querySelector(".stage");
const runway = document.querySelector(".runway");
const film = document.querySelector(".film");
const filmControl = document.querySelector(".film-control");
const canvas = document.querySelector(".explosion");
const context = canvas.getContext("2d", { alpha: false });
const markers = document.querySelector(".part-markers");
const separation = document.querySelector("#separation");
const readout = document.querySelector(".scrubber output");
const legendIndex = document.querySelector(".legend-index");
const legendText = document.querySelector(".legend-text");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const stillMode = new URLSearchParams(location.search).has("still");
const frameCount = 40;
const frames = new Map();
const filmSource = "media/opening0001-0120.mp4";
let filmTick = 0;
let scrollTick = 0;
let loadTimer = 0;
let playAttempt = 0;
let wantsFilm = false;
let shownFrame = -1;
let requiredFrame = 0;
let bounds = { start: 0, length: 1 };

const clamp = value => Math.min(1, Math.max(0, value));
function ease(value) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

function filmTime(seconds) {
  const reveal = ease((seconds - 3.55) / 1.25);
  stage.style.setProperty("--reveal", reveal);
  stage.style.setProperty("--overlap", seconds >= 4.8 ? 1 : 0);
  const beat = seconds < .9 ? 0 : seconds < 2.2 ? 1 : seconds < 3.5 ? 2 : 3;
  if (legendIndex.dataset.beat === String(beat)) return;
  legendIndex.dataset.beat = beat;
  legendIndex.textContent = "0" + (beat + 1) + " /";
  legendText.textContent = [
    "Material study", "Participant convergence", "$495 Box A exception · release held", "The Closing Engine",
  ][beat];
}

function updateFilm() {
  filmTime(film.currentTime);
  if (!film.paused && !film.ended) filmTick = requestAnimationFrame(updateFilm);
}

function setFilmLabel(label, symbol) {
  filmControl.replaceChildren(document.createTextNode(label + " "));
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = symbol;
  filmControl.append(icon);
}

function settle(naturalEnd = false) {
  ++playAttempt;
  wantsFilm = false;
  clearTimeout(loadTimer);
  cancelAnimationFrame(filmTick);
  film.pause();
  root.dataset.state = "settled";
  stage.style.setProperty("--reveal", 1);
  stage.style.setProperty("--overlap", 1);
  film.classList.toggle("handoff", naturalEnd === true);
  setFilmLabel("Replay film", "↺");
}

async function playFilm() {
  if (motion.matches || stillMode) return;
  wantsFilm = true;
  film.classList.remove("handoff");
  const attempt = ++playAttempt;
  if (!film.getAttribute("src")) film.src = filmSource;
  film.currentTime = 0;
  film.muted = true;
  clearTimeout(loadTimer);
  setFilmLabel("Skip film", "→");
  loadTimer = setTimeout(() => {
    if (wantsFilm && attempt === playAttempt) settle();
  }, 4500);
  try {
    await film.play();
    if (attempt !== playAttempt) return;
    clearTimeout(loadTimer);
    filmTime(0);
    root.dataset.state = "playing";
    filmTick = requestAnimationFrame(updateFilm);
  } catch {
    if (attempt === playAttempt) settle();
  }
}

function frameLocation(index) {
  return "media/section-" + String(index).padStart(2, "0") + ".webp";
}

function frameImage(index) {
  if (frames.has(index)) return frames.get(index);
  const image = new Image();
  image.decoding = "async";
  image.src = frameLocation(index);
  const ready = image.decode().then(() => image, () => null);
  frames.set(index, ready);
  return ready;
}

function placeMarkers(index) {
  const points = window.engineAnchors?.[index];
  markers.hidden = !points || index < 12;
  if (markers.hidden) return;
  const stageBounds = stage.getBoundingClientRect();
  const art = canvas.getBoundingClientRect();
  const scale = Math.max(art.width / canvas.width, art.height / canvas.height);
  const width = canvas.width * scale;
  const height = canvas.height * scale;
  Array.from(markers.children).forEach((marker, part) => {
    const [u,v] = points[part];
    const x = art.left - stageBounds.left + (art.width-width)/2 + u*width;
    const y = art.top - stageBounds.top + (art.height-height)/2 + v*height;
    marker.hidden = x < 23 || x > stageBounds.width - 45 || y < 70 || y > stageBounds.height-95;
    marker.style.left = x + "px";
    marker.style.top = (y-22) + "px";
  });
}

async function showFrame(index) {
  if (!context || index === 0 || shownFrame === index) {
    if (index === 0) {
      canvas.removeAttribute("data-ready");
      shownFrame = -1;
    }
    placeMarkers(index);
    return;
  }
  const image = await frameImage(index);
  if (!image || index !== requiredFrame) return;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  canvas.dataset.ready = "";
  canvas.dataset.frame = index;
  shownFrame = index;
  placeMarkers(index);
}

async function warmFrames() {
  // Work outward from the handoff. Only four decodes run simultaneously.
  for (let first = 1; first <= frameCount; first += 4) {
    if (motion.matches || stillMode) return;
    await Promise.all(Array.from({length: Math.min(4, frameCount-first+1)}, (_, offset) => frameImage(first + offset)));
  }
}

function measure() {
  bounds = {
    start: runway.getBoundingClientRect().top + window.scrollY,
    length: Math.max(1, runway.offsetHeight - stage.offsetHeight),
  };
}

function drawScroll() {
  scrollTick = 0;
  const progress = clamp((window.scrollY - bounds.start) / bounds.length);
  if (progress > .01 && wantsFilm) settle();
  if (progress > .01) film.classList.remove("handoff");
  const scrolled = progress > .065;
  root.dataset.scrolled = String(scrolled);
  stage.style.setProperty("--scroll", progress.toFixed(4));
  const panel = scrolled ? ease((progress - .065) / .095) : ease((progress - .01) / .055);
  stage.style.setProperty("--panel", panel);
  stage.style.setProperty("--zoomout", ease(progress));
  requiredFrame = Math.round(progress * frameCount);
  separation.value = requiredFrame;
  const label = requiredFrame >= 39 ? "Carriages separated · release held" :
    requiredFrame < 3 ? "Arbiter stopped at boundary" : "Inspecting the carriage travel";
  if (readout.value !== label) readout.value = label;
  separation.setAttribute("aria-valuetext", Math.round(requiredFrame / frameCount * 100) + "% separated. Release held.");
  showFrame(requiredFrame);
}

function scheduleScroll() {
  if (!scrollTick && !motion.matches && !stillMode) scrollTick = requestAnimationFrame(drawScroll);
}

function changeMotion() {
  const reduced = motion.matches || stillMode;
  root.classList.toggle("is-reduced", reduced);
  filmControl.hidden = reduced;
  document.querySelector(".scrubber").hidden = reduced;
  document.querySelector(".explore").setAttribute("href", reduced ? "#static-heading" : "#assembly");
  if (reduced) {
    settle();
    root.dataset.scrolled = "false";
    stage.style.setProperty("--scroll", 0);
    stage.style.setProperty("--panel", 0);
    stage.style.setProperty("--zoomout", 0);
    requiredFrame = 0;
    showFrame(0);
  }
  measure();
  scheduleScroll();
}

filmControl.addEventListener("click", () => {
  if (wantsFilm) {
    settle();
  } else {
    window.scrollTo({top: 0, behavior: "instant"});
    playFilm();
  }
});
film.addEventListener("ended", () => settle(true));
film.addEventListener("error", () => settle());
film.addEventListener("animationend", () => film.classList.remove("handoff"));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && wantsFilm) settle();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && wantsFilm) settle();
});
window.addEventListener("scroll", scheduleScroll, {passive: true});
window.addEventListener("resize", () => { measure(); scheduleScroll(); });
motion.addEventListener("change", changeMotion);
separation.addEventListener("input", () => {
  const progress = Number(separation.value) / frameCount;
  window.scrollTo({top: bounds.start + bounds.length * progress, behavior: "instant"});
});

changeMotion();
if (!motion.matches && !stillMode) {
  if (window.scrollY < 10 && !location.hash) playFilm();
  else settle();
  // Poster and decode take priority over the scroll image sequence.
  window.addEventListener("load", () => setTimeout(warmFrames, 1900), {once: true});
}
