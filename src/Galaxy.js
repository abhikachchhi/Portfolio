/*! Galaxy by React Bits, copyright (c) 2026 David Haz.
 * Adapted for vanilla JavaScript under the MIT + Commons Clause license.
 * See third-party/react-bits-LICENSE.md in the built site.
 */

import { BLACK_HOLE_GLSL, BLACK_HOLE_OPTIONS, createBlackHoleRays, setBlackHoleUniforms } from './BlackHole.js';
import { getBlackHoleFraming, getDeviceProfile } from './ResponsiveConfig.js';
import { BLACK_HOLE_VIDEO_GLSL, createBlackHoleVideo } from './BlackHoleVideo.js';
import { routeTransition, smoothstep, TRANSITION_CONFIG } from './RouteTransition.js';
import { environmentForRoute, routes } from './routes.js';
import { completeProjectArrival } from './Navigation.js';
import { introController } from './IntroController.js';
import { INTRO_CONFIG } from './IntroConfig.js';
import { createNebulaLayer, NEBULA_COMPOSITE_GLSL, sampleNebulaTransition } from './Nebula.js';
import { createConstellationLayer } from './Constellation.js';
import {
  advanceProjectArrival, sampleCosmicPosition, sampleLandmarkConstellation,
  sampleLandmarkGalaxies, sampleLandmarkNebula, sampleLandmarkVoyager
} from './ProjectFlight.js';

const routeIndexByPath = new Map(routes.map((route, index) => [route.path, index]));
function indexOfRoute(path) {
  if (!path) return -1;
  if (routeIndexByPath.has(path)) return routeIndexByPath.get(path);
  if (path.startsWith('/projects/')) return routeIndexByPath.get('/projects') ?? 2;
  return -1;
}

const GALAXY_OPTIONS = {
  // The layout uses top-left coordinates. Both shaders use this bottom-left focal point.
  focal: [BLACK_HOLE_OPTIONS.horizontalPosition, 1 - BLACK_HOLE_OPTIONS.verticalPosition],
  density: 0.4,
  glowIntensity: 0.13,
  flareIntensity: 1,
  starSpeed: 0.5,
  mouseRepulsion: false,
  clickWarp: true,
  layers: 4
};

const PROJECT_STARFIELD = {
  visibleFraction: 0.48,
  cruiseSpeedMultiplier: 0.30,
  fullSpeedBoost: 0.65
};

const CAMERA_DRIFT_OPTIONS = {
  horizontalAmplitude: 8, // CSS pixels
  verticalAmplitude: 5,
  rollAmplitudeDegrees: 0.25,
  horizontalPeriod: 3, // Seconds
  verticalPeriod: 4,
  rollPeriod: 5,
  warpDriftSpeedMultiplier: 4.5,
  warpDriftAmplitudeMultiplier: 4.0, // Increase up to 1.15 for a wider drift during warp
  warpDriftResponse: 0.18 // Seconds, exponential smoothing time constant
};

const MAX_WARP_BOOST = 1.6;
const warpBoost = (state, controls) => Math.max(state.boost, MAX_WARP_BOOST * controls.galaxyWarp);

function driftWave(time, period, phase, secondaryRate) {
  const cycle = 2 * Math.PI * time / Math.max(period, 0.001);
  return 0.78 * Math.sin(cycle + phase) + 0.22 * Math.sin(cycle * secondaryRate - 1.7 * phase);
}

function advanceCameraDrift(state, elapsed, motion, transitionWarp) {
  if (!motion) {
    state.driftWarp = 0;
    state.transitionDriftWarp = 0;
    return;
  }

  const camera = CAMERA_DRIFT_OPTIONS;
  const target = state.clickWarpActive ? clamp(state.boost / MAX_WARP_BOOST, 0, 1) : 0;
  const previous = state.driftWarp;
  const response = elapsed / Math.max(0.001, camera.warpDriftResponse);
  const blend = -Math.expm1(-response);
  state.driftWarp = previous + (target - previous) * blend;
  const average = (Math.max(previous, state.transitionDriftWarp) + Math.max(state.driftWarp, transitionWarp)) * 0.5;
  state.transitionDriftWarp = transitionWarp;
  // Integrate speed so the existing phase carries through every change in warp intensity.
  state.cameraTime += elapsed * (1 + (Math.max(1, camera.warpDriftSpeedMultiplier) - 1) * average);
}

const MAX_LAYERS = 8;
const MAX_COLORS = 4;
const INTRO_SECONDS = 2.2;

const VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uFocal;
uniform vec2 uSkyPan;
uniform vec2 uCameraRoll;
uniform vec2 uRotation;
uniform float uGloss;
uniform float uDepth;
uniform float uDensity;
uniform float uStarPresence;
uniform float uHueShift;
uniform float uSpeed;
uniform vec2 uMouse;
uniform float uStarGlow;
uniform float uFlareGain;
uniform float uSquash;
uniform float uSaturation;
uniform float uMouseRepulsion;
uniform float uTwinkleIntensity;
uniform float uRotationAngle;
uniform float uRepulsionStrength;
uniform float uMouseActiveFactor;
uniform float uAutoCenterRepulsion;
uniform int uLayers;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform float uWarp;
uniform float uReveal;
uniform float uMode;
uniform vec3 uBackground;
uniform float uOpacity;
uniform float uHoleVisibility;
uniform vec3 uCrossing;
out vec4 outColor;

#define STAR_COLOR_CUTOFF 0.2
#define MAT45 mat2(0.7071, -0.7071, 0.7071, 0.7071)
#define PERIOD 3.0

float Hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float tri(float x) {
  return abs(fract(x) * 2.0 - 1.0);
}

float tris(float x) {
  float t = fract(x);
  return 1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0));
}

float trisn(float x) {
  float t = fract(x);
  return 2.0 * (1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0))) - 1.0;
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float Star(vec2 uv, float flare, vec2 radial, float invReach) {
#ifdef WARP
  float along = dot(uv, radial);
  float d = sqrt(max(dot(uv, uv) - uSquash * along * along, 0.0));
#else
  float d = length(uv);
#endif
  float m = uStarGlow / d;
  float rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
  m += rays * flare * uFlareGain;
  uv *= MAT45;
  rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
  m += rays * 0.3 * flare * uFlareGain;
  m *= smoothstep(1.0, 0.2, d * invReach);
#ifdef WARP
  m *= mix(1.0, smoothstep(1.0, 0.55, length(uv) * invReach), min(uWarp * 4.0, 1.0));
#endif
  return m;
}

vec3 StarLayer(vec2 uv, vec2 radial, vec2 repelAt, float pushCells, float spread) {
  vec3 col = vec3(0.0);
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 si = id + offset;
      float presence = 1.0;
      if (uStarPresence < 1.0) {
        // Keep the same star positions while progressively thinning the Projects backdrop.
        presence = smoothstep(0.0, 0.10, uStarPresence + 0.10 - Hash21(si + vec2(37.1, 13.7)));
        if (presence <= 0.0) continue;
      }
      float seed = Hash21(si);
      float size = fract(seed * 345.32);
      float glossLocal = tri(uGloss / (PERIOD * seed + 1.0));
      float flareSize = smoothstep(0.9, 1.0, size) * glossLocal;

#ifdef PALETTE
      float pick = Hash21(si + 7.0) * float(uColorCount);
      vec3 base = uColors[int(min(floor(pick), float(uColorCount - 1)))];
#else
      float red = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 1.0)) + STAR_COLOR_CUTOFF;
      float blu = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 3.0)) + STAR_COLOR_CUTOFF;
      float grn = min(red, blu) * seed;
      vec3 base = vec3(red, grn, blu);
      float hue = atan(base.g - base.r, base.b - base.r) / (2.0 * 3.14159) + 0.5;
      hue = fract(hue + uHueShift / 360.0);
      float sat = length(base - vec3(dot(base, vec3(0.299, 0.587, 0.114)))) * uSaturation;
      float val = max(max(base.r, base.g), base.b);
      base = hsv2rgb(vec3(hue, sat, val));
#endif

      vec2 pad = vec2(tris(seed * 34.0 + uTime * uSpeed / 10.0), tris(seed * 38.0 + uTime * uSpeed / 30.0)) - 0.5;
      vec2 shift = vec2(0.0);
      float invReach = 1.0;
#ifdef REPEL
      vec2 away = si + 0.5 + pad - repelAt;
      float dist = length(away);
      float q = dist * spread;
      float cells = pushCells * exp(-q * q);
      float moved = cells * inversesqrt(1.0 + cells * cells * 2.78);
      shift = away * (moved / max(dist, 0.0001));
      invReach = 1.0 / (1.0 - moved);
#endif
      float star = Star(gv - offset - pad - shift, flareSize, radial, invReach);
      float twinkle = trisn(uTime * uSpeed + seed * 6.2831) * 0.5 + 1.0;
      twinkle = mix(1.0, twinkle, uTwinkleIntensity);
      col += star * twinkle * size * base * presence;
    }
  }
  return col;
}

${BLACK_HOLE_GLSL}
${BLACK_HOLE_VIDEO_GLSL}
${NEBULA_COMPOSITE_GLSL}

vec2 cameraRotate(vec2 point) {
  return mat2(uCameraRoll.x, -uCameraRoll.y, uCameraRoll.y, uCameraRoll.x) * point;
}

vec4 galaxyColor(vec2 pixel, vec2 deflection, float holeImpact, float gasCoverage) {
  vec2 focalPx = uFocal * uResolution;
  vec2 uv = (pixel - focalPx) / uResolution.y - uSkyPan;
  float distanceFromFocal = length(uv);
  vec2 radial = distanceFromFocal > 0.0001 ? uv / distanceFromFocal : vec2(1.0, 0.0);
  vec2 mouseNorm = cameraRotate(uMouse - vec2(0.5));

  vec2 repelAt = vec2(0.0);
  float strength = 0.0;
  float push = 0.0;
  if (uAutoCenterRepulsion > 0.0) {
    strength = uAutoCenterRepulsion;
    push = strength * 0.05;
  } else if (uMouseRepulsion > 0.5) {
    repelAt = cameraRotate(uMouse * uResolution - focalPx) / uResolution.y;
    strength = max(uRepulsionStrength, 0.0);
    push = strength * 0.05 * uMouseActiveFactor;
  } else {
    // Keep the flight origin fixed while preserving pointer parallax farther out.
    float steering = smoothstep(0.0, 0.38, distanceFromFocal);
    uv += mouseNorm * 0.1 * uMouseActiveFactor * steering;
  }
  float radius = 0.16 + 0.04 * strength;

  float angle = uRotationAngle;
  uv = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * uv;
  uv = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * uv;
  vec2 lens = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * (deflection / uResolution.y);
  lens = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * lens;
  radial = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * radial;
  radial = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * radial;
  repelAt = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * repelAt;
  repelAt = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * repelAt;

  vec3 col = vec3(0.0);
  float layers = float(uLayers);
  for (int k = 0; k < ${MAX_LAYERS}; k++) {
    if (k >= uLayers) break;
    float i = float(k) / layers;
    float depth = fract(i + uDepth);
    float scale = mix(20.0 * uDensity, 0.5 * uDensity, depth);
    float fade = depth * (1.0 - smoothstep(0.9, 1.0, depth));
    fade *= visibleStarFraction(holeImpact, depth, gasCoverage);
    vec2 offset = vec2(i * 453.32);
    vec2 layerUv = uv + lens * (1.0 - uHoleImages.w * depth);
    col += StarLayer(layerUv * scale + offset, radial, repelAt * scale + offset, push * scale, 1.0 / (scale * radius)) * fade;
  }
  col *= uReveal;

  if (uMode > 1.5) {
    vec3 lit = col * smoothstep(0.0, 0.3, length(col));
    float energy = max(max(lit.r, lit.g), lit.b);
    vec3 tint = lit / max(energy, 0.0001);
    vec3 ink = tint * (0.16 / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 0.16));
    float coverage = pow(min(energy * 1.3, 1.0), 1.3) * 0.92 * uOpacity;
    return uMode > 2.5 ? vec4(ink * coverage, coverage) : vec4(mix(uBackground, ink, coverage), 1.0);
  } else if (uMode > 0.5) {
    float alpha = min(smoothstep(0.0, 0.3, length(col)), 1.0) * uOpacity;
    return vec4(col * alpha, alpha);
  } else {
    return vec4(mix(uBackground, col, uOpacity), 1.0);
  }
}

void main() {
  vec2 focalPx = uFocal * uResolution;
  vec2 pixel = focalPx + cameraRotate(gl_FragCoord.xy - focalPx);
  vec2 point = holeCoordinates(pixel);
  float impact = length(point);
  if (uHoleScale.x <= 0.0 || uHoleVisibility <= 0.0 || impact >= uHoleGeometry.w) {
    float starImpact = uHoleVisibility > 0.0 && uHoleScale.x > 0.0 ? impact : 1e6;
    vec4 sky = galaxyColor(pixel, vec2(0.0), starImpact, 0.0);
    outColor = compositeNebula(sky, gl_FragCoord.xy / uResolution) * uCrossing.z;
    return;
  }

  float row = holeRayRow(impact);
  vec2 gasPoint = point;
  float gasImpact = impact;
  float horizon = uHoleGeometry.x;
  if (impact > horizon && uCrossing.y > 0.0) {
    float falloff = smoothstep(horizon, horizon * 1.65, impact);
    gasImpact = horizon + (impact - horizon) / (1.0 + uCrossing.y * falloff);
    gasPoint *= gasImpact / impact;
  }
  vec4 gas;
  vec3 gasColor;
  if (uHoleVideoActive) {
    gas = videoBlackHole(gasPoint);
    gasColor = gas.rgb;
  } else {
    gas = traceAccretionDisk(gasPoint, gasImpact, gasImpact == impact ? row : holeRayRow(gasImpact));
    gasColor = displayGas(gas.rgb + shadowRimLight(gasPoint, gasImpact, gas.a));
  }

  float antialias = uHoleScale.y;
  vec4 scene = vec4(gasColor, 1.0);
  if (impact > horizon - antialias) {
    float outsideShadow = smoothstep(horizon - antialias, horizon + antialias, impact);
    vec4 stars = galaxyColor(pixel, holeStarDeflection(point, impact, row) * (1.0 + uCrossing.x), impact, gas.a);
    vec3 color = min(gasColor + stars.rgb * outsideShadow, vec3(1.0));
    float alpha = max(mix(1.0, stars.a, outsideShadow), max(max(color.r, color.g), color.b));
    scene = vec4(color, alpha);
  }
  if (uHoleVisibility < 1.0) {
    vec4 clearSky = galaxyColor(pixel, vec2(0.0), 1e6, 0.0);
    scene = mix(clearSky, scene, uHoleVisibility);
  }
  outColor = scene * uCrossing.z;
}`;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const keyOf = (palette, repel, warp) => (palette ? 4 : 0) + (repel ? 2 : 0) + (warp ? 1 : 0);

const start = (gl, palette, repel, warp) => {
  const defines = `${palette ? '#define PALETTE\n' : ''}${repel ? '#define REPEL\n' : ''}${warp ? '#define WARP\n' : ''}`;
  const program = gl.createProgram();
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  if (!program || !vertex || !fragment) {
    gl.deleteProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }
  gl.shaderSource(vertex, VERTEX);
  gl.shaderSource(fragment, FRAGMENT.replace('\n', `\n${defines}`));
  gl.compileShader(vertex);
  gl.compileShader(fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, 0, 'aPosition');
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return program;
};

const finish = (gl, program) => {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
};

function mountGalaxy(container, {
  focal = [0.5, 0.5],
  rotation = [1.0, 0.0],
  starSpeed = 0.5,
  density = 1,
  hueShift = 140,
  disableAnimation = false,
  speed = 1.0,
  mouseInteraction = true,
  glowIntensity = 0.3,
  saturation = 0.0,
  mouseRepulsion = true,
  repulsionStrength = 2,
  twinkleIntensity = 0.3,
  rotationSpeed = 0.1,
  autoCenterRepulsion = 0,
  transparent = true,
  lightMode = false,
  starColors,
  starSize = 1,
  flareIntensity = 1,
  layers = 4,
  direction = 'forward',
  clickWarp = true,
  intro = true,
  backgroundColor,
  opacity = 1,
  dpr
} = {}) {
  const palette = Array.isArray(starColors) ? starColors.filter(Boolean).slice(0, MAX_COLORS) : [];
  const settings = {
    focal: Array.isArray(focal) ? focal : [0.5, 0.5],
    rotation: Array.isArray(rotation) ? rotation : [1, 0],
    starSpeed,
    density: Math.max(0.01, density),
    hueShift,
    disableAnimation,
    speed,
    mouseInteraction,
    glowIntensity: Math.max(0, glowIntensity),
    saturation: Math.max(0, saturation),
    mouseRepulsion,
    repulsionStrength,
    twinkleIntensity: clamp(twinkleIntensity, 0, 1),
    rotationSpeed,
    autoCenterRepulsion: Math.max(0, autoCenterRepulsion),
    transparent,
    lightMode,
    palette,
    starSize: Math.max(0, starSize),
    flareIntensity: Math.max(0, flareIntensity),
    layers: clamp(Math.round(layers), 2, MAX_LAYERS),
    reverse: direction === 'backward',
    clickWarp,
    intro,
    backgroundColor,
    opacity: clamp(opacity, 0, 1),
    dpr
  };
  const canvas = container.querySelector('canvas');
  if (!canvas) {
    introController.markRendererReady({ fallback: true });
    return;
  }
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false
  });
  if (!gl) {
    introController.markRendererReady({ fallback: true });
    return;
  }

  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = new Map();
  const entry = (palette, repel, warp) => {
    const key = keyOf(palette, repel, warp);
    let found = programs.get(key);
    if (!found) {
      found = { program: start(gl, palette, repel, warp), linked: null, done: false };
      programs.set(key, found);
    }
    return found;
  };
  const variant = (palette, repel, warp, wait) => {
    const found = entry(palette, repel, warp);
    if (!found.done && found.program) {
      if (!wait && parallel && !gl.getProgramParameter(found.program, parallel.COMPLETION_STATUS_KHR)) return null;
      found.linked = finish(gl, found.program);
      found.done = true;
    }
    return found.linked;
  };
  if (!variant(settings.palette.length > 0, false, false, true)) {
    programs.forEach(found => found.program && gl.deleteProgram(found.program));
    introController.markRendererReady({ fallback: true });
    return;
  }

  const buffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  if (!buffer || !vao) {
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    programs.forEach(({ program }) => gl.deleteProgram(program));
    introController.markRendererReady({ fallback: true });
    return;
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const compactViewport = window.matchMedia('(pointer: coarse), (max-width: 600px)');
  const rays = createBlackHoleRays(gl, compactViewport.matches);
  const sky = container.parentElement;
  const video = sky?.dataset.blackHole === 'video' ? sky.querySelector('video') : null;
  const videoBackground = createBlackHoleVideo(gl, video);
  const cache = new Map();
  const parse = (value, fallback) => {
    if (!value) return fallback;
    const key = String(value);
    if (cache.has(key)) return cache.get(key);
    let rgb = fallback;
    if (probe) {
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = '#000000';
      probe.fillStyle = key;
      probe.fillRect(0, 0, 1, 1);
      const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
      rgb = [r / 255, g / 255, b / 255];
    }
    cache.set(key, rgb);
    return rgb;
  };
  const colors = new Float32Array(MAX_COLORS * 3);

  const pointer = { x: 0.5, y: 0.5, inside: false };
  const state = {
    time: 0,
    diskTime: 0,
    cameraTime: 0,
    driftWarp: 0,
    transitionDriftWarp: 0,
    clickWarpActive: false,
    skipApproach: motionPreference.matches,
    gloss: 0,
    depth: 0,
    angle: 0,
    mx: 0.5,
    my: 0.5,
    active: 0,
    boost: 0,
    reveal: introController.isActive() ? introController.getState().starfieldReveal : 1
  };
  let raf = 0;
  let last = 0;
  let visible = true;
  let viewportWidth = 1;
  let viewportHeight = 1;
  let pixelRatio = 1;
  let nebulaLayer;
  let nebulaFailed = false;
  let nebulaWarmed = false;
  let constellationLayer;
  let constellationFailed = false;
  let voyagerLayer;
  let voyagerModule;
  let voyagerImport;
  let voyagerFailed = false;
  let projectGalaxies;
  let projectModule;
  let projectImport;
  let projectsFailed = false;
  let projectArrival;
  let projectFlightSpeed = 0;
  let projectStarStreak = 0;
  let lastIdleWarmup = 0;
  let videoVisible = false;
  let contextLost = false;
  const shellEl = document.querySelector('.shell');
  const headerEl = document.querySelector('.site-header');
  let cachedHeaderHeight = 0;

  const restoreRawTextures = () => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rays?.texture ?? null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, videoBackground?.texture ?? null);
    gl.activeTexture(gl.TEXTURE0);
  };

  const syncVideoPlayback = () => {
    videoBackground?.syncPlayback(motionPreference.matches || !videoVisible || contextLost);
  };

  const sizeCanvas = ratio => {
    const width = Math.max(1, Math.round(viewportWidth * ratio));
    const height = Math.max(1, Math.round(viewportHeight * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  };

  const cameraView = (controls, intro) => {
    const camera = CAMERA_DRIFT_OPTIONS;
    const reduce = motionPreference.matches;
    const warp = Math.max(state.driftWarp, controls.galaxyWarp, intro?.active ? intro.warp : 0);
    const driftScale = intro?.active ? intro.driftMultiplier : 1;
    const amplitude = (1 + (clamp(camera.warpDriftAmplitudeMultiplier, 1, 1.15) - 1) * warp) *
      controls.cameraDriftMultiplier * driftScale;
    const time = state.cameraTime;
    const x = reduce ? 0 : amplitude * camera.horizontalAmplitude * driftWave(time, camera.horizontalPeriod, 0.31, 0.64);
    const y = reduce ? 0 : amplitude * camera.verticalAmplitude * driftWave(time, camera.verticalPeriod, 1.48, 0.73);
    const roll = reduce ? 0 : amplitude * camera.rollAmplitudeDegrees * driftWave(time, camera.rollPeriod, -0.53, 0.58) * Math.PI / 180;
    const [x0, y0] = getBlackHoleFraming(viewportWidth, viewportHeight, BLACK_HOLE_OPTIONS).focal;
    return {
      focal: [x0 + (0.5 - x0) * controls.cameraAlignment + x / viewportWidth,
        y0 + (0.5 - y0) * controls.cameraAlignment - y / viewportHeight],
      drift: [x, y],
      roll
    };
  };

  const renderProjectGalaxies = (environment, destination, transition, elapsed, anchor, drift, cosmic) => {
    const reducedMotion = motionPreference.matches;
    const isTransitioning = !reducedMotion && transition.inProgress;
    const pose = isTransitioning && cosmic
      ? (cosmic.active ? sampleLandmarkGalaxies(cosmic.worldPos) : { visible: false, opacity: 0, scale: 1 })
      : null;
    const neededNow = environment.projectGalaxies || (isTransitioning ? Boolean(pose?.visible) : Boolean(destination.projectGalaxies));
    if (!neededNow) {
      projectGalaxies?.suspend();
      projectArrival = undefined;
      return;
    }
    const isSkippedLandmark = isTransitioning && !environment.projectGalaxies && !destination.projectGalaxies;
    if (isSkippedLandmark && !projectGalaxies?.ready()) return;
    if (!projectModule) {
      projectImport ??= import('./ProjectGalaxies.js').then(module => {
        projectModule = module;
        wake();
      }).catch(error => {
        projectsFailed = true;
        console.warn('Projects galaxies could not load', error);
      });
      return;
    }
    if (projectsFailed) return;

    const leavingDetailId = isTransitioning ? environmentForRoute(transition.sourceRoute).projectId : undefined;
    let detailDeparture = null;
    let reveal;
    let scale;
    if (leavingDetailId && cosmic?.active) {
      projectArrival = undefined;
      const destIdx = indexOfRoute(transition.destinationRoute);
      const direction = destIdx > 2 ? 1 : -1;
      const progress = direction > 0
        ? clamp((cosmic.worldPos - 2) / 0.85, 0, 1)
        : clamp((2 - cosmic.worldPos) / 0.82, 0, 1);
      detailDeparture = { id: leavingDetailId, direction, progress };
      reveal = direction > 0
        ? pose.opacity * transition.controls.sceneVisibility
        : (1 - smoothstep(clamp((progress - 0.58) / 0.42, 0, 1))) * transition.controls.sceneVisibility;
      scale = 1;
    } else if (pose) {
      projectArrival = undefined;
      reveal = pose.opacity * transition.controls.sceneVisibility;
      scale = pose.scale;
    } else {
      projectArrival = undefined;
      reveal = environment.projectGalaxies ? transition.controls.foregroundOpacity : 0;
      scale = 1;
    }
    if (reveal <= 0.002) return;

    // Three.js renders into the shared context. Keep the raw renderer's video and ray-table bindings.
    try {
      projectGalaxies ??= projectModule.createProjectGalaxyLayer(gl, shellEl, wake, completeProjectArrival);
      projectGalaxies.render({
        width: viewportWidth, height: viewportHeight,
        headerHeight: cachedHeaderHeight,
        elapsed, opacity: reveal, reducedMotion, scale, anchor,
        detailId: environment.projectId,
        detailDeparture,
        showTargets: Boolean(environment.projectGalaxies && !environment.projectId && !transition.inProgress &&
          (projectArrival === undefined || projectArrival === 1)),
        allowWarmup: transition.phase !== 'departing',
        isTransitioning,
        drift,
        mouseX: pointer.x * 2 - 1, mouseY: pointer.y * 2 - 1
      });
    } catch (error) {
      projectGalaxies?.suspend();
      projectsFailed = true;
      console.warn('Projects galaxies could not render', error);
    } finally {
      restoreRawTextures();
    }
  };

  const renderConstellation = (environment, destination, transition, opacity, elapsed, anchor, view, cosmic) => {
    const reducedMotion = motionPreference.matches;
    const isTransitioning = !reducedMotion && transition.inProgress;
    const pose = isTransitioning && cosmic
      ? (cosmic.active ? sampleLandmarkConstellation(cosmic.worldPos) : { visible: false, opacity: 0, scale: 1 })
      : null;
    const passesConstellation = isTransitioning && cosmic && cosmic.minPos <= 3 && cosmic.maxPos >= 3;
    if (!environment.constellation && !pose?.visible && !passesConstellation) {
      constellationLayer?.suspend();
      return;
    }
    if (constellationFailed) return;

    const renderOpacity = pose ? pose.opacity * transition.controls.sceneVisibility : opacity;
    const transitionScale = pose ? pose.scale : 1;
    if (renderOpacity <= 0.002) return;
    try {
      constellationLayer ??= createConstellationLayer(gl, undefined, shellEl, wake);
      constellationLayer.render({
        width: viewportWidth,
        height: viewportHeight,
        headerHeight: cachedHeaderHeight,
        elapsed,
        opacity: renderOpacity,
        drift: view.drift,
        roll: view.roll,
        mouseX: pointer.x * 2 - 1,
        mouseY: pointer.y * 2 - 1,
        reducedMotion,
        showTargets: Boolean(environment.constellation && !transition.inProgress && renderOpacity >= 0.99),
        transitionScale,
        anchor
      });
    } catch (error) {
      constellationLayer?.dispose();
      constellationLayer = undefined;
      constellationFailed = true;
      console.warn('Experience constellation could not render', error);
    }
  };

  const renderVoyager = (environment, destination, transition, elapsed, anchor, view, cosmic) => {
    const reducedMotion = motionPreference.matches;
    const isTransitioning = !reducedMotion && transition.inProgress;
    const pose = isTransitioning && cosmic
      ? (cosmic.active ? sampleLandmarkVoyager(cosmic.worldPos) : { visible: false, opacity: 0, scale: 0.05 })
      : null;
    const neededNow = environment.voyager || (isTransitioning ? Boolean(pose?.visible) : Boolean(destination.voyager));

    if (!neededNow) return;

    if (!voyagerModule) {
      voyagerImport ??= import('./Voyager.js').then(module => {
        voyagerModule = module;
        wake();
      }).catch(error => {
        voyagerFailed = true;
        console.warn('Voyager 1 module could not load', error);
      });
      return;
    }
    if (voyagerFailed) return;

    const opacity = pose ? pose.opacity * transition.controls.sceneVisibility : (environment.voyager ? 1 : 0);
    const scale = pose ? pose.scale : 1;
    if (opacity <= 0.002) return;

    try {
      voyagerLayer ??= voyagerModule.createVoyagerLayer(gl, wake);
      voyagerLayer.render({
        width: viewportWidth,
        height: viewportHeight,
        elapsed,
        opacity,
        scale,
        anchor,
        drift: view.drift,
        reducedMotion
      });
    } catch (error) {
      voyagerLayer?.dispose();
      voyagerLayer = undefined;
      voyagerFailed = true;
      console.warn('Voyager 1 could not render', error);
    } finally {
      restoreRawTextures();
    }
  };

  const needsIdleWarmup = () => {
    if (motionPreference.matches || !introController.canPreloadSecondary()) return false;
    if (!constellationLayer && !constellationFailed) return true;
    if ((!nebulaLayer || !nebulaWarmed) && !nebulaFailed) return true;
    if (!projectsFailed && (!projectGalaxies || !projectGalaxies.ready())) return true;
    if (!voyagerFailed && (!voyagerLayer || (voyagerLayer.ready() && !voyagerLayer.warmed()))) return true;
    return false;
  };

  const stepIdleWarmup = (transition, view, elapsed) => {
    if (transition.inProgress || !needsIdleWarmup()) return;
    const now = performance.now();
    if (now - lastIdleWarmup < 200) return;
    lastIdleWarmup = now;

    if (!constellationLayer && !constellationFailed) {
      try {
        constellationLayer = createConstellationLayer(gl, undefined, shellEl, wake);
      } catch (error) {
        constellationFailed = true;
        console.warn('Experience constellation could not warm up', error);
      }
      return;
    }

    if ((!nebulaLayer || !nebulaWarmed) && !nebulaFailed) {
      try {
        nebulaLayer ??= createNebulaLayer(gl);
        nebulaLayer.render({
          width: viewportWidth,
          height: viewportHeight,
          dpr: window.devicePixelRatio || 1,
          elapsed,
          mouseX: pointer.x * 2 - 1,
          mouseY: pointer.y * 2 - 1,
          reducedMotion: motionPreference.matches,
          anchor: view.focal,
          scale: 1,
          cameraOffset: 0
        });
        nebulaWarmed = true;
      } catch (error) {
        nebulaLayer?.dispose();
        nebulaLayer = undefined;
        nebulaWarmed = false;
        nebulaFailed = true;
        console.warn('About nebula could not warm up', error);
      } finally {
        restoreRawTextures();
      }
      return;
    }

    if (!projectsFailed && (!projectGalaxies || !projectGalaxies.ready())) {
      if (!projectModule) {
        projectImport ??= import('./ProjectGalaxies.js').then(module => {
          projectModule = module;
          wake();
        }).catch(error => {
          projectsFailed = true;
          console.warn('Projects galaxies could not load', error);
        });
      } else {
        try {
          projectGalaxies ??= projectModule.createProjectGalaxyLayer(gl, shellEl, wake, completeProjectArrival);
          projectGalaxies.warmup({
            width: viewportWidth,
            height: viewportHeight,
            headerHeight: cachedHeaderHeight
          });
        } catch (error) {
          projectGalaxies?.suspend();
          projectsFailed = true;
          console.warn('Projects galaxies could not warm up', error);
        } finally {
          restoreRawTextures();
        }
      }
      return;
    }

    if (!voyagerFailed && (!voyagerLayer || (voyagerLayer.ready() && !voyagerLayer.warmed()))) {
      if (!voyagerModule) {
        voyagerImport ??= import('./Voyager.js').then(module => {
          voyagerModule = module;
          wake();
        }).catch(error => {
          voyagerFailed = true;
          console.warn('Voyager 1 module could not load', error);
        });
      } else if (!voyagerLayer) {
        try {
          voyagerLayer = voyagerModule.createVoyagerLayer(gl, wake);
        } catch (error) {
          voyagerFailed = true;
          console.warn('Voyager 1 could not initialize', error);
        } finally {
          restoreRawTextures();
        }
      } else if (voyagerLayer.ready() && !voyagerLayer.warmed()) {
        try {
          voyagerLayer.warmup(viewportWidth, viewportHeight);
        } catch (error) {
          voyagerFailed = true;
          console.warn('Voyager 1 could not warm up', error);
        } finally {
          restoreRawTextures();
        }
      }
    }
  };

  const render = (transition = routeTransition.getState(), elapsed = 0, intro = introController.getState()) => {
    if (contextLost) return;
    const { controls } = transition;
    const environment = environmentForRoute(transition.currentRoute);
    const showHole = environment.blackHole;
    if (showHole !== videoVisible) {
      videoVisible = showHole;
      syncVideoPlayback();
    }
    const destination = environmentForRoute(transition.destinationRoute);
    const sourceEnv = transition.inProgress ? environmentForRoute(transition.sourceRoute) : environment;
    const profile = getDeviceProfile(viewportWidth, viewportHeight);
    const nonHoleBudget = profile.tier === 'desktop' ? 2200000 : profile.starfield.pixelBudget * 1.4;
    const nonHoleBudgetRatio = Math.sqrt(nonHoleBudget / Math.max(1, viewportWidth * viewportHeight));
    const renderRatio = (environment.projectGalaxies || environment.constellation || environment.voyager ||
        destination.projectGalaxies || destination.constellation || destination.voyager ||
        sourceEnv.projectGalaxies || sourceEnv.constellation || sourceEnv.voyager)
      ? Math.min(settings.dpr || window.devicePixelRatio || 1, profile.maxDpr, nonHoleBudgetRatio)
      : pixelRatio;
    sizeCanvas(renderRatio);
    const s = settings;
    s.palette.forEach((value, index) => colors.set(parse(value, [1, 1, 1]), index * 3));
    const mode = s.lightMode ? (s.transparent ? 3 : 2) : s.transparent ? 1 : 0;
    const background = parse(s.backgroundColor, s.lightMode ? [1, 1, 1] : [0, 0, 0]);
    const palette = s.palette.length > 0;
    const repel = s.autoCenterRepulsion > 0 || (s.mouseRepulsion && s.repulsionStrength > 0 && state.active > 0);
    const introWarp = intro.active ? intro.warp : 0;
    const shaderBoost = Math.max(warpBoost(state, controls), projectStarStreak, introWarp);
    const warp = shaderBoost > 0;
    const base = variant(palette, false, false, true);
    if (!base) return;
    const program = (repel || warp ? variant(palette, repel, warp, false) : null) ?? base;
    const u = program.uniforms;
    const view = cameraView(controls, intro);
    const srcIdx = indexOfRoute(transition.sourceRoute);
    const destIdx = indexOfRoute(transition.destinationRoute);
    const cosmic = (transition.inProgress && !motionPreference.matches)
      ? sampleCosmicPosition(transition, srcIdx, destIdx)
      : null;
    const nebulaMotion = cosmic
      ? (cosmic.active ? sampleLandmarkNebula(cosmic.worldPos) : { visible: false, opacity: 0, scale: 0.04, cameraOffset: 0 })
      : environment.nebula
        ? sampleNebulaTransition(transition, 0, motionPreference.matches)
        : { visible: false, opacity: 0, scale: 1, cameraOffset: 0 };
    let nebulaView;
    if ((environment.nebula || nebulaMotion.opacity > 0.002) && !nebulaFailed) {
      try {
        nebulaLayer ??= createNebulaLayer(gl);
        nebulaView = nebulaLayer.render({
          width: viewportWidth,
          height: viewportHeight,
          dpr: window.devicePixelRatio || 1,
          elapsed,
          mouseX: pointer.x * 2 - 1,
          mouseY: pointer.y * 2 - 1,
          reducedMotion: motionPreference.matches,
          anchor: view.focal,
          scale: nebulaMotion.scale,
          cameraOffset: nebulaMotion.cameraOffset
        });
        nebulaWarmed = true;
      } catch (error) {
        nebulaLayer?.dispose();
        nebulaLayer = undefined;
        nebulaWarmed = false;
        nebulaFailed = true;
        console.warn('About nebula could not render', error);
      }
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program.program);
    gl.bindVertexArray(vao);
    gl.uniform1f(u.uTime, state.time);
    gl.uniform2f(u.uResolution, canvas.width, canvas.height);
    let { focal: [focalX, focalY] } = view;
    let { roll } = view;
    let skyPanX = 0;
    let skyPanY = 0;
    const headerHeight = cachedHeaderHeight;
    if (environment.projectGalaxies && !transition.inProgress && projectGalaxies?.stepAlignment) {
      const { starfieldSync } = projectGalaxies.stepAlignment({
        width: viewportWidth, height: viewportHeight, headerHeight, elapsed,
        reducedMotion: motionPreference.matches,
        detailId: environment.projectId
      });
      if (starfieldSync.focalTarget && starfieldSync.focalBlend > 0) {
        focalX += (starfieldSync.focalTarget[0] - focalX) * starfieldSync.focalBlend;
        focalY += (starfieldSync.focalTarget[1] - focalY) * starfieldSync.focalBlend;
      }
      [skyPanX, skyPanY] = starfieldSync.skyPan;
      projectFlightSpeed = starfieldSync.flightSpeed ?? 0;
      projectStarStreak = starfieldSync.starStreak ?? 0;
    } else if (environment.constellation && !transition.inProgress && constellationLayer?.stepFocus) {
      const { starfieldSync } = constellationLayer.stepFocus({
        width: viewportWidth, height: viewportHeight, headerHeight, elapsed,
        drift: view.drift, roll: view.roll,
        mouseX: pointer.x * 2 - 1, mouseY: pointer.y * 2 - 1,
        reducedMotion: motionPreference.matches
      });
      if (starfieldSync.focalTarget && starfieldSync.focalBlend > 0) {
        focalX += (starfieldSync.focalTarget[0] - focalX) * starfieldSync.focalBlend;
        focalY += (starfieldSync.focalTarget[1] - focalY) * starfieldSync.focalBlend;
      }
      [skyPanX, skyPanY] = starfieldSync.skyPan;
      projectFlightSpeed = starfieldSync.flightSpeed ?? 0;
      projectStarStreak = 0;
    } else {
      projectFlightSpeed = 0;
      projectStarStreak = 0;
    }
    if (nebulaView) {
      roll += (nebulaView.roll - roll) * nebulaMotion.opacity;
    }
    gl.uniform2f(u.uFocal, focalX, focalY);
    gl.uniform2f(u.uSkyPan, skyPanX, skyPanY);
    gl.uniform2f(u.uCameraRoll, Math.cos(roll), Math.sin(roll));
    gl.uniform2f(u.uRotation, s.rotation[0], s.rotation[1]);
    gl.uniform1f(u.uGloss, state.gloss);
    gl.uniform1f(u.uDepth, state.depth);
    gl.uniform1f(u.uDensity, s.density * profile.starfield.densityScale);
    const projectVisibility = environment.projectGalaxies ? controls.foregroundOpacity : 0;
    gl.uniform1f(u.uStarPresence, 1 - (1 - PROJECT_STARFIELD.visibleFraction) * projectVisibility);
    gl.uniform1f(u.uHueShift, s.hueShift);
    gl.uniform1f(u.uSpeed, s.speed);
    gl.uniform2f(u.uMouse, state.mx, state.my);
    const stretch = 1 + shaderBoost * 5;
    gl.uniform1f(u.uStarGlow, (0.05 * s.glowIntensity * s.starSize) / Math.pow(stretch, 0.6));
    gl.uniform1f(u.uFlareGain, s.glowIntensity * s.flareIntensity);
    gl.uniform1f(u.uSquash, 1 - 1 / (stretch * stretch));
    gl.uniform1f(u.uSaturation, s.saturation);
    gl.uniform1f(u.uMouseRepulsion, s.mouseRepulsion ? 1 : 0);
    gl.uniform1f(u.uTwinkleIntensity, s.twinkleIntensity);
    gl.uniform1f(u.uRotationAngle, state.angle);
    gl.uniform1f(u.uRepulsionStrength, s.repulsionStrength);
    gl.uniform1f(u.uMouseActiveFactor, state.active);
    gl.uniform1f(u.uAutoCenterRepulsion, s.autoCenterRepulsion);
    gl.uniform1i(u.uLayers, Math.min(s.layers, profile.starfield.layers));
    gl.uniform3fv(u.uColors, colors);
    gl.uniform1i(u.uColorCount, s.palette.length);
    gl.uniform1f(u.uWarp, shaderBoost);
    const fade = Math.min(1, state.reveal / 0.35);
    gl.uniform1f(u.uReveal, intro.active ? intro.starfieldReveal : fade * fade * (3 - 2 * fade));
    gl.uniform1f(u.uMode, mode);
    gl.uniform3fv(u.uBackground, background);
    gl.uniform1f(u.uOpacity, s.opacity);
    gl.uniform1f(u.uHoleVisibility, controls.blackHoleVisibility * (intro.active ? intro.blackHoleVisibility : 1));
    gl.uniform3f(u.uCrossing, controls.crossingDistortion, controls.peripheralLightStretch, controls.sceneVisibility);
    if (nebulaLayer && nebulaMotion.opacity > 0.002) nebulaLayer.composite(u, nebulaMotion.opacity);
    else gl.uniform1f(u.uNebulaOpacity, 0);
    state.skipApproach ||= motionPreference.matches;
    const config = TRANSITION_CONFIG.blackHoleEntry;
    const entry = showHole && controls.blackHoleApproachProgress > 0 ? {
      approach: controls.blackHoleApproachProgress,
      crossing: controls.blackHoleCrossingProgress,
      approachRadius: Math.min(canvas.width, canvas.height) * config.approachShadowFill / 2,
      coveringRadius: Math.hypot(Math.max(focalX, 1 - focalX) * canvas.width,
        Math.max(focalY, 1 - focalY) * canvas.height) * config.shadowOverscan + 2
    } : undefined;
    const introHoleScale = intro.active ? intro.blackHoleScale : 1;
    setBlackHoleUniforms(gl, u, showHole ? rays : null, viewportWidth, viewportHeight, pixelRatio, state.diskTime, state.skipApproach, entry, introHoleScale);
    const hasVideoFrame = showHole && videoBackground?.upload();
    gl.uniform1i(u.uHoleVideoActive, hasVideoFrame ? 1 : 0);
    gl.uniform1i(u.uHoleVideo, 1);
    videoBackground?.setUniforms(u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    renderProjectGalaxies(environment, destination, transition, elapsed, [focalX, focalY], view.drift, cosmic);
    renderConstellation(environment, destination, transition, controls.foregroundOpacity, elapsed, [focalX, focalY], view, cosmic);
    renderVoyager(environment, destination, transition, elapsed, [focalX, focalY], view, cosmic);

    // Notify intro controller once the initial route's environment is ready.
    const initialRoute = introController.getInitialRoute();
    if (initialRoute === '/about' && (nebulaLayer || nebulaFailed)) {
      introController.markEnvironmentReady('/about');
    } else if ((initialRoute === '/projects' || initialRoute.startsWith('/projects/')) &&
        (projectGalaxies?.ready() || projectsFailed)) {
      introController.markEnvironmentReady(initialRoute);
    } else if (initialRoute === '/experience' && (constellationLayer || constellationFailed)) {
      introController.markEnvironmentReady('/experience');
    } else if (initialRoute === '/contact' && (voyagerModule || voyagerFailed)) {
      introController.markEnvironmentReady('/contact');
    }

    stepIdleWarmup(transition, view, elapsed);
  };

  const frame = now => {
    raf = 0;
    if (!visible || document.hidden || contextLost) return;
    const transition = routeTransition.advance(now);
    const intro = introController.step(now);
    const { controls } = transition;
    const s = settings;
    const reduce = motionPreference.matches;
    const elapsed = last ? (now - last) / 1000 : 1 / 60;
    const dt = clamp(elapsed, 0.0005, 0.05);
    last = now;
    const motion = s.disableAnimation || reduce ? 0 : 1;
    if (intro.active) {
      state.reveal = intro.starfieldReveal;
    } else {
      state.reveal = 1;
    }
    if (reduce) {
      state.boost = 0;
      state.active = 0;
    }
    const projectVisibility = environmentForRoute(transition.currentRoute).projectGalaxies ? controls.foregroundOpacity : 0;
    const introWarp = intro.active ? intro.warp : 0;
    const boost = Math.max(warpBoost(state, controls), introWarp);
    const activeWarp = state.clickWarpActive ? boost : Math.max(MAX_WARP_BOOST * controls.galaxyWarp, introWarp);
    const speedBlend = smoothstep(clamp(activeWarp / PROJECT_STARFIELD.fullSpeedBoost, 0, 1));
    const cruise = 1 - projectVisibility * (1 - PROJECT_STARFIELD.cruiseSpeedMultiplier) * (1 - speedBlend);
    const flight = (s.starSpeed / 10) * (s.reverse ? -1 : 1) * controls.starFlightDirection * cruise;
    state.time += dt * motion * cruise;
    state.diskTime += elapsed * motion;
    const flightDt = dt;
    state.gloss += flightDt * flight * motion;
    state.depth += flightDt * flight * s.speed * motion * (1 + boost * 14 + projectFlightSpeed * 12);
    state.angle += dt * s.rotationSpeed * motion * cruise;
    state.boost *= Math.exp(-dt * 1.3);
    if (state.boost < 0.001) {
      state.boost = 0;
      state.clickWarpActive = false;
    }
    advanceCameraDrift(state, elapsed, motion, Math.max(controls.galaxyWarp, introWarp));

    const follow = 1 - Math.exp(-dt / 0.325);
    const engaged = s.mouseInteraction && pointer.inside && !reduce;
    if (engaged) {
      state.mx += (pointer.x - state.mx) * follow;
      state.my += (pointer.y - state.my) * follow;
    }
    const target = engaged ? 1 : 0;
    state.active += (target - state.active) * follow;
    if (Math.abs(target - state.active) < 0.001) state.active = target;

    render(transition, elapsed, intro);
    const busy = motion > 0 || state.boost > 0 || state.active !== target || intro.active ||
      transition.inProgress || (!projectsFailed && environmentForRoute(transition.currentRoute).projectGalaxies &&
        projectGalaxies && !projectGalaxies.ready()) ||
      needsIdleWarmup() ||
      Boolean(projectGalaxies?.isAnimating?.()) ||
      Boolean(constellationLayer?.isAnimating?.()) ||
      Boolean(voyagerLayer?.isAnimating?.());
    if (busy) wake();
    else last = 0;
  };

  const wake = () => {
    if (!raf && visible && !document.hidden && !contextLost) raf = requestAnimationFrame(frame);
  };

  const resize = () => {
    const s = settings;
    viewportWidth = Math.max(1, container.clientWidth);
    viewportHeight = Math.max(1, container.clientHeight);
    cachedHeaderHeight = Math.min(viewportHeight, headerEl?.offsetHeight ?? 0);
    const profile = getDeviceProfile(viewportWidth, viewportHeight);
    const pixelBudget = compactViewport.matches ? Math.min(BLACK_HOLE_OPTIONS.mobilePixelBudget, profile.starfield.pixelBudget) : profile.starfield.pixelBudget;
    const budgetRatio = Math.sqrt(pixelBudget / (viewportWidth * viewportHeight));
    pixelRatio = Math.min(s.dpr || window.devicePixelRatio || 1, profile.maxDpr, budgetRatio);
    render();
    wake();
  };

  const locate = event => {
    const x = event.clientX;
    const y = event.clientY;
    pointer.inside = x >= 0 && y >= 0 && x <= viewportWidth && y <= viewportHeight;
    pointer.x = x / Math.max(1, viewportWidth);
    pointer.y = 1 - y / Math.max(1, viewportHeight);
  };

  const onPointerMove = event => {
    if (event.pointerType === 'touch' || motionPreference.matches || !settings.mouseInteraction) return;
    locate(event);
    wake();
  };

  const onClick = event => {
    if (!settings.clickWarp || motionPreference.matches || event.detail === 0) return;
    if (window.matchMedia?.('(pointer: coarse)').matches) return;
    if (routeTransition.getState().inProgress) return;
    if (document.querySelector('.nav-toggle[aria-expanded="true"]')) return;
    if (event.target.closest?.('a, button, summary, input, select, textarea, label, [contenteditable], [role="button"], [role="link"], .site-header, .site-navigation, .project-targets, .constellation-targets, .contact-page')) return;
    if (window.getSelection()?.isCollapsed === false) return;

    if (event.clientX < 0 || event.clientX > viewportWidth || event.clientY < 0 || event.clientY > viewportHeight) return;
    state.boost = Math.min(MAX_WARP_BOOST, state.boost + 1);
    state.clickWarpActive = true;
    wake();
  };

  const onPointerUp = event => {
    if (event.pointerType !== 'mouse') pointer.inside = false;
  };

  const onPointerLeave = () => {
    pointer.inside = false;
  };

  const onVisibility = () => {
    last = 0;
    syncVideoPlayback();
    wake();
  };

  const onMotionPreference = () => {
    syncVideoPlayback();
    wake();
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  if (headerEl) resizeObserver.observe(headerEl);
  const intersection = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    if (visible) {
      last = 0;
      wake();
    }
  });
  intersection.observe(container);

  const events = new AbortController();
  const disconnectTransition = routeTransition.connectRenderer(wake);
  const disconnectIntro = introController.connectRenderer(wake);
  const disconnectPreload = introController.onPreloadReady(wake);
  let introVideoTimeout = 0;
  const options = { signal: events.signal, passive: true };
  const onPageHide = event => {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    clearTimeout(introVideoTimeout);
    videoBackground?.pause();
    if (event.persisted) return;

    disconnectTransition();
    disconnectIntro();
    disconnectPreload();
    events.abort();
    resizeObserver.disconnect();
    intersection.disconnect();
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    programs.forEach(({ program }) => gl.deleteProgram(program));
    programs.clear();
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    if (rays) gl.deleteTexture(rays.texture);
    nebulaLayer?.dispose();
    constellationLayer?.dispose();
    voyagerLayer?.dispose();
    projectGalaxies?.dispose();
    videoBackground?.dispose();
  };
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    nebulaLayer?.dispose();
    nebulaLayer = undefined;
    nebulaWarmed = false;
    constellationLayer?.dispose();
    constellationLayer = undefined;
    voyagerLayer?.dispose();
    voyagerLayer = undefined;
    projectGalaxies?.dispose();
    projectGalaxies = undefined;
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(introVideoTimeout);
    disconnectTransition();
    disconnectIntro();
    disconnectPreload();
    videoBackground?.pause();
    routeTransition.finish();
    introController.finish();
  }, options);

  window.addEventListener('pointermove', onPointerMove, options);
  window.addEventListener('click', onClick, options);
  window.addEventListener('pointerup', onPointerUp, options);
  window.addEventListener('pointercancel', onPointerUp, options);
  window.addEventListener('pagehide', onPageHide, options);
  window.addEventListener('pageshow', onVisibility, options);
  document.documentElement.addEventListener('pointerleave', onPointerLeave, options);
  document.addEventListener('visibilitychange', onVisibility, options);
  motionPreference.addEventListener('change', onMotionPreference, options);
  if (videoBackground) {
    video.addEventListener('loadeddata', wake, options);
    video.addEventListener('seeked', wake, options);
  }
  resize();

  const repelling = settings.autoCenterRepulsion > 0 || (settings.mouseInteraction && settings.mouseRepulsion);
  const tinted = settings.palette.length > 0;
  if (settings.clickWarp || settings.intro) entry(tinted, false, true);
  if (repelling) entry(tinted, true, false);
  if (repelling && settings.clickWarp) entry(tinted, true, true);
  introController.markRendererReady({ fallback: false });

  // Track real initial-destination environment readiness without blocking other routes.
  const initialRoute = introController.getInitialRoute();
  if (initialRoute === '/') {
    if (!videoBackground || !video) {
      introController.markEnvironmentReady('/');
    } else {
      const doneVideo = () => {
        clearTimeout(introVideoTimeout);
        introVideoTimeout = 0;
        introController.markEnvironmentReady('/');
      };
      videoBackground.load();
      if (video.readyState >= 2) {
        doneVideo();
      } else {
        video.addEventListener('progress', () => {
          if (video.duration > 0 && Number.isFinite(video.duration) && video.buffered.length > 0) {
            const bufferedEnd = video.buffered.end(video.buffered.length - 1);
            introController.updateEnvironmentProgress(bufferedEnd / video.duration, true);
          }
        }, options);
        video.addEventListener('loadeddata', doneVideo, { signal: events.signal, once: true });
        video.addEventListener('canplay', doneVideo, { signal: events.signal, once: true });
        video.addEventListener('error', doneVideo, { signal: events.signal, once: true });
        introVideoTimeout = window.setTimeout(doneVideo, Math.max(500, INTRO_CONFIG.loading.videoTimeoutMs));
      }
    }
  } else {
    // Trigger wake so non-Home routes initialize their environment and mark readiness.
    wake();
  }
}

const galaxy = document.querySelector('.galaxy-container');
if (galaxy) mountGalaxy(galaxy, GALAXY_OPTIONS);
