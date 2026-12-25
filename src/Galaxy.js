/*! Galaxy by React Bits, copyright (c) 2026 David Haz.
 * Adapted for vanilla JavaScript under the MIT + Commons Clause license.
 * See third-party/react-bits-LICENSE.md in the built site.
 */

import { BLACK_HOLE_GLSL, BLACK_HOLE_OPTIONS, createBlackHoleRays, setBlackHoleUniforms } from './BlackHole.js';
import { BLACK_HOLE_VIDEO_GLSL, createBlackHoleVideo } from './BlackHoleVideo.js';
import { routeTransition, TRANSITION_CONFIG } from './RouteTransition.js';
import { createLightTunnelRenderer } from './LightTunnel.js';
import { createHyperspeedRenderer } from './Hyperspeed.js';
import { environmentForRoute } from './routes.js';
import { createNebulaLayer, NEBULA_GLSL } from './Nebula.js';

const GALAXY_OPTIONS = {
  // The layout uses top-left coordinates. Both shaders use this bottom-left focal point.
  focal: [BLACK_HOLE_OPTIONS.horizontalPosition, 1 - BLACK_HOLE_OPTIONS.verticalPosition],
  density: 0.4,
  glowIntensity: 0.13,
  flareIntensity: 1,
  starSpeed: 3,
  mouseRepulsion: false,
  clickWarp: true,
  layers: 6
};

const CAMERA_DRIFT_OPTIONS = {
  horizontalAmplitude: 8, // CSS pixels
  verticalAmplitude: 5,
  rollAmplitudeDegrees: 0.25,
  horizontalPeriod: 3, // Seconds
  verticalPeriod: 4,
  rollPeriod: 5,
  warpDriftSpeedMultiplier: 8.5,
  warpDriftAmplitudeMultiplier: 4.0, // Increase up to 1.15 for a wider drift during warp
  warpDriftResponse: 0.18 // Seconds, exponential smoothing time constant
};

const MAX_WARP_BOOST = 1.6;
const warpBoost = (state, controls) => Math.max(state.boost, MAX_WARP_BOOST * controls.galaxyWarp);

function driftWave(time, period, phase, secondaryRate) {
  const cycle = 2 * Math.PI * time / Math.max(period, 0.001);
  return 0.78 * Math.sin(cycle + phase) + 0.22 * Math.sin(cycle * secondaryRate - 1.7 * phase);
}

function advanceCameraDrift(state, elapsed, motion, speedMultiplier, transitionWarp) {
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
  state.cameraTime += elapsed * (1 + (Math.max(1, camera.warpDriftSpeedMultiplier) - 1) * average) * speedMultiplier;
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
uniform vec2 uCameraRoll;
uniform vec2 uRotation;
uniform float uGloss;
uniform float uDepth;
uniform float uDensity;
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
uniform vec3 uCrossing; // Additional lensing, peripheral gas stretch, residual light transmission.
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
      col += star * twinkle * size * base;
    }
  }
  return col;
}

${BLACK_HOLE_GLSL}
${BLACK_HOLE_VIDEO_GLSL}
${NEBULA_GLSL}

vec2 cameraRotate(vec2 point) {
  return mat2(uCameraRoll.x, -uCameraRoll.y, uCameraRoll.y, uCameraRoll.x) * point;
}

vec4 galaxyColor(vec2 pixel, vec2 deflection, float holeImpact, float gasCoverage) {
  vec2 focalPx = uFocal * uResolution;
  vec2 uv = (pixel - focalPx) / uResolution.y;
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
  if (uHoleScale.x <= 0.0 || impact >= uHoleGeometry.w) {
    vec4 sky = galaxyColor(pixel, vec2(0.0), uHoleScale.x > 0.0 ? impact : 1e6, 0.0);
    sky = compositeNebula(sky, gl_FragCoord.xy / uResolution);
    outColor = vec4(sky.rgb * uCrossing.z, sky.a);
    return;
  }

  float horizon = uHoleGeometry.x;
  float antialias = uHoleScale.y;
  if (impact <= horizon - antialias && uCrossing.z <= 0.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 gasPoint = point;
  float gasImpact = impact;
  if (impact > horizon && uCrossing.y > 0.0) {
    // Stretch the outer emission progressively, keeping the circular shadow edge fixed.
    float falloff = smoothstep(horizon, horizon * 1.65, impact);
    gasImpact = horizon + (impact - horizon) / (1.0 + uCrossing.y * falloff);
    gasPoint *= gasImpact / impact;
  }

  float row = holeRayRow(impact);
  vec4 gas;
  vec3 gasColor;
  if (uHoleVideoActive) {
    gas = videoBlackHole(gasPoint);
    gasColor = gas.rgb;
  } else {
    float gasRow = gasImpact == impact ? row : holeRayRow(gasImpact);
    gas = traceAccretionDisk(gasPoint, gasImpact, gasRow);
    vec3 rim = shadowRimLight(gasPoint, gasImpact, gas.a);
    gasColor = displayGas(gas.rgb + rim);
  }
  float outsideShadow = smoothstep(horizon - antialias, horizon + antialias, impact);
  // Dim the near-side emission inside the shadow before the outer light disappears.
  gasColor *= mix(uCrossing.z * uCrossing.z, uCrossing.z, outsideShadow);
  if (impact <= horizon - antialias) {
    outColor = vec4(gasColor, 1.0);
    return;
  }

  vec2 lens = holeStarDeflection(point, impact, row) * (1.0 + uCrossing.x);
  vec4 stars = galaxyColor(pixel, lens, impact, gas.a);
  vec3 color = min(gasColor + stars.rgb * outsideShadow * uCrossing.z, vec3(1.0));
  float alpha = max(mix(1.0, stars.a, outsideShadow), max(max(color.r, color.g), color.b));
  outColor = vec4(color, alpha);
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
  if (!canvas) return;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false
  });
  if (!gl) return;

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
    return;
  }

  const buffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  if (!buffer || !vao) {
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    programs.forEach(({ program }) => gl.deleteProgram(program));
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
    reveal: settings.intro && !motionPreference.matches ? 0 : 1
  };
  let raf = 0;
  let last = 0;
  let visible = true;
  let viewportWidth = 1;
  let viewportHeight = 1;
  let pixelRatio = 1;
  let lightTunnelRenderer;
  let hyperspeedRenderer;
  let nebulaLayer;
  let videoVisible = false;
  let contextLost = false;
  let cancelTunnelWarmup = () => {};

  const prepareEffect = (effect = 'lightTunnel') => {
    if (gl.isContextLost()) return false;
    if (effect === 'hyperspeed') {
      if (hyperspeedRenderer === undefined) hyperspeedRenderer = createHyperspeedRenderer(gl, vao);
      return Boolean(hyperspeedRenderer);
    }
    if (lightTunnelRenderer === undefined) lightTunnelRenderer = createLightTunnelRenderer(gl, vao);
    return Boolean(lightTunnelRenderer);
  };

  const warmEffects = () => {
    prepareEffect('lightTunnel');
    prepareEffect('hyperspeed');
  };

  const syncVideoPlayback = () => {
    videoBackground?.syncPlayback(motionPreference.matches || !videoVisible || contextLost);
  };

  const setVideoVisibility = visible => {
    if (visible === videoVisible) return;
    videoVisible = visible;
    syncVideoPlayback();
  };

  const sizeCanvas = ratio => {
    const width = Math.max(1, Math.round(viewportWidth * ratio));
    const height = Math.max(1, Math.round(viewportHeight * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  };

  const cameraView = controls => {
    const camera = CAMERA_DRIFT_OPTIONS;
    const reduce = motionPreference.matches;
    const warp = Math.max(state.driftWarp, controls.galaxyWarp);
    const amplitude = (1 + (clamp(camera.warpDriftAmplitudeMultiplier, 1, 1.15) - 1) * warp) * controls.cameraDriftMultiplier;
    const time = state.cameraTime;
    const x = reduce ? 0 : amplitude * camera.horizontalAmplitude * driftWave(time, camera.horizontalPeriod, 0.31, 0.64);
    const y = reduce ? 0 : amplitude * camera.verticalAmplitude * driftWave(time, camera.verticalPeriod, 1.48, 0.73);
    const roll = reduce ? 0 : amplitude * camera.rollAmplitudeDegrees * driftWave(time, camera.rollPeriod, -0.53, 0.58) * Math.PI / 180;
    const [x0, y0] = settings.focal;
    return {
      focal: [x0 + (0.5 - x0) * controls.cameraAlignment + x / viewportWidth,
        y0 + (0.5 - y0) * controls.cameraAlignment - y / viewportHeight],
      drift: [x, y],
      roll
    };
  };

  const render = (transition = routeTransition.getState()) => {
    if (contextLost) return;
    nebulaLayer?.prepare(environmentForRoute(transition.currentRoute).nebula);
    nebulaLayer?.prepare(environmentForRoute(transition.destinationRoute).nebula);
    let { controls } = transition;
    let overlay;
    let view;
    const effectFrame = controls.wormhole ?? controls.hyperspeed;
    const effect = controls.hyperspeed ? 'hyperspeed' : 'lightTunnel';
    const drawEffect = frame => {
      if (effect === 'hyperspeed') {
        view ??= cameraView(controls);
        hyperspeedRenderer.render(frame, canvas.width, canvas.height, compactViewport.matches, view.focal);
      } else {
        lightTunnelRenderer.render(frame, canvas.width, canvas.height, viewportWidth);
      }
    };
    if (effectFrame) {
      try {
        if (prepareEffect(effect)) {
          if ((effectFrame.layerOpacity ?? 1) >= 1) {
            setVideoVisibility(false);
            const ratio = clamp(TRANSITION_CONFIG.lightTunnel.dpr, 0.1, 2);
            const budget = compactViewport.matches ? BLACK_HOLE_OPTIONS.mobilePixelBudget : BLACK_HOLE_OPTIONS.desktopPixelBudget;
            sizeCanvas(Math.min(ratio, Math.sqrt(budget / (viewportWidth * viewportHeight))));
            drawEffect(effectFrame);
            return;
          }
          overlay = effectFrame;
        }
      } catch {
        // Restore the live scene if the tunnel cannot draw.
        gl.disable(gl.BLEND);
      }
      if (!overlay) {
        transition = routeTransition.finish();
        controls = transition.controls;
        view = undefined;
      }
    }
    const environment = environmentForRoute(transition.currentRoute);
    const showHole = environment.blackHole;
    setVideoVisibility(showHole);
    sizeCanvas(pixelRatio);
    const s = settings;
    s.palette.forEach((value, index) => colors.set(parse(value, [1, 1, 1]), index * 3));
    const mode = s.lightMode ? (s.transparent ? 3 : 2) : s.transparent ? 1 : 0;
    const background = parse(s.backgroundColor, s.lightMode ? [1, 1, 1] : [0, 0, 0]);
    const palette = s.palette.length > 0;
    const repel = s.autoCenterRepulsion > 0 || (s.mouseRepulsion && s.repulsionStrength > 0 && state.active > 0);
    const shaderBoost = Math.max(warpBoost(state, controls), (controls.starStretchMultiplier - 1) / 5);
    const warp = shaderBoost > 0;
    const base = variant(palette, false, false, true);
    if (!base) return;
    const program = (repel || warp ? variant(palette, repel, warp, false) : null) ?? base;
    const u = program.uniforms;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program.program);
    gl.bindVertexArray(vao);
    gl.uniform1f(u.uTime, state.time);
    gl.uniform2f(u.uResolution, canvas.width, canvas.height);
    view ??= cameraView(controls);
    const { focal: [focalX, focalY], roll } = view;
    gl.uniform2f(u.uFocal, focalX, focalY);
    gl.uniform2f(u.uCameraRoll, Math.cos(roll), Math.sin(roll));
    gl.uniform2f(u.uRotation, s.rotation[0], s.rotation[1]);
    gl.uniform1f(u.uGloss, state.gloss);
    gl.uniform1f(u.uDepth, state.depth);
    gl.uniform1f(u.uDensity, s.density);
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
    gl.uniform1i(u.uLayers, s.layers);
    gl.uniform3fv(u.uColors, colors);
    gl.uniform1i(u.uColorCount, s.palette.length);
    gl.uniform1f(u.uWarp, shaderBoost);
    const fade = Math.min(1, state.reveal / 0.35);
    gl.uniform1f(u.uReveal, fade * fade * (3 - 2 * fade));
    gl.uniform1f(u.uMode, mode);
    gl.uniform3fv(u.uBackground, background);
    gl.uniform1f(u.uOpacity, s.opacity);
    gl.uniform3f(u.uCrossing, controls.crossingDistortion, controls.peripheralLightStretch, controls.sceneVisibility);
    nebulaLayer?.setUniforms(u, environment.nebula, transition, viewportWidth, viewportHeight,
      view.drift, viewportWidth <= 760, motionPreference.matches);
    state.skipApproach ||= motionPreference.matches;
    const farthestCorner = controls.blackHoleCrossingProgress > 0
      ? Math.hypot(Math.max(focalX, 1 - focalX) * canvas.width, Math.max(focalY, 1 - focalY) * canvas.height)
      : 0;
    setBlackHoleUniforms(gl, u, showHole ? rays : null, viewportWidth, viewportHeight, pixelRatio, state.diskTime, state.skipApproach,
      controls, farthestCorner);
    const hasVideoFrame = showHole && videoBackground?.upload();
    gl.uniform1i(u.uHoleVideoActive, hasVideoFrame ? 1 : 0);
    gl.uniform1i(u.uHoleVideo, 1);
    videoBackground?.setUniforms(u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (overlay?.layerOpacity > 0) {
      try {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        drawEffect(overlay);
      } catch {
        routeTransition.finish();
      } finally {
        gl.disable(gl.BLEND);
      }
    }
  };

  const frame = now => {
    raf = 0;
    if (!visible || document.hidden || contextLost) return;
    const transition = routeTransition.advance(now);
    const { controls } = transition;
    const s = settings;
    const reduce = motionPreference.matches;
    const elapsed = last ? (now - last) / 1000 : 1 / 60;
    const dt = clamp(elapsed, 0.0005, 0.05);
    last = now;
    const motion = s.disableAnimation || reduce ? 0 : 1;
    if (s.intro && !reduce && state.reveal < 1) {
      state.reveal = Math.min(1, state.reveal + dt / INTRO_SECONDS);
      state.boost = Math.max(state.boost, Math.pow(1 - state.reveal, 2) * 1.4);
    } else if (!s.intro || reduce) {
      state.reveal = 1;
    }
    if (reduce) {
      state.boost = 0;
      state.active = 0;
    }
    const flight = (s.starSpeed / 10) * (s.reverse ? -1 : 1) * controls.starFlightDirection;
    state.time += dt * motion;
    state.diskTime += elapsed * motion;
    const flightDt = transition.inProgress ? elapsed : dt;
    state.gloss += flightDt * flight * motion * controls.starTravelSpeedMultiplier;
    state.depth += flightDt * flight * s.speed * motion * Math.max(1 + warpBoost(state, controls) * 14, controls.starTravelSpeedMultiplier);
    state.angle += dt * s.rotationSpeed * motion;
    state.boost *= Math.exp(-dt * 1.3);
    if (state.boost < 0.001) {
      state.boost = 0;
      state.clickWarpActive = false;
    }
    advanceCameraDrift(state, elapsed, motion, controls.cameraSpeedMultiplier, controls.galaxyWarp);

    const follow = 1 - Math.exp(-dt / 0.325);
    const engaged = s.mouseInteraction && pointer.inside && !reduce;
    if (engaged) {
      state.mx += (pointer.x - state.mx) * follow;
      state.my += (pointer.y - state.my) * follow;
    }
    const target = engaged ? 1 : 0;
    state.active += (target - state.active) * follow;
    if (Math.abs(target - state.active) < 0.001) state.active = target;

    render(transition);
    const busy = motion > 0 || state.boost > 0 || state.active !== target || state.reveal < 1 ||
      transition.inProgress;
    if (busy) wake();
    else last = 0;
  };

  const wake = () => {
    if (!raf && visible && !document.hidden && !contextLost) raf = requestAnimationFrame(frame);
  };
  nebulaLayer = createNebulaLayer(gl, wake);

  const resize = () => {
    const s = settings;
    viewportWidth = Math.max(1, container.clientWidth);
    viewportHeight = Math.max(1, container.clientHeight);
    const pixelBudget = compactViewport.matches ? BLACK_HOLE_OPTIONS.mobilePixelBudget : BLACK_HOLE_OPTIONS.desktopPixelBudget;
    const budgetRatio = Math.sqrt(pixelBudget / (viewportWidth * viewportHeight));
    pixelRatio = Math.min(s.dpr || window.devicePixelRatio || 1, 2, budgetRatio);
    render();
    wake();
  };

  const locate = event => {
    const rect = container.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
    pointer.x = x / Math.max(1, rect.width);
    pointer.y = 1 - y / Math.max(1, rect.height);
  };

  const onPointerMove = event => {
    if (motionPreference.matches || !settings.mouseInteraction) return;
    locate(event);
    wake();
  };

  const onClick = event => {
    if (!settings.clickWarp || motionPreference.matches || event.detail === 0) return;
    if (routeTransition.getState().inProgress) return;
    if (event.target.closest?.('a, button, summary, input, select, textarea, label, [contenteditable], [role="button"], [role="link"]')) return;
    if (window.getSelection()?.isCollapsed === false) return;

    const { left, right, top, bottom } = container.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) return;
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
  const intersection = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    if (visible) {
      last = 0;
      wake();
    }
  });
  intersection.observe(container);

  const events = new AbortController();
  const disconnectTransition = routeTransition.connectRenderer(wake, prepareEffect);
  const options = { signal: events.signal, passive: true };
  const onPageHide = event => {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    videoBackground?.pause();
    if (event.persisted) return;

    disconnectTransition();
    cancelTunnelWarmup();
    events.abort();
    resizeObserver.disconnect();
    intersection.disconnect();
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    programs.forEach(({ program }) => gl.deleteProgram(program));
    programs.clear();
    lightTunnelRenderer?.dispose();
    hyperspeedRenderer?.dispose();
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    if (rays) gl.deleteTexture(rays.texture);
    nebulaLayer?.dispose();
    videoBackground?.dispose();
  };
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    disconnectTransition();
    videoBackground?.pause();
    routeTransition.finish();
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
    syncVideoPlayback();
  }
  resize();

  if (TRANSITION_CONFIG.enabled && !motionPreference.matches) {
    if (window.requestIdleCallback) {
      const idle = window.requestIdleCallback(warmEffects, { timeout: 1500 });
      cancelTunnelWarmup = () => window.cancelIdleCallback(idle);
    } else {
      const timer = window.setTimeout(warmEffects, 0);
      cancelTunnelWarmup = () => window.clearTimeout(timer);
    }
  }

  const repelling = settings.autoCenterRepulsion > 0 || (settings.mouseInteraction && settings.mouseRepulsion);
  const tinted = settings.palette.length > 0;
  if (settings.clickWarp || settings.intro) entry(tinted, false, true);
  if (repelling) entry(tinted, true, false);
  if (repelling && settings.clickWarp) entry(tinted, true, true);
}

const galaxy = document.querySelector('.galaxy-container');
if (galaxy) mountGalaxy(galaxy, GALAXY_OPTIONS);
