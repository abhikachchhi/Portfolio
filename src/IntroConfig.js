/**
 * Centralized configuration for the initial loading screen and
 * homepage cinematic arrival sequence.
 *
 * All timings are in milliseconds unless noted otherwise.
 * Changes here take effect immediately without modifying controller logic.
 */
export const INTRO_CONFIG = Object.freeze({
  // Master switch for the loading overlay and intro sequence
  enabled: true,

  // How often the full cinematic Home intro plays:
  // 'session' = once per browser tab/session (recommended)
  // 'always'  = on every fresh load of Home
  // 'never'   = skip the cinematic intro (brief reveal only)
  frequency: 'session',

  // Key used in sessionStorage when frequency is 'session'
  storageKey: 'portfolio:intro-seen',

  // Visual appearance of the fullscreen loading screen
  branding: Object.freeze({
    starGlyph: '✦',
    name: 'Abhi',
    revealDurationMs: 180,
    showPercentageWhenMeasurable: true,
    lineWidthPx: 180,
    lineHeightPx: 1,
    accentColor: '#CABBFA'
  }),

  // Overlapping animation timeline after required initial assets are ready.
  // Total cinematic duration is ~1.55s–1.75s from asset readiness.
  timing: Object.freeze({
    // Phase A — Initialization / Loading interface exit
    loaderExitMs: 200,

    // Phase B — Entering space / Starfield reveal
    starfieldRevealDelayMs: 60,
    starfieldRevealMs: 250,

    // Phase C — Restrained starfield acceleration
    accelerationDelayMs: 180,
    accelerationMs: 450,

    // Phase D — Homepage black hole video reveal & scale approach
    blackHoleApproachDelayMs: 480,
    blackHoleApproachMs: 600,

    // Phase E — Deceleration & homepage content arrival
    decelerationDelayMs: 920,
    decelerationMs: 350,
    contentRevealDelayMs: 1250,
    contentRevealMs: 300,

    // Brief reveal used for repeat visits to Home or direct links to subpages
    directRouteRevealMs: 260,

    // Fade duration when the visitor activates Skip Intro
    skipFadeMs: 180
  }),

  // Subtle physical parameters for the Home opening movement
  motion: Object.freeze({
    accelerationIntensity: 0.58, // Restrained star-warp peak (0–1)
    blackHoleStartScale: 0.58,   // Uniform scale fraction at approach start
    contentRevealOffsetPx: 10,   // Subtle upward settle for .shell content
    minDriftMultiplier: 0.25     // Camera drift damping while accelerating
  }),

  // Asset-loading safeguards
  loading: Object.freeze({
    assetTimeoutMs: 4500,        // Hard safety ceiling so visitors are never stuck
    videoTimeoutMs: 3500,        // Fallback timeout for BlackHole1.mp4 readiness
    minLoaderDisplayMs: 0,       // Do not artificially delay fast loads
    skipButtonDelayMs: 250       // Delay before showing Skip Intro while loading/playing
  }),

  // Progressive background preloading of non-initial environments
  preloading: Object.freeze({
    enabled: true,
    delayAfterUsableMs: 1200,    // Wait after page becomes usable before warming other scenes
    respectSaveData: true,       // Skip background downloads on Save-Data / 2g connections
    disableOnMobile: true        // Conserve bandwidth/battery on coarse-pointer or small viewports
  }),

  // Behavior when prefers-reduced-motion: reduce is active
  reducedMotion: Object.freeze({
    skipCinematic: true,
    revealDurationMs: 0
  })
});
