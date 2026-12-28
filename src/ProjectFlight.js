import { smoothstep, TRANSITION_CONFIG } from './RouteTransition.js';

export const PROJECT_FLIGHT = {
  nebulaDepartureMs: 390,
  nebulaTravelOverlapMs: 150,
  nebulaFlyThroughDistance: 26,
  nebulaFadeStart: 0.33,
  galaxyDepartureMs: 450,
  galaxyRevealTravelStart: 0.20, // Fraction of star travel before the galaxies appear
  galaxyTravelShare: 0.62, // Fraction of the growth completed before braking
  galaxyStartScale: 0.06,
  galaxyFlyThroughScale: 9.5,
  galaxyRevealCatchupSeconds: 0.52,
  constellationStartScale: 0.10,
  constellationFlyThroughScale: 10.0,
  voyagerStartScale: 0.05
};

const clampUnit = value => Math.max(0, Math.min(1, value));
const rampDistance = progress => progress ** 3 * (1 - 0.5 * progress);

export function isNebulaToProjects(source, destination) {
  return source === '/about' && destination === '/projects';
}

export function isProjectsToNebula(source, destination) {
  return source === '/projects' && destination === '/about';
}

export function sampleNebulaFlyThrough(transition, reverse = false) {
  const { nebulaDepartureMs, nebulaTravelOverlapMs, nebulaFlyThroughDistance, nebulaFadeStart } = PROJECT_FLIGHT;
  const duration = Math.min(nebulaTravelOverlapMs, transition.phase === 'travelling'
    ? transition.phaseDuration : transition.travelDuration);
  const departureDistance = nebulaDepartureMs * 0.5;
  let distance;
  if (reverse) {
    if (transition.phase === 'departing') {
      return { opacity: 0, scale: 1, cameraOffset: -nebulaFlyThroughDistance };
    }
    if (transition.phase === 'travelling') {
      const remaining = Math.max(0, transition.phaseDuration - transition.phaseElapsed);
      distance = departureDistance + Math.min(remaining, duration);
    } else if (transition.phase === 'arriving') {
      distance = nebulaDepartureMs * rampDistance(1 - transition.phaseProgress);
    } else {
      return { opacity: 1, scale: 1, cameraOffset: 0 };
    }
  } else {
    distance = transition.phase === 'departing'
      ? nebulaDepartureMs * rampDistance(transition.phaseProgress)
      : departureDistance + Math.min(transition.phaseElapsed, duration);
  }
  const progress = clampUnit(distance / Math.max(1, departureDistance + duration));
  const fade = clampUnit((progress - nebulaFadeStart) / Math.max(0.01, 1 - nebulaFadeStart));
  return { opacity: 1 - smoothstep(fade), scale: 1, cameraOffset: -nebulaFlyThroughDistance * progress };
}

export function projectArrivalProgress(transition) {
  const { galaxyRevealTravelStart, galaxyTravelShare } = PROJECT_FLIGHT;
  const progress = transition.phaseProgress;
  if (transition.phase === 'travelling') {
    return galaxyTravelShare * clampUnit((progress - galaxyRevealTravelStart) / (1 - galaxyRevealTravelStart));
  }
  if (transition.phase === 'arriving') {
    const brakingDistance = 2 * (0.5 - rampDistance(1 - progress));
    return galaxyTravelShare + (1 - galaxyTravelShare) * brakingDistance;
  }
  return transition.inProgress ? 0 : 1;
}

export function projectDepartureProgress(transition) {
  const { galaxyRevealTravelStart, galaxyTravelShare } = PROJECT_FLIGHT;
  const progress = transition.phaseProgress;
  if (transition.phase === 'departing') {
    return 1 - (1 - galaxyTravelShare) * (2 * rampDistance(progress));
  }
  if (transition.phase === 'travelling') {
    return galaxyTravelShare * (1 - clampUnit(progress / (1 - galaxyRevealTravelStart)));
  }
  return transition.inProgress ? 0 : 1;
}

export function projectGalaxyScale(progress) {
  return PROJECT_FLIGHT.galaxyStartScale ** (1 - clampUnit(progress));
}

export function projectFlyThroughMotion(transition, reverse = false) {
  const maxScale = PROJECT_FLIGHT.galaxyFlyThroughScale;
  const p = transition.phaseProgress;
  let t = 0;

  if (!reverse) {
    if (transition.phase === 'departing') {
      t = 0.45 * (2 * rampDistance(p));
    } else if (transition.phase === 'travelling') {
      t = 0.45 + 0.55 * clampUnit(p / 0.60);
    } else {
      t = transition.inProgress ? 1 : 0;
    }
  } else {
    if (transition.phase === 'departing') {
      return { scale: maxScale, opacity: 0 };
    }
    if (transition.phase === 'travelling') {
      t = 1 - 0.55 * clampUnit((p - 0.40) / 0.60);
    } else if (transition.phase === 'arriving') {
      t = 0.45 * (1 - 2 * (0.5 - rampDistance(1 - p)));
    } else {
      t = 0;
    }
  }

  return {
    scale: maxScale ** t,
    opacity: 1 - smoothstep(clampUnit((t - 0.35) / 0.65))
  };
}

export function constellationTransitionMotion(transition, mode) {
  const minScale = PROJECT_FLIGHT.constellationStartScale;
  const maxScale = PROJECT_FLIGHT.constellationFlyThroughScale;
  const p = transition.phaseProgress;

  if (mode === 'leaveForward') {
    let t = 0;
    if (transition.phase === 'departing') {
      t = 0.45 * (2 * rampDistance(p));
    } else if (transition.phase === 'travelling') {
      t = 0.45 + 0.55 * clampUnit(p / 0.65);
    } else {
      t = 1;
    }
    return { scale: maxScale ** t, opacity: 1 - smoothstep(clampUnit((t - 0.32) / 0.68)) };
  }

  if (mode === 'enterBackward') {
    if (transition.phase === 'departing') return { scale: maxScale, opacity: 0 };
    let t = 0;
    if (transition.phase === 'travelling') {
      t = 1 - 0.55 * clampUnit((p - 0.35) / 0.65);
    } else if (transition.phase === 'arriving') {
      t = 0.45 * (1 - 2 * (0.5 - rampDistance(1 - p)));
    }
    return { scale: maxScale ** t, opacity: 1 - smoothstep(clampUnit((t - 0.32) / 0.68)) };
  }

  if (mode === 'leaveBackward') {
    let progress = 1;
    if (transition.phase === 'departing') {
      progress = 1 - 0.42 * (2 * rampDistance(p));
    } else if (transition.phase === 'travelling') {
      progress = 0.58 * (1 - clampUnit(p / 0.75));
    } else {
      progress = 0;
    }
    return { scale: minScale ** (1 - progress), opacity: smoothstep(clampUnit(progress * 2.0)) };
  }

  // enterForward
  if (transition.phase === 'departing') return { scale: minScale, opacity: 0 };
  let progress = 1;
  if (transition.phase === 'travelling') {
    progress = 0.58 * clampUnit((p - 0.15) / 0.85);
    return {
      scale: minScale ** (1 - progress),
      opacity: smoothstep(clampUnit((p - 0.15) / 0.45))
    };
  }
  if (transition.phase === 'arriving') {
    progress = 0.58 + 0.42 * (2 * (0.5 - rampDistance(1 - p)));
  }
  return { scale: minScale ** (1 - progress), opacity: 1 };
}

export function voyagerTransitionMotion(transition, mode) {
  const startScale = PROJECT_FLIGHT.voyagerStartScale;
  const p = transition.phaseProgress;

  if (mode === 'enter') {
    if (transition.phase === 'departing') {
      return { opacity: 0, scale: startScale, progress: 0 };
    }
    if (transition.phase === 'travelling') {
      const progress = 0.58 * clampUnit((p - 0.15) / 0.85);
      return {
        opacity: smoothstep(clampUnit((p - 0.15) / 0.45)),
        scale: startScale ** (1 - progress),
        progress
      };
    }
    if (transition.phase === 'arriving') {
      const progress = 0.58 + 0.42 * (2 * (0.5 - rampDistance(1 - p)));
      return { opacity: 1, scale: startScale ** (1 - progress), progress };
    }
    return { opacity: 1, scale: 1, progress: 1 };
  }

  // mode === 'leave' (always receding backward from Contact)
  if (transition.phase === 'departing') {
    const progress = 1 - 0.42 * (2 * rampDistance(p));
    return { opacity: 1, scale: startScale ** (1 - progress), progress };
  }
  if (transition.phase === 'travelling') {
    const progress = 0.58 * (1 - clampUnit(p / 0.75));
    return {
      opacity: smoothstep(clampUnit(progress * 2.2)),
      scale: startScale ** (1 - progress),
      progress
    };
  }
  return { opacity: 0, scale: startScale, progress: 0 };
}

/**
 * Maps any active route transition onto a single C1-continuous cosmic journey
 * coordinate: 0 = Home, 1 = About (Nebula), 2 = Projects (Galaxies),
 * 3 = Experience (Constellation), 4 = Contact (Voyager 1).
 *
 * Returns { active: false } during Home's black-hole entry/exit phases so
 * distant interstellar landmarks never flash behind the black hole.
 */
export function sampleCosmicPosition(transition, srcIdx, destIdx) {
  if (!transition.inProgress || srcIdx < 0 || destIdx < 0 || srcIdx === destIdx) {
    return { active: false, worldPos: Math.max(0, srcIdx), minPos: 0, maxPos: 0 };
  }
  const { phase, phaseProgress, phaseElapsed, phaseDuration } = transition;
  const fromHome = srcIdx === 0;
  const toHome = destIdx === 0;

  if (fromHome && (phase === 'departing' || phase === 'approaching' || phase === 'crossing')) {
    return { active: false, worldPos: 0.15, minPos: 0, maxPos: destIdx };
  }
  if (toHome && (phase === 'recedingCrossing' || phase === 'recedingApproach' || phase === 'arriving')) {
    return { active: false, worldPos: 0.15, minPos: 0, maxPos: srcIdx };
  }

  const defaults = TRANSITION_CONFIG.durations;
  const dDep = fromHome
    ? 0
    : toHome
      ? defaults.arriving
      : (srcIdx === 1 && destIdx === 2)
        ? PROJECT_FLIGHT.nebulaDepartureMs
        : (srcIdx === 2 && destIdx === 1)
          ? PROJECT_FLIGHT.galaxyDepartureMs
          : defaults.departing;
  const dTrav = Math.max(1, transition.travelDuration ?? defaults.travelling);
  const dArr = toHome ? 0 : defaults.arriving;

  // Integrate velocity profile: rampUp (0..0.5*dDep) + cruise (dTrav) + rampDown (0.5*dArr)
  const totalDist = dDep * 0.5 + dTrav + dArr * 0.5;
  let dist = 0;

  if (phase === 'departing') {
    const dur = Math.max(1, phaseDuration || dDep);
    dist = dur * rampDistance(clampUnit(phaseProgress));
  } else if (phase === 'travelling') {
    dist = dDep * 0.5 + Math.min(dTrav, Math.max(0, phaseElapsed));
  } else if (phase === 'arriving') {
    const dur = Math.max(1, phaseDuration || dArr);
    dist = dDep * 0.5 + dTrav + dur * (0.5 - rampDistance(1 - clampUnit(phaseProgress)));
  } else {
    return { active: false, worldPos: 0.15, minPos: Math.min(srcIdx, destIdx), maxPos: Math.max(srcIdx, destIdx) };
  }

  const u = clampUnit(dist / Math.max(1, totalDist));
  const startPos = fromHome ? 0.15 : srcIdx;
  const endPos = toHome ? 0.15 : destIdx;
  return {
    active: true,
    worldPos: startPos + (endPos - startPos) * u,
    minPos: Math.min(srcIdx, destIdx),
    maxPos: Math.max(srcIdx, destIdx)
  };
}

export function sampleLandmarkNebula(worldPos) {
  const delta = worldPos - 1;
  if (delta <= -0.88 || delta >= 0.85) {
    return { visible: false, opacity: 0, scale: 0.04, cameraOffset: 0 };
  }
  if (delta < 0) {
    const p = clampUnit(1 + delta / 0.88);
    return {
      visible: true,
      opacity: smoothstep(clampUnit(p / 0.35)),
      scale: 0.04 ** (1 - p),
      cameraOffset: 0
    };
  }
  const t = clampUnit(delta / 0.85);
  return {
    visible: true,
    opacity: 1 - smoothstep(clampUnit((t - 0.62) / 0.38)),
    scale: 1,
    cameraOffset: -PROJECT_FLIGHT.nebulaFlyThroughDistance * t
  };
}

export function sampleLandmarkGalaxies(worldPos) {
  const delta = worldPos - 2;
  if (delta <= -0.82 || delta >= 0.85) {
    return { visible: false, opacity: 0, scale: 1 };
  }
  if (delta < 0) {
    const p = clampUnit(1 + delta / 0.82);
    return {
      visible: true,
      opacity: smoothstep(clampUnit(p * 2.0)),
      scale: PROJECT_FLIGHT.galaxyStartScale ** (1 - p)
    };
  }
  const t = clampUnit(delta / 0.85);
  return {
    visible: true,
    opacity: 1 - smoothstep(clampUnit((t - 0.68) / 0.32)),
    scale: PROJECT_FLIGHT.galaxyFlyThroughScale ** t
  };
}

export function sampleLandmarkConstellation(worldPos) {
  const delta = worldPos - 3;
  if (delta <= -0.82 || delta >= 0.85) {
    return { visible: false, opacity: 0, scale: 1 };
  }
  if (delta < 0) {
    const p = clampUnit(1 + delta / 0.82);
    return {
      visible: true,
      opacity: smoothstep(clampUnit(p * 2.0)),
      scale: PROJECT_FLIGHT.constellationStartScale ** (1 - p)
    };
  }
  const t = clampUnit(delta / 0.85);
  return {
    visible: true,
    opacity: 1 - smoothstep(clampUnit((t - 0.72) / 0.28)),
    scale: PROJECT_FLIGHT.constellationFlyThroughScale ** t
  };
}

export function sampleLandmarkVoyager(worldPos) {
  const delta = worldPos - 4;
  if (delta <= -0.85) {
    return { visible: false, opacity: 0, scale: PROJECT_FLIGHT.voyagerStartScale };
  }
  if (delta <= 0) {
    const p = clampUnit(1 + delta / 0.85);
    return {
      visible: true,
      opacity: smoothstep(clampUnit(p * 2.2)),
      scale: PROJECT_FLIGHT.voyagerStartScale ** (1 - p)
    };
  }
  return { visible: true, opacity: 1, scale: 1 };
}

export function advanceProjectArrival(displayed, target, elapsed) {
  return Math.min(target, displayed + Math.min(0.05, elapsed) / PROJECT_FLIGHT.galaxyRevealCatchupSeconds);
}
