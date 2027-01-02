import { CONSTELLATION_CONFIG, CONSTELLATION_FOCUS, CONSTELLATION_TARGETING } from './ConstellationConfig.js';
import { EXPERIENCES } from './ExperienceCatalog.js';
import { createConstellationTargets } from './ConstellationTargets.js';
import { applyConstellationFocus, createConstellationFocus } from './ConstellationFocus.js';

function hexToRGB(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not allocate constellation shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(info || 'Constellation shader compilation failed');
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const program = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  let fs;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Constellation program link failed');
    }
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
  }
}

const LINE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aStart;
layout(location = 2) in vec2 aEnd;
layout(location = 3) in vec4 aIllum; // travelProgress, strength, origin (0=start,1=end), dimFactor

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uWidthPx;

out float vAlong;
out float vAcross;
out float vHalfWidth;
out vec4 vIllum;

void main() {
  vec2 p0 = aStart * uPixelRatio;
  vec2 p1 = aEnd * uPixelRatio;
  vec2 dir = p1 - p0;
  float len = max(length(dir), 0.001);
  vec2 tangent = dir / len;
  vec2 normal = vec2(-tangent.y, tangent.x);

  float halfWidth = max(0.5, uWidthPx * uPixelRatio * 0.5);
  float pad = halfWidth + 1.25 * uPixelRatio;
  vec2 pos = mix(p0, p1, aCorner.x) + normal * (aCorner.y * pad);

  vAlong = aCorner.x;
  vAcross = aCorner.y * pad;
  vHalfWidth = halfWidth;
  vIllum = aIllum;

  vec2 clip = (pos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const LINE_FS = `#version 300 es
precision highp float;

uniform vec3 uColor;
uniform vec3 uHighlightColor;
uniform float uOpacity;
uniform float uHighlightOpacity;
uniform float uEndpointFade;

in float vAlong;
in float vAcross;
in float vHalfWidth;
in vec4 vIllum;

out vec4 outColor;

void main() {
  float dist = abs(vAcross);
  float aa = max(0.85, fwidth(vAcross));
  float coverage = 1.0 - smoothstep(vHalfWidth - aa * 0.5, vHalfWidth + aa * 0.85, dist);
  float edgeFade = smoothstep(0.0, max(0.001, uEndpointFade), vAlong)
    * smoothstep(1.0, 1.0 - max(0.001, uEndpointFade), vAlong);

  float travelProgress = vIllum.x;
  float strength = vIllum.y;
  float origin = vIllum.z;
  float dimFactor = vIllum.w;

  // Distance measured outward from the hovered star (0 at source, 1 at neighbor)
  float fromOrigin = abs(vAlong - origin);
  float wave = (1.0 - smoothstep(travelProgress - 0.24, travelProgress + 0.02, fromOrigin)) * strength;

  float baseAlpha = uOpacity * dimFactor;
  float targetAlpha = uHighlightOpacity;
  float alpha = coverage * edgeFade * mix(baseAlpha, max(baseAlpha, targetAlpha), wave);
  if (alpha < 0.002) discard;

  vec3 color = mix(uColor, uHighlightColor, wave);
  outColor = vec4(color * alpha, alpha);
}
`;

const STAR_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec2 aCenter;
layout(location = 2) in vec4 aParams; // sizePx, coreBrightness, glowIntensity, flareIntensity
layout(location = 3) in vec3 aColor;
layout(location = 4) in vec2 aTwinkle; // twinkleSpeed, twinklePhase
layout(location = 5) in vec2 aHover;   // brightnessMult, opacityMult

uniform vec2 uResolution;
uniform float uPixelRatio;

out vec2 vUv;
out vec4 vParams;
out vec3 vColor;
out vec2 vTwinkle;
out vec2 vHover;

void main() {
  vec2 center = aCenter * uPixelRatio;
  float radius = aParams.x * uPixelRatio;
  vec2 pos = center + aQuad * radius;

  vUv = aQuad;
  vParams = aParams;
  vColor = aColor;
  vTwinkle = aTwinkle;
  vHover = aHover;

  vec2 clip = (pos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const STAR_FS = `#version 300 es
precision highp float;

uniform vec3 uCoreColor;
uniform float uCoreRadius;
uniform float uGlowFalloff;
uniform float uFlareLength;
uniform float uFlareSharpness;
uniform float uTwinkleAmplitude;
uniform float uGlobalBrightness;
uniform float uGlobalGlow;
uniform float uGlobalFlare;
uniform float uGlobalTwinkleSpeed;
uniform float uTime;
uniform float uOpacity;

in vec2 vUv;
in vec4 vParams;
in vec3 vColor;
in vec2 vTwinkle;
in vec2 vHover;

out vec4 outColor;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;

  float edgeFade = smoothstep(1.0, 0.42, r);
  float twSpeed = vTwinkle.x * uGlobalTwinkleSpeed;
  float phase = vTwinkle.y;
  float twinkle = 1.0 + uTwinkleAmplitude * (
    0.65 * sin(uTime * twSpeed * 1.4 + phase) +
    0.35 * sin(uTime * twSpeed * 0.61 - phase * 1.37)
  );

  float hoverBrightness = vHover.x;
  float hoverOpacity = vHover.y;

  float coreScale = vParams.y * uGlobalBrightness * twinkle * hoverBrightness;
  float glowScale = vParams.z * uGlobalGlow * (0.94 + 0.06 * twinkle) * hoverBrightness;
  float flareScale = vParams.w * uGlobalFlare * twinkle * hoverBrightness;

  // Tight incandescent white pinpoint core
  float core = exp(-(r * r) / max(0.0004, uCoreRadius * uCoreRadius));
  float innerHalo = exp(-r * 13.0) * 0.46;

  // Restrained soft lavender outer glow
  float outerGlow = exp(-r * uGlowFalloff) * 0.28 * edgeFade;

  // Fine 4-point primary diffraction spikes + very subtle 45-deg secondary spikes
  float reach = max(0.05, uFlareLength);
  float spikeTaper = smoothstep(reach, 0.0, r);
  float primaryH = exp(-abs(vUv.y) * uFlareSharpness) * exp(-abs(vUv.x) * 3.8);
  float primaryV = exp(-abs(vUv.x) * uFlareSharpness) * exp(-abs(vUv.y) * 3.8);
  float primarySpikes = (primaryH + primaryV) * spikeTaper * 0.42;

  vec2 diag = vec2(vUv.x - vUv.y, vUv.x + vUv.y) * 0.70710678;
  float secReach = reach * 0.58;
  float secTaper = smoothstep(secReach, 0.0, r);
  float secSpikes = (
    exp(-abs(diag.y) * (uFlareSharpness * 1.25)) * exp(-abs(diag.x) * 6.0) +
    exp(-abs(diag.x) * (uFlareSharpness * 1.25)) * exp(-abs(diag.y) * 6.0)
  ) * secTaper * 0.14;

  float flare = (primarySpikes + secSpikes) * flareScale * edgeFade;

  vec3 color = uCoreColor * (core * coreScale * 1.15 + innerHalo * coreScale * 0.55)
    + vColor * (outerGlow * glowScale + flare * 0.88 + innerHalo * glowScale * 0.45);
  color *= uOpacity * hoverOpacity;

  float alpha = clamp(max(color.r, max(color.g, color.b)), 0.0, 1.0);
  if (alpha < 0.002) discard;
  outColor = vec4(color, alpha);
}
`;

export function projectConstellation(config, {
  width,
  height,
  headerHeight = 0,
  time = 0,
  drift = [0, 0],
  roll = 0,
  mouseX = 0,
  mouseY = 0,
  reducedMotion = false,
  transitionScale = 1,
  anchor = [0.5, 0.5]
}) {
  const portrait = width / Math.max(1, height) < 1.0;
  const layout = portrait ? config.portrait : config;
  const scale = layout.scale ?? config.scale ?? 1;
  const offset = layout.offset ?? config.offset ?? [0, 0];
  const spacing = layout.spacing ?? config.spacing ?? [1, 1];
  const safe = config.safeArea;

  const padX = width * safe.horizontalPadding;
  const topPadding = portrait
    ? Math.min(safe.topPadding, Math.max(66, height * 0.115))
    : safe.topPadding;
  const bottomPadding = portrait
    ? Math.min(safe.bottomPadding, Math.max(88, height * 0.145))
    : safe.bottomPadding;
  const areaLeft = padX;
  const areaTop = headerHeight + topPadding;
  const areaWidth = Math.max(1, width - padX * 2);
  const areaHeight = Math.max(1, height - areaTop - bottomPadding);
  const centerX = areaLeft + areaWidth * 0.5;
  const centerY = areaTop + areaHeight * 0.5;

  const motion = config.motion;
  const floatX = reducedMotion ? 0 : Math.sin(time * motion.floatSpeedX + 0.4) * motion.floatAmplitudeX;
  const floatY = reducedMotion ? 0 : Math.cos(time * motion.floatSpeedY + 1.1) * motion.floatAmplitudeY;
  const driftX = reducedMotion ? 0 : drift[0] * motion.driftCoupling;
  const driftY = reducedMotion ? 0 : drift[1] * motion.driftCoupling;
  const angle = reducedMotion ? 0 : roll * 0.5;
  const cosR = Math.cos(angle);
  const sinR = Math.sin(angle);

  const anchorX = anchor[0] * width;
  const anchorY = (1 - anchor[1]) * height;
  const starScaleMult = transitionScale === 1 ? 1 : Math.max(0.35, Math.min(4.8, transitionScale ** 0.65));

  const stars = config.stars.map(star => {
    const pos = (portrait && layout.positions?.[star.id]) || star.position;
    const z = pos.z ?? star.position.z ?? 0;
    const localX = (pos.x - 0.5) * areaWidth * spacing[0] * scale;
    const localY = (pos.y - 0.5) * areaHeight * spacing[1] * scale;
    const rx = localX * cosR - localY * sinR;
    const ry = localX * sinR + localY * cosR;
    const px = reducedMotion ? 0 : mouseX * motion.perspectiveParallax * z;
    const py = reducedMotion ? 0 : -mouseY * motion.perspectiveParallax * z;
    const baseX = centerX + offset[0] * areaWidth + rx + floatX + driftX + px;
    const baseY = centerY + offset[1] * areaHeight + ry + floatY + driftY + py;

    return {
      ...star,
      screenX: transitionScale === 1 ? baseX : anchorX + (baseX - anchorX) * transitionScale,
      screenY: transitionScale === 1 ? baseY : anchorY + (baseY - anchorY) * transitionScale,
      transitionSizeMult: starScaleMult
    };
  });

  const byId = new Map(stars.map(star => [star.id, star]));
  const seen = new Set();
  const lines = [];

  for (const star of stars) {
    for (const targetId of star.connectedTo ?? []) {
      const target = byId.get(targetId);
      if (!target || target.id === star.id) continue;
      const key = star.id < target.id ? `${star.id}::${target.id}` : `${target.id}::${star.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ key, from: star, to: target });
    }
  }

  return { stars, lines };
}

export function createConstellationLayer(gl, config = CONSTELLATION_CONFIG, targetHost, onTargetChange) {
  const resources = [];
  const lineProgram = createProgram(gl, LINE_VS, LINE_FS);
  resources.push(['program', lineProgram]);
  const starProgram = createProgram(gl, STAR_VS, STAR_FS);
  resources.push(['program', starProgram]);

  const uLine = {
    resolution: gl.getUniformLocation(lineProgram, 'uResolution'),
    pixelRatio: gl.getUniformLocation(lineProgram, 'uPixelRatio'),
    widthPx: gl.getUniformLocation(lineProgram, 'uWidthPx'),
    color: gl.getUniformLocation(lineProgram, 'uColor'),
    highlightColor: gl.getUniformLocation(lineProgram, 'uHighlightColor'),
    opacity: gl.getUniformLocation(lineProgram, 'uOpacity'),
    highlightOpacity: gl.getUniformLocation(lineProgram, 'uHighlightOpacity'),
    endpointFade: gl.getUniformLocation(lineProgram, 'uEndpointFade')
  };

  const uStar = {
    resolution: gl.getUniformLocation(starProgram, 'uResolution'),
    pixelRatio: gl.getUniformLocation(starProgram, 'uPixelRatio'),
    coreColor: gl.getUniformLocation(starProgram, 'uCoreColor'),
    coreRadius: gl.getUniformLocation(starProgram, 'uCoreRadius'),
    glowFalloff: gl.getUniformLocation(starProgram, 'uGlowFalloff'),
    flareLength: gl.getUniformLocation(starProgram, 'uFlareLength'),
    flareSharpness: gl.getUniformLocation(starProgram, 'uFlareSharpness'),
    twinkleAmplitude: gl.getUniformLocation(starProgram, 'uTwinkleAmplitude'),
    globalBrightness: gl.getUniformLocation(starProgram, 'uGlobalBrightness'),
    globalGlow: gl.getUniformLocation(starProgram, 'uGlobalGlow'),
    globalFlare: gl.getUniformLocation(starProgram, 'uGlobalFlare'),
    globalTwinkleSpeed: gl.getUniformLocation(starProgram, 'uGlobalTwinkleSpeed'),
    time: gl.getUniformLocation(starProgram, 'uTime'),
    opacity: gl.getUniformLocation(starProgram, 'uOpacity')
  };

  // Line VAO (instanced segment quads)
  const lineVao = gl.createVertexArray();
  const lineCornerBuf = gl.createBuffer();
  const lineStartBuf = gl.createBuffer();
  const lineEndBuf = gl.createBuffer();
  const lineIllumBuf = gl.createBuffer();
  resources.push(
    ['vao', lineVao], ['buffer', lineCornerBuf], ['buffer', lineStartBuf],
    ['buffer', lineEndBuf], ['buffer', lineIllumBuf]
  );

  gl.bindVertexArray(lineVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineCornerBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    0, -1, 1, -1, 1, 1,
    0, -1, 1, 1, 0, 1
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, lineStartBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, lineEndBuf);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(2, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, lineIllumBuf);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(3, 1);

  // Star VAO (instanced billboard quads)
  const starVao = gl.createVertexArray();
  const starQuadBuf = gl.createBuffer();
  const starCenterBuf = gl.createBuffer();
  const starParamBuf = gl.createBuffer();
  const starColorBuf = gl.createBuffer();
  const starTwinkleBuf = gl.createBuffer();
  const starHoverBuf = gl.createBuffer();
  resources.push(
    ['vao', starVao], ['buffer', starQuadBuf], ['buffer', starCenterBuf],
    ['buffer', starParamBuf], ['buffer', starColorBuf], ['buffer', starTwinkleBuf],
    ['buffer', starHoverBuf]
  );

  gl.bindVertexArray(starVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, starQuadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1, 1, -1, 1, 1,
    -1, -1, 1, 1, -1, 1
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, starCenterBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, starParamBuf);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(2, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, starColorBuf);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(3, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, starTwinkleBuf);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(4, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, starHoverBuf);
  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(5, 1);

  gl.bindVertexArray(null);

  const lineColorRGB = hexToRGB(config.lines.color);
  const highlightColorRGB = hexToRGB(CONSTELLATION_TARGETING.connectedLineColor);
  const coreColorRGB = hexToRGB(config.starStyle.coreColor);

  let lineStartData = new Float32Array(0);
  let lineEndData = new Float32Array(0);
  let lineIllumData = new Float32Array(0);
  let lineBufCapacity = 0;
  let starCenterData = new Float32Array(0);
  let starParamData = new Float32Array(0);
  let starColorData = new Float32Array(0);
  let starTwinkleData = new Float32Array(0);
  let starHoverData = new Float32Array(0);
  let starBufCapacity = 0;

  const starStates = new Map();
  const lineStates = new Map();
  const focus = createConstellationFocus(CONSTELLATION_FOCUS);
  let lastReducedMotion = false;
  let cachedFocusFrame = null;
  let hud;
  let animating = false;
  let time = 0;

  function handleSelect(id) {
    if (focus.select(id, lastReducedMotion)) {
      onTargetChange?.();
    }
  }

  function handleReturn() {
    if (focus.returnToOverview(lastReducedMotion)) {
      onTargetChange?.();
    }
  }

  function stepFocus({ width, height, headerHeight = 0, elapsed = 0, drift = [0, 0], roll = 0,
    mouseX = 0, mouseY = 0, reducedMotion = false }) {
    lastReducedMotion = Boolean(reducedMotion);
    const dt = reducedMotion ? 0 : Math.min(0.05, Math.max(0, elapsed));
    if (!reducedMotion) time += dt;

    const snapshot = focus.step(elapsed, lastReducedMotion);
    const projected = projectConstellation(config, {
      width, height, headerHeight, time, drift, roll, mouseX, mouseY, reducedMotion: lastReducedMotion
    });
    const focused = applyConstellationFocus(projected, snapshot, width, height, headerHeight, CONSTELLATION_FOCUS);
    cachedFocusFrame = { snapshot, focused, dt, width, height };
    return { starfieldSync: focused.starfieldSync, animating: snapshot.animating };
  }

  function ensureBuffers(lineCount, starCount) {
    if (lineStartData.length !== lineCount * 2) {
      lineStartData = new Float32Array(lineCount * 2);
      lineEndData = new Float32Array(lineCount * 2);
      lineIllumData = new Float32Array(lineCount * 4);
    }
    if (starCenterData.length !== starCount * 2) {
      starCenterData = new Float32Array(starCount * 2);
      starParamData = new Float32Array(starCount * 4);
      starColorData = new Float32Array(starCount * 3);
      starTwinkleData = new Float32Array(starCount * 2);
      starHoverData = new Float32Array(starCount * 2);
    }
  }

  function render({
    width,
    height,
    headerHeight = 0,
    elapsed = 0,
    opacity = 1,
    drift = [0, 0],
    roll = 0,
    mouseX = 0,
    mouseY = 0,
    reducedMotion = false,
    showTargets = false,
    transitionScale = 1,
    anchor = [0.5, 0.5]
  }) {
    if (opacity <= 0.001 || width <= 0 || height <= 0) return;
    lastReducedMotion = Boolean(reducedMotion);

    let snapshot;
    let stars;
    let lines;
    let dt;
    if (cachedFocusFrame && transitionScale === 1 && cachedFocusFrame.width === width && cachedFocusFrame.height === height) {
      snapshot = cachedFocusFrame.snapshot;
      stars = cachedFocusFrame.focused.stars;
      lines = cachedFocusFrame.focused.lines;
      dt = cachedFocusFrame.dt;
      cachedFocusFrame = null;
    } else {
      dt = reducedMotion ? 0 : Math.min(0.05, Math.max(0, elapsed));
      if (!reducedMotion) time += dt;
      snapshot = focus.step(elapsed, lastReducedMotion);
      const projected = projectConstellation(config, {
        width, height, headerHeight, time, drift, roll, mouseX, mouseY,
        reducedMotion: lastReducedMotion, transitionScale, anchor
      });
      const focused = applyConstellationFocus(projected, snapshot, width, height, headerHeight, CONSTELLATION_FOCUS);
      stars = focused.stars;
      lines = focused.lines;
    }

    if (targetHost && showTargets && !hud) {
      hud = createConstellationTargets(targetHost, EXPERIENCES, onTargetChange, handleSelect, handleReturn);
    } else if (!showTargets && hud) {
      hud.dispose();
      hud = undefined;
    }

    if (!stars.length) return;

    if (hud) {
      hud.syncFocus(snapshot);
      hud.position(stars, lines, width, height);
    }

    const activeId = showTargets && !snapshot.interactionLocked ? hud?.active() : undefined;
    const connectedIds = new Set();
    if (activeId) {
      for (const line of lines) {
        if (line.from.id === activeId) connectedIds.add(line.to.id);
        else if (line.to.id === activeId) connectedIds.add(line.from.id);
      }
    }

    const hoverSec = Math.max(0.001, CONSTELLATION_TARGETING.hoverDurationMs / 1000);
    const illumSec = Math.max(0.001, CONSTELLATION_TARGETING.lineIlluminationMs / 1000);
    const hoverBlend = reducedMotion ? 1 : -Math.expm1(-dt * 4 / hoverSec);
    const unselectedLineFactor = CONSTELLATION_TARGETING.unselectedLineOpacity / Math.max(0.01, config.lines.opacity);
    let stillAnimating = false;

    ensureBuffers(lines.length, stars.length);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let st = lineStates.get(line.key);
      if (!st) {
        st = { travel: 0, strength: 0, origin: 0, dim: 1 };
        lineStates.set(line.key, st);
      }

      const isFrom = activeId && line.from.id === activeId;
      const isTo = activeId && line.to.id === activeId;
      const isConnected = Boolean(isFrom || isTo);

      if (snapshot.interactionLocked) {
        const targetDim = line.focusOpacityFactor ?? 1;
        if (reducedMotion) {
          st.strength = 0;
          st.travel = 0;
          st.dim = targetDim;
        } else {
          st.strength += (0 - st.strength) * hoverBlend;
          st.dim += (targetDim - st.dim) * hoverBlend;
        }
      } else if (isConnected) {
        const nextOrigin = isFrom ? 0 : 1;
        if (st.origin !== nextOrigin && st.strength < 0.15) st.travel = 0;
        st.origin = nextOrigin;
        if (reducedMotion) {
          st.travel = 1.25;
          st.strength = 1;
          st.dim = 1;
        } else {
          st.travel = Math.min(1.25, st.travel + (dt / illumSec) * 1.25);
          st.strength += (1 - st.strength) * hoverBlend;
          st.dim += (1 - st.dim) * hoverBlend;
          if (st.travel < 1.249 || Math.abs(1 - st.strength) > 0.004 || Math.abs(1 - st.dim) > 0.004) {
            stillAnimating = true;
          }
        }
      } else {
        const targetDim = activeId ? unselectedLineFactor : 1;
        if (reducedMotion) {
          st.strength = 0;
          st.travel = 0;
          st.dim = targetDim;
        } else {
          st.strength += (0 - st.strength) * hoverBlend;
          if (st.strength < 0.01) {
            st.strength = 0;
            st.travel = 0;
          } else {
            stillAnimating = true;
          }
          st.dim += (targetDim - st.dim) * hoverBlend;
          if (Math.abs(targetDim - st.dim) > 0.004) stillAnimating = true;
        }
      }

      lineStartData[i * 2] = line.from.screenX;
      lineStartData[i * 2 + 1] = line.from.screenY;
      lineEndData[i * 2] = line.to.screenX;
      lineEndData[i * 2 + 1] = line.to.screenY;
      lineIllumData[i * 4] = st.travel;
      lineIllumData[i * 4 + 1] = st.strength;
      lineIllumData[i * 4 + 2] = st.origin;
      lineIllumData[i * 4 + 3] = st.dim;
    }

    const style = config.starStyle;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      let st = starStates.get(s.id);
      if (!st) {
        st = { brightness: 1, opacity: 1 };
        starStates.set(s.id, st);
      }
      const targetBrightness = activeId === s.id ? CONSTELLATION_TARGETING.hoverBrightness : 1;
      const targetOpacity = !activeId ? 1
        : activeId === s.id ? 1
          : connectedIds.has(s.id) ? 0.90
            : CONSTELLATION_TARGETING.unselectedStarOpacity;

      if (reducedMotion) {
        st.brightness = targetBrightness;
        st.opacity = targetOpacity;
      } else {
        st.brightness += (targetBrightness - st.brightness) * hoverBlend;
        st.opacity += (targetOpacity - st.opacity) * hoverBlend;
        if (Math.abs(targetBrightness - st.brightness) > 0.004 || Math.abs(targetOpacity - st.opacity) > 0.004) {
          stillAnimating = true;
        }
      }

      const rgb = hexToRGB(s.color ?? '#B6A6E0');
      starCenterData[i * 2] = s.screenX;
      starCenterData[i * 2 + 1] = s.screenY;
      starParamData[i * 4] = style.baseRadiusPx * (s.size ?? 1) * (s.focusSizeMult ?? 1) * (s.transitionSizeMult ?? 1);
      starParamData[i * 4 + 1] = s.coreBrightness ?? 1;
      starParamData[i * 4 + 2] = s.glowIntensity ?? 1;
      starParamData[i * 4 + 3] = s.flareIntensity ?? 1;
      starColorData[i * 3] = rgb[0];
      starColorData[i * 3 + 1] = rgb[1];
      starColorData[i * 3 + 2] = rgb[2];
      starTwinkleData[i * 2] = s.twinkleSpeed ?? 0.8;
      starTwinkleData[i * 2 + 1] = s.twinklePhase ?? i * 1.7;
      starHoverData[i * 2] = st.brightness * (s.focusBrightnessMult ?? 1);
      starHoverData[i * 2 + 1] = st.opacity * (s.focusOpacityMult ?? 1);
    }

    animating = stillAnimating || snapshot.animating;

    const ratio = gl.drawingBufferWidth / Math.max(1, width);

    try {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      // 1. Connecting lines beneath stars
      if (lines.length > 0 && (config.lines.opacity > 0 || CONSTELLATION_TARGETING.connectedLineOpacity > 0)) {
        const reallocateLines = lines.length !== lineBufCapacity;
        if (reallocateLines) lineBufCapacity = lines.length;
        gl.useProgram(lineProgram);
        gl.bindVertexArray(lineVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineStartBuf);
        if (reallocateLines) gl.bufferData(gl.ARRAY_BUFFER, lineStartData, gl.DYNAMIC_DRAW);
        else gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineStartData);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineEndBuf);
        if (reallocateLines) gl.bufferData(gl.ARRAY_BUFFER, lineEndData, gl.DYNAMIC_DRAW);
        else gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineEndData);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineIllumBuf);
        if (reallocateLines) gl.bufferData(gl.ARRAY_BUFFER, lineIllumData, gl.DYNAMIC_DRAW);
        else gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineIllumData);

        gl.uniform2f(uLine.resolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.uniform1f(uLine.pixelRatio, ratio);
        gl.uniform1f(uLine.widthPx, config.lines.widthPx);
        gl.uniform3fv(uLine.color, lineColorRGB);
        gl.uniform3fv(uLine.highlightColor, highlightColorRGB);
        gl.uniform1f(uLine.opacity, config.lines.opacity * opacity);
        gl.uniform1f(uLine.highlightOpacity, CONSTELLATION_TARGETING.connectedLineOpacity * opacity);
        gl.uniform1f(uLine.endpointFade, config.lines.endpointFade);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lines.length);
      }

      // 2. Luminous astronomical experience stars
      const reallocateStars = stars.length !== starBufCapacity;
      if (reallocateStars) starBufCapacity = stars.length;
      gl.useProgram(starProgram);
      gl.bindVertexArray(starVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, starCenterBuf);
      if (reallocateStars) gl.bufferData(gl.ARRAY_BUFFER, starCenterData, gl.DYNAMIC_DRAW);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, starCenterData);
      gl.bindBuffer(gl.ARRAY_BUFFER, starParamBuf);
      if (reallocateStars) gl.bufferData(gl.ARRAY_BUFFER, starParamData, gl.DYNAMIC_DRAW);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, starParamData);
      gl.bindBuffer(gl.ARRAY_BUFFER, starColorBuf);
      if (reallocateStars) gl.bufferData(gl.ARRAY_BUFFER, starColorData, gl.DYNAMIC_DRAW);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, starColorData);
      gl.bindBuffer(gl.ARRAY_BUFFER, starTwinkleBuf);
      if (reallocateStars) gl.bufferData(gl.ARRAY_BUFFER, starTwinkleData, gl.DYNAMIC_DRAW);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, starTwinkleData);
      gl.bindBuffer(gl.ARRAY_BUFFER, starHoverBuf);
      if (reallocateStars) gl.bufferData(gl.ARRAY_BUFFER, starHoverData, gl.DYNAMIC_DRAW);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, starHoverData);

      gl.uniform2f(uStar.resolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(uStar.pixelRatio, ratio);
      gl.uniform3fv(uStar.coreColor, coreColorRGB);
      gl.uniform1f(uStar.coreRadius, style.coreRadius);
      gl.uniform1f(uStar.glowFalloff, style.glowFalloff);
      gl.uniform1f(uStar.flareLength, style.flareLength);
      gl.uniform1f(uStar.flareSharpness, style.flareSharpness);
      gl.uniform1f(uStar.twinkleAmplitude, reducedMotion ? 0 : style.twinkleAmplitude);
      gl.uniform1f(uStar.globalBrightness, style.globalBrightness);
      gl.uniform1f(uStar.globalGlow, style.globalGlow);
      gl.uniform1f(uStar.globalFlare, style.globalFlare);
      gl.uniform1f(uStar.globalTwinkleSpeed, style.globalTwinkleSpeed);
      gl.uniform1f(uStar.time, time);
      gl.uniform1f(uStar.opacity, opacity);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, stars.length);
    } finally {
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ZERO);
    }
  }

  function suspend() {
    focus.reset();
    cachedFocusFrame = null;
    hud?.dispose();
    hud = undefined;
    animating = false;
  }

  function dispose() {
    suspend();
    for (const [kind, item] of resources) {
      if (kind === 'program') gl.deleteProgram(item);
      else if (kind === 'vao') gl.deleteVertexArray(item);
      else if (kind === 'buffer') gl.deleteBuffer(item);
    }
    resources.length = 0;
  }

  return { render, stepFocus, isAnimating: () => animating || focus.getSnapshot().animating, suspend, dispose };
}
