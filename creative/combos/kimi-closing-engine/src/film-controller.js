/**
 * Film Controller — 8.5s Deterministic Five-Beat Choreography
 * Beat 1 (0.0-2.0s): Champagne-brass & gunmetal 3D instrument full-frame close-up; top bar only.
 * Beat 2 (2.0-4.0s): Proof-chain route draws itself cleanly above the instrument (0 overlap).
 * Beat 3 (4.0-6.0s): Route collapses to thin progress hairline; final figures land with ~360ms stagger (NO count-up).
 * Beat 4 (6.0-8.0s): Headline THE CLOSING ENGINE + Next Action Card (Awaiting authorization, intent_hash, expiry).
 * Beat 5 (8.0-8.5s): Single settled exit row (OPEN THE WORKSPACE, REPLAY FILM, PROOF ROUTE).
 */
export class ClosingFilmController {
  constructor({ instrument, staticMode = false }) {
    this.instrument = instrument;
    this.TOTAL_SECONDS = 8.5;
    this.staticMode = staticMode;
    this.elapsed = staticMode ? this.TOTAL_SECONDS : 0.0;
    this.playing = !staticMode;
    this.lastTs = null;
    this.rafId = null;

    this.body = document.body;
    this.traceEl = document.getElementById('film-trace');
    this.traceNodes = Array.from(document.querySelectorAll('.trace-node'));
    this.statsCardEl = document.getElementById('film-stats');
    this.statPlates = Array.from(document.querySelectorAll('.stat-plate'));
    this.decisionLeftEl = document.getElementById('film-decision-left');
    this.nextActionEl = document.getElementById('next-action-card');
    this.exitsEl = document.getElementById('film-exits');
    this.skipBtn = document.getElementById('btn-skip-film');
    this.replayBtn = document.getElementById('btn-replay-film');

    this.applyAtTime(this.elapsed);
    this.bindControls();

    if (this.playing) {
      this.start();
    }
  }

  bindControls() {
    if (this.skipBtn) {
      this.skipBtn.addEventListener('click', () => {
        if (this.body.dataset.settled !== 'true') {
          this.skipToEnd();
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
    const p = t / this.TOTAL_SECONDS;

    const beat = t < 2.0 ? 1 : t < 4.0 ? 2 : t < 6.0 ? 3 : t < 8.0 ? 4 : 5;
    this.body.dataset.beat = String(beat);
    const settled = t >= 8.0;
    this.body.dataset.settled = settled ? 'true' : 'false';

    if (this.instrument) {
      this.instrument.setFilmProgress(p);
      if (this.staticMode || !this.playing) {
        this.instrument.renderOnce();
      }
    }

    // Beat 2 (2.0s - 4.0s): Proof chain route draws cleanly; collapses to thin 2px hairline at Beat 3+ (t >= 4.0s)
    const showTrace = t >= 2.0;
    const collapseTrace = t >= 4.0;
    const traceP = Math.max(0, Math.min(1, (t - 2.0) / 1.85));
    if (this.traceEl) {
      this.traceEl.dataset.visible = showTrace ? 'true' : 'false';
      this.traceEl.dataset.drawn = t >= 2.08 ? 'true' : 'false';
      this.traceEl.dataset.collapsed = collapseTrace ? 'true' : 'false';
      const inkPath = this.traceEl.querySelector('.film-trace__ink');
      if (inkPath) {
        inkPath.style.strokeDashoffset = `${(1000 * (1 - traceP)).toFixed(1)}`;
      }
    }
    this.traceNodes.forEach((node, idx) => {
      const threshold = 2.05 + idx * 0.32;
      node.dataset.lit = (!collapseTrace && t >= threshold) ? 'true' : 'false';
    });

    // Beat 3 (4.0s - 6.0s): Unified corner-bracket stats container + deliberate ~360ms stagger, ZERO layout shift
    if (this.statsCardEl) {
      this.statsCardEl.dataset.visible = t >= 4.0 ? 'true' : 'false';
    }
    const statTimes = [4.05, 4.41, 4.77, 5.13, 5.49];
    this.statPlates.forEach((plate, idx) => {
      plate.dataset.visible = t >= (statTimes[idx] ?? 4.0) ? 'true' : 'false';
    });

    // Beat 4 (6.0s - 8.0s): Headline + Next Action Card
    const showDecision = t >= 6.0;
    if (this.decisionLeftEl) this.decisionLeftEl.dataset.visible = showDecision ? 'true' : 'false';
    if (this.nextActionEl) this.nextActionEl.dataset.visible = showDecision ? 'true' : 'false';

    // Beat 5 (8.0s+): Single Exits Bar
    if (this.exitsEl) this.exitsEl.dataset.visible = settled ? 'true' : 'false';

    window.__closingFilm = {
      time: Number(t.toFixed(3)),
      beat,
      settled,
      staticMode: this.staticMode,
      renderCount: this.instrument ? this.instrument.renderCount : 0,
      instrumentBounds: this.instrument ? this.instrument.getProjectedBounds() : null,
    };
  }

  start() {
    this.playing = true;
    this.lastTs = performance.now();
    const step = (now) => {
      if (!this.playing) return;
      const dt = Math.min(0.06, (now - this.lastTs) * 0.001);
      this.lastTs = now;
      this.elapsed = Math.min(this.TOTAL_SECONDS, this.elapsed + dt);
      this.applyAtTime(this.elapsed);
      if (this.elapsed < this.TOTAL_SECONDS) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.playing = false;
      }
    };
    this.rafId = requestAnimationFrame(step);
  }

  skipToEnd() {
    this.playing = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.elapsed = this.TOTAL_SECONDS;
    this.applyAtTime(this.elapsed);
  }

  replay() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.staticMode = false;
    this.elapsed = 0.0;
    this.applyAtTime(0.0);
    this.start();
  }
}
