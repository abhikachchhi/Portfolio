import * as THREE from 'three';
import { PROJECT_ALIGNMENT, PROJECT_GALAXY_ENTRY } from './ProjectGalaxiesConfig.js';

const clampUnit = value => Math.max(0, Math.min(1, value));
const smoothstep = t => {
  const c = clampUnit(t);
  return c * c * (3 - 2 * c);
};

const EASINGS = {
  cubicInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  quartInOut: t => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
  quintInOut: t => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2),
  sineInOut: t => -(Math.cos(Math.PI * t) - 1) / 2
};

function getEasing(name) {
  return EASINGS[name] ?? EASINGS.cubicInOut;
}

function buildFlightTimeline(entryConfig) {
  const overlap = Math.max(0, Math.min(0.45, entryConfig.phaseOverlap ?? 0.25));
  const accMs = Math.max(1, entryConfig.accelerationMs);
  const appMs = Math.max(1, entryConfig.approachMs);
  const entMs = Math.max(1, entryConfig.entryMs);
  const decMs = Math.max(1, entryConfig.decelerationMs);

  const accStart = 0;
  const accEnd = accMs;
  const appStart = accEnd - accMs * overlap;
  const appEnd = appStart + appMs;
  const entStart = appEnd - appMs * overlap;
  const entEnd = entStart + entMs;
  const decStart = entEnd - entMs * overlap;
  const decEnd = decStart + decMs;

  return {
    accStart, accEnd,
    appStart, appEnd,
    entStart, entEnd,
    decStart, decEnd,
    totalFlightMs: decEnd
  };
}

function sampleFlightMetrics(timeMs, tl, entryConfig) {
  const t = Math.max(0, Math.min(tl.totalFlightMs, timeMs));
  const overall = clampUnit(t / Math.max(1, tl.totalFlightMs));

  const accT = clampUnit((t - tl.accStart) / Math.max(1, tl.accEnd - tl.accStart));
  const appT = clampUnit((t - tl.appStart) / Math.max(1, tl.appEnd - tl.appStart));
  const entT = clampUnit((t - tl.entStart) / Math.max(1, tl.entEnd - tl.entStart));
  const decT = clampUnit((t - tl.decStart) / Math.max(1, tl.decEnd - tl.decStart));

  let flightPhase = 'acceleration';
  if (t >= tl.totalFlightMs) flightPhase = 'arrived';
  else if (t >= tl.decStart) flightPhase = 'deceleration';
  else if (t >= tl.entStart) flightPhase = 'entry';
  else if (t >= tl.appStart) flightPhase = 'approach';

  // Smooth continuous acceleration (Phase A) -> peak cruise (Phase B/C) -> deceleration (Phase D)
  const rampUp = smoothstep(accT);
  const rampDown = 1 - smoothstep(decT);
  const speedCurve = rampUp * rampDown;
  const starSpeed = entryConfig.maxTravelSpeed * speedCurve;

  // Restrained streaking peaking across Approach/Entry and cleanly zero at Arrival
  const streakEnvelope = smoothstep(clampUnit((t - tl.accStart) / Math.max(1, tl.appStart + (tl.appEnd - tl.appStart) * 0.45 - tl.accStart)))
    * (1 - smoothstep(decT));
  const starStreak = entryConfig.starStreakIntensity * streakEnvelope;

  // Continuous forward approach curve from aligned overview into the spiral arm
  const approachProgress = smoothstep(clampUnit(0.18 * accT + 0.54 * appT + 0.28 * entT));

  // Smooth interior environment fade-in across Entry -> Deceleration
  const entryProgress = smoothstep(clampUnit(0.75 * entT + 0.25 * decT));

  // Fade out remaining targeting brackets cleanly across the first half of Acceleration
  const bracketOpacity = 1 - smoothstep(clampUnit(accT / 0.55));

  return {
    flightPhase,
    flightProgress: overall,
    approachProgress,
    entryProgress,
    bracketOpacity,
    starSpeed,
    starStreak,
    interiorOpacity: entryProgress,
    interiorSpeed: entryConfig.interiorDriftSpeed + starSpeed * 18
  };
}

export function createProjectAlignment(alignConfig = PROJECT_ALIGNMENT, entryConfig = PROJECT_GALAXY_ENTRY) {
  const flightTimeline = buildFlightTimeline(entryConfig);
  let phase = 'overview';
  let selectedId = null;
  let phaseElapsed = 0;
  let labelElapsed = 0;
  let labelOpacity = 1;
  let bracketOpacity = 1;
  let alignProgress = 0;
  let flightProgress = 0;
  let returnStartAlign = 0;
  let returnStartFlight = 0;

  let flightPhase = 'none';
  let approachProgress = 0;
  let entryProgress = 0;
  let starSpeed = 0;
  let starStreak = 0;
  let interiorOpacity = 0;
  let interiorSpeed = 0;

  function clearFlightState() {
    flightPhase = 'none';
    flightProgress = 0;
    approachProgress = 0;
    entryProgress = 0;
    starSpeed = 0;
    starStreak = 0;
    interiorOpacity = 0;
    interiorSpeed = 0;
  }

  function buildSnapshot() {
    const turnArc = Math.sin(Math.PI * alignProgress);
    const fullscreen = phase === 'flight' || phase === 'arrived' ||
      (phase === 'returning' && flightProgress > 0.001);
    return {
      phase,
      flightPhase,
      selectedId,
      alignProgress,
      flightProgress,
      approachProgress,
      entryProgress,
      turnArc,
      labelOpacity,
      bracketOpacity,
      starSpeed,
      starStreak,
      interiorOpacity,
      interiorSpeed,
      fullscreen,
      interactionLocked: phase !== 'overview',
      confirming: phase === 'confirming',
      locked: phase === 'arrived',
      animating: phase !== 'overview' && phase !== 'arrived',
      showBackControl: phase === 'arrived',
      showArrivalUi: phase === 'arrived'
    };
  }

  function snapToArrived() {
    phase = 'arrived';
    flightPhase = 'arrived';
    phaseElapsed = 0;
    labelElapsed = 0;
    alignProgress = 1;
    flightProgress = 1;
    approachProgress = 1;
    entryProgress = 1;
    labelOpacity = 0;
    bracketOpacity = 0;
    starSpeed = 0;
    starStreak = 0;
    interiorOpacity = 1;
    interiorSpeed = entryConfig.interiorDriftSpeed;
  }

  function snapToOverview() {
    phase = 'overview';
    selectedId = null;
    phaseElapsed = 0;
    labelElapsed = 0;
    alignProgress = 0;
    labelOpacity = 1;
    bracketOpacity = 1;
    clearFlightState();
  }

  function select(id, reducedMotion = false) {
    if (phase !== 'overview' || !id) return false;
    selectedId = id;
    if (reducedMotion) {
      snapToArrived();
    } else {
      phase = 'confirming';
      phaseElapsed = 0;
      labelElapsed = 0;
      alignProgress = 0;
      labelOpacity = 1;
      bracketOpacity = 1;
      clearFlightState();
    }
    return true;
  }

  function returnToOverview(reducedMotion = false) {
    if (phase !== 'arrived' && phase !== 'flight') return false;
    if (reducedMotion) {
      snapToOverview();
    } else {
      phase = 'returning';
      phaseElapsed = 0;
      labelElapsed = 0;
      returnStartAlign = alignProgress;
      returnStartFlight = flightProgress;
      starSpeed = 0;
      starStreak = 0;
    }
    return true;
  }

  function reset() {
    snapToOverview();
  }

  function restoreArrival(id) {
    selectedId = id;
    snapToArrived();
  }

  function step(elapsed, reducedMotion = false) {
    if (reducedMotion) {
      if (phase === 'confirming' || phase === 'aligning' || phase === 'flight') {
        snapToArrived();
      } else if (phase === 'returning') {
        snapToOverview();
      }
      return buildSnapshot();
    }

    const dt = Math.min(0.05, Math.max(0, elapsed)) * 1000;
    const ease = getEasing(alignConfig.cameraEasing);
    const confirmMs = Math.max(0, alignConfig.targetConfirmationMs);
    const labelFadeMs = Math.max(1, alignConfig.labelFadeMs);
    const alignMs = Math.max(1, alignConfig.cameraAlignmentMs);
    const tl = flightTimeline;
    const returnMs = Math.max(1, entryConfig.returnDurationMs ?? alignConfig.returnDurationMs);

    if (phase === 'confirming' || phase === 'aligning' || phase === 'flight') {
      labelElapsed += dt;
      labelOpacity = 1 - smoothstep(clampUnit(labelElapsed / labelFadeMs));
    }

    if (phase === 'confirming') {
      phaseElapsed += dt;
      alignProgress = 0;
      bracketOpacity = 1;
      clearFlightState();
      if (phaseElapsed >= confirmMs) {
        phase = 'aligning';
        phaseElapsed -= confirmMs;
      }
    }

    if (phase === 'aligning') {
      phaseElapsed += dt;
      const t = clampUnit(phaseElapsed / alignMs);
      alignProgress = ease(t);
      bracketOpacity = 1;
      if (phaseElapsed >= alignMs) {
        phase = 'flight';
        phaseElapsed -= alignMs;
        alignProgress = 1;
      }
    }

    if (phase === 'flight') {
      phaseElapsed += dt;
      alignProgress = 1;
      const m = sampleFlightMetrics(phaseElapsed, tl, entryConfig);
      flightPhase = m.flightPhase;
      flightProgress = m.flightProgress;
      approachProgress = m.approachProgress;
      entryProgress = m.entryProgress;
      bracketOpacity = m.bracketOpacity;
      starSpeed = m.starSpeed;
      starStreak = m.starStreak;
      interiorOpacity = m.interiorOpacity;
      interiorSpeed = m.interiorSpeed;
      if (phaseElapsed >= tl.totalFlightMs) {
        snapToArrived();
      }
    } else if (phase === 'returning') {
      phaseElapsed += dt;
      const t = clampUnit(phaseElapsed / returnMs);
      // Reverse flight smoothly (0 -> 0.62), overlapping with the pull-back to overview (0.36 -> 1.0)
      const flightWindow = clampUnit(t / 0.62);
      const flightRet = 1 - smoothstep(flightWindow);
      const alignRet = 1 - ease(clampUnit((t - 0.36) / 0.64));
      flightProgress = returnStartFlight * flightRet;
      approachProgress = flightProgress;
      entryProgress = smoothstep(clampUnit((flightProgress - 0.25) / 0.75));
      alignProgress = returnStartAlign * alignRet;
      interiorOpacity = entryProgress;
      interiorSpeed = -entryConfig.interiorDriftSpeed * (1 + 2.5 * Math.sin(Math.PI * flightWindow)) * entryProgress;
      starSpeed = 0;
      starStreak = 0;
      flightPhase = flightProgress > 0.01 ? 'deceleration' : 'none';

      const returnLabelFadeMs = Math.max(labelFadeMs, 280);
      const fadeStart = Math.max(0, returnMs - returnLabelFadeMs);
      const fadeIn = smoothstep(clampUnit((phaseElapsed - fadeStart) / returnLabelFadeMs));
      labelOpacity = fadeIn;
      bracketOpacity = fadeIn;
      if (phaseElapsed >= returnMs) {
        snapToOverview();
      }
    }

    return buildSnapshot();
  }

  return {
    select,
    returnToOverview,
    restoreArrival,
    reset,
    step,
    getSnapshot: buildSnapshot
  };
}

export function computeAlignedView(selectedFrame, frame, isSelected, snapshot, width, height, headerHeight,
  drift = [0, 0], config = PROJECT_ALIGNMENT) {
  const availableHeight = Math.max(1, height - headerHeight);
  const centerX = width / 2;
  const centerY = headerHeight + availableHeight / 2;
  const selX = selectedFrame.x + selectedFrame.width / 2;
  const selY = selectedFrame.y + selectedFrame.height / 2;
  const dx = centerX - selX;
  const dy = centerY - selY;
  const p = snapshot.alignProgress;

  if (isSelected) {
    return {
      cx: selX + dx * p + drift[0] * 0.35 * p * config.lockedDriftScale,
      cy: selY + dy * p + drift[1] * 0.35 * p * config.lockedDriftScale,
      scale: 1 + (config.lockedScale - 1) * p,
      dolly: config.alignmentDistance * p,
      parallaxX: (dx / Math.max(1, width)) * config.perspectiveAdjustment * snapshot.turnArc,
      parallaxY: (dy / Math.max(1, height)) * config.perspectiveAdjustment * snapshot.turnArc,
      opacity: 1
    };
  }

  const gx = frame.x + frame.width / 2;
  const gy = frame.y + frame.height / 2;
  const edgeFactor = 1 + (config.nonSelectedEdgePush - 1) * p;
  const fadeT = clampUnit(p / Math.max(0.01, config.nonSelectedFadeEnd));
  return {
    cx: selX + dx * p + (gx - selX) * edgeFactor,
    cy: selY + dy * p + (gy - selY) * edgeFactor,
    scale: 1 - 0.12 * p,
    dolly: 0,
    parallaxX: (dx / Math.max(1, width)) * config.perspectiveAdjustment * p,
    parallaxY: (dy / Math.max(1, height)) * config.perspectiveAdjustment * p,
    opacity: 1 - smoothstep(fadeT)
  };
}

const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _lookEnd = new THREE.Vector3();
const _arrivalDir = new THREE.Vector3();
const _fwdDir = new THREE.Vector3();

export function computeEntryCamera(system, snapshot, fullW, fullH, lockedH, drift = [0, 0],
  alignConfig = PROJECT_ALIGNMENT, entryConfig = PROJECT_GALAXY_ENTRY, referenceHeight = 960) {
  const { config, baseCameraTarget, baseCameraOffset, baseCameraRight, baseCameraUp, galaxyRadius } = system;
  const baseFov = config.camera.fov;
  const baseFovRad = THREE.MathUtils.degToRad(baseFov);

  // Mathematically exact FOV at flightProgress=0 so the fullscreen handoff matches the locked frame pixel-for-pixel
  const heightRatio = Math.max(1, fullH) / Math.max(1, lockedH);
  const tanHalfBase = Math.tan(baseFovRad * 0.5);
  const fov0 = THREE.MathUtils.radToDeg(2 * Math.atan(tanHalfBase * heightRatio));
  const approach = snapshot.approachProgress;
  const entry = snapshot.entryProgress;

  const fov = fov0 + (entryConfig.arrivalFov - fov0) * smoothstep(approach);
  const fovRad = THREE.MathUtils.degToRad(fov);
  const tanHalfFov = Math.tan(fovRad * 0.5);

  const per = entryConfig.perGalaxy?.[config.id] ?? {};
  const arr = per.arrivalPosition ?? entryConfig.arrivalCameraPosition;
  const lookOff = per.lookOffset ?? [-0.14, -0.04, -0.18];
  const traj = entryConfig.trajectory;
  const R = galaxyRadius ?? 14;

  // P0: exact aligned camera position at the end of Camera Alignment
  _p0.copy(baseCameraTarget).addScaledVector(baseCameraOffset, 1 - alignConfig.alignmentDistance);

  // P1: curved off-core spiral-arm waypoint so we never slam through the bright core
  _p1.copy(baseCameraTarget)
    .addScaledVector(baseCameraOffset, Math.max(0.18, 1 - entryConfig.travelDistance * 0.58))
    .addScaledVector(baseCameraRight, traj.lateralOffset * R)
    .addScaledVector(baseCameraUp, (traj.verticalOffset + traj.arcHeight) * R);

  // P2: comfortable off-core arrival vantage inside the galaxy's particle distribution
  const arrivalDir = _arrivalDir.copy(baseCameraOffset).normalize();
  _p2.copy(baseCameraTarget)
    .addScaledVector(baseCameraRight, arr[0] * R)
    .addScaledVector(baseCameraUp, arr[1] * R)
    .addScaledVector(arrivalDir, arr[2] * R);

  // Quadratic Bézier evaluation
  const inv = 1 - approach;
  _pos.set(0, 0, 0)
    .addScaledVector(_p0, inv * inv)
    .addScaledVector(_p1, 2 * inv * approach)
    .addScaledVector(_p2, approach * approach);

  // Preserve subtle spaceship drift inside the galaxy
  const driftWeight = 0.025 * approach;
  _pos.addScaledVector(baseCameraRight, drift[0] * driftWeight);
  _pos.addScaledVector(baseCameraUp, -drift[1] * driftWeight);

  // Smoothly shift look target across the illuminated spiral arm
  _lookEnd.copy(baseCameraTarget)
    .addScaledVector(baseCameraRight, lookOff[0] * R)
    .addScaledVector(baseCameraUp, lookOff[1] * R)
    .addScaledVector(arrivalDir, lookOff[2] * R);
  _look.copy(baseCameraTarget).lerp(_lookEnd, smoothstep(approach));

  const pointScale = fullH / (referenceHeight * (tanHalfFov / tanHalfBase));
  const coreFade = 1 - (1 - entryConfig.interiorCoreFade) * entry;
  const galaxyBrightness = 1 - (1 - entryConfig.interiorGalaxyBrightness) * entry;

  return {
    fov,
    position: _pos,
    lookAt: _look,
    pointScale,
    coreFade,
    galaxyBrightness
  };
}

export function computeDepartureCamera(system, departure, fullW, fullH, lockedH, drift = [0, 0],
  alignConfig = PROJECT_ALIGNMENT, entryConfig = PROJECT_GALAXY_ENTRY, referenceHeight = 960) {
  const { config, baseCameraTarget, baseCameraOffset, baseCameraRight, baseCameraUp, galaxyRadius } = system;
  const baseFov = config.camera.fov;
  const baseFovRad = THREE.MathUtils.degToRad(baseFov);
  const heightRatio = Math.max(1, fullH) / Math.max(1, lockedH);
  const tanHalfBase = Math.tan(baseFovRad * 0.5);
  const fov0 = THREE.MathUtils.radToDeg(2 * Math.atan(tanHalfBase * heightRatio));

  const per = entryConfig.perGalaxy?.[config.id] ?? {};
  const arr = per.arrivalPosition ?? entryConfig.arrivalCameraPosition;
  const lookOff = per.lookOffset ?? [-0.14, -0.04, -0.18];
  const traj = entryConfig.trajectory;
  const R = galaxyRadius ?? 14;
  const arrivalDir = _arrivalDir.copy(baseCameraOffset).normalize();

  _p0.copy(baseCameraTarget).addScaledVector(baseCameraOffset, 1 - alignConfig.alignmentDistance);
  _p1.copy(baseCameraTarget)
    .addScaledVector(baseCameraOffset, Math.max(0.18, 1 - entryConfig.travelDistance * 0.58))
    .addScaledVector(baseCameraRight, traj.lateralOffset * R)
    .addScaledVector(baseCameraUp, (traj.verticalOffset + traj.arcHeight) * R);
  _p2.copy(baseCameraTarget)
    .addScaledVector(baseCameraRight, arr[0] * R)
    .addScaledVector(baseCameraUp, arr[1] * R)
    .addScaledVector(arrivalDir, arr[2] * R);
  _lookEnd.copy(baseCameraTarget)
    .addScaledVector(baseCameraRight, lookOff[0] * R)
    .addScaledVector(baseCameraUp, lookOff[1] * R)
    .addScaledVector(arrivalDir, lookOff[2] * R);

  const p = clampUnit(departure.progress);
  let fov;
  let coreFade;
  let galaxyBrightness;
  let interiorOpacity;
  let interiorSpeed;
  let starStreak;
  let recedeScale = 1;

  if (departure.direction > 0) {
    // Forward exit (Experience / Contact): surge straight through the spiral arm out the far side
    const easeP = smoothstep(p);
    _fwdDir.copy(_lookEnd).sub(_p2).normalize();
    const push = (0.35 * p + 0.65 * p * p) * R * 1.9;
    _pos.copy(_p2).addScaledVector(_fwdDir, push)
      .addScaledVector(baseCameraRight, drift[0] * 0.025)
      .addScaledVector(baseCameraUp, -drift[1] * 0.025);
    _look.copy(_lookEnd).addScaledVector(_fwdDir, push);
    fov = entryConfig.arrivalFov + 14 * easeP;
    coreFade = entryConfig.interiorCoreFade;
    galaxyBrightness = entryConfig.interiorGalaxyBrightness;
    interiorOpacity = 1 - smoothstep(clampUnit((p - 0.55) / 0.45));
    interiorSpeed = entryConfig.interiorDriftSpeed + 34 * easeP;
    starStreak = entryConfig.starStreakIntensity * Math.sin(Math.PI * p);
  } else if (p < 0.48) {
    // Backward exit Phase 1 (About / Home): pull smoothly back out of the spiral arm
    const windowT = clampUnit(p / 0.48);
    const exitT = smoothstep(windowT);
    const approach = 1 - exitT;
    const inv = 1 - approach;
    _pos.set(0, 0, 0)
      .addScaledVector(_p0, inv * inv)
      .addScaledVector(_p1, 2 * inv * approach)
      .addScaledVector(_p2, approach * approach)
      .addScaledVector(baseCameraRight, drift[0] * 0.025 * approach)
      .addScaledVector(baseCameraUp, -drift[1] * 0.025 * approach);
    _look.copy(baseCameraTarget).lerp(_lookEnd, approach);
    fov = entryConfig.arrivalFov + (fov0 - entryConfig.arrivalFov) * exitT;
    coreFade = 1 - (1 - entryConfig.interiorCoreFade) * approach;
    galaxyBrightness = 1 - (1 - entryConfig.interiorGalaxyBrightness) * approach;
    interiorOpacity = approach;
    interiorSpeed = -entryConfig.interiorDriftSpeed * (1 + 4.5 * Math.sin(Math.PI * windowT));
    starStreak = 0;
  } else {
    // Backward exit Phase 2: recede the emerged galaxy into the starfield vanishing point
    const recedeT = smoothstep(clampUnit((p - 0.48) / 0.52));
    const offsetScale = (1 - alignConfig.alignmentDistance) + (1.35 - (1 - alignConfig.alignmentDistance)) * recedeT;
    _pos.copy(baseCameraTarget).addScaledVector(baseCameraOffset, offsetScale);
    _look.copy(baseCameraTarget);
    fov = fov0;
    coreFade = 1;
    galaxyBrightness = 1;
    interiorOpacity = 0;
    interiorSpeed = 0;
    starStreak = 0;
    recedeScale = 0.08 ** recedeT;
  }

  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(fov) * 0.5);
  const pointScale = fullH / (referenceHeight * (tanHalfFov / tanHalfBase));

  return {
    fov,
    position: _pos,
    lookAt: _look,
    pointScale,
    coreFade,
    galaxyBrightness,
    interiorOpacity,
    interiorSpeed,
    starStreak,
    recedeScale
  };
}

export function computeStarfieldSync(selectedFrame, snapshot, width, height, headerHeight,
  config = PROJECT_ALIGNMENT) {
  if (!selectedFrame || snapshot.phase === 'overview') {
    return { focalTarget: null, focalBlend: 0, skyPan: [0, 0], flightSpeed: 0, starStreak: 0 };
  }
  const availableHeight = Math.max(1, height - headerHeight);
  const centerX = width / 2;
  const centerY = headerHeight + availableHeight / 2;
  const selX = selectedFrame.x + selectedFrame.width / 2;
  const selY = selectedFrame.y + selectedFrame.height / 2;
  const dx = centerX - selX;
  const dy = centerY - selY;
  const p = snapshot.alignProgress;
  return {
    focalTarget: [centerX / Math.max(1, width), 1 - centerY / Math.max(1, height)],
    focalBlend: clampUnit(p * config.starfieldAlignmentSpeed),
    skyPan: [(dx * p) / Math.max(1, height), (-dy * p) / Math.max(1, height)],
    flightSpeed: snapshot.starSpeed ?? 0,
    starStreak: snapshot.starStreak ?? 0
  };
}
