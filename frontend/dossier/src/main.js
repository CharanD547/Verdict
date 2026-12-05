import { initContourBackdrop } from './backdrop.js';
import { initRouteSection } from './route-section.js';
import { initTimelineSection } from './timeline-section.js';
import { ClosingFilmController } from './film-controller.js';

async function loadCanvasFonts() {
  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.all([
        document.fonts.load('600 40px Inter'),
        document.fonts.load('500 40px Inter'),
        document.fonts.load('400 40px Inter'),
        document.fonts.load('500 40px \"IBM Plex Mono\"'),
        document.fonts.load('600 76px \"Cormorant Garamond\"'),
        document.fonts.load('italic 600 76px \"Cormorant Garamond\"'),
        document.fonts.load('italic 500 56px \"Cormorant Garamond\"'),
      ]);
      await document.fonts.ready;
    } catch {
      // continue cleanly
    }
  }
}

async function boot() {
  const masthead = document.querySelector('.topbar');
  const syncMasthead = () => document.documentElement.style.setProperty(
    '--masthead-height', `${Math.ceil(masthead.getBoundingClientRect().height)}px`
  );
  syncMasthead();
  new ResizeObserver(syncMasthead).observe(masthead);

  const params = new URLSearchParams(window.location.search);
  // Return navigation: the workspace passes the route it replayed from in ?next=.
  // Only a canonical client-side workspace route is honoured; anything else stays on /workspace/.
  const next = params.get('next') || '';
  const returnTo = /^\/workspace\/(?:\?[^#\u0000-\u0020\\]*)?#\/[^\u0000-\u0020\\]*(?![\s\S])/.test(next);
  if (returnTo) {
    document.querySelectorAll('a[href="/workspace/"]').forEach((a) => { a.href = next; });
  }
  const reducedMotion = Boolean(
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    params.has('still') ||
    (window.location.hash && window.location.hash.length > 1)
  );

  if (reducedMotion) {
    document.documentElement.dataset.reducedMotion = 'true';
  }

  // The rendered film is the default. Keep the original scene available for inspection.
  const heroCanvas = document.getElementById('hero-canvas');
  const video = document.getElementById('hero-video');
  const still = document.getElementById('hero-still');
  const live = params.has('live');
  let instrument = null;
  if (live) {
    if (heroCanvas.getContext('webgl2', {
      alpha: true, antialias: true, depth: true, powerPreference: 'high-performance',
    })) {
      const [{ ClosingDossierScene }] = await Promise.all([
        import('./hero-dossier.js'),
        loadCanvasFonts(),
      ]);
      instrument = new ClosingDossierScene(heroCanvas, { reducedMotion });
    } else {
      document.documentElement.dataset.heroFallback = 'true';
    }
  } else {
    const profile = matchMedia('(max-width: 860px)').matches ? 'mobile' : 'desktop';
    const base = `./assets/film/${profile}`;
    heroCanvas.hidden = true;
    still.addEventListener('error', () => {
      document.documentElement.dataset.heroFallback = 'true';
      film.skipToEnd();
    });
    still.src = `${base}-settled.jpg`;
    if (!reducedMotion) {
      video.poster = `${base}-start.jpg`;
      video.src = `${base}.mp4`;
    }
  }
  window.__dossier = instrument;

  initContourBackdrop(document.getElementById('hero-contours'), { dark: true });
  initContourBackdrop(document.getElementById('journal-contours'), { dark: false });

  const film = new ClosingFilmController({
    instrument,
    video: live ? null : video,
    still,
    staticMode: reducedMotion || (live && !instrument),
  });
  document.getElementById('btn-replay-film').hidden = film.staticMode;
  document.documentElement.dataset.heroReady = 'true';

  // Expose deterministic inspection hook for automated frame capture
  window.__setFilmTime = (sec) => {
    film.playing = false;
    if (instrument) instrument.playing = false;
    if (film.rafId) cancelAnimationFrame(film.rafId);
    film.elapsed = sec;
    film.applyAtTime(sec);
  };

  // Recede with the page while letting the browser handle scrolling.
  const heroStage = document.getElementById('hero-stage');

  function onScrollUpdate() {
    const vh = window.innerHeight || 900;
    const y = window.scrollY || window.pageYOffset || 0;
    const recede = Math.max(0, Math.min(1, y / vh));
    instrument?.setScrollProgress(recede);

    if (heroStage && window.innerWidth > 860 && !film.staticMode) {
      const scale = 1 - recede * 0.045;
      const opacity = 1 - recede * 0.72;
      heroStage.style.transform = `scale(${scale.toFixed(4)})`;
      heroStage.style.opacity = opacity.toFixed(4);
    } else if (heroStage) {
      heroStage.style.transform = '';
      heroStage.style.opacity = '';
    }
  }

  window.addEventListener('scroll', onScrollUpdate, { passive: true });
  onScrollUpdate();

  // Anchor smooth scroll links
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href').slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      film.skipToEnd();
      target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    });
  });

  // 5. Scroll Sections
  initRouteSection({
    sectionEl: document.getElementById('route'),
    latticeCanvas: document.getElementById('route-lattice'),
    inkPathEl: document.getElementById('route-svg-ink'),
    stationEls: Array.from(document.querySelectorAll('.station-card')),
    reducedMotion,
  });

  initTimelineSection({
    trackEl: document.getElementById('timeline-track'),
    stopEls: Array.from(document.querySelectorAll('.timeline-stop')),
    reducedMotion,
  });
}

boot();
