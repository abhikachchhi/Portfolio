import { NEUTRAL_TRANSITION_CONTROLS, smoothstep, TRANSITION_CONFIG } from './RouteTransition.js';

const peakWarp = TRANSITION_CONFIG.starFlight.peakWarp;
const entry = TRANSITION_CONFIG.blackHoleEntry;
const clamp = value => Math.min(1, Math.max(0, value));
const homeReturnPhases = {
  departing: 'arriving',
  travelling: 'travelling',
  recedingCrossing: 'crossing',
  recedingApproach: 'approaching',
  arriving: 'departing'
};

function backwardsFlight(phase, eased) {
  if (phase === 'departing') return 1 - 2 * eased;
  if (phase === 'arriving') return 2 * eased - 1;
  return -1;
}

export function sampleNavigationScene(phase, eased, progress, fromHome = false, returningHome = false, backwards = false,
  travelDuration = TRANSITION_CONFIG.durations.travelling) {
  if (returningHome) {
    const frame = sampleNavigationScene(homeReturnPhases[phase], 1 - eased, 1 - progress, true, false, false, travelDuration);
    frame.controls.starFlightDirection = backwardsFlight(phase, eased);
    return frame;
  }

  const visibility = phase === 'departing' ? 1 - eased : phase === 'arriving' ? eased : 0;
  const controls = {
    ...NEUTRAL_TRANSITION_CONTROLS,
    starFlightDirection: backwards ? backwardsFlight(phase, eased) : 1,
    galaxyWarp: peakWarp * (1 - visibility),
    foregroundOpacity: visibility,
    blackHoleVisibility: visibility
  };

  if (fromHome && phase === 'departing') {
    controls.blackHoleVisibility = 1;
    controls.galaxyWarp *= 0.3;
  } else if (fromHome && (phase === 'approaching' || phase === 'crossing')) {
    const crossing = phase === 'crossing';
    const approach = crossing ? 1 : eased;
    controls.blackHoleVisibility = 1;
    controls.galaxyWarp = peakWarp * (0.3 + 0.7 * approach);
    controls.blackHoleApproachProgress = approach ** entry.zoomPower;
    controls.cameraAlignment = 1 - (1 - approach) ** 1.5;
    controls.cameraDriftMultiplier = 1 - smoothstep(clamp((approach - 0.36) / 0.64));
    if (crossing) {
      const pulse = smoothstep(clamp((progress - 0.2) / 0.44)) * (1 - smoothstep(clamp((progress - 0.72) / 0.28)));
      controls.blackHoleCrossingProgress = eased;
      controls.crossingDistortion = entry.distortion * pulse;
      controls.peripheralLightStretch = entry.peripheralStretch * pulse;
      controls.sceneVisibility = 1 - smoothstep(clamp((progress - entry.lightFalloff) / Math.max(0.001, 1 - entry.lightFalloff)));
    }
  } else if (fromHome && phase === 'travelling') {
    controls.sceneVisibility = smoothstep(clamp(progress * travelDuration / Math.max(1, entry.emergenceFade)));
  }

  return { warpIntensity: controls.galaxyWarp, controls };
}

export function sampleFlightPreview(phase, eased, progress, fromHome) {
  const frame = sampleNavigationScene(phase, eased, progress, fromHome);
  if (!fromHome) frame.controls.blackHoleVisibility = 1;
  return frame;
}

export function recoverFrom(snapshot, eased) {
  const controls = Object.fromEntries(Object.entries(NEUTRAL_TRANSITION_CONTROLS).map(([key, value]) =>
    [key, snapshot.controls[key] * (1 - eased) + value * eased]));
  return { warpIntensity: controls.galaxyWarp, controls };
}
