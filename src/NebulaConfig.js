// Visual defaults from cosmic_nebula.html. Edit these values and reload About.
export const NEBULA_CONFIG = {
  palette: {
    pureSpace:      '#020205',
    deepIndigo:     '#171629',
    cosmicViolet:   '#493963',
    dustyBlue:      '#5976A3',
    softLavender:   '#B6A6E0',
    champagneGold:  '#D4B483',
    starlightWhite: '#EFEDF8',
  },
  nebula: {
    particleCount:  85000,  // Real 3D ultra-fine filament & star-dust points
    filamentGain:   1.04,   // Illuminated filament & star-dust brightness
    gasDensity:     0.98,   // Deep translucent volumetric gas veils
    dustLanes:      1.30,   // Dark obscuring dust silhouettes & cavities
    goldAccent:     0.95,   // Sparing champagne gold ionized rim intensity
    bloomStrength:  0.24,   // Restrained telescope bloom (zero neon washout)
    turbulence:     0.32,   // Glacial internal filament drift
  },
  camera: {
    baseFovDeg:       130,
    journeyLength:    64.0, // Distance covered across the 0?1 startProgress range.
    startProgress:    0.0, // Initial position along that range.
    hoverIntensity:   0.85, // Organic 6-DOF spaceship hover
    autoCruiseSpeed:  0.04, // World units per second (0 disables forward cruise)
    cruiseLoopDistance: 28, // World units before the original cruise wraps
    mouseParallax:    0.15, // Cockpit perspective tilt with cursor
    starFlightTarget: [6.5, 3, -16], // World-space point in the bright right-hand cloud
    starFlightMinDistance: 12, // Keep the target ahead along the cloud as the camera cruises
  },
  // The portfolio?s Galaxy starfield is independent of these demo stars.
  stars: {
    enabled:          true,
    count:            4200,
    brightness:       1.25,
  },
  arrival: {
    startScale: 0.04, // Fraction of the final projected size
    revealMs: 125, // Fade from the first frames of star travel
  },
  rendering: {
    maxDpr:           2,
    atlasSize:        1024,
    bloomScale:       0.25,
    bloomMinSize:     64,
    bloomRadius:      1.8,
  },
};
