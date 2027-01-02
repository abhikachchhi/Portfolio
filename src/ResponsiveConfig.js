/**
 * Centralized responsive breakpoints, viewport framing rules, and
 * device-adaptive rendering budgets across all portfolio environments.
 *
 * Desktop visual configurations remain unchanged at full quality.
 * Tablet and mobile tiers trim pixel budgets, particle counts, and
 * expensive post-processing/shadow passes while preserving visual identity.
 */
export const RESPONSIVE_BREAKPOINTS = {
  smallMobileMax: 440,
  mobileMax: 760,
  tabletMax: 1024,
  portraitRatio: 1.0,
  shortHeightMax: 680
};

export const DEVICE_PERFORMANCE = {
  desktop: {
    maxDpr: 2,
    starfield: {
      layers: 4,
      densityScale: 1.0,
      pixelBudget: 1250000
    },
    nebula: {
      maxDpr: 2,
      particleScale: 1.0,
      starScale: 1.0,
      bloomScale: 0.25
    },
    galaxies: {
      maxDpr: 2,
      flightPixelBudget: 920000,
      particleScale: 1.0,
      bloomStrengthScale: 1.0
    },
    voyager: {
      maxDpr: 2,
      shadows: true
    }
  },
  tablet: {
    maxDpr: 1.75,
    starfield: {
      layers: 4,
      densityScale: 0.9,
      pixelBudget: 950000
    },
    nebula: {
      maxDpr: 1.5,
      particleScale: 0.78,
      starScale: 0.8,
      bloomScale: 0.22
    },
    galaxies: {
      maxDpr: 1.6,
      flightPixelBudget: 760000,
      particleScale: 0.82,
      bloomStrengthScale: 0.92
    },
    voyager: {
      maxDpr: 1.6,
      shadows: true
    }
  },
  mobile: {
    maxDpr: 1.35,
    starfield: {
      layers: 3,
      densityScale: 0.78,
      pixelBudget: 650000
    },
    nebula: {
      maxDpr: 1.25,
      particleScale: 0.55,
      starScale: 0.65,
      bloomScale: 0.18
    },
    galaxies: {
      maxDpr: 1.25,
      flightPixelBudget: 540000,
      particleScale: 0.62,
      bloomStrengthScale: 0.85
    },
    voyager: {
      maxDpr: 1.35,
      shadows: false
    }
  }
};

export function getDeviceProfile(width = 1440, height = 900) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const isPortrait = safeW / safeH < RESPONSIVE_BREAKPOINTS.portraitRatio;
  const tier = safeW <= RESPONSIVE_BREAKPOINTS.mobileMax
    ? 'mobile'
    : safeW <= RESPONSIVE_BREAKPOINTS.tabletMax
      ? 'tablet'
      : 'desktop';
  const isShortViewport = safeH <= RESPONSIVE_BREAKPOINTS.shortHeightMax;
  const isCoarsePointer = typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)').matches);

  return {
    tier,
    isPortrait,
    isShortViewport,
    isCoarsePointer,
    ...DEVICE_PERFORMANCE[tier]
  };
}

/**
 * Computes responsive black hole focal placement (bottom-left WebGL coords)
 * and resting diameter (CSS px). Preserves exact desktop composition.
 */
export function getBlackHoleFraming(width, height, options) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;

  if (safeW > RESPONSIVE_BREAKPOINTS.mobileMax && aspect >= 0.9) {
    const maxDiameter = Math.min(options.maxDiameter, safeW * 0.88, safeH * 0.8);
    const minDiameter = Math.min(options.minDiameter, maxDiameter);
    const diameter = Math.min(maxDiameter, Math.max(minDiameter, safeW * options.size));
    return {
      focal: [options.horizontalPosition, 1 - options.verticalPosition],
      isPortraitLayout: false,
      diameter
    };
  }

  if (safeW > RESPONSIVE_BREAKPOINTS.mobileMax) {
    // Portrait tablet (e.g. 768x1024): centered above intro with unclipped accretion disk
    return {
      focal: [0.50, 0.70],
      isPortraitLayout: true,
      diameter: Math.min(options.maxDiameter, safeW * 0.34, safeH * 0.28)
    };
  }

  // Mobile portrait / compact screens: centered above hero intro
  const focalY = safeH <= RESPONSIVE_BREAKPOINTS.shortHeightMax ? 0.74 : 0.71;
  const diameter = Math.max(132, Math.min(options.maxDiameter, safeW * 0.44, safeH * 0.27));
  return {
    focal: [0.50, focalY],
    isPortraitLayout: true,
    diameter
  };
}
