import { NEUTRAL_TRANSITION_CONTROLS, routeTransition, smoothstep, TRANSITION_CONFIG } from './RouteTransition.js';

const { durations, approachPreview: options, horizonCrossing: crossing } = TRANSITION_CONFIG;
const clampProgress = value => Math.min(1, Math.max(0, value));
const mix = (from, to, progress) => from + (to - from) * progress;

function recoverFrom(snapshot, eased) {
  const controls = Object.fromEntries(Object.entries(NEUTRAL_TRANSITION_CONTROLS).map(([name, neutral]) => {
    // Hold the target projection constant while zoom decays back to zero.
    if (name === 'blackHoleShadowFill' || name === 'blackHoleCrossingProgress' || name === 'shadowOverscan') {
      return [name, snapshot.controls[name]];
    }
    return [name, typeof neutral === 'number' ? mix(snapshot.controls[name], neutral, eased) : neutral];
  }));
  return { controls: Object.freeze(controls), warpIntensity: mix(snapshot.warpIntensity, 0, eased) };
}

function sampleCrossing(progress, eased) {
  const { controls, warpIntensity } = sampleApproachPreview('approaching', 1, 1);
  const pulse = smoothstep(clampProgress((progress - 0.2) / 0.44)) *
    (1 - smoothstep(clampProgress((progress - 0.72) / 0.28)));
  const falloff = Math.min(0.99, crossing.residualLightFalloff);
  const residualLight = 1 - smoothstep(clampProgress((progress - falloff) / (1 - falloff)));

  return {
    warpIntensity,
    controls: Object.freeze({
      ...controls,
      starTravelSpeedMultiplier: controls.starTravelSpeedMultiplier * mix(1, crossing.finalApproachAcceleration, eased),
      starStretchMultiplier: controls.starStretchMultiplier * (1 + crossing.peripheralLightStretch * 0.5 * eased),
      cameraSpeedMultiplier: mix(controls.cameraSpeedMultiplier, 1, eased),
      cameraDriftMultiplier: mix(controls.cameraDriftMultiplier, 0, eased),
      blackHoleCrossingProgress: eased,
      shadowOverscan: mix(1, Math.max(1, crossing.maximumShadowExpansion), eased),
      crossingDistortion: crossing.distortionStrength * pulse,
      peripheralLightStretch: crossing.peripheralLightStretch * pulse,
      sceneVisibility: residualLight
    })
  };
}

export function sampleApproachPreview(phase, progress, eased) {
  if (phase === 'crossing') return sampleCrossing(progress, eased);
  if (phase === 'holding') return sampleCrossing(1, 1);
  if (phase === 'recovering') return recoverFrom(sampleCrossing(1, 1), eased);

  const approaching = phase === 'approaching';
  const departing = phase === 'departing';
  const approach = approaching ? eased : departing ? 0 : 1;
  const elapsed = departing ? durations.departing * progress
    : approaching ? durations.departing + durations.approaching * progress
      : durations.departing + durations.approaching;
  const fadeDuration = Math.min(options.foregroundFadeDuration, durations.departing + durations.approaching);
  const fade = fadeDuration > 0 ? smoothstep(clampProgress(elapsed / fadeDuration)) : 1;
  const warp = departing ? options.departureWarpIntensity * eased : mix(options.departureWarpIntensity, 1, approach);
  const stabilize = smoothstep(clampProgress((approach - options.driftStabilizationStart) /
    Math.max(0.001, 1 - options.driftStabilizationStart))) * clampProgress(crossing.cameraStabilization);

  return {
    warpIntensity: warp,
    controls: Object.freeze({
      ...NEUTRAL_TRANSITION_CONTROLS,
      starTravelSpeedMultiplier: mix(1, options.maxTravelSpeedMultiplier, warp),
      starStretchMultiplier: mix(1, options.maxStarStretch, warp),
      cameraSpeedMultiplier: mix(1, options.driftAcceleration, warp * (1 - stabilize)),
      cameraDriftMultiplier: 1 - stabilize,
      cameraAlignment: 1 - (1 - approach) ** options.cameraAlignmentSpeed,
      blackHoleApproachProgress: approach ** options.zoomAccelerationPower,
      blackHoleShadowFill: options.blackHoleApproachZoom,
      foregroundOpacity: 1 - fade
    })
  };
}

export function installApproachPreview({ isHome, reducedMotion }) {
  const shell = document.querySelector('.shell');
  const canvas = document.querySelector('.galaxy-canvas');
  const events = new AbortController();
  const listenerOptions = { signal: events.signal };
  let foreground;

  function showFrame(state) {
    if (state.preview) {
      if (!foreground) {
        foreground = { opacity: shell.style.opacity, inert: shell.hasAttribute('inert'), focus: document.activeElement };
        shell.setAttribute('inert', '');
      }
      shell.style.opacity = state.controls.foregroundOpacity;
    } else if (foreground) {
      const { opacity, inert, focus } = foreground;
      foreground = undefined;
      shell.style.opacity = opacity;
      shell.toggleAttribute('inert', inert);
      if (!document.hidden && shell.contains(focus)) focus.focus({ preventScroll: true });
    }
  }

  function reset() {
    if (routeTransition.getState().preview) routeTransition.cancel();
  }

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat) return;
    if (event.key === 'Escape' && routeTransition.getState().preview) {
      event.preventDefault();
      routeTransition.recoverPreview(recoverFrom);
      return;
    }
    if (event.code !== 'KeyG' || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') ||
        !isHome() || reducedMotion.matches || document.hidden) return;

    if (routeTransition.preview(sampleApproachPreview, showFrame)) event.preventDefault();
  }, listenerOptions);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset();
  }, listenerOptions);
  canvas?.addEventListener('webglcontextlost', reset, listenerOptions);
  import.meta.hot?.dispose(() => {
    events.abort();
    reset();
  });
}
