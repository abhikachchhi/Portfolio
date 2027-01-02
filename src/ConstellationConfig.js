import { EXPERIENCES } from './ExperienceCatalog.js';

/**
 * Centralized configuration for the Experience page constellation.
 * No UI config panel is exposed — edit these values directly to tune layout,
 * star appearance, connecting lines, subtle collective motion, and HUD targeting.
 */
export const CONSTELLATION_CONFIG = {
  // Overall constellation transform (applied inside the safe viewport area)
  scale: 1.0,
  offset: [0, 0], // Normalized [x, y] shift inside the safe area
  spacing: [1.0, 1.0], // Horizontal / vertical spread multipliers around the center

  // Responsive layout overrides for narrow / portrait viewports (width / height < 1.0)
  portrait: {
    scale: 1.0,
    offset: [0, 0],
    spacing: [1.0, 1.0],
    positions: {
      'exp-1': { x: 0.30, y: 0.14 },
      'exp-2': { x: 0.72, y: 0.49 },
      'exp-3': { x: 0.32, y: 0.84 }
    }
  },

  // Keeps the constellation clear of the sticky header, top-left "Experience" heading, and footer
  safeArea: {
    topPadding: 112,        // CSS px below header (clears the Experience heading area)
    bottomPadding: 96,      // CSS px above viewport bottom (clears the footer)
    horizontalPadding: 0.10 // Fraction of viewport width on each side
  },

  // Global star rendering defaults (each star can override size, brightness, glow, flare, color, twinkleSpeed)
  starStyle: {
    baseRadiusPx: 38,       // Base outer falloff radius in CSS px (at star.size = 1.0)
    coreColor: '#FFFFFF',   // Pinpoint hot white center
    coreRadius: 0.048,      // Normalized tight core width
    glowFalloff: 5.4,       // Higher = tighter, more restrained outer glow
    flareLength: 0.82,      // Relative reach of the primary 4-point diffraction spikes
    flareSharpness: 46.0,   // Higher = finer astronomical spike needles
    twinkleAmplitude: 0.14, // Subtle brightness breathing (+/- fraction)
    globalBrightness: 1.0,
    globalGlow: 1.0,
    globalFlare: 1.0,
    globalTwinkleSpeed: 1.0
  },

  // Thin astronomical connecting lines between linked experience stars
  lines: {
    color: '#B6A6E0',
    opacity: 0.34,          // Recommended subtle range: 0.25 - 0.45
    widthPx: 0.85,          // Desktop stroke width in CSS px (0.75 - 1.0)
    endpointFade: 0.06      // Gentle taper fraction into each star core
  },

  // Subtle collective motion — all stars and lines move together as one coherent structure
  motion: {
    floatAmplitudeX: 5.5,       // CSS px horizontal breathing
    floatAmplitudeY: 4.0,       // CSS px vertical breathing
    floatSpeedX: 0.22,          // Cycles speed (radians/sec)
    floatSpeedY: 0.17,
    driftCoupling: 0.65,        // Coupling to Galaxy.js spaceship camera drift
    perspectiveParallax: 10.0   // Subtle z-depth pointer parallax in CSS px
  },

  // Derived directly from src/ExperienceCatalog.js (edit experience data & star positions there)
  stars: EXPERIENCES.map(experience => ({
    id: experience.id,
    experienceId: experience.experienceId,
    connectedTo: experience.connectedTo,
    ...experience.star
  }))
};

/**
 * Spaceship-style HUD targeting, label reveal, and line illumination settings.
 */
export const CONSTELLATION_TARGETING = {
  hoverDurationMs: 250,          // Hover bracket & star brightness transition duration
  lineIlluminationMs: 400,       // Outward line illumination travel duration
  labelRevealDurationMs: 250,    // Role/title reveal duration
  hoverBrightness: 1.15,         // Active star brightness multiplier
  bracketSizePx: 44,             // Targeting bracket frame size around each star
  bracketPaddingPx: 4,           // Corner bracket outer gap
  bracketTravelPx: 6,            // Rest-to-locked bracket travel distance
  touchTargetSizePx: 48,         // Invisible star hit area (>= 44px minimum touch target)
  labelOffsetYPx: 26,            // Default vertical gap from star center to label
  peakLabelOffsetYPx: 48,        // Extra vertical clearance when connected lines descend on both sides
  labelShiftPx: 4,               // Subtle upward reveal shift for role title
  connectedLineColor: '#EAE4FA', // Restrained lavender-white highlight for illuminated lines
  connectedLineOpacity: 0.85,    // Peak opacity of connected lines on hover
  unselectedStarOpacity: 0.70,   // Dimming factor for unrelated stars
  unselectedLineOpacity: 0.20    // Dimming factor for unrelated lines
};

/**
 * Star selection, cinematic camera focusing, and content reveal settings.
 */
export const CONSTELLATION_FOCUS = {
  confirmationMs: 150,          // Brief HUD bracket confirmation before camera moves
  approachMs: 800,              // Camera approach duration toward the selected star
  settlingMs: 150,              // Final settle + targeting bracket fade-out
  contentRevealMs: 350,         // Editorial experience info fade + subtle vertical reveal
  returnDurationMs: 550,        // Smooth temporary return back to overview
  cameraEasing: 'cubicInOut',   // 'cubicInOut' | 'quartInOut' | 'quintInOut' | 'sineInOut'
  approachDistance: 1.55,       // Shared constellation perspective zoom multiplier
  selectedStarPosition: {
    desktop: [0.76, 0.46],      // Right side on desktop, reserving left for editorial info
    mobile: [0.50, 0.24]        // Upper-center on mobile, above editorial info
  },
  selectedStarBrightness: 1.24, // Subtle luminous prominence without overexposure
  finalStarScale: 1.55,         // Natural apparent size increase of the selected star
  unselectedStarVisibility: 0.22,
  connectedLineVisibility: 0.32,
  unrelatedLineVisibility: 0.08,
  starfieldResponse: 0.55,      // Coherent starfield pan & focal shift intensity
  starfieldForwardShift: 0.16,  // Gentle forward depth response during approach (no hyperspeed)
  contentShiftPx: 10            // Subtle vertical rise during content reveal
};
