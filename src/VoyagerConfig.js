/**
 * Centralized configuration for the Contact page Voyager 1 3D environment.
 * No UI config panel is exposed — edit these values directly to tune framing,
 * materials, deep-space lighting, idle motion, antenna transmission pulses,
 * route transitions, and performance limits.
 */
export const VOYAGER_CONFIG = {
  model: {
    assetPath: 'media/voyager.glb',
    dracoPath: 'third-party/draco/',
    // Screen-space world offset relative to camera center (positive X = right, positive Y = up)
    position: {
      desktop: [1.42, 0.24, 0],
      tablet:  [0.75, 0.18, 0],
      tabletPortrait: [0.64, 0.18, 0],
      mobile:  [0.0, 1.42, 0]
    },
    // Uniform scale applied after normalizing the spacecraft's antenna/body unit scale
    scale: {
      desktop: 0.66,
      tablet:  0.54,
      tabletPortrait: 0.44,
      mobile:  0.38
    },
    // Natural three-quarter presentation angle (radians: X, Y, Z)
    orientation: [0.58, -0.68, 0.24],
    // Gentle PBR calibration preserving authentic NASA textures without purple wash or plastic shine
    materials: {
      antennaColor: '#DCDCE3',
      antennaRoughness: 0.78,
      antennaMetalness: 0.08,
      goldColor: '#BFA16A',
      goldMetalness: 0.65,
      goldRoughness: 0.36,
      bodyColor: '#777981',
      bodyMetalness: 0.56,
      bodyRoughness: 0.48,
      envMapIntensity: 0.55
    }
  },

  lighting: {
    keyColor: '#EFEDF8',        // Distant starlight key light
    keyIntensity: 2.85,
    keyPosition: [-4.5, 5.2, 6.0],
    rimColor: '#B6A6E0',        // Subtle lavender edge illumination
    rimIntensity: 1.55,
    rimPosition: [5.5, 2.0, -5.0],
    goldFillColor: '#E8CFA0',   // Soft warm bounce near thermal insulation
    goldFillIntensity: 0.68,
    goldFillPosition: [1.6, -3.5, 3.2],
    ambientColor: '#231F33',
    ambientIntensity: 0.48,
    exposure: 1.12,
    shadowIntensity: 0.78
  },

  motion: {
    rotationSpeed: 0.10,                 // Slow interstellar drift speed (rad/sec basis)
    rotationAmplitude: [0.04, 0.075, 0.025],
    floatingSpeed: 0.26,
    floatingAmplitude: [0.045, 0.065, 0.025],
    cameraDrift: 0.45,                   // Coupling to Galaxy.js spaceship camera hover
    viewingDistance: {
      desktop: 6.2,
      tablet:  6.9,
      tabletPortrait: 7.4,
      mobile:  7.8
    }
  },

  transmission: {
    signalColor: '#DFD6F7',     // Restrained lavender-white communication pulse
    pulseDurationMs: 1450,
    pulseSpeed: 1.0,
    pulseWidth: 0.075,
    signalOpacity: 0.52,
    signalIntensity: 1.0,
    signalDistance: 2.8,
    antennaBoost: 0.48,         // Brief illumination boost at the high-gain dish
    rimBoost: 0.38              // Subtle environmental rim lift during hover
  },

  transitions: {
    startScale: 0.05,           // Initial distant apparent scale on approach
    approachDistance: 9.0,      // Extra camera distance during arrival/departure
    approachDurationMs: 900,
    acceleration: 0.25,
    deceleration: 0.45,
    departureDurationMs: 600,
    cameraEasing: 'cubicInOut',
    contentRevealMs: 420
  },

  performance: {
    quality: 'high',            // 'high' | 'medium' | 'low'
    maxPixelRatio: 2,
    mobilePixelRatio: 1.35,
    mobileShadows: false,
    reducedMotion: 'static'     // Freezes idle/transition motion when prefers-reduced-motion is enabled
  },

  optional: {
    // Disabled by default. Note: NASA's Voyager Probe (B).glb merges the Golden Record into
    // the shared `tex_01` mesh, so no isolated Golden Record mesh node exists in this GLB.
    goldenRecordEnabled: false,
    goldenRecordMessage: 'In a universe this vast, every connection matters.'
  }
};
