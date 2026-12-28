import { SpiralGalaxy } from './project-galaxies/milkyway/galaxies/SpiralGalaxy.js';
import { MILKY_WAY_PRESET } from './project-galaxies/milkyway/galaxies/presets/milkyWay.js';
import { AndromedaGalaxy } from './project-galaxies/andromeda-galaxy/galaxies/AndromedaGalaxy.js';
import { EllipticalGalaxy } from './project-galaxies/andromeda-galaxy/galaxies/EllipticalGalaxy.js';
import {
  ANDROMEDA_PRESET, M32_PRESET, M110_PRESET
} from './project-galaxies/andromeda-galaxy/galaxies/presets/andromeda.js';
import { AntennaeTidalSystem } from './project-galaxies/antennae-galaxies/galaxies/AntennaeTidalSystem.js';
import { CollidingGalaxyCore } from './project-galaxies/antennae-galaxies/galaxies/CollidingGalaxyCore.js';
import {
  ANTENNAE_META, TIDAL_SYSTEM_PRESET, NGC4038_PRESET, NGC4039_PRESET
} from './project-galaxies/antennae-galaxies/galaxies/presets/antennae.js';

export const PROJECT_TARGETING = {
  durationMs: 240,
  bracketTravelPx: 8,
  bracketPaddingPx: 6,
  metadataShiftPx: 4,
  selectedBrightness: 1.05,
  unselectedOpacity: 0.76
};

const galaxyStack = ['JavaScript', 'Three.js', 'GLSL'];

// position is the center, measured from the left and top of the area below the header.
// scale is a fraction of that area's shorter dimension. maxWidth/maxHeight keep the compositions apart.
// depth uses world units (positive is closer). orientation is an additional XYZ rotation in radians.
// rotation and animationSpeed are multipliers on the original preset behavior.
// Edit the imported presets for the source colours, particle counts, tilt, and rotation direction.
export const PROJECT_GALAXIES = [
  {
    id: 'milky-way',
    name: MILKY_WAY_PRESET.name,
    technologies: [...galaxyStack],
    route: '/projects/milky-way',
    models: [[SpiralGalaxy, MILKY_WAY_PRESET]],
    camera: { position: [0, 1.4, 30.5], target: [0, 0, 0], fov: 45, far: 1000 },
    bloom: { strength: 0.44, radius: 0.62, threshold: 0.66 },
    exposure: 1.16,
    frameAspect: 1.63,
    desktop: { position: [0.24, 0.53], scale: 0.38, maxWidth: 0.33, maxHeight: 0.43 },
    portrait: { position: [0.42, 0.32], scale: 0.34, maxWidth: 0.59, maxHeight: 0.19 },
    depth: 0, orientation: [0, 0, 0], rotation: 1, opacity: 1, animationSpeed: 1
  },
  {
    id: 'andromeda',
    name: ANDROMEDA_PRESET.name,
    technologies: [...galaxyStack],
    route: '/projects/andromeda',
    models: [[AndromedaGalaxy, ANDROMEDA_PRESET], [EllipticalGalaxy, M32_PRESET], [EllipticalGalaxy, M110_PRESET]],
    camera: { position: [0, 1.8, 42.5], target: [0, 0.2, 0], fov: 45, far: 1000 },
    bloom: { strength: 0.42, radius: 0.62, threshold: 0.68 },
    exposure: 1.18,
    frameAspect: 1.8,
    desktop: { position: [0.73, 0.26], scale: 0.31, maxWidth: 0.36, maxHeight: 0.34 },
    portrait: { position: [0.58, 0.57], scale: 0.34, maxWidth: 0.60, maxHeight: 0.18 },
    depth: 0, orientation: [0, 0, 0], rotation: 1, opacity: 1, animationSpeed: 1
  },
  {
    id: 'antennae',
    name: ANTENNAE_META.name,
    technologies: [...galaxyStack],
    route: '/projects/antennae',
    models: [[AntennaeTidalSystem, TIDAL_SYSTEM_PRESET], [CollidingGalaxyCore, NGC4038_PRESET],
      [CollidingGalaxyCore, NGC4039_PRESET]],
    camera: { position: [1, 0.6, 58], target: [0.6, 0, 0], fov: 45, far: 1200 },
    bloom: { strength: 0.46, radius: 0.64, threshold: 0.66 },
    exposure: 1.18,
    frameAspect: 1.5,
    desktop: { position: [0.69, 0.75], scale: 0.32, maxWidth: 0.30, maxHeight: 0.31 },
    portrait: { position: [0.46, 0.82], scale: 0.36, maxWidth: 0.58, maxHeight: 0.18 },
    depth: 0, orientation: [0, 0, 0], rotation: 1, opacity: 1, animationSpeed: 1
  }
];
