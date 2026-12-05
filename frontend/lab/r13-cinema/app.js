/* Round 13 stage: film + settled typography. No framework, no backend. */
(() => {
  'use strict';

  const candidates = {
    a: {
      eyebrow: 'ROUND 13 · DOSSIER REMASTERED',
      title: 'The dossier,<br><em>opened.</em>',
      deck: 'A physical closing package for specimen M-495. Five sections, one $615 cure, and a release that waits for an independent human.',
      caption: 'A physical closing package. A synthetic record. No release.',
      filmId: 'CANDIDATE A',
      shortLabel: 'A / DOSSIER',
      videoLabel: 'Cinematic introduction for Candidate A, Dossier Remastered: the dossier, opened. Specimen M-495.',
      desktop: 'media/a-desktop.mp4',
      portrait: 'media/a-portrait.mp4',
      posterDesktop: 'posters/a-desktop.jpg',
      posterPortrait: 'posters/a-portrait.jpg'
    },
    b: {
      eyebrow: 'ROUND 13 · THE HANGING RECORD',
      title: 'The record,<br><em>still held.</em>',
      deck: 'A monumental archive of suspended evidence converges on one red-threaded closing record. The discrepancies resolve. The authorization does not.',
      caption: 'Evidence converges. The record stays in the light. The release does not.',
      filmId: 'CANDIDATE B',
      shortLabel: 'B / ARCHIVE',
      videoLabel: 'Cinematic introduction for Candidate B, The Hanging Record: the record, still held. Specimen M-495.',
      desktop: 'media/b-desktop.mp4',
      portrait: 'media/b-portrait.mp4',
      posterDesktop: 'posters/b-desktop.jpg',
      posterPortrait: 'posters/b-portrait.jpg'
    }
  };

  const film = document.getElementById('film');
  const settledPoster = document.getElementById('settled-poster');
  const body = document.body;
  const copy = document.getElementById('stage-copy');
  const caption = document.getElementById('stage-caption');
  const captionText = document.getElementById('stage-caption-text');
  const filmId = document.getElementById('film-id-candidate');
  const filmLabel = document.getElementById('film-candidate-label');
  const progress = document.querySelector('.film-progress');
  const progressFill = document.getElementById('progress-fill');
  const filmTime = document.getElementById('film-time');
  const playToggle = document.getElementById('play-toggle');
  const playIcon = playToggle.querySelector('.control-icon');
  const gate = document.getElementById('play-gate');
  const gateButton = document.getElementById('play-gate-button');
  const candidateButtons = [...document.querySelectorAll('.candidate')];
  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const portraitQuery = window.matchMedia('(max-width: 760px), (orientation: portrait) and (max-height: 980px)');
  const forcedReduced = new URLSearchParams(window.location.search).get('motion') === 'off';

  let candidateKey = 'a';
  let reduced = reduceQuery.matches || forcedReduced;
  let userOptedIntoMotion = false;
  let settledStill = false;
  let currentSrc = '';

  function isPortrait() {
    return portraitQuery.matches;
  }

  function mediaFor(key) {
    const item = candidates[key];
    return isPortrait() ? item.portrait : item.desktop;
  }

  function posterFor(key) {
    const item = candidates[key];
    return isPortrait() ? item.posterPortrait : item.posterDesktop;
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
    const whole = Math.floor(seconds);
    return `00:${String(whole).padStart(2, '0')}`;
  }

  function duration() {
    return Number.isFinite(film.duration) && film.duration > 0 ? film.duration : 11.2;
  }

  function showSettledPoster(visible) {
    settledStill = visible;
    settledPoster.classList.toggle('is-visible', visible);
    if (visible) settledPoster.src = posterFor(candidateKey);
  }

  function setSettled(value) {
    body.dataset.settled = value ? 'true' : 'false';
    copy.dataset.visible = value ? 'true' : 'false';
    caption.classList.toggle('is-hidden', value);
  }

  function updateProgress() {
    const total = duration();
    const ratio = settledStill ? 1 : Math.min(1, Math.max(0, (film.currentTime || 0) / total));
    progressFill.style.width = `${(ratio * 100).toFixed(2)}%`;
    progress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    const elapsed = settledStill ? total : Math.min(film.currentTime || 0, total);
    filmTime.textContent = `${formatTime(elapsed)} / ${formatTime(total)}`;
  }

  function updatePlayControl() {
    const paused = film.paused || film.ended;
    playIcon.textContent = paused ? '▶' : 'II';
    playToggle.setAttribute('aria-label', paused ? 'Play film' : 'Pause film');
  }

  function settle() {
    hideGate();
    setSettled(true);
    updateProgress();
    updatePlayControl();
  }

  function showGate() {
    if (body.dataset.settled === 'true') return;
    gate.hidden = false;
    updatePlayControl();
  }

  function hideGate() {
    gate.hidden = true;
  }

  function tryPlay() {
    if (reduced && !userOptedIntoMotion) return;
    hideGate();
    const result = film.play();
    if (result && typeof result.catch === 'function') {
      result.catch(showGate);
    }
  }

  function setSource(key, { preserveTime = false } = {}) {
    const item = candidates[key];
    const next = mediaFor(key);
    const previousTime = preserveTime ? (film.currentTime || 0) : 0;
    const wasPlaying = !film.paused && !film.ended;
    if (next !== currentSrc) {
      currentSrc = next;
      film.classList.add('is-loading');
      const revealFilm = () => film.classList.remove('is-loading');
      film.addEventListener('loadeddata', revealFilm, { once: true });
      film.addEventListener('canplay', revealFilm, { once: true });
      film.src = next;
      film.load();
      if (preserveTime) {
        film.addEventListener('loadedmetadata', () => {
          if (previousTime > 0) film.currentTime = Math.min(previousTime, Math.max(0, duration() - 0.05));
          if (wasPlaying) tryPlay();
        }, { once: true });
      }
    }
    film.poster = posterFor(key);
    film.preload = reduced ? 'none' : 'auto';
    showSettledPoster(false);
    updateProgress();
    updatePlayControl();
  }

  function applyCopy(key) {
    const item = candidates[key];
    document.getElementById('copy-eyebrow').textContent = item.eyebrow;
    document.getElementById('copy-title').innerHTML = item.title;
    document.getElementById('copy-deck').textContent = item.deck;
    captionText.textContent = item.caption;
    filmId.textContent = item.filmId;
    filmLabel.textContent = item.shortLabel;
    film.setAttribute('aria-label', item.videoLabel);
    document.title = `Verdict · Round 13 · ${item.filmId.toLowerCase()} — the closing record`;
  }

  function setCandidate(key) {
    if (!candidates[key]) key = 'a';
    candidateKey = key;
    body.dataset.candidate = key;
    applyCopy(key);
    candidateButtons.forEach((button) => {
      const active = button.dataset.candidate === key;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    setSettled(false);
    hideGate();
    setSource(key);
    film.currentTime = 0;
    updateProgress();
    if (reduced && !userOptedIntoMotion) {
      film.pause();
      film.poster = posterFor(key);
      showSettledPoster(true);
      setSettled(true);
      updateProgress();
      updatePlayControl();
    } else {
      tryPlay();
    }
    const url = new URL(window.location.href);
    url.searchParams.set('candidate', key);
    try { window.history.replaceState({}, '', url); } catch (_) { /* file URLs */ }
  }

  function finishFilm() {
    film.pause();
    showSettledPoster(true);
    try {
      if (film.seekable.length) film.currentTime = Math.max(0, duration() - 0.04);
    } catch (_) { /* metadata not ready; the settled poster carries the frame */ }
    settle();
  }

  function replay() {
    userOptedIntoMotion = true;
    hideGate();
    setSettled(false);
    showSettledPoster(false);
    film.currentTime = 0;
    updateProgress();
    tryPlay();
  }

  function togglePlay() {
    if (film.paused || film.ended) {
      if (settledStill) {
        replay();
        return;
      }
      if (film.ended) film.currentTime = 0;
      showSettledPoster(false);
      if (body.dataset.settled === 'true') setSettled(false);
      userOptedIntoMotion = true;
      tryPlay();
    } else {
      film.pause();
      updatePlayControl();
    }
  }

  film.addEventListener('timeupdate', () => {
    updateProgress();
    const total = duration();
    if (!body.dataset.settled || body.dataset.settled === 'false') {
      if (film.currentTime >= total - 1.55) settle();
    }
  });
  film.addEventListener('loadedmetadata', updateProgress);
  film.addEventListener('durationchange', updateProgress);
  film.addEventListener('play', () => { hideGate(); updatePlayControl(); });
  film.addEventListener('pause', updatePlayControl);
  film.addEventListener('ended', settle);
  film.addEventListener('error', () => { showGate(); updatePlayControl(); });

  candidateButtons.forEach((button) => {
    button.addEventListener('click', () => {
      userOptedIntoMotion = false;
      setCandidate(button.dataset.candidate);
    });
  });

  document.getElementById('skip-film').addEventListener('click', finishFilm);
  document.getElementById('skip-film-control').addEventListener('click', finishFilm);
  document.getElementById('replay-film').addEventListener('click', replay);
  document.getElementById('replay-film-control').addEventListener('click', replay);
  playToggle.addEventListener('click', togglePlay);
  gateButton.addEventListener('click', () => {
    userOptedIntoMotion = true;
    hideGate();
    setSettled(false);
    film.currentTime = 0;
    tryPlay();
  });

  reduceQuery.addEventListener('change', (event) => {
    reduced = event.matches || forcedReduced;
    userOptedIntoMotion = false;
    if (reduced) {
      film.pause();
      setSettled(true);
      film.poster = posterFor(candidateKey);
      showSettledPoster(true);
      updateProgress();
      updatePlayControl();
    } else {
      showSettledPoster(false);
      setCandidate(candidateKey);
    }
  });

  function syncSourceToViewport() {
    const next = mediaFor(candidateKey);
    if (next === currentSrc) return;
    const wasSettled = body.dataset.settled === 'true';
    setSource(candidateKey, { preserveTime: true });
    if (wasSettled) {
      film.pause();
      film.poster = posterFor(candidateKey);
      showSettledPoster(true);
      setSettled(true);
      updateProgress();
      updatePlayControl();
    }
  }

  portraitQuery.addEventListener('change', syncSourceToViewport);
  window.addEventListener('resize', syncSourceToViewport);

  const requested = new URLSearchParams(window.location.search).get('candidate');
  const initial = requested === 'b' ? 'b' : 'a';
  setCandidate(initial);
})();
