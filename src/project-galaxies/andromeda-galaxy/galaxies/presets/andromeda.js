/**
 * Andromeda Galaxy (M31 · SA(s)b) and its two iconic dwarf elliptical
 * satellite galaxies (M32 and M110). Each body rotates slowly around its own
 * tilted axis and floats independently in 3D space.
 */

export const ANDROMEDA_PRESET = {
  name: 'Andromeda',
  subtitle: 'Grand Spiral Galaxy · M31 · SA(s)b',
  seed: 31002026,
  isSatellite: false,

  position: { x: 0, y: 0, z: 0 },

  // Iconic steep ~73–77° inclination sweeping lower-left to upper-right
  tilt: {
    x: 0.30,
    y: 0.06,
    z: 0.48,
  },

  radius: 17.5,
  bulgeRadius: 3.6,
  ringRadius: 9.8,
  ringWidth: 2.15,
  armCount: 2,
  secondaryArms: 2,
  spiralTightness: 5.6,
  spiralScale: 1.55,
  windSign: 1,

  rotationSpeed: 0.036,
  float: {
    ampX: 0.16,
    ampY: 0.26,
    ampZ: 0.14,
    freqX: 0.18,
    freqY: 0.29,
    freqZ: 0.15,
    swayAmplitude: 0.011,
    swaySpeed: 0.2,
    phaseX: 0.3,
    phaseY: 0.9,
    phaseZ: 2.1,
  },

  counts: {
    clouds: 4400,
    dust: 4600,
    bulgeStars: 40000,
    armStars: 115000,
    clusterStars: 32000,
    haloStars: 18000,
    hAlphaKnots: 240,
  },

  palette: {
    coreHot: '#fff8e0',
    coreGold: '#ffd480',
    coreAmber: '#c7883f',
    innerDisk: '#e8cfa0',
    midDisk: '#cfd4e2',
    outerBlue: '#7fb3ff',
    deepBlue: '#5185f2',
    obStar: '#c8e0ff',
    haloGold: '#b8986b',
    haloCool: '#667ca6',
    nebulaCore: '#f2c47c',
    nebulaMid: '#a69a8b',
    nebulaOuter: '#4f73ba',
    dustDark: '#070405',
    dustBrown: '#1a0e08',
    hAlphaDeep: '#e85f94',
    hAlphaBright: '#ff9bc0',
  },
};

/**
 * Messier 32 — compact, bright warm creamy-white elliptical satellite
 * tucked south-southeast below M31's golden core.
 */
export const M32_PRESET = {
  name: 'M32',
  subtitle: 'Compact Elliptical Satellite',
  seed: 32002026,
  isSatellite: true,

  position: { x: 2.6, y: -3.5, z: 2.5 },
  tilt: { x: 0.18, y: 0.25, z: 0.32 },
  radius: 1.85,
  scale: [1.0, 0.82, 0.85],
  concentration: 2.45,
  glowIntensity: 0.88,
  hazeAlpha: 0.044,

  rotationSpeed: 0.055,
  rotationDirection: 1,
  float: {
    ampX: 0.12,
    ampY: 0.18,
    ampZ: 0.1,
    freqX: 0.28,
    freqY: 0.39,
    freqZ: 0.23,
    swayAmplitude: 0.015,
    swaySpeed: 0.3,
    phaseX: 1.9,
    phaseY: 3.1,
    phaseZ: 0.7,
  },

  counts: {
    clouds: 240,
    stars: 14000,
  },

  palette: {
    coreHot: '#fffaf0',
    coreWarm: '#f6dfb2',
    outer: '#bfa882',
    haze: '#e5cb9d',
  },
};

/**
 * Messier 110 — larger, softer, elongated pale ivory dwarf elliptical
 * companion hovering northwest above M31's inclined disk.
 */
export const M110_PRESET = {
  name: 'M110',
  subtitle: 'Dwarf Elliptical Satellite',
  seed: 11002026,
  isSatellite: true,

  position: { x: -4.6, y: 6.1, z: -2.2 },
  tilt: { x: 0.35, y: 0.15, z: 0.62 },
  radius: 3.3,
  scale: [1.25, 0.68, 0.78],
  concentration: 1.95,
  glowIntensity: 0.56,
  hazeAlpha: 0.028,

  rotationSpeed: 0.028,
  rotationDirection: -1,
  float: {
    ampX: 0.14,
    ampY: 0.22,
    ampZ: 0.12,
    freqX: 0.19,
    freqY: 0.26,
    freqZ: 0.16,
    swayAmplitude: 0.012,
    swaySpeed: 0.22,
    phaseX: 4.1,
    phaseY: 2.2,
    phaseZ: 5.0,
  },

  counts: {
    clouds: 280,
    stars: 18000,
  },

  palette: {
    coreHot: '#fff7e6',
    coreWarm: '#e9d3ad',
    outer: '#a39582',
    haze: '#cbb798',
  },
};
