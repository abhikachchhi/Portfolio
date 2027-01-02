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
  TIDAL_SYSTEM_PRESET, NGC4038_PRESET, NGC4039_PRESET
} from './project-galaxies/antennae-galaxies/galaxies/presets/antennae.js';
import { projectById } from './ProjectCatalog.js';

export const PROJECT_TARGETING = {
  durationMs: 240,
  bracketTravelPx: 8,
  bracketPaddingPx: 6,
  metadataShiftPx: 4,
  selectedBrightness: 1.05,
  unselectedOpacity: 0.76,
  coordinateHoldMs: 520,
  coordinateDecodeMs: 620,
  coordinateStaggerMs: 140
};

export const PROJECT_ALIGNMENT = {
  targetConfirmationMs: 150,
  labelFadeMs: 200,
  cameraAlignmentMs: 750,
  settlingMs: 100,
  returnDurationMs: 700,
  cameraEasing: 'cubicInOut', // 'cubicInOut' | 'quartInOut' | 'quintInOut' | 'sineInOut'
  alignmentDistance: 0.16,    // Fraction closer the 3D camera dollies toward the selected galaxy
  perspectiveAdjustment: 0.14,// Subtle 3D viewing-angle parallax during the turn
  starfieldAlignmentSpeed: 1, // Multiplier on starfield vanishing-point alignment
  nonSelectedEdgePush: 1.35,  // Radial push toward viewport edges as camera turns
  nonSelectedFadeEnd: 0.85,   // Alignment progress where non-selected galaxies finish fading out
  lockedScale: 1.18,          // Subtle final perspective scale once centered
  lockedDriftScale: 1         // Preserves subtle spaceship drift in target-locked state
};

export const PROJECT_GALAXY_ENTRY = {
  accelerationMs: 350,
  approachMs: 700,
  entryMs: 500,
  decelerationMs: 450,
  phaseOverlap: 0.25,          // Overlap fraction between consecutive phases for uninterrupted motion
  returnDurationMs: 1450,      // Smooth return flight back to galactic overview
  travelDistance: 0.84,        // Fraction of base camera distance traveled into the galaxy
  trajectory: {
    lateralOffset: 0.28,       // Off-core horizontal curve (fraction of galaxy radius) to avoid blinding core
    verticalOffset: 0.14,      // Off-core vertical curve (fraction of galaxy radius)
    arcHeight: 0.10            // Subtle mid-entry arc lift through the spiral arm plane
  },
  maxTravelSpeed: 0.85,        // Peak starfield & interior stream acceleration multiplier
  starStreakIntensity: 0.42,   // Restrained cinematic star elongation during Approach/Entry
  particleVisibility: 1.0,     // Visibility multiplier for interior galaxy particles
  interiorDensity: 1.0,        // Density multiplier for the interior star/wisp volume (auto-scaled on compact viewports)
  arrivalCameraPosition: [0.34, 0.14, 0.22], // Normalized [x, y, z] offset inside the galaxy (fraction of radius)
  arrivalFov: 56,              // Wide, comfortable interior perspective FOV in degrees
  interiorGalaxyBrightness: 0.52, // Dimming factor on the outer galaxy at arrival for dark readability
  interiorCoreFade: 0.28,      // Attenuates bright core glow at arrival so there is no white washout
  interiorDriftSpeed: 1.6,     // Subtle continuous forward drift speed inside the galaxy after arrival
  perGalaxy: {
    'milky-way': { arrivalPosition: [0.34, 0.14, 0.24], lookOffset: [-0.14, -0.04, -0.18] },
    'andromeda': { arrivalPosition: [0.36, 0.16, 0.22], lookOffset: [-0.16, -0.04, -0.16] },
    'antennae':  { arrivalPosition: [0.28, -0.12, 0.26], lookOffset: [-0.10, 0.06, -0.18] }
  }
};

// position is the center, measured from the left and top of the area below the header.
// scale is a fraction of that area's shorter dimension. maxWidth/maxHeight keep the compositions apart.
// depth uses world units (positive is closer). orientation is an additional XYZ rotation in radians.
// rotation and animationSpeed are multipliers on the original preset behavior.
// Edit the imported presets for the source colours, particle counts, tilt, and rotation direction.
export const PROJECT_GALAXIES = [
  {
    ...projectById.get('milky-way'),
    models: [[SpiralGalaxy, MILKY_WAY_PRESET]],
    camera: { position: [0, 1.4, 30.5], target: [0, 0, 0], fov: 45, far: 1000 },
    bloom: { strength: 0.44, radius: 0.62, threshold: 0.66 },
    exposure: 1.16,
    frameAspect: 1.63,
    desktop: { position: [0.24, 0.53], scale: 0.38, maxWidth: 0.33, maxHeight: 0.43 },
    portrait: { position: [0.36, 0.14], scale: 0.36, maxWidth: 0.56, maxHeight: 0.25 },
    depth: 0, orientation: [0, 0, 0], rotation: 1, opacity: 1, animationSpeed: 1
  },
  {
    ...projectById.get('andromeda'),
    models: [[AndromedaGalaxy, ANDROMEDA_PRESET], [EllipticalGalaxy, M32_PRESET], [EllipticalGalaxy, M110_PRESET]],
    camera: { position: [0, 1.8, 42.5], target: [0, 0.2, 0], fov: 45, far: 1000 },
    bloom: { strength: 0.42, radius: 0.62, threshold: 0.68 },
    exposure: 1.18,
    frameAspect: 1.8,
    desktop: { position: [0.73, 0.26], scale: 0.31, maxWidth: 0.36, maxHeight: 0.34 },
    portrait: { position: [0.64, 0.49], scale: 0.36, maxWidth: 0.58, maxHeight: 0.24 },
    depth: 0, orientation: [0, 0, -0.96], rotation: 1, opacity: 1, animationSpeed: 1
  },
  {
    ...projectById.get('antennae'),
    models: [[AntennaeTidalSystem, TIDAL_SYSTEM_PRESET], [CollidingGalaxyCore, NGC4038_PRESET],
      [CollidingGalaxyCore, NGC4039_PRESET]],
    camera: { position: [1, 0.6, 58], target: [0.6, 0, 0], fov: 45, far: 1200 },
    bloom: { strength: 0.46, radius: 0.64, threshold: 0.66 },
    exposure: 1.18,
    frameAspect: 1.5,
    desktop: { position: [0.69, 0.69], scale: 0.36, maxWidth: 0.33, maxHeight: 0.35 },
    portrait: { position: [0.40, 0.83], scale: 0.38, maxWidth: 0.58, maxHeight: 0.25 },
    depth: 0, orientation: [0, 0, 0], rotation: 1, opacity: 1, animationSpeed: 1
  }
];
