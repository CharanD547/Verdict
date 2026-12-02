/**
 * Section 3: Scroll-Driven Version Timeline with STALE Break & Hover Dimming
 */
export function initTimelineSection({ trackEl, stopEls, reducedMotion = false }) {
  if (!trackEl) return () => {};

  function updateProgress() {
    const rect = trackEl.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const raw = (vh * 0.62 - rect.top) / Math.max(200, rect.height);
    const p = reducedMotion ? 0.65 : Math.max(0.04, Math.min(0.96, raw));
    trackEl.style.setProperty('--progress', p.toFixed(4));
  }

  stopEls.forEach((stop) => {
    stop.addEventListener('pointerenter', () => {
      trackEl.dataset.dimming = 'true';
      stop.classList.add('is-hovered');
    });
    stop.addEventListener('pointerleave', () => {
      stop.classList.remove('is-hovered');
      if (!trackEl.querySelector('.timeline-stop.is-hovered')) {
        delete trackEl.dataset.dimming;
      }
    });
  });

  updateProgress();
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);

  return () => {
    window.removeEventListener('scroll', updateProgress);
    window.removeEventListener('resize', updateProgress);
  };
}
