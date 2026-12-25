export const TRANSITION_CONFIG = Object.freeze({
  enabled: true,
  durations: Object.freeze({
    departing: 150,
    approaching: 450,
    crossing: 200,
    travelling: 450,
    arriving: 300
  }),
  navigation: Object.freeze({
    directDeparture: 120,
    commitProgress: 0.45,
    maxLoadWait: 850,
    foregroundOffset: 8
  }),
  hyperspeed: Object.freeze({
    curvature: 1.65,
    speed: 1.5,
    boost: 3,
    fov: 90,
    boostFov: 130,
    lanes: 6,
    roadWidth: 18,
    medianWidth: 2,
    tunnelRadius: 9,
    coverageDegrees: 360,
    twistDegrees: 0,
    density: 60,
    trailLength: 1.5,
    lightSize: 0.85,
    dust: 1000,
    mobileDustScale: 0.45,
    glow: 1.05,
    reflections: 0.30,
    roadOpacity: 0.1,
    laneBrightness: 0.28,
    accelerationFraction: 0.24,
    decelerationFraction: 0.25,
    previewDuration: 6000,
    tailColors: Object.freeze(['#F2F0FF', '#B8A6EB', '#8073C9']),
    headColors: Object.freeze(['#CCD8FF', '#AABCF5', '#6489CD'])
  }),
  hyperspeedArrival: Object.freeze({
    crossfade: 250,
    residualWarp: 450,
    foregroundReveal: 300,
    warpLead: 110,
    warpHold: 65,
    warpPeak: 0.85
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
  }),
  lightTunnel: Object.freeze({
    previewDuration: 3000,
    entranceFade: 0.24,
    exitStart: 0.68,
    exitDeceleration: 0.82,
    cableColor: '#96B7F5',
    pulseColor: '#CADFFF',
    tunnelColor: '#655482',
    goldCableColor: '#E6C79C',
    goldPulseColor: '#F4D8A8',
    goldFilamentShare: 0.26,
    cableCount: 96,
    pulseDensity: 0.65,
    flowDirection: 'outward',
    tunnelOpacity: 0.25,
    brightness: 2.8,
    speed: 0.65,
    pulseSpeed: 3.2,
    pulseLength: 0.38,
    pulseWidth: 1.5,
    pulseBlend: 0.75,
    thickness: 0.28,
    glow: 1.65,
    rimWidth: 0.40,
    waviness: 0.35,
    sway: 0.20,
    bend: 0.25,
    fadeNear: 0.16,
    fadeFar: 2.5,
    colorVariance: true,
    grain: false,
    dpr: 1
  })
});

// Multipliers of 1 preserve the live scene. Each future effect can opt in independently.
export const NEUTRAL_TRANSITION_CONTROLS = Object.freeze({
  starTravelSpeedMultiplier: 1,
  starStretchMultiplier: 1,
  starFlightDirection: 1,
  galaxyWarp: 0, // Normalized input to the same renderer warp driven by clicks.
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
  hyperspeed: null,
  wormhole: null
});

export const smoothstep = progress => progress * progress * (3 - 2 * progress);
export const hyperspeedArrivalDuration = () =>
  TRANSITION_CONFIG.hyperspeedArrival.crossfade + TRANSITION_CONFIG.hyperspeedArrival.residualWarp;
const idleState = currentRoute => Object.freeze({
  currentRoute,
  destinationRoute: null,
  phase: 'idle',
  phaseProgress: 0,
  phaseElapsed: 0,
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
  const configuredDurations = Object.fromEntries(Object.entries(TRANSITION_CONFIG.durations).map(([phase, fallback]) => {
    const value = durations[phase];
    return [phase, Number.isFinite(value) && value >= 0 ? value : fallback];
  }));
  const navigation = TRANSITION_CONFIG.navigation;

  let state = idleState(initialRoute);
  let pending = null;
  let wakeRenderer;
  let preparePreview;

  function cancel(currentRoute = state.currentRoute) {
    const task = pending;
    if (task) clearTimeout(task.deadline);
    pending = null;
    task?.load?.abort();
    state = idleState(currentRoute);
    task?.onChange?.(state);
  }

  function commitDestination(task) {
    if (task.committed) return true;
    try {
      if (!task.ready) task.load?.abort();
      task.commit(task.ready ? task.prepared : task.fallback());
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

  function prepareDestination(task, prepare) {
    try {
      const prepared = prepare(task.load.signal);
      if (prepared && typeof prepared.then === 'function') {
        Promise.resolve(prepared).then(result => {
          if (pending === task && !task.committed) {
            task.prepared = result;
            task.ready = true;
          }
        }, () => {
          if (pending === task) task.failed = true;
        });
      } else {
        task.prepared = prepared;
        task.ready = true;
      }
    } catch {
      task.failed = true;
    }
  }

  function advance(now) {
    const task = pending;
    if (!task || !Number.isFinite(now)) return state;
    task.elapsed = Math.max(task.elapsed, now - task.startedAt);
    const { steps, totalDuration, crossingEnd } = task.timeline;
    // Hold the route handoff while loading. The sampler still gets the time spent in the tunnel.
    if (!task.preview && !task.committed && task.elapsed >= task.commitAt) {
      if ((!task.ready && !task.failed) || task.delay > 0) {
        task.delay = Math.min(navigation.maxLoadWait, task.elapsed - task.commitAt);
      }
      if ((task.ready || task.failed || task.delay >= navigation.maxLoadWait) &&
          (!commitDestination(task) || pending !== task)) return state;
    }
    const elapsed = task.elapsed - (task.delay ?? 0);
    if (elapsed >= totalDuration) return finish();

    const { phase, start, duration } = steps.find(step => elapsed < step.end);
    const phaseProgress = (elapsed - start) / duration;
    const eased = smoothstep(phaseProgress);
    let sample;
    try {
      sample = task.sample?.(phase, phaseProgress, eased, (task.delay ?? 0) / 1000);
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
    const progressStart = task.progressStart ?? 0;
    task.crossingComplete = Boolean(task.crossingComplete || (crossingEnd !== undefined && elapsed >= crossingEnd));
    state = Object.freeze({
      currentRoute: task.committed ? task.destinationRoute : state.currentRoute,
      destinationRoute: task.destinationRoute,
      phase,
      phaseProgress,
      phaseElapsed: elapsed - start,
      easedPhaseProgress: eased,
      overallProgress: progressStart + (1 - progressStart) * elapsed / totalDuration,
      warpIntensity,
      inProgress: true,
      preview: Boolean(task.preview),
      crossingComplete: task.crossingComplete,
      controls: sample?.controls ?? NEUTRAL_TRANSITION_CONTROLS
    });
    task.onChange?.(state);
    return state;
  }

  function begin(task, now) {
    pending = task;
    task.startedAt = now;
    task.elapsed = 0;
    // Restore or complete even if frames stop, for example after losing WebGL.
    task.deadline = setTimeout(finish, task.timeline.totalDuration + (task.preview ? 0 : navigation.maxLoadWait) + 100);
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
    fromHome = false,
    prepare = () => undefined,
    fallback = () => undefined,
    sample,
    onChange,
    now,
    onError = error => console.error('Route navigation failed', error)
  } = {}) {
    if (pending?.preview) cancel();
    if (pending?.committed && state.phase === 'arriving') finish();
    if (pending) return false;

    const { departing, approaching, crossing, travelling, arriving } = configuredDurations;
    const returningHome = destinationRoute === '/' && !fromHome;
    const sequence = returningHome
      ? { departing: arriving, travelling, recedingCrossing: crossing, recedingApproach: approaching, arriving: departing }
      : { ...(fromHome ? { departing, approaching, crossing } : { departing: navigation.directDeparture }),
        travelling, arriving: fromHome ? arriving : hyperspeedArrivalDuration() };
    const timeline = createTimeline(sequence);
    const travel = timeline.steps.find(step => step.phase === 'travelling');
    const commitAt = travel.start + travel.duration * navigation.commitProgress;
    const task = {
      destinationRoute, commit, fallback, onError, onChange, sample, timeline, commitAt, delay: 0,
      load: new AbortController()
    };
    prepareDestination(task, prepare);
    let cinematic = animate && destinationRoute !== state.currentRoute && wakeRenderer && travelling > 0;
    try {
      if (cinematic && preparePreview) cinematic = preparePreview(fromHome || returningHome ? 'lightTunnel' : 'hyperspeed');
    } catch {
      cinematic = false;
    }
    if (!cinematic) {
      if (!commitDestination(task)) return false;
      cancel(destinationRoute);
      return true;
    }

    return begin(task, now ?? performance.now());
  }

  function preview(sample, onPreviewChange, { productionPace = false, hyperspeed = false, now } = {}) {
    if (pending || !wakeRenderer) return false;
    try {
      if (preparePreview && !preparePreview(hyperspeed ? 'hyperspeed' : 'lightTunnel')) return false;
    } catch {
      return false;
    }
    const { departing, approaching, crossing, travelling } = TRANSITION_CONFIG.durations;
    const { holdDuration, recoveryDuration } = TRANSITION_CONFIG.approachPreview;
    return begin({
      preview: true,
      destinationRoute: null,
      timeline: createTimeline(hyperspeed ? {
        departing: navigation.directDeparture,
        travelling: TRANSITION_CONFIG.hyperspeed.previewDuration,
        arriving: hyperspeedArrivalDuration()
      } : {
        departing, approaching, crossing,
        travelling: productionPace ? travelling : TRANSITION_CONFIG.lightTunnel.previewDuration,
        holding: holdDuration,
        recovering: recoveryDuration
      }),
      sample,
      onChange: onPreviewChange
    }, now ?? performance.now());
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
      sample: (_phase, progress, eased) => recover(snapshot, eased, progress)
    }, now);
  }

  function connectRenderer(wake, prepare) {
    wakeRenderer = wake;
    preparePreview = prepare;
    return () => {
      if (wakeRenderer === wake) {
        wakeRenderer = undefined;
        preparePreview = undefined;
      }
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
    refreshRenderer: () => wakeRenderer?.(),
    connectRenderer,
    hasRenderer: () => Boolean(wakeRenderer)
  };
}

export const routeTransition = createTransitionController();
