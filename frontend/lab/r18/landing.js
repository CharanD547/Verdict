/* The original production film is the default introduction.
 * Playback is explicit and reversible; reduced-motion users get the still. */
const film = document.getElementById("film");
const toggle = document.querySelector('[data-film="toggle"]');
const replay = document.querySelector('[data-film="replay"]');
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

function paint() {
  if (!film || !toggle) return;
  const playing = !film.paused && !film.ended;
  toggle.textContent = playing ? "Pause" : "Play";
  toggle.setAttribute("aria-pressed", String(playing));
}

if (film) {
  if (reduced.matches) {
    film.removeAttribute("autoplay");
    paint();
  } else {
    film.play().catch(() => paint());
  }
  film.addEventListener("play", paint);
  film.addEventListener("pause", paint);
  film.addEventListener("ended", paint);
  toggle?.addEventListener("click", () => {
    if (film.paused) film.play().catch(() => paint());
    else film.pause();
  });
  replay?.addEventListener("click", () => {
    film.currentTime = 0;
    film.play().catch(() => paint());
  });
  // The film is atmosphere, not a background that keeps decoding off-screen.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && !film.paused) film.pause();
    }, { threshold: 0.05 }).observe(film);
  }
}

reduced.addEventListener?.("change", () => {
  if (reduced.matches) film?.pause();
  paint();
});
