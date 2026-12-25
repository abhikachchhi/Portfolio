import { hyperspeedArrivalDuration, NEUTRAL_TRANSITION_CONTROLS, smoothstep, TRANSITION_CONFIG } from './RouteTransition.js';

const { durations, navigation, approachPreview: options, horizonCrossing: crossing, lightTunnel } = TRANSITION_CONFIG;
const clampProgress = value => Math.min(1, Math.max(0, value));
const mix = (from, to, progress) => from + (to - from) * progress;

export function recoverFrom(snapshot, eased, progress = eased) {
  const hyperspeed = snapshot.controls.hyperspeed;
  if (hyperspeed) {
    return {
      warpIntensity: mix(snapshot.warpIntensity, 0, eased),
      controls: {
        ...NEUTRAL_TRANSITION_CONTROLS,
        galaxyWarp: mix(snapshot.controls.galaxyWarp, 0, eased),
        foregroundOpacity: mix(snapshot.controls.foregroundOpacity, 1, eased),
        hyperspeed: {
          ...hyperspeed,
          time: hyperspeed.time + TRANSITION_CONFIG.hyperspeed.speed * options.recoveryDuration * progress / 1000,
          boost: hyperspeed.boost * (1 - eased),
          layerOpacity: hyperspeed.layerOpacity * (1 - eased)
        }
      }
    };
  }
  const flight = snapshot.controls.wormhole;
  if (flight) {
    // Let the remaining exit stars fade to black before bringing the live scene back.
    const fadePortion = 0.28;
    const fade = clampProgress(progress / fadePortion);
    if (fade < 1) {
      const travelTime = flight.playbackRate * options.recoveryDuration * progress / 1000;
      return {
        ...snapshot,
        controls: Object.freeze({
          ...snapshot.controls,
          wormhole: Object.freeze({
            ...flight,
            travelTime: flight.travelTime + travelTime,
            visibility: flight.visibility * (1 - smoothstep(fade))
          })
        })
      };
    }
    eased = smoothstep(clampProgress((progress - fadePortion) / (1 - fadePortion)));
  }
  const controls = Object.fromEntries(Object.entries(NEUTRAL_TRANSITION_CONTROLS).map(([name, neutral]) => {
    // Hold the target projection constant while zoom decays back to zero.
    if (name === 'blackHoleShadowFill' || name === 'blackHoleCrossingProgress' || name === 'shadowOverscan') {
      return [name, snapshot.controls[name]];
    }
    return [name, typeof neutral === 'number' ? mix(snapshot.controls[name], neutral, eased) : neutral];
  }));
  return { controls: Object.freeze(controls), warpIntensity: mix(snapshot.warpIntensity, 0, eased) };
}

function flightEnvelope(progress) {
  const exitStart = Math.min(0.99, Math.max(0, lightTunnel.exitStart));
  const exit = clampProgress((progress - exitStart) / (1 - exitStart));
  const opening = smoothstep(exit);
  const deceleration = clampProgress(lightTunnel.exitDeceleration);
  const accelerationWindow = Math.min(0.24, exitStart);
  const acceleration = accelerationWindow > 0 ? clampProgress(progress / accelerationWindow) : 1;
  const entryLag = 0.60 * (1 - smoothstep(acceleration));
  const playbackRate = 1 - entryLag - deceleration * opening;
  // Accumulate the elapsed time under the speed curve, including skipped frames.
  const entryLoss = 0.60 * accelerationWindow * (acceleration - acceleration ** 3 + 0.5 * acceleration ** 4);
  const travelled = progress - entryLoss - deceleration * (1 - exitStart) * (exit ** 3 - 0.5 * exit ** 4);
  return { travelled, playbackRate, opening };
}

function sampleTravel(progress, duration, holdTime = 0, loadWait = 0) {
  const { travelled, playbackRate, opening } = flightEnvelope(progress);
  const extraTravel = loadWait ? loadWait * flightEnvelope(navigation.commitProgress).playbackRate : 0;
  const visibility = smoothstep(clampProgress(progress / Math.max(0.001, lightTunnel.entranceFade)));
  return Object.freeze({
    travelTime: duration * travelled / 1000 + holdTime * playbackRate + extraTravel,
    playbackRate,
    opening,
    exposure: mix(0.35, 1, visibility) * mix(1, 0.48, opening),
    visibility
  });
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

export function sampleApproachPreview(phase, progress, eased, previewDuration = lightTunnel.previewDuration) {
  if (phase === 'crossing') return sampleCrossing(progress, eased);
  if (phase === 'recovering') {
    return recoverFrom(sampleApproachPreview('holding', 1, 1, previewDuration), eased, progress);
  }
  if (phase === 'travelling' || phase === 'holding') {
    const holding = phase === 'holding';
    const frame = sampleCrossing(1, 1);
    return {
      ...frame,
      controls: Object.freeze({
        ...frame.controls,
        wormhole: sampleTravel(holding ? 1 : progress, previewDuration, holding ? options.holdDuration * progress / 1000 : 0)
      })
    };
  }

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

function sampleHomeReturn(phase, progress, eased, loadWait) {
  if (phase === 'departing' || phase === 'travelling') {
    const departing = phase === 'departing';
    const frame = sampleTravel(departing ? 1 : 1 - progress, durations.travelling,
      departing ? (1 - progress) * durations.arriving / 1000 : 0);
    return {
      warpIntensity: 1,
      controls: {
        ...NEUTRAL_TRANSITION_CONTROLS,
        sceneVisibility: departing ? 1 : 0,
        foregroundOpacity: departing ? 1 - eased : 0,
        starTravelSpeedMultiplier: departing ? mix(1, 3.5, eased) : 1,
        starStretchMultiplier: departing ? mix(1, 2.4, eased) : 1,
        starFlightDirection: departing ? mix(1, -1, eased) : -1,
        wormhole: {
          ...frame,
          travelTime: frame.travelTime - (loadWait || 0) * flightEnvelope(1 - navigation.commitProgress).playbackRate,
          layerOpacity: departing ? eased : 1
        }
      }
    };
  }
  const reversingDeparture = phase === 'arriving';
  const originalPhase = phase === 'recedingCrossing' ? 'crossing' : reversingDeparture ? 'departing' : 'approaching';
  const frame = sampleApproachPreview(originalPhase, 1 - progress, 1 - eased);
  return {
    ...frame,
    controls: {
      ...frame.controls,
      foregroundOpacity: reversingDeparture ? frame.controls.foregroundOpacity : 0,
      starFlightDirection: reversingDeparture ? mix(-1, 1, eased) : -1
    }
  };
}

function sampleHyperspeed(phase, progress, eased, loadWait, travelDuration) {
  const pace = TRANSITION_CONFIG.hyperspeed;
  const departure = navigation.directDeparture / 1000;
  const travel = travelDuration / 1000;
  const arrival = TRANSITION_CONFIG.hyperspeedArrival.crossfade / 1000;
  const elapsed = phase === 'departing' ? progress * departure
    : phase === 'travelling' ? departure + progress * travel
      : departure + travel + progress * arrival;
  const total = departure + travel + arrival;
  const acceleration = Math.max(0.001, Math.min(total * 0.85, departure + travel * clampProgress(pace.accelerationFraction)));
  const braking = Math.max(0.001, Math.min(total - acceleration, arrival + travel * clampProgress(pace.decelerationFraction)));
  const brakeAt = total - braking;
  const boostAt = time => clampProgress(
    smoothstep(clampProgress(time / acceleration)) - smoothstep(clampProgress((time - brakeAt) / braking))
  );
  // Exact accumulation of the speed envelope, including time spent holding the route commit.
  const rampArea = (time, length) => {
    const p = clampProgress(time / length);
    return length * p ** 3 * (1 - 0.5 * p) + Math.max(0, time - length);
  };
  const boostArea = rampArea(elapsed, acceleration) - rampArea(elapsed - brakeAt, braking);
  const boostGain = Math.max(0, pace.boost - 1);
  const heldSpeed = 1 + boostGain * boostAt(departure + travel * navigation.commitProgress);
  return {
    time: pace.speed * (elapsed + boostGain * boostArea + (loadWait || 0) * heldSpeed),
    boost: boostAt(elapsed),
    layerOpacity: phase === 'departing' ? eased : phase === 'arriving' ? 1 - eased : 1
  };
}

function sampleHyperspeedJourney(phase, progress, eased, loadWait, travelDuration, coverageDegrees) {
  const { crossfade, residualWarp, foregroundReveal, warpLead, warpHold, warpPeak } = TRANSITION_CONFIG.hyperspeedArrival;
  const arriving = phase === 'arriving';
  const travelling = phase === 'travelling';
  const arrivalTime = arriving ? progress * hyperspeedArrivalDuration() : 0;
  const lead = Math.min(travelDuration, Math.max(0, warpLead));
  const timeToExit = travelling ? (1 - progress) * travelDuration : arriving ? -arrivalTime : travelDuration;
  const exitProgress = clampProgress((lead - timeToExit) / Math.max(1, lead + crossfade));
  const handoff = arriving ? clampProgress(arrivalTime / Math.max(1, crossfade)) : 0;
  const hold = Math.min(warpHold, residualWarp);
  const decay = smoothstep(clampProgress((arrivalTime - crossfade - hold) / Math.max(1, residualWarp - hold)));
  const prepared = arriving ? 1 : travelling && lead > 0 ? smoothstep(clampProgress(1 - timeToExit / lead)) : 0;
  const warp = clampProgress(warpPeak) * prepared * (1 - decay);

  const hasTunnel = !arriving || handoff < 1;
  const frame = hasTunnel ? sampleHyperspeed(phase, arriving ? handoff : progress,
    arriving ? smoothstep(handoff) : eased, loadWait, travelDuration) : null;
  const reveal = Math.min(foregroundReveal, hyperspeedArrivalDuration());
  const opacity = arriving
    ? smoothstep(clampProgress(1 - (hyperspeedArrivalDuration() - arrivalTime) / Math.max(1, reveal)))
    : travelling ? 0 : 1 - eased;

  return {
    warpIntensity: warp,
    controls: {
      ...NEUTRAL_TRANSITION_CONTROLS,
      galaxyWarp: warp,
      foregroundOpacity: opacity,
      starTravelSpeedMultiplier: phase === 'departing' ? mix(1, 4, eased) : 1,
      starStretchMultiplier: phase === 'departing' ? mix(1, 3, eased) : 1,
      hyperspeed: frame ? {
        ...frame,
        coverageDegrees,
        curvatureScale: 1 - smoothstep(exitProgress),
        alignment: smoothstep(exitProgress),
        roadVisibility: 1 - smoothstep(clampProgress(exitProgress / 0.78)),
        exitProgress
      } : null
    }
  };
}

export function sampleHyperspeedPreview(phase, progress, eased, coverageDegrees) {
  return sampleHyperspeedJourney(phase, progress, eased, 0, TRANSITION_CONFIG.hyperspeed.previewDuration, coverageDegrees);
}

export function sampleNavigationScene(fromHome, phase, progress, eased, loadWait, toHome = false) {
  if (toHome && !fromHome) return sampleHomeReturn(phase, progress, eased, loadWait);
  if (!fromHome) return sampleHyperspeedJourney(phase, progress, eased, loadWait, durations.travelling);
  if (phase === 'arriving') {
    const reveal = smoothstep(clampProgress((progress - 0.16) / 0.84));
    return {
      warpIntensity: 1 - eased,
      controls: {
        ...NEUTRAL_TRANSITION_CONTROLS,
        starTravelSpeedMultiplier: mix(3.5, 1, eased),
        starStretchMultiplier: mix(2.4, 1, eased),
        foregroundOpacity: reveal,
        wormhole: {
          ...sampleTravel(1, durations.travelling, progress * durations.arriving / 1000, loadWait),
          layerOpacity: 1 - eased
        }
      }
    };
  }

  if (phase === 'travelling') {
    const departure = sampleCrossing(1, 1).controls;
    return {
      warpIntensity: 1,
      controls: {
        ...departure,
        sceneVisibility: 0,
        foregroundOpacity: 0,
        wormhole: sampleTravel(progress, durations.travelling, 0, loadWait)
      }
    };
  }

  return sampleApproachPreview(phase, progress, eased);
}
