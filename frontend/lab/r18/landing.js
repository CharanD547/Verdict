/* The original production film introduces the instrument once.
 *
 * An authenticated visitor is not made to watch the introduction again: the
 * film settles to its poster frame and the primary control continues into the
 * workspace. Playback is always explicit and reversible, and reduced-motion
 * users receive the still.
 */
import { api } from "./lib/api.js";

const film = document.getElementById("film");
const toggle = document.querySelector('[data-film="toggle"]');
const replay = document.querySelector('[data-film="replay"]');
const enter = document.querySelector("[data-enter]");
const fine = document.querySelector("[data-session-note]");
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

let authenticated = false;

function paint() {
  if (!film || !toggle) return;
  const playing = !film.paused && !film.ended;
  toggle.textContent = playing ? "Pause" : "Play";
  toggle.setAttribute("aria-pressed", String(playing));
}

function settle() {
  film?.pause();
  paint();
}

function play() {
  film?.play().then(paint).catch(paint);
}

async function session() {
  try {
    const me = await api.me();
    if (!me || !me.principal_id) return;
    authenticated = true;
    document.body.dataset.session = "live";
    if (enter) enter.textContent = "Continue to the workspace";
    if (fine) fine.textContent = `Signed in as ${me.display_name || "a member"} · ${me.role.replace(/_/g, " ")}`;
    // No second screening: the film waits on its settling frame.
    settle();
  } catch {
    /* signed out, or the API is not on this origin; the page still introduces */
  }
}

if (film) {
  paint();
  if (!reduced.matches) {
    film.play().catch(paint);
  }
  film.addEventListener("play", paint);
  film.addEventListener("pause", paint);
  film.addEventListener("ended", paint);
  toggle?.addEventListener("click", () => {
    if (film.paused) play();
    else film.pause();
  });
  replay?.addEventListener("click", () => {
    film.currentTime = 0;
    play();
  });
  // The film is atmosphere, not a background that keeps decoding off-screen.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && !film.paused) film.pause();
    }, { threshold: 0.05 }).observe(film);
  }
}

reduced.addEventListener?.("change", () => {
  if (reduced.matches) settle();
  paint();
});

session();
