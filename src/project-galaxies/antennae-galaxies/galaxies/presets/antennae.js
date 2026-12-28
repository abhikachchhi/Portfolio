/**
 * Antennae Galaxies (NGC 4038 & NGC 4039 · Arp 244)
 * Iconic colliding starburst pair with dual golden-orange cores, vivid pink
 * H-II emission nebulae, electric blue super star clusters, dark dust bridge,
 * and two vast sweeping 3D tidal antennae feelers.
 */

export const ANTENNAE_META = {
  name: 'Antennae',
  subtitle: 'Interacting Galaxies · NGC 4038 & NGC 4039',
};

export const NGC4038_PRESET = {
  name: 'NGC 4038',
  subtitle: 'Northern Colliding Spiral Core',
  seed: 40382026,

  position: { x: -2.2, y: 1.85, z: 0.7 },
  tilt: { x: 0.62, y: 0.24, z: -0.32 },

  radius: 7.4,
  bulgeRadius: 2.15,
  armCount: 2,
  spiralTightness: 3.1,
  spiralScale: 1.25,
  windSign: 1,
  warpAngle: 2.4,
  warpStrength: 0.24,
  starburstArcAngle: 0.35,

  rotationSpeed: 0.038,
  float: {
    ampX: 0.09,
    ampY: 0.12,
    ampZ: 0.08,
    freqX: 0.21,
    freqY: 0.3,
    freqZ: 0.18,
    swayAmplitude: 0.011,
    swaySpeed: 0.22,
    phaseX: 0.4,
    phaseY: 1.2,
    phaseZ: 2.5,
  },

  counts: {
    clouds: 1800,
    dust: 2200,
    bulgeStars: 24000,
    diskStars: 52000,
    clusterStars: 19000,
    hiiClouds: 200,
  },

  palette: {
    coreHot: '#fff6dc',
    coreGold: '#ffbd66',
    coreOrange: '#cf7230',
    innerDisk: '#e8b97e',
    midDisk: '#c7d3ea',
    blueCluster: '#66b3ff',
    deepBlue: '#4684f0',
    cyanSpark: '#b8e0ff',
    pinkHII: '#ff4f8b',
    magentaHII: '#ff88b8',
    dustDark: '#080405',
    dustMahogany: '#1c0c08',
  },
};

export const NGC4039_PRESET = {
  name: 'NGC 4039',
  subtitle: 'Southern Colliding Spiral Core',
  seed: 40392026,

  position: { x: 2.4, y: -1.95, z: -0.65 },
  tilt: { x: 0.48, y: -0.28, z: 0.56 },

  radius: 6.8,
  bulgeRadius: 2.0,
  armCount: 2,
  spiralTightness: 2.85,
  spiralScale: 1.2,
  windSign: -1,
  warpAngle: -0.9,
  warpStrength: 0.26,
  starburstArcAngle: -2.4,

  rotationSpeed: 0.034,
  float: {
    ampX: 0.1,
    ampY: 0.13,
    ampZ: 0.09,
    freqX: 0.18,
    freqY: 0.26,
    freqZ: 0.15,
    swayAmplitude: 0.012,
    swaySpeed: 0.19,
    phaseX: 2.6,
    phaseY: 0.5,
    phaseZ: 4.1,
  },

  counts: {
    clouds: 1700,
    dust: 2000,
    bulgeStars: 22000,
    diskStars: 48000,
    clusterStars: 18000,
    hiiClouds: 190,
  },

  palette: {
    coreHot: '#fff6dc',
    coreGold: '#ffbd66',
    coreOrange: '#cf7230',
    innerDisk: '#e8b97e',
    midDisk: '#c7d3ea',
    blueCluster: '#66b3ff',
    deepBlue: '#4684f0',
    cyanSpark: '#b8e0ff',
    pinkHII: '#ff4f8b',
    magentaHII: '#ff88b8',
    dustDark: '#080405',
    dustMahogany: '#1c0c08',
  },
};

export const TIDAL_SYSTEM_PRESET = {
  name: 'Antennae-Tidal-System',
  subtitle: 'Sweeping Tidal Feelers & Overlap Bridge',
  seed: 2442026,

  position: { x: 0, y: 0, z: 0 },
  tilt: { x: 0.04, y: 0.0, z: 0.0 },

  // Slow cohesive drift around the merger barycenter
  rotationSpeed: 0.01,
  rotationDirection: 1,
  float: {
    ampX: 0.07,
    ampY: 0.09,
    ampZ: 0.06,
    freqX: 0.14,
    freqY: 0.2,
    freqZ: 0.12,
    swayAmplitude: 0.008,
    swaySpeed: 0.15,
    phaseX: 1.0,
    phaseY: 2.2,
    phaseZ: 0.3,
  },

  // Graceful sweeping insect-like 3D antennae curves (distinct crescent feelers)
  northTail: [
    [-2.4, 2.2, 0.7],
    [-8.0, 4.2, 1.8],
    [-14.6, 8.6, 0.9],
    [-18.8, 14.8, -1.2],
    [-16.8, 19.8, -3.4],
    [-11.2, 22.0, -5.2],
  ],
  southTail: [
    [2.6, -2.1, -0.6],
    [8.8, -3.2, -1.6],
    [15.8, -6.2, -0.8],
    [21.6, -11.4, 1.4],
    [22.8, -16.8, 3.6],
    [18.6, -20.2, 5.4],
  ],

  counts: {
    tailClouds: 2800,
    tailStars: 54000,
    overlapStars: 16000,
    overlapDust: 1400,
    overlapHII: 220,
  },

  palette: {
    tailWarm: '#e0c7a4',
    tailSilver: '#b5c6e4',
    tailBlue: '#6ea2f5',
    blueCluster: '#66b3ff',
    cyanSpark: '#c2e6ff',
    pinkHII: '#ff4f8b',
    magentaHII: '#ff8fbe',
    dustDark: '#080405',
    dustMahogany: '#1c0c08',
  },
};
