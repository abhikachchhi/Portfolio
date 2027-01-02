import { CONSTELLATION_FOCUS } from './ConstellationConfig.js';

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

export function createConstellationFocus(config = CONSTELLATION_FOCUS) {
  let phase = 'overview';
  let selectedId = null;
  let previousId = null;
  let retargeting = false;
  let retargetProgress = 0;
  let phaseElapsed = 0;
  let focusProgress = 0;
  let returnStartFocus = 0;
  let labelOpacity = 1;
  let bracketOpacity = 1;
  let flightSpeed = 0;

  function buildSnapshot() {
    return {
      phase,
      selectedId,
      previousId,
      retargeting,
      retargetProgress,
      focusProgress,
      labelOpacity,
      bracketOpacity,
      flightSpeed,
      detailVisible: phase === 'focused',
      interactionLocked: phase !== 'overview',
      confirming: phase === 'confirming',
      focused: phase === 'focused',
      animating: phase !== 'overview' && phase !== 'focused'
    };
  }

  function snapToFocused() {
    phase = 'focused';
    previousId = null;
    retargeting = false;
    retargetProgress = 1;
    phaseElapsed = 0;
    focusProgress = 1;
    labelOpacity = 0;
    bracketOpacity = 0;
    flightSpeed = 0;
  }

  function snapToOverview() {
    phase = 'overview';
    selectedId = null;
    previousId = null;
    retargeting = false;
    retargetProgress = 0;
    phaseElapsed = 0;
    focusProgress = 0;
    labelOpacity = 1;
    bracketOpacity = 1;
    flightSpeed = 0;
  }

  function select(id, reducedMotion = false) {
    if (!id) return false;
    if (phase === 'overview') {
      selectedId = id;
      previousId = null;
      retargeting = false;
      retargetProgress = 1;
      if (reducedMotion) {
        snapToFocused();
      } else {
        phase = 'confirming';
        phaseElapsed = 0;
        focusProgress = 0;
        labelOpacity = 1;
        bracketOpacity = 1;
        flightSpeed = 0;
      }
      return true;
    }
    if (phase === 'focused' && id !== selectedId) {
      previousId = selectedId;
      selectedId = id;
      retargeting = true;
      retargetProgress = 0;
      if (reducedMotion) {
        snapToFocused();
      } else {
        phase = 'approaching';
        phaseElapsed = 0;
        focusProgress = 1;
        labelOpacity = 0;
        bracketOpacity = 0;
        flightSpeed = 0;
      }
      return true;
    }
    return false;
  }

  function returnToOverview(reducedMotion = false) {
    if (phase === 'overview' || phase === 'returning') return false;
    if (reducedMotion) {
      snapToOverview();
    } else {
      returnStartFocus = focusProgress;
      previousId = null;
      retargeting = false;
      retargetProgress = 0;
      phase = 'returning';
      phaseElapsed = 0;
      flightSpeed = 0;
    }
    return true;
  }

  function reset() {
    snapToOverview();
  }

  function step(elapsed, reducedMotion = false) {
    if (reducedMotion) {
      if (phase === 'confirming' || phase === 'approaching' || phase === 'settling') {
        snapToFocused();
      } else if (phase === 'returning') {
        snapToOverview();
      }
      return buildSnapshot();
    }

    const dt = Math.min(0.05, Math.max(0, elapsed)) * 1000;
    const ease = getEasing(config.cameraEasing);
    const confirmMs = Math.max(0, config.confirmationMs);
    const approachMs = Math.max(1, config.approachMs);
    const settleMs = Math.max(0, config.settlingMs);
    const returnMs = Math.max(1, config.returnDurationMs);

    if (phase === 'confirming') {
      phaseElapsed += dt;
      focusProgress = 0;
      labelOpacity = 1 - smoothstep(clampUnit(phaseElapsed / Math.max(1, confirmMs)));
      bracketOpacity = 1;
      flightSpeed = 0;
      if (phaseElapsed >= confirmMs) {
        phase = 'approaching';
        phaseElapsed -= confirmMs;
        labelOpacity = 0;
      }
    }

    if (phase === 'approaching') {
      phaseElapsed += dt;
      const t = clampUnit(phaseElapsed / approachMs);
      const eased = ease(t);
      if (retargeting) {
        focusProgress = 1;
        retargetProgress = eased;
        bracketOpacity = 0;
      } else {
        focusProgress = eased;
        retargetProgress = 1;
        bracketOpacity = 1;
      }
      labelOpacity = 0;
      // Gentle forward starfield response that peaks mid-approach and returns to 0 (no hyperspeed)
      flightSpeed = config.starfieldForwardShift * Math.sin(Math.PI * t);
      if (phaseElapsed >= approachMs) {
        phase = 'settling';
        phaseElapsed -= approachMs;
        focusProgress = 1;
        retargetProgress = 1;
        flightSpeed = 0;
      }
    }

    if (phase === 'settling') {
      phaseElapsed += dt;
      focusProgress = 1;
      retargetProgress = 1;
      labelOpacity = 0;
      flightSpeed = 0;
      if (settleMs <= 0) {
        snapToFocused();
      } else {
        const t = clampUnit(phaseElapsed / settleMs);
        bracketOpacity = retargeting ? 0 : 1 - smoothstep(t);
        if (phaseElapsed >= settleMs) {
          snapToFocused();
        }
      }
    } else if (phase === 'returning') {
      phaseElapsed += dt;
      const t = clampUnit(phaseElapsed / returnMs);
      focusProgress = returnStartFocus * (1 - ease(t));
      const fadeIn = smoothstep(clampUnit((t - 0.55) / 0.45));
      labelOpacity = fadeIn;
      bracketOpacity = fadeIn;
      flightSpeed = -config.starfieldForwardShift * 0.65 * Math.sin(Math.PI * t);
      if (phaseElapsed >= returnMs) {
        snapToOverview();
      }
    }

    return buildSnapshot();
  }

  return {
    select,
    returnToOverview,
    reset,
    step,
    getSnapshot: buildSnapshot
  };
}

export function applyConstellationFocus(projected, snapshot, width, height, headerHeight,
  config = CONSTELLATION_FOCUS) {
  if (!snapshot.selectedId || snapshot.phase === 'overview' || snapshot.focusProgress <= 0.0001) {
    return {
      stars: projected.stars.map(star => ({
        ...star,
        focusSizeMult: 1,
        focusBrightnessMult: 1,
        focusOpacityMult: 1
      })),
      lines: projected.lines.map(line => ({
        ...line,
        focusConnected: false,
        focusOpacityFactor: 1
      })),
      starfieldSync: { focalTarget: null, focalBlend: 0, skyPan: [0, 0], flightSpeed: 0 }
    };
  }

  const byId = new Map(projected.stars.map(star => [star.id, star]));
  const selected = byId.get(snapshot.selectedId);
  if (!selected) {
    return {
      stars: projected.stars.map(star => ({
        ...star,
        focusSizeMult: 1,
        focusBrightnessMult: 1,
        focusOpacityMult: 1
      })),
      lines: projected.lines.map(line => ({
        ...line,
        focusConnected: false,
        focusOpacityFactor: 1
      })),
      starfieldSync: { focalTarget: null, focalBlend: 0, skyPan: [0, 0], flightSpeed: 0 }
    };
  }

  const isMobile = width <= 760;
  const baseRatio = isMobile ? config.selectedStarPosition.mobile : config.selectedStarPosition.desktop;
  const targetRatioY = isMobile && height <= 680 ? 0.18 : baseRatio[1];
  const destX = width * baseRatio[0];
  const destY = headerHeight + Math.max(1, height - headerHeight) * targetRatioY;

  const prev = snapshot.retargeting && snapshot.previousId ? byId.get(snapshot.previousId) : null;
  const rt = prev ? snapshot.retargetProgress : 1;
  const pivotX = prev ? prev.screenX + (selected.screenX - prev.screenX) * rt : selected.screenX;
  const pivotY = prev ? prev.screenY + (selected.screenY - prev.screenY) * rt : selected.screenY;

  const p = snapshot.focusProgress;
  const zoom = 1 + (config.approachDistance - 1) * p;
  const dx = destX - pivotX;
  const dy = destY - pivotY;
  const centerPivotX = pivotX + dx * p;
  const centerPivotY = pivotY + dy * p;

  const connectedIds = new Set();
  for (const line of projected.lines) {
    if (line.from.id === selected.id) connectedIds.add(line.to.id);
    else if (line.to.id === selected.id) connectedIds.add(line.from.id);
  }

  const stars = projected.stars.map(star => {
    const isSel = star.id === selected.id;
    const isPrev = prev && star.id === prev.id;
    const isConn = connectedIds.has(star.id);

    const screenX = centerPivotX + (star.screenX - pivotX) * zoom;
    const screenY = centerPivotY + (star.screenY - pivotY) * zoom;

    const selWeight = isSel ? rt : isPrev ? (1 - rt) : 0;
    const targetSize = 1 + (config.finalStarScale - 1) * selWeight;
    const targetBrightness = 1 + (config.selectedStarBrightness - 1) * selWeight;
    const baseOpacity = isSel ? 1 : isConn ? Math.max(config.unselectedStarVisibility, 0.38) : config.unselectedStarVisibility;
    const targetOpacity = prev
      ? (isSel ? config.unselectedStarVisibility + (1 - config.unselectedStarVisibility) * rt
        : isPrev ? 1 + (config.unselectedStarVisibility - 1) * rt
          : baseOpacity)
      : baseOpacity;

    return {
      ...star,
      screenX,
      screenY,
      focusSizeMult: 1 + (targetSize - 1) * p,
      focusBrightnessMult: 1 + (targetBrightness - 1) * p,
      focusOpacityMult: 1 + (targetOpacity - 1) * p
    };
  });

  const focusedById = new Map(stars.map(star => [star.id, star]));
  const lines = projected.lines.map(line => {
    const from = focusedById.get(line.from.id) ?? line.from;
    const to = focusedById.get(line.to.id) ?? line.to;
    const isConnected = from.id === selected.id || to.id === selected.id;
    const targetFactor = isConnected ? config.connectedLineVisibility : config.unrelatedLineVisibility;
    return {
      ...line,
      from,
      to,
      focusConnected: isConnected,
      focusOpacityFactor: 1 + (targetFactor - 1) * p
    };
  });

  const resp = config.starfieldResponse;
  const starfieldSync = {
    focalTarget: [destX / Math.max(1, width), 1 - destY / Math.max(1, height)],
    focalBlend: clampUnit(p * resp),
    skyPan: [
      (-dx * p * resp) / Math.max(1, height),
      (dy * p * resp) / Math.max(1, height)
    ],
    flightSpeed: snapshot.flightSpeed
  };

  return { stars, lines, starfieldSync };
}
