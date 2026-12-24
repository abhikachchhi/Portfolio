export const TRANSITION_CONFIG = Object.freeze({
  enabled: false,
  durations: Object.freeze({
    departing: 150,
    approaching: 450,
    crossing: 200,
    travelling: 450,
    arriving: 250
  }),
  approachPreview: Object.freeze({
    holdDuration: 220,
    recoveryDuration: 650,
    foregroundFadeDuration: 150,
    departureWarpIntensity: 0.18,
    maxTravelSpeedMultiplier: 28,
    maxStarStretch: 12,
    blackHoleApproachZoom: 0.92, // Target shadow diameter as a fraction of the shorter viewport side.
    zoomAccelerationPower: 3,
    cameraAlignmentSpeed: 1.5,
    driftAcceleration: 3.5,
    driftStabilizationStart: 0.36
  }),
  horizonCrossing: Object.freeze({
    finalApproachAcceleration: 1.5,
    maximumShadowExpansion: 1.04, // Relative to the radius needed to cover the farthest viewport corner.
    distortionStrength: 0.6,
    peripheralLightStretch: 0.65,
    residualLightFalloff: 0.66, // Fraction of the crossing before the remaining light begins to fade.
    cameraStabilization: 1 // Fraction of drift stabilization completed by the end of the approach.
  })
});

// Multipliers of 1 preserve the live scene. Each future effect can opt in independently.
export const NEUTRAL_TRANSITION_CONTROLS = Object.freeze({
  starTravelSpeedMultiplier: 1,
  starStretchMultiplier: 1,
  cameraSpeedMultiplier: 1,
  cameraDriftMultiplier: 1,
  cameraAlignment: 0,
  blackHoleApproachProgress: 0,
  blackHoleShadowFill: 0,
  blackHoleCrossingProgress: 0,
  shadowOverscan: 1,
  crossingDistortion: 0,
  peripheralLightStretch: 0,
  sceneVisibility: 1,
  foregroundOpacity: 1,
  wormhole: null
});

export const smoothstep = progress => progress * progress * (3 - 2 * progress);
const idleState = currentRoute => Object.freeze({
  currentRoute,
  destinationRoute: null,
  phase: 'idle',
  phaseProgress: 0,
  easedPhaseProgress: 0,
  overallProgress: 0,
  warpIntensity: 0,
  inProgress: false,
  preview: false,
  crossingComplete: false,
  controls: NEUTRAL_TRANSITION_CONTROLS
});

function createTimeline(durations) {
  let totalDuration = 0;
  const steps = Object.entries(durations).map(([phase, duration]) => {
    const start = totalDuration;
    totalDuration += duration;
    return { phase, start, end: totalDuration, duration };
  });
  return { steps, totalDuration, crossingEnd: steps.find(step => step.phase === 'crossing')?.end };
}

export function createTransitionController(initialRoute = null, durations = TRANSITION_CONFIG.durations) {
  const timeline = createTimeline(Object.fromEntries(Object.entries(TRANSITION_CONFIG.durations).map(([phase, fallback]) => {
    const value = durations[phase];
    return [phase, Number.isFinite(value) && value >= 0 ? value : fallback];
  })));

  let state = idleState(initialRoute);
  let pending = null;
  let wakeRenderer;

  function cancel(currentRoute = state.currentRoute) {
    const task = pending;
    if (task) clearTimeout(task.deadline);
    pending = null;
    state = idleState(currentRoute);
    task?.onPreviewChange?.(state);
  }

  function commitDestination(task) {
    if (task.committed) return true;
    try {
      task.commit();
    } catch (error) {
      cancel();
      task.onError(error);
      return false;
    }
    task.committed = true;
    return true;
  }

  function finish() {
    const task = pending;
    if (task?.preview) cancel();
    else if (task && commitDestination(task) && pending === task) cancel(task.destinationRoute);
    return state;
  }

  function advance(now) {
    const task = pending;
    if (!task || !Number.isFinite(now)) return state;
    task.elapsed = Math.max(task.elapsed, now - task.startedAt);
    const { steps, totalDuration, crossingEnd } = task.timeline;
    if (task.elapsed >= totalDuration) return finish();

    const { phase, start, duration } = steps.find(step => task.elapsed < step.end);
    const phaseProgress = (task.elapsed - start) / duration;
    const eased = smoothstep(phaseProgress);
    let sample;
    try {
      sample = task.sample?.(phase, phaseProgress, eased);
    } catch {
      return finish();
    }
    const warpIntensity = sample?.warpIntensity ?? {
      departing: 0,
      approaching: eased,
      crossing: 1,
      travelling: 1,
      arriving: 1 - eased
    }[phase];
    if (!task.preview && phase === 'arriving' && (!commitDestination(task) || pending !== task)) return state;

    const progressStart = task.progressStart ?? 0;
    task.crossingComplete = Boolean(task.crossingComplete || (crossingEnd !== undefined && task.elapsed >= crossingEnd));
    state = Object.freeze({
      currentRoute: task.committed ? task.destinationRoute : state.currentRoute,
      destinationRoute: task.destinationRoute,
      phase,
      phaseProgress,
      easedPhaseProgress: eased,
      overallProgress: progressStart + (1 - progressStart) * task.elapsed / totalDuration,
      warpIntensity,
      inProgress: true,
      preview: Boolean(task.preview),
      crossingComplete: task.crossingComplete,
      controls: sample?.controls ?? NEUTRAL_TRANSITION_CONTROLS
    });
    task.onPreviewChange?.(state);
    return state;
  }

  function begin(task, now) {
    pending = task;
    task.startedAt = now;
    task.elapsed = 0;
    // Restore or complete even if frames stop, for example after losing WebGL.
    task.deadline = setTimeout(finish, task.timeline.totalDuration + 100);
    advance(now);
    if (pending === task) {
      try {
        wakeRenderer?.();
      } catch {
        finish();
      }
    }
    return true;
  }

  function navigate(destinationRoute, commit, {
    animate = false,
    now = performance.now(),
    onError = error => console.error('Route navigation failed', error)
  } = {}) {
    if (pending?.preview) cancel();
    if (pending) return false;
    const task = { destinationRoute, commit, onError, committed: false, timeline };
    if (!animate || destinationRoute === state.currentRoute || timeline.totalDuration === 0) {
      if (!commitDestination(task)) return false;
      cancel(destinationRoute);
      return true;
    }

    return begin(task, now);
  }

  function preview(sample, onPreviewChange, now = performance.now()) {
    if (pending || !wakeRenderer) return false;
    const { departing, approaching, crossing } = TRANSITION_CONFIG.durations;
    const { holdDuration, recoveryDuration } = TRANSITION_CONFIG.approachPreview;
    return begin({
      preview: true,
      destinationRoute: null,
      timeline: createTimeline({ departing, approaching, crossing, holding: holdDuration, recovering: recoveryDuration }),
      sample,
      onPreviewChange
    }, now);
  }

  function recoverPreview(recover, now = performance.now()) {
    if (!pending?.preview || state.phase === 'recovering') return false;
    const task = pending;
    const snapshot = state;
    clearTimeout(task.deadline);
    return begin({
      ...task,
      timeline: createTimeline({ recovering: TRANSITION_CONFIG.approachPreview.recoveryDuration }),
      progressStart: snapshot.overallProgress,
      sample: (_phase, _progress, eased) => recover(snapshot, eased)
    }, now);
  }

  function connectRenderer(wake) {
    wakeRenderer = wake;
    return () => {
      if (wakeRenderer === wake) wakeRenderer = undefined;
    };
  }

  return {
    navigate,
    preview,
    recoverPreview,
    advance,
    cancel,
    finish,
    getState: () => state,
    connectRenderer,
    hasRenderer: () => Boolean(wakeRenderer)
  };
}

export const routeTransition = createTransitionController();
