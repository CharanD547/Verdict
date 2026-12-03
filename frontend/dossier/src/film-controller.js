/**
 * Film Controller — 9.0s deterministic choreography around the 3D loan dossier.
 * Beat 1 (0.0-2.0s): closed dossier, full frame, amber raking-light sweep; top bar only.
 * Beat 2 (2.0-4.0s): cover opens, five sections slide out in order (Borrower > Property >
 *                     Underwriting review > Compliance > Closing).
 * Beat 3 (4.0-6.0s): camera settles on COMPLIANCE; $495 / $120 / $615 / APR / separate $495 land
 *                     one at a time (final values only, no count-up).
 * Beat 4 (6.0-8.5s): closing route inks across the CLOSING slip; the crimson HELD stamp is
 *                     replaced by the next-action slip; headline + next-action card arrive.
 * Beat 5 (8.5-9.0s): single settled exit row.
 * All figures are drawn inside the 3D scene. DOM only carries headline, next-action card, exits.
 */
import { FILM_TOTAL_SECONDS, TIMES } from './film-timing.js';

export class ClosingFilmController {
  constructor({ instrument, video, still, staticMode = false }) {
    this.instrument = instrument;
    this.video = video;
    this.still = still;
    this.TOTAL_SECONDS = FILM_TOTAL_SECONDS;
    this.staticMode = staticMode;
    this.elapsed = staticMode ? this.TOTAL_SECONDS : 0.0;
    this.playing = !staticMode;
    this.rafId = null;

    this.body = document.body;
    this.decisionLeftEl = document.getElementById('film-decision-left');
    this.nextActionEl = document.getElementById('next-action-card');
    this.exitsEl = document.getElementById('film-exits');
    this.skipBtn = document.getElementById('btn-skip-film');
    this.replayBtn = document.getElementById('btn-replay-film');

    this.applyAtTime(this.elapsed);
    this.bindControls();
    if (this.video) {
      this.video.addEventListener('ended', () => this.skipToEnd());
      this.video.addEventListener('error', () => {
        this.staticMode = true;
        this.replayBtn.hidden = true;
        this.skipToEnd();
      });
    }

    if (this.playing) {
      this.start();
    } else {
      this.showStill();
    }
  }

  bindControls() {
    if (this.skipBtn) {
      this.skipBtn.addEventListener('click', () => {
        if (this.body.dataset.settled !== 'true') {
          this.skipToEnd();
          document.getElementById('btn-open-workspace').focus();
        }
      });
    }
    if (this.replayBtn) {
      this.replayBtn.addEventListener('click', () => this.replay());
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.body.dataset.settled !== 'true') {
        this.skipToEnd();
      }
    });
  }

  applyAtTime(tSec) {
    const t = Math.max(0, Math.min(this.TOTAL_SECONDS, tSec));

    const beat = t < 2.0 ? 1 : t < 4.0 ? 2 : t < 6.0 ? 3 : t < TIMES.exits ? 4 : 5;
    const settled = t >= TIMES.exits;
    const set = (el, key, value) => {
      if (el && el.dataset[key] !== value) el.dataset[key] = value;
    };
    set(this.body, 'beat', String(beat));
    set(this.body, 'settled', String(settled));

    if (this.instrument) {
      this.instrument.setFilmTime(t);
      this.instrument.renderOnce();
    }

    // Decision: headline + next-action card arrive as the HELD stamp is replaced
    const showDecision = t >= TIMES.decisionStart;
    set(this.decisionLeftEl, 'visible', String(showDecision));
    set(this.nextActionEl, 'visible', String(showDecision));
    set(this.exitsEl, 'visible', String(settled));

    const instrument = this.instrument;
    window.__closingFilm = {
      time: Number(t.toFixed(3)),
      beat,
      settled,
      staticMode: this.staticMode,
      renderCount: this.instrument ? this.instrument.renderCount : 0,
      get instrumentBounds() { return instrument?.getProjectedBounds() ?? null; },
    };
  }

  showStill() {
    if (!this.video) return;
    this.video.pause();
    this.video.hidden = true;
    this.still.hidden = false;
  }

  start() {
    this.playing = true;
    if (this.instrument) this.instrument.playing = true;
    if (this.video) {
      this.video.hidden = false;
      this.still.hidden = true;
      this.video.play().catch(() => {
        if (this.playing) this.skipToEnd();
      });
    }
    const startedAt = performance.now();
    const step = (now) => {
      if (!this.playing) return;
      const time = this.video ? this.video.currentTime : (now - startedAt) * 0.001;
      const elapsed = Math.min(this.TOTAL_SECONDS, time);
      if (elapsed >= this.TOTAL_SECONDS) {
        this.skipToEnd();
        return;
      }
      if (elapsed !== this.elapsed) {
        this.elapsed = elapsed;
        this.applyAtTime(elapsed);
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  skipToEnd() {
    this.playing = false;
    if (this.instrument) this.instrument.playing = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.elapsed = this.TOTAL_SECONDS;
    this.applyAtTime(this.elapsed);
    this.showStill();
  }

  replay() {
    if (this.staticMode) return;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.elapsed = 0.0;
    if (this.video) this.video.currentTime = 0;
    this.applyAtTime(0.0);
    this.skipBtn.focus({ preventScroll: true });
    this.start();
  }
}
