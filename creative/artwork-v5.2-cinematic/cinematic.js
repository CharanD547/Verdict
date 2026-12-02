(() => {
  const BEATS = [
    { name: '1. Foundation', start: 0.0, end: 1.42 },
    { name: '2. Assembly', start: 1.42, end: 3.42 },
    { name: '3. Verification', start: 3.42, end: 5.17 },
    { name: '4. Mechanical Hold', start: 5.17, end: 6.50 },
    { name: '5. Hero Settle', start: 6.50, end: 7.92 },
    { name: '6. Handoff', start: 7.92, end: 9.00 },
  ];

  const POSTERS = {
    desktop: '../artwork-v5.1/direction-b/hero-desktop-clean.png',
    mobile: '../artwork-v5.1/direction-b/hero-desktop-clean.png',
  };

  const VIDEO_SOURCES = {
    desktop: [
      { src: 'media/suspended-estate-desktop-final.mp4', type: 'video/mp4' },
      { src: 'media/suspended-estate-desktop-final.webm', type: 'video/webm' },
      { src: 'media/suspended-estate-desktop-preview.mp4', type: 'video/mp4' },
      { src: 'media/suspended-estate-desktop-preview.webm', type: 'video/webm' },
    ],
    mobile: [
      { src: 'media/suspended-estate-mobile-final.mp4', type: 'video/mp4' },
      { src: 'media/suspended-estate-mobile-final.webm', type: 'video/webm' },
      { src: 'media/suspended-estate-mobile-preview.mp4', type: 'video/mp4' },
      { src: 'media/suspended-estate-mobile-preview.webm', type: 'video/webm' },
      { src: 'media/suspended-estate-desktop-final.mp4', type: 'video/mp4' },
      { src: 'media/suspended-estate-desktop-preview.mp4', type: 'video/mp4' },
    ],
  };

  const body = document.body;
  const video = document.getElementById('heroVideo');
  const posterImg = document.getElementById('staticHeroPoster');
  const toggleBtn = document.getElementById('togglePlayBtn');
  const replayBtn = document.getElementById('replayBtn');
  const skipBtn = document.getElementById('skipBtn');
  const statusLive = document.getElementById('motionStatusLive');
  const progressFill = document.getElementById('progressFill');
  const beatChips = Array.from(document.querySelectorAll('.beat-chip'));
  const workspaceCta = document.getElementById('workspaceCta');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileQuery = window.matchMedia('(max-width: 820px)');

  let hasLiveVideo = false;

  function activeVariant() {
    return mobileQuery.matches ? 'mobile' : 'desktop';
  }

  function applyPosterForVariant() {
    const variant = activeVariant();
    const posterUrl = POSTERS[variant];
    if (posterImg && posterImg.getAttribute('src') !== posterUrl) {
      posterImg.setAttribute('src', posterUrl);
    }
    if (video && video.getAttribute('poster') !== posterUrl) {
      video.setAttribute('poster', posterUrl);
    }
  }

  function setActiveBeatByTime(tSec) {
    let idx = 0;
    for (let i = 0; i < BEATS.length; i++) {
      if (tSec >= BEATS[i].start) idx = i;
    }
    beatChips.forEach((chip, i) => {
      chip.classList.toggle('is-active', i === idx);
    });
    return BEATS[idx];
  }

  function updateProgressBar(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    progressFill.style.transform = `scaleX(${clamped.toFixed(4)})`;
  }

  function enterStaticState(mode, reasonText) {
    hasLiveVideo = false;
    body.setAttribute('data-motion-state', mode);
    if (video) {
      video.pause();
    }
    toggleBtn.disabled = true;
    toggleBtn.textContent = 'Static hold';
    toggleBtn.setAttribute('aria-pressed', 'false');
    replayBtn.disabled = true;
    skipBtn.textContent = 'Focus Workspace CTA';
    setActiveBeatByTime(8.2);
    updateProgressBar(1);
    statusLive.textContent = reasonText;
  }

  function settleToEnd(focusCta = false) {
    if (!hasLiveVideo) {
      if (focusCta && workspaceCta) workspaceCta.focus();
      return;
    }
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 9.0;
    video.currentTime = Math.max(0, dur - 0.04);
    video.pause();
    body.setAttribute('data-motion-state', 'ended');
    toggleBtn.textContent = 'Replay';
    toggleBtn.setAttribute('aria-pressed', 'false');
    setActiveBeatByTime(8.5);
    updateProgressBar(1);
    statusLive.textContent = 'Settled hero · workspace handoff ready';
    if (focusCta && workspaceCta) {
      workspaceCta.focus();
    }
  }

  function probeAndAttachVideo() {
    applyPosterForVariant();

    if (motionQuery.matches) {
      enterStaticState('reduced', 'Reduced motion active · static V5.1 architectural hold');
      return;
    }

    const candidates = VIDEO_SOURCES[activeVariant()];
    let index = 0;

    function tryNext() {
      if (index >= candidates.length) {
        enterStaticState(
          'static',
          'Static settled hold (awaiting run_v52.ps1 MP4/WebM render)'
        );
        return;
      }

      const cand = candidates[index++];
      if (video.canPlayType && video.canPlayType(cand.type) === '') {
        tryNext();
        return;
      }

      video.src = cand.src;
      video.load();
    }

    const onLoadedData = () => {
      hasLiveVideo = true;
      toggleBtn.disabled = false;
      replayBtn.disabled = false;
      skipBtn.textContent = 'Skip to settled';
      body.setAttribute('data-motion-state', 'playing');
      video.muted = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          body.setAttribute('data-motion-state', 'paused');
          toggleBtn.textContent = 'Play 9.0s';
          statusLive.textContent = 'Muted 9.0s sequence ready · press Play';
        });
      }
    };

    const onError = () => {
      if (!hasLiveVideo) {
        tryNext();
      }
    };

    video.addEventListener('loadeddata', onLoadedData);
    video.addEventListener('error', onError);

    video.addEventListener('timeupdate', () => {
      if (!hasLiveVideo) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 9.0;
      const beat = setActiveBeatByTime(video.currentTime);
      updateProgressBar(video.currentTime / dur);
      if (!video.paused) {
        statusLive.textContent = `${beat.name} · ${video.currentTime.toFixed(1)}s / ${dur.toFixed(1)}s (muted)`;
      }
    });

    video.addEventListener('ended', () => {
      settleToEnd(false);
    });

    tryNext();
  }

  toggleBtn.addEventListener('click', () => {
    if (!hasLiveVideo) return;
    if (video.paused || video.ended) {
      if (video.ended) video.currentTime = 0;
      video.play();
      body.setAttribute('data-motion-state', 'playing');
      toggleBtn.textContent = 'Pause';
      toggleBtn.setAttribute('aria-pressed', 'true');
    } else {
      video.pause();
      body.setAttribute('data-motion-state', 'paused');
      toggleBtn.textContent = 'Play';
      toggleBtn.setAttribute('aria-pressed', 'false');
      statusLive.textContent = `Paused at ${video.currentTime.toFixed(1)}s`;
    }
  });

  replayBtn.addEventListener('click', () => {
    if (!hasLiveVideo) return;
    video.currentTime = 0;
    video.play();
    body.setAttribute('data-motion-state', 'playing');
    toggleBtn.textContent = 'Pause';
    toggleBtn.setAttribute('aria-pressed', 'true');
  });

  skipBtn.addEventListener('click', () => {
    settleToEnd(true);
  });

  beatChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const targetTime = parseFloat(chip.getAttribute('data-time') || '0');
      setActiveBeatByTime(targetTime);
      if (hasLiveVideo) {
        video.currentTime = targetTime;
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 9.0;
        updateProgressBar(targetTime / dur);
        statusLive.textContent = `Jumped to ${chip.textContent.trim()} (${targetTime.toFixed(1)}s)`;
      } else if (workspaceCta && targetTime >= 7.5) {
        workspaceCta.focus();
      }
    });
  });

  motionQuery.addEventListener('change', () => {
    if (motionQuery.matches) {
      enterStaticState('reduced', 'Reduced motion active · static V5.1 architectural hold');
    } else {
      probeAndAttachVideo();
    }
  });

  mobileQuery.addEventListener('change', applyPosterForVariant);

  probeAndAttachVideo();
})();
