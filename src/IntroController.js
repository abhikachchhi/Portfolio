import { INTRO_CONFIG } from './IntroConfig.js';

const clamp01 = value => Math.min(1, Math.max(0, value));
const smoothstep = value => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = value => {
  const t = clamp01(value);
  return 1 - (1 - t) ** 3;
};
const segment = (elapsed, delay, duration) => {
  if (duration <= 0) return elapsed >= delay ? 1 : 0;
  return clamp01((elapsed - delay) / duration);
};

const RESTING_SNAPSHOT = Object.freeze({
  active: false,
  phase: 'done',
  loaderOpacity: 0,
  starfieldReveal: 1,
  warp: 0,
  blackHoleVisibility: 1,
  blackHoleScale: 1,
  driftMultiplier: 1,
  contentOpacity: 1,
  contentOffsetY: 0
});

const LOADING_SNAPSHOT = Object.freeze({
  active: true,
  phase: 'loading',
  loaderOpacity: 1,
  starfieldReveal: 0,
  warp: 0,
  blackHoleVisibility: 0,
  blackHoleScale: INTRO_CONFIG.motion.blackHoleStartScale,
  driftMultiplier: INTRO_CONFIG.motion.minDriftMultiplier,
  contentOpacity: 0,
  contentOffsetY: INTRO_CONFIG.motion.contentRevealOffsetPx
});

const TASK_WEIGHTS = Object.freeze({
  fonts: 0.2,
  renderer: 0.35,
  environment: 0.45
});

function readSessionSeen(key) {
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeSessionSeen(key) {
  try {
    window.sessionStorage.setItem(key, '1');
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function resolveInitialRoute() {
  const wordmark = document.querySelector('.wordmark');
  if (wordmark?.href) {
    try {
      const base = new URL(wordmark.href);
      const current = new URL(window.location.href);
      if (current.origin === base.origin && current.pathname.startsWith(base.pathname)) {
        return `/${current.pathname.slice(base.pathname.length)}`.replace(/\/+$/, '') || '/';
      }
    } catch {
      // Fall through to pathname normalization.
    }
  }
  return window.location.pathname.replace(/\/+$/, '') || '/';
}

function detectMode(initialRoute, reducedMotion) {
  if (!INTRO_CONFIG.enabled || INTRO_CONFIG.frequency === 'never') return 'disabled';
  if (reducedMotion && INTRO_CONFIG.reducedMotion.skipCinematic) return 'reduced';
  if (initialRoute !== '/') return 'direct';
  if (INTRO_CONFIG.frequency === 'session' && readSessionSeen(INTRO_CONFIG.storageKey)) return 'repeat';
  return 'cinematic';
}

function createIntroController() {
  const loader = document.querySelector('.intro-loader');
  const track = loader?.querySelector('.intro-loader__track');
  const bar = loader?.querySelector('.intro-loader__bar');
  const percentEl = loader?.querySelector('.intro-loader__percent');
  const skipBtn = document.querySelector('.intro-skip');
  const shell = document.querySelector('.shell');
  const pageContent = document.querySelector('#page-content');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileQuery = window.matchMedia('(pointer: coarse), (max-width: 760px)');

  const initialRoute = resolveInitialRoute();
  let mode = detectMode(initialRoute, motionPreference.matches);

  // Apply centralized appearance config to loader CSS custom properties.
  if (loader) {
    const { branding } = INTRO_CONFIG;
    loader.style.setProperty('--intro-line-width', `${branding.lineWidthPx}px`);
    loader.style.setProperty('--intro-line-height', `${branding.lineHeightPx}px`);
    loader.style.setProperty('--intro-accent', branding.accentColor);
    loader.style.setProperty('--intro-brand-reveal', `${branding.revealDurationMs}ms`);
    const starEl = loader.querySelector('.wordmark-star');
    const nameEl = loader.querySelector('.intro-loader__name');
    if (starEl) starEl.textContent = branding.starGlyph;
    if (nameEl) nameEl.textContent = branding.name;
  }

  let phase = mode === 'disabled' || mode === 'reduced' ? 'done' : 'loading';
  let startedAt = performance.now();
  let readyAt = 0;
  let completedAt = 0;
  let skipStartAt = 0;
  let skipStartLoaderOpacity = 1;
  let skipStartContentOpacity = 0;
  let skipStartContentOffset = INTRO_CONFIG.motion.contentRevealOffsetPx;
  let timeoutId = 0;
  let skipRevealTimer = 0;
  let preloadTimer = 0;
  let fallbackRaf = 0;
  let wakeCallback = null;
  let preloadListeners = new Set();
  let preloadUnlocked = false;
  let destroyed = false;
  let currentSnapshot = phase === 'done' ? RESTING_SNAPSHOT : LOADING_SNAPSHOT;

  const tasks = {
    fonts: { done: false, progress: 0, measurable: true },
    renderer: { done: false, progress: 0, measurable: true },
    environment: { done: false, progress: 0, measurable: false }
  };

  const listeners = new AbortController();
  const signalOpts = { signal: listeners.signal };

  function totalCinematicDuration() {
    const t = INTRO_CONFIG.timing;
    return Math.max(
      t.loaderExitMs,
      t.starfieldRevealDelayMs + t.starfieldRevealMs,
      t.decelerationDelayMs + t.decelerationMs,
      t.blackHoleApproachDelayMs + t.blackHoleApproachMs,
      t.contentRevealDelayMs + t.contentRevealMs
    );
  }

  function updateProgressUI() {
    if (!loader || !track || !bar) return;
    const weightedProgress =
      tasks.fonts.progress * TASK_WEIGHTS.fonts +
      tasks.renderer.progress * TASK_WEIGHTS.renderer +
      tasks.environment.progress * TASK_WEIGHTS.environment;
    const allDone = tasks.fonts.done && tasks.renderer.done && tasks.environment.done;
    const envPendingAndUnknown = !tasks.environment.done && !tasks.environment.measurable;
    const measurable = allDone || !envPendingAndUnknown;

    if (measurable) {
      const value = allDone ? 1 : clamp01(weightedProgress);
      track.setAttribute('data-indeterminate', 'false');
      bar.style.setProperty('--intro-progress', value.toFixed(4));
      if (percentEl) {
        if (INTRO_CONFIG.branding.showPercentageWhenMeasurable) {
          percentEl.textContent = `${Math.round(value * 100)}%`;
          percentEl.hidden = false;
        } else {
          percentEl.hidden = true;
        }
      }
    } else {
      track.setAttribute('data-indeterminate', 'true');
      if (percentEl) percentEl.hidden = true;
    }
  }

  function applyDomState(snapshot) {
    if (loader) {
      if (snapshot.loaderOpacity <= 0.002 || snapshot.phase === 'done') {
        loader.hidden = true;
        loader.style.opacity = '';
        loader.style.pointerEvents = '';
      } else {
        loader.hidden = false;
        loader.style.opacity = snapshot.loaderOpacity.toFixed(4);
        loader.style.pointerEvents = snapshot.loaderOpacity > 0.08 ? 'auto' : 'none';
      }
    }

    if (shell) {
      if (snapshot.phase === 'done') {
        shell.style.opacity = '';
        shell.style.transform = '';
        shell.style.pointerEvents = '';
        shell.removeAttribute('inert');
      } else {
        shell.style.opacity = snapshot.contentOpacity.toFixed(4);
        shell.style.transform = snapshot.contentOffsetY > 0.05
          ? `translateY(${snapshot.contentOffsetY.toFixed(2)}px)`
          : '';
        const interactive = snapshot.contentOpacity >= 0.92;
        shell.style.pointerEvents = interactive ? '' : 'none';
        if (interactive) shell.removeAttribute('inert');
        else shell.setAttribute('inert', '');
      }
    }
  }

  function showSkipButton() {
    if (!skipBtn || phase === 'done' || phase === 'skipping') return;
    if (mode !== 'cinematic') return;
    skipBtn.hidden = false;
  }

  function hideSkipButton() {
    if (!skipBtn) return;
    const hadFocus = document.activeElement === skipBtn;
    skipBtn.hidden = true;
    if (hadFocus && pageContent) pageContent.focus({ preventScroll: true });
  }

  function schedulePreloadUnlock() {
    if (preloadTimer || preloadUnlocked || !INTRO_CONFIG.preloading.enabled) return;
    preloadTimer = window.setTimeout(() => {
      preloadTimer = 0;
      preloadUnlocked = true;
      wakeCallback?.();
      for (const cb of preloadListeners) cb();
      preloadListeners.clear();
    }, Math.max(0, INTRO_CONFIG.preloading.delayAfterUsableMs));
  }

  function finish() {
    if (phase === 'done') return;
    phase = 'done';
    completedAt = performance.now();
    clearTimeout(timeoutId);
    timeoutId = 0;
    clearTimeout(skipRevealTimer);
    skipRevealTimer = 0;
    cancelAnimationFrame(fallbackRaf);
    fallbackRaf = 0;

    if (mode === 'cinematic') {
      writeSessionSeen(INTRO_CONFIG.storageKey);
    }

    document.documentElement.dataset.intro = 'done';
    hideSkipButton();
    currentSnapshot = RESTING_SNAPSHOT;
    applyDomState(currentSnapshot);
    schedulePreloadUnlock();
    wakeCallback?.();
  }

  function startPlayback() {
    if (phase !== 'loading') return;
    clearTimeout(timeoutId);
    timeoutId = 0;
    updateProgressUI();

    const now = performance.now();
    const minWait = Math.max(0, INTRO_CONFIG.loading.minLoaderDisplayMs - (now - startedAt));
    if (minWait > 0) {
      timeoutId = window.setTimeout(() => {
        timeoutId = 0;
        startPlayback();
      }, minWait);
      return;
    }

    readyAt = now;
    if (mode === 'cinematic') {
      phase = 'playing';
      if (skipBtn && !skipRevealTimer) {
        skipRevealTimer = window.setTimeout(showSkipButton, Math.max(0, INTRO_CONFIG.loading.skipButtonDelayMs));
      }
    } else {
      phase = 'revealing';
    }
    wakeCallback?.();
  }

  function maybeReady() {
    updateProgressUI();
    if (phase === 'loading' && tasks.fonts.done && tasks.renderer.done && tasks.environment.done) {
      startPlayback();
    }
  }

  function runFallbackLoop() {
    if (fallbackRaf || phase === 'done' || destroyed) return;
    const tick = now => {
      fallbackRaf = 0;
      step(now);
      if (phase !== 'done' && !destroyed) fallbackRaf = requestAnimationFrame(tick);
    };
    fallbackRaf = requestAnimationFrame(tick);
  }

  function markFontsReady() {
    if (tasks.fonts.done) return;
    tasks.fonts.done = true;
    tasks.fonts.progress = 1;
    tasks.fonts.measurable = true;
    maybeReady();
  }

  function markRendererReady({ fallback = false } = {}) {
    if (tasks.renderer.done) return;
    tasks.renderer.done = true;
    tasks.renderer.progress = 1;
    tasks.renderer.measurable = true;
    if (fallback) {
      // No WebGL2 starfield loop exists — reveal cleanly with a fast fade.
      if (mode === 'cinematic') mode = 'direct';
      markEnvironmentReady(initialRoute);
      startPlayback();
      runFallbackLoop();
      return;
    }
    maybeReady();
  }

  function updateEnvironmentProgress(fraction, measurable = true) {
    if (tasks.environment.done) return;
    tasks.environment.measurable = Boolean(measurable);
    if (measurable && Number.isFinite(fraction)) {
      tasks.environment.progress = clamp01(Math.max(tasks.environment.progress, fraction));
    }
    updateProgressUI();
  }

  function markEnvironmentReady(route) {
    if (tasks.environment.done) return;
    if (route && route !== initialRoute && route !== '*') return;
    tasks.environment.done = true;
    tasks.environment.progress = 1;
    tasks.environment.measurable = true;
    maybeReady();
  }

  function skip({ immediate = false } = {}) {
    if (phase === 'done') return;
    clearTimeout(timeoutId);
    timeoutId = 0;
    clearTimeout(skipRevealTimer);
    skipRevealTimer = 0;
    hideSkipButton();

    if (mode === 'cinematic') {
      writeSessionSeen(INTRO_CONFIG.storageKey);
    }

    if (immediate || INTRO_CONFIG.timing.skipFadeMs <= 0 || motionPreference.matches) {
      finish();
      return;
    }

    phase = 'skipping';
    skipStartAt = performance.now();
    skipStartLoaderOpacity = currentSnapshot.loaderOpacity;
    skipStartContentOpacity = currentSnapshot.contentOpacity;
    skipStartContentOffset = currentSnapshot.contentOffsetY;
    wakeCallback?.();
    if (!tasks.renderer.done) runFallbackLoop();
  }

  function step(now = performance.now()) {
    if (phase === 'done') return RESTING_SNAPSHOT;

    if (phase === 'loading') {
      currentSnapshot = mode === 'cinematic'
        ? LOADING_SNAPSHOT
        : Object.freeze({
          ...RESTING_SNAPSHOT,
          active: true,
          phase: 'loading',
          loaderOpacity: 1,
          contentOpacity: 0,
          contentOffsetY: 0
        });
      applyDomState(currentSnapshot);
      return currentSnapshot;
    }

    if (phase === 'skipping') {
      const p = smoothstep(segment(now - skipStartAt, 0, INTRO_CONFIG.timing.skipFadeMs));
      if (p >= 1) {
        finish();
        return RESTING_SNAPSHOT;
      }
      currentSnapshot = Object.freeze({
        ...RESTING_SNAPSHOT,
        active: true,
        phase: 'skipping',
        loaderOpacity: skipStartLoaderOpacity * (1 - p),
        contentOpacity: skipStartContentOpacity + (1 - skipStartContentOpacity) * p,
        contentOffsetY: skipStartContentOffset * (1 - p)
      });
      applyDomState(currentSnapshot);
      return currentSnapshot;
    }

    if (phase === 'revealing') {
      const elapsed = Math.max(0, now - readyAt);
      const dur = INTRO_CONFIG.timing.directRouteRevealMs;
      const p = smoothstep(segment(elapsed, 0, dur));
      if (p >= 1) {
        finish();
        return RESTING_SNAPSHOT;
      }
      currentSnapshot = Object.freeze({
        ...RESTING_SNAPSHOT,
        active: true,
        phase: 'revealing',
        loaderOpacity: 1 - p,
        contentOpacity: p,
        contentOffsetY: 0
      });
      applyDomState(currentSnapshot);
      return currentSnapshot;
    }

    // phase === 'playing' (cinematic Home arrival)
    const elapsed = Math.max(0, now - readyAt);
    const total = totalCinematicDuration();
    if (elapsed >= total) {
      finish();
      return RESTING_SNAPSHOT;
    }

    const t = INTRO_CONFIG.timing;
    const m = INTRO_CONFIG.motion;

    const loaderOpacity = 1 - smoothstep(segment(elapsed, 0, t.loaderExitMs));
    const starfieldReveal = smoothstep(segment(elapsed, t.starfieldRevealDelayMs, t.starfieldRevealMs));

    const accel = smoothstep(segment(elapsed, t.accelerationDelayMs, t.accelerationMs));
    const decel = smoothstep(segment(elapsed, t.decelerationDelayMs, t.decelerationMs));
    const warp = m.accelerationIntensity * accel * (1 - decel);

    const holeRaw = segment(elapsed, t.blackHoleApproachDelayMs, t.blackHoleApproachMs);
    const blackHoleVisibility = smoothstep(clamp01(holeRaw * 1.45));
    const blackHoleScale = m.blackHoleStartScale + (1 - m.blackHoleStartScale) * easeOutCubic(holeRaw);

    const driftProgress = smoothstep(segment(
      elapsed,
      t.blackHoleApproachDelayMs,
      Math.max(1, (t.decelerationDelayMs + t.decelerationMs) - t.blackHoleApproachDelayMs)
    ));
    const driftMultiplier = m.minDriftMultiplier + (1 - m.minDriftMultiplier) * driftProgress;

    const contentProgress = smoothstep(segment(elapsed, t.contentRevealDelayMs, t.contentRevealMs));
    const contentOpacity = contentProgress;
    const contentOffsetY = m.contentRevealOffsetPx * (1 - contentProgress);

    let subPhase = 'entering';
    if (elapsed >= t.contentRevealDelayMs) subPhase = 'arrival';
    else if (elapsed >= t.decelerationDelayMs) subPhase = 'deceleration';
    else if (elapsed >= t.blackHoleApproachDelayMs) subPhase = 'approach';
    else if (elapsed >= t.accelerationDelayMs) subPhase = 'acceleration';
    else if (elapsed < t.loaderExitMs) subPhase = 'init';

    currentSnapshot = Object.freeze({
      active: true,
      phase: subPhase,
      loaderOpacity,
      starfieldReveal,
      warp,
      blackHoleVisibility,
      blackHoleScale,
      driftMultiplier,
      contentOpacity,
      contentOffsetY
    });
    applyDomState(currentSnapshot);
    return currentSnapshot;
  }

  function canPreloadSecondary() {
    if (!INTRO_CONFIG.preloading.enabled || !preloadUnlocked || phase !== 'done') return false;
    if (motionPreference.matches) return false;
    if (INTRO_CONFIG.preloading.disableOnMobile && mobileQuery.matches) return false;
    if (INTRO_CONFIG.preloading.respectSaveData) {
      const conn = navigator.connection;
      if (conn?.saveData) return false;
      if (conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') return false;
    }
    return true;
  }

  function connectRenderer(wake) {
    wakeCallback = wake;
    return () => {
      if (wakeCallback === wake) wakeCallback = null;
    };
  }

  function onPreloadReady(callback) {
    if (preloadUnlocked) {
      callback();
      return () => {};
    }
    preloadListeners.add(callback);
    return () => preloadListeners.delete(callback);
  }

  function destroy() {
    destroyed = true;
    clearTimeout(timeoutId);
    clearTimeout(skipRevealTimer);
    clearTimeout(preloadTimer);
    cancelAnimationFrame(fallbackRaf);
    listeners.abort();
    preloadListeners.clear();
  }

  // Initialization based on detected mode
  if (phase === 'done') {
    document.documentElement.dataset.intro = mode === 'reduced' ? 'instant' : 'done';
    applyDomState(RESTING_SNAPSHOT);
    hideSkipButton();
    schedulePreloadUnlock();
  } else {
    document.documentElement.dataset.intro = 'loading';
    updateProgressUI();
    applyDomState(LOADING_SNAPSHOT);

    if (mode === 'cinematic' && skipBtn) {
      skipRevealTimer = window.setTimeout(showSkipButton, Math.max(0, INTRO_CONFIG.loading.skipButtonDelayMs));
    }

    // Track real font readiness
    if (document.fonts?.ready) {
      document.fonts.ready.then(markFontsReady, markFontsReady);
    } else {
      markFontsReady();
    }

    // Hard timeout so slow/failed assets never trap the visitor
    timeoutId = window.setTimeout(() => {
      timeoutId = 0;
      tasks.fonts.done = true;
      tasks.fonts.progress = 1;
      tasks.renderer.done = true;
      tasks.renderer.progress = 1;
      tasks.environment.done = true;
      tasks.environment.progress = 1;
      tasks.environment.measurable = true;
      startPlayback();
      if (!wakeCallback) runFallbackLoop();
    }, Math.max(500, INTRO_CONFIG.loading.assetTimeoutMs));

    skipBtn?.addEventListener('click', () => skip({ immediate: false }), signalOpts);
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape' && phase !== 'done' && mode === 'cinematic') {
        event.preventDefault();
        skip({ immediate: false });
      }
    }, signalOpts);
    motionPreference.addEventListener('change', () => {
      if (motionPreference.matches && phase !== 'done') {
        skip({ immediate: true });
      }
    }, signalOpts);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && phase !== 'done' && phase !== 'loading') {
        finish();
      }
    }, signalOpts);
  }

  return {
    getInitialRoute: () => initialRoute,
    getMode: () => mode,
    getState: () => currentSnapshot,
    isActive: () => phase !== 'done',
    completedAt: () => completedAt,
    connectRenderer,
    markRendererReady,
    updateEnvironmentProgress,
    markEnvironmentReady,
    step,
    skip,
    finish,
    canPreloadSecondary,
    onPreloadReady,
    destroy
  };
}

export const introController = createIntroController();
