import { smoothstep } from './RouteTransition.js';

export const PROJECT_FLIGHT = {
  nebulaDepartureMs: 390,
  nebulaTravelOverlapMs: 150,
  nebulaFlyThroughDistance: 14,
  nebulaFadeStart: 0.33,
  galaxyDepartureMs: 450,
  galaxyRevealTravelStart: 0.20, // Fraction of star travel before the galaxies appear
  galaxyTravelShare: 0.62, // Fraction of the growth completed before braking
  galaxyStartScale: 0.06,
  galaxyRevealCatchupSeconds: 0.52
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

export function advanceProjectArrival(displayed, target, elapsed) {
  return Math.min(target, displayed + Math.min(0.05, elapsed) / PROJECT_FLIGHT.galaxyRevealCatchupSeconds);
}
