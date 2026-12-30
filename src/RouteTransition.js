export const TRANSITION_CONFIG = Object.freeze({
  enabled: true,
  durations: Object.freeze({
    departing: 150,
    approaching: 450,
    crossing: 200,
    travelling: 450,
    arriving: 450
  }),
  homeToAbout: Object.freeze({
    extraApproachMs: 100,
    extraTravelMs: 150
  }),
  navigation: Object.freeze({
    commitProgress: 0.45,
    maxLoadWait: 850,
    foregroundOffset: 8
  }),
  starFlight: Object.freeze({
    peakWarp: 1,
    extraTravelPerSkippedPage: 250,
    previewTravel: 2000,
    recovery: 450
  }),
  blackHoleEntry: Object.freeze({
    approachShadowFill: 0.92,
    zoomPower: 3,
    shadowOverscan: 1.04,
    lightFalloff: 0.66,
    distortion: 0.6,
    peripheralStretch: 0.65,
    emergenceFade: 110
  })
});

export const NEUTRAL_TRANSITION_CONTROLS = Object.freeze({
  galaxyWarp: 0,
  starFlightDirection: 1,
  foregroundOpacity: 1,
  blackHoleVisibility: 1,
  blackHoleApproachProgress: 0,
  blackHoleCrossingProgress: 0,
  cameraAlignment: 0,
  cameraDriftMultiplier: 1,
  crossingDistortion: 0,
  peripheralLightStretch: 0,
  sceneVisibility: 1
});

export const smoothstep = progress => progress * progress * (3 - 2 * progress);
export const isReturningHome = (source, destination) => Boolean(source && source !== '/' && destination === '/');

function flightSequence(durations, fromHome, travelling = durations.travelling) {
  const { departing, approaching, crossing, arriving } = durations;
  return { departing, ...(fromHome ? { approaching, crossing } : {}), travelling, arriving };
}

function homeReturnSequence({ departing, approaching, crossing, arriving }, travelling) {
  return { departing: arriving, travelling, recedingCrossing: crossing, recedingApproach: approaching, arriving: departing };
}
const idleState = currentRoute => Object.freeze({
  currentRoute,
  sourceRoute: currentRoute,
  destinationRoute: null,
  phase: 'idle',
  phaseProgress: 0,
  phaseElapsed: 0,
  phaseDuration: 0,
  travelDuration: 0,
  easedPhaseProgress: 0,
  overallProgress: 0,
  warpIntensity: 0,
  inProgress: false,
  preview: false,
  controls: NEUTRAL_TRANSITION_CONTROLS
});

function createTimeline(durations) {
  let totalDuration = 0;
  const steps = Object.entries(durations).map(([phase, duration]) => {
    const start = totalDuration;
    totalDuration += duration;
    return { phase, start, end: totalDuration, duration };
  });
  return { steps, totalDuration };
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
    const frameDelta = Math.min(50, Math.max(0, now - (task.lastNow ?? now)));
    task.lastNow = now;
    task.elapsed += frameDelta;
    const { steps, totalDuration } = task.timeline;
    // Hold the route handoff while loading. The galaxy continues at peak warp while the route is pending.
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
      sample = task.sample?.(phase, eased, phaseProgress, duration);
    } catch {
      return finish();
    }
    const warpIntensity = sample?.warpIntensity ?? {
      departing: 0,
      travelling: 1,
      arriving: 1 - eased
    }[phase];
    const progressStart = task.progressStart ?? 0;
    state = Object.freeze({
      currentRoute: task.committed ? task.destinationRoute : state.currentRoute,
      sourceRoute: task.sourceRoute ?? state.currentRoute,
      destinationRoute: task.destinationRoute,
      phase,
      phaseProgress,
      phaseElapsed: elapsed - start,
      phaseDuration: duration,
      travelDuration: task.travelDuration ?? configuredDurations.travelling,
      easedPhaseProgress: eased,
      overallProgress: progressStart + (1 - progressStart) * elapsed / totalDuration,
      warpIntensity,
      inProgress: true,
      preview: Boolean(task.preview),
      controls: sample?.controls ?? NEUTRAL_TRANSITION_CONTROLS
    });
    task.onChange?.(state);
    return state;
  }

  function begin(task, now) {
    pending = task;
    task.startedAt = now;
    task.lastNow = now;
    task.elapsed = 0;
    // Restore or complete even if frames stop, for example after losing WebGL.
    task.deadline = setTimeout(finish, task.timeline.totalDuration + (task.preview ? 0 : navigation.maxLoadWait) + 1500);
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
    routeDistance = 1,
    departureDuration,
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

    const homeToAbout = state.currentRoute === '/' && destinationRoute === '/about';
    const skippedPages = Math.max(0, routeDistance - 1);
    const baseTravel = configuredDurations.travelling;
    const extraTravel = homeToAbout ? TRANSITION_CONFIG.homeToAbout.extraTravelMs : 0;
    const travelling = baseTravel > 0
      ? baseTravel + extraTravel + skippedPages * TRANSITION_CONFIG.starFlight.extraTravelPerSkippedPage
      : 0;
    const sequence = isReturningHome(state.currentRoute, destinationRoute)
      ? homeReturnSequence(configuredDurations, travelling)
      : flightSequence(configuredDurations, state.currentRoute === '/', travelling);
    if (homeToAbout && sequence.approaching > 0) sequence.approaching += TRANSITION_CONFIG.homeToAbout.extraApproachMs;
    if (Number.isFinite(departureDuration) && departureDuration >= 0) sequence.departing = departureDuration;
    const timeline = createTimeline(sequence);
    const travel = timeline.steps.find(step => step.phase === 'travelling');
    const commitAt = travel.start + travel.duration * navigation.commitProgress;
    const task = {
      sourceRoute: state.currentRoute,
      travelDuration: travelling,
      destinationRoute, commit, fallback, onError, onChange, sample, timeline, commitAt, delay: 0,
      load: new AbortController()
    };
    prepareDestination(task, prepare);
    const cinematic = animate && destinationRoute !== state.currentRoute && wakeRenderer && travel.duration > 0;
    if (!cinematic) {
      if (!commitDestination(task)) return false;
      cancel(destinationRoute);
      return true;
    }

    return begin(task, now ?? performance.now());
  }

  function preview(sample, onChange, now = performance.now()) {
    if (pending || !wakeRenderer) return false;
    return begin({
      preview: true,
      destinationRoute: null,
      timeline: createTimeline(flightSequence(configuredDurations, state.currentRoute === '/', TRANSITION_CONFIG.starFlight.previewTravel)),
      sample,
      onChange
    }, now);
  }

  function recoverPreview(recover, now = performance.now()) {
    if (!pending?.preview || state.phase === 'recovering') return false;
    const task = pending;
    const snapshot = state;
    clearTimeout(task.deadline);
    return begin({
      ...task,
      timeline: createTimeline({ recovering: TRANSITION_CONFIG.starFlight.recovery }),
      progressStart: snapshot.overallProgress,
      sample: (_phase, eased) => recover(snapshot, eased)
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
    refreshRenderer: () => wakeRenderer?.(),
    connectRenderer,
    hasRenderer: () => Boolean(wakeRenderer)
  };
}

export const routeTransition = createTransitionController();
