/**
 * Milky Way (SBbc barred spiral galaxy) preset tuned to match the attached
 * high-resolution reference photo: bright incandescent white-cream bulge,
 * elongated central bar, sweeping spiral arms with glittering ice-blue OB
 * knots, dark brownish-black absorption dust lanes, and oblique diagonal tilt.
 */
export const MILKY_WAY_PRESET = {
  name: 'Milky Way',
  subtitle: 'Barred Spiral Galaxy · SBbc',
  seed: 20261227,

  position: { x: 0, y: 0, z: 0 },

  // Oblique diagonal tilt (~24° above edge-on) sweeping bottom-left to top-right
  tilt: {
    x: 0.42,
    y: 0.08,
    z: 0.54,
  },

  // Galactic morphology
  radius: 13.8,
  barLength: 3.0,
  barWidth: 1.25,
  barAngle: 0.32,
  primaryArms: 2,
  secondaryArms: 2,
  spiralTightness: 3.85,
  spiralScale: 1.25,
  windSign: 1,

  // Idle state: slow rotation around own axis + subtle independent floating motion
  rotationSpeed: 0.042,
  float: {
    ampX: 0.14,
    ampY: 0.28,
    ampZ: 0.12,
    freqX: 0.21,
    freqY: 0.34,
    freqZ: 0.17,
    swayAmplitude: 0.014,
    swaySpeed: 0.25,
    phaseX: 0.4,
    phaseY: 1.1,
    phaseZ: 2.3,
  },

  // High-resolution particle budgets (~185k crisp stars + diffuse clouds + dark dust)
  counts: {
    clouds: 3800,
    dust: 3400,
    bulgeStars: 25000,
    armStars: 110000,
    clusterStars: 35000,
    haloStars: 15000,
  },

  palette: {
    coreHot: '#fffaf0',
    coreWarm: '#f6d9a6',
    coreAmber: '#b88b5a',
    innerArm: '#e8e0d2',
    midArm: '#cdd4e6',
    outerArmBlue: '#8eb2f5',
    deepArmBlue: '#5f82db',
    obStar: '#c8ddff',
    haloWarm: '#9e8974',
    haloCool: '#5b6c8f',
    nebulaCore: '#ecc794',
    nebulaMid: '#a89c8f',
    nebulaOuter: '#5b72a3',
    dustDark: '#09060a',
    dustWarm: '#180f0b',
  },
};
