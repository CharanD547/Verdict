import Lenis from 'lenis';
import { ClosingInstrumentScene } from './hero-instrument.js';
import { initContourBackdrop } from './backdrop.js';
import { initRouteSection } from './route-section.js';
import { initTimelineSection } from './timeline-section.js';
import { ClosingFilmController } from './film-controller.js';

async function boot() {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue cleanly
    }
  }

  const params = new URLSearchParams(window.location.search);
  const reducedMotion = Boolean(
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    params.has('still') ||
    (window.location.hash && window.location.hash.length > 1)
  );

  if (reducedMotion) {
    document.documentElement.dataset.reducedMotion = 'true';
  }

  // 1. 3D Brass Micrometer Hero Instrument
  const heroCanvas = document.getElementById('hero-canvas');
  const instrument = new ClosingInstrumentScene(heroCanvas, {
    reducedMotion,
    onReady: () => {
      document.documentElement.dataset.heroReady = 'true';
    },
  });
  instrument.startLoop();

  // 2. Topographic Contours (Hero + Parchment Journal)
  initContourBackdrop(document.getElementById('hero-contours'), { dark: true, reducedMotion });
  initContourBackdrop(document.getElementById('journal-contours'), { dark: false, reducedMotion });

  // 3. Film Choreography Controller
  const film = new ClosingFilmController({
    instrument,
    staticMode: reducedMotion,
  });

  // Expose deterministic inspection hook for automated frame capture
  window.__setFilmTime = (sec) => {
    film.playing = false;
    if (film.rafId) cancelAnimationFrame(film.rafId);
    film.elapsed = sec;
    film.applyAtTime(sec);
  };

  // 4. Lenis Smooth Scroll + Sticky Hero Recede
  const heroStage = document.getElementById('hero-stage');
  let lenis = null;

  function onScrollUpdate() {
    const vh = window.innerHeight || 900;
    const y = window.scrollY || window.pageYOffset || 0;
    const recede = Math.max(0, Math.min(1, y / vh));
    instrument.setScrollProgress(recede);

    if (heroStage && window.innerWidth >= 860 && !reducedMotion) {
      const scale = 1 - recede * 0.045;
      const opacity = 1 - recede * 0.72;
      heroStage.style.transform = `scale(${scale.toFixed(4)})`;
      heroStage.style.opacity = opacity.toFixed(4);
    } else if (heroStage) {
      heroStage.style.transform = '';
      heroStage.style.opacity = '';
    }
  }

  if (!reducedMotion) {
    lenis = new Lenis({
      duration: 1.05,
      easing: (x) => Math.min(1, 1.001 - Math.pow(2, -10 * x)),
      smoothWheel: true,
    });
    const raf = (time) => {
      lenis.raf(time);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
    lenis.on('scroll', onScrollUpdate);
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
      if (lenis) {
        lenis.scrollTo(target, { offset: -24 });
      } else {
        target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
      }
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
