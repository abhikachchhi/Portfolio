/*! LightTunnel by React Bits, copyright (c) 2026 David Haz.
 * Adapted for this vanilla WebGL portfolio under the MIT + Commons Clause license.
 * See third-party/react-bits-LICENSE.md in the built site.
 */

import { TRANSITION_CONFIG } from './RouteTransition.js';

const VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uScale;
uniform float uRatio;
uniform float uTime;
uniform float uDrift;
uniform float uBend;
uniform float uCount;
uniform float uSwing;
uniform float uWave;
uniform float uWidth;
uniform float uPulseWidth;
uniform float uHead;
uniform float uTail;
uniform float uChance;
uniform float uSpacing;
uniform float uPulseSpeed;
uniform float uFlow;
uniform float uHalo;
uniform float uGlow;
uniform float uBrightness;
uniform float uVariance;
uniform float uBody;
uniform float uFadeNear;
uniform float uFadeFar;
uniform vec3 uCable;
uniform vec3 uPulse;
uniform vec3 uTunnel;
uniform vec3 uGoldCable;
uniform vec3 uGoldPulse;
uniform float uGoldShare;
uniform float uOpening;
uniform float uGrain;
uniform float uSeed;
uniform float uOpacity;
uniform float uLayerOpacity;
out vec4 outColor;

const float TAU = 6.2831853;

float hash(float n) {
  return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453);
}

vec2 bendAt(float depth) {
  float reach = 1.0 - exp(-max(depth, 0.0) * 0.55);
  vec2 wobble = vec2(sin(uDrift * 0.37 + depth * 0.31), cos(uDrift * 0.29 + depth * 0.23)) * uBend;
  return wobble * reach;
}

float exitStars() {
  vec2 uv = (gl_FragCoord.xy + vec2(uTime * 2.0, -uTime)) / (30.0 * uRatio);
  vec2 cell = floor(uv);
  float seed = dot(cell, vec2(37.0, 271.0));
  vec2 center = vec2(hash(seed + 9.0), hash(seed + 21.0)) * 0.7 + 0.15;
  float radius = length(fract(uv) - center) * 30.0;
  float point = 1.0 - smoothstep(0.18, 1.16, radius);
  return step(0.52, hash(seed)) * (point * 0.31 + exp(-radius * radius * 0.58) * 0.045);
}

vec4 tunnelLayer(vec3 color) {
  return vec4(color * uLayerOpacity, uLayerOpacity);
}

void main() {
  if (uOpacity <= 0.0) {
    outColor = tunnelLayer(vec3(0.0));
    return;
  }
  if (uOpening >= 1.0) {
    outColor = tunnelLayer(uPulse * exitStars() * uOpacity);
    return;
  }
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / uScale;
  float depth = -log(max(length(p), 1e-5));
  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    q = p - bendAt(depth);
    depth = -log(max(length(q), 1e-5));
  }
  float r = length(q);
  float px = max(r * uScale, 0.001);
  float turn = r > 1e-5 ? atan(q.y, q.x) / TAU : 0.0;
  float s = turn - uSwing - uWave * sin(depth * 1.2 + uDrift * 0.5);
  float cell = floor(s * uCount);
  float spacing = TAU * px / uCount;
  float near = smoothstep(0.55, 1.25, r);
  float width = uWidth * (1.0 + near * 1.2);
  float soft = uRatio * (0.55 + near * 0.9);
  float tight = uRatio * uHalo * (1.0 + near);
  float wide = tight * 4.5;

  vec3 lines = vec3(0.0);
  float body = 0.0;
  vec3 glow = vec3(0.0);
  for (int k = -3; k <= 3; k++) {
    float i = cell + float(k);
    float id = mod(i, uCount);
    float h1 = hash(id);
    float h2 = hash(id + 17.0);
    float h3 = hash(id + 41.0);
    float h4 = hash(id + 73.0);
    // Pick a palette once per cable so each moving pulse keeps its colour.
    float gold = 1.0 - step(uGoldShare, hash(id + 109.0));
    vec3 cableColor = mix(uCable, uGoldCable, gold);
    vec3 pulseColor = mix(uPulse, uGoldPulse, gold);
    float center = (i + 0.5 + (h1 - 0.5) * 0.55) / uCount;
    center += 0.12 * sin(depth * (0.8 + h2 * 0.9) + uDrift * (0.4 + h3 * 0.5) + h4 * TAU) / uCount;
    float d = abs(s - center) * TAU * px;
    float entry = smoothstep(0.02, 0.65, uOpacity + h1 * 0.35);
    float shade = entry * (1.0 + uVariance * (h3 - 0.5) * 0.9);
    float reach = (1.0 - smoothstep(spacing * 1.4, spacing * 2.4, d));

    lines += cableColor * (1.0 - smoothstep(width - soft, width + soft, d)) * shade;
    body += exp(-d / max(spacing * 0.22, 0.001)) * shade * reach;

    float x = depth * uSpacing + uTime * uPulseSpeed * (0.55 + h2 * 0.6) * uFlow + h4 * 7.0;
    float lead = (fract(x) - 0.5) / uSpacing * uFlow;
    float lit = step(hash(id * 3.7 + floor(x) * 13.1), uChance);
    float limit = 0.5 / uSpacing;
    float head = exp(-pow(max(-lead, 0.0) / uHead, 2.0)) * smoothstep(-limit, -limit * 0.8, lead);
    float tail = exp(-max(lead, 0.0) / uTail) * (1.0 - smoothstep(limit * 0.55, limit, lead));
    float pulse = (lead < 0.0 ? head : tail) * lit;
    float hot = pulse * (lead < 0.0 ? 1.0 : exp(-max(lead, 0.0) / (uTail * 0.35)));

    float core = uPulseWidth * width + 0.35 * uRatio;
    float stroke = (1.0 - smoothstep(core - soft, core + soft, d));
    float bloom = (exp(-d / tight) * 0.7 + exp(-d / wide) * 0.18) * uGlow * reach;
    vec3 tint = mix(pulseColor, vec3(1.0), hot * 0.26);
    glow += tint * pulse * (stroke * 1.5 + bloom) * shade;
  }

  float lod = (1.0 - smoothstep(1.2, 4.0, spacing));
  float average = min(2.0 * uWidth / max(spacing, 0.001), 1.0);
  lines = mix(lines, mix(uCable, uGoldCable, uGoldShare) * average, lod);
  glow = mix(glow, mix(uPulse, uGoldPulse, uGoldShare) * average * 0.6 * uChance, lod);
  body = mix(body, 1.0, lod) * uBody;

  float rr = r * 0.25;
  float fade = smoothstep(0.0, uFadeNear, rr) * (1.0 - smoothstep(uFadeFar * 0.55, uFadeFar, rr));
  fade *= smoothstep(-2.5, -1.9, depth);

  float grain = 1.0;
  if (uGrain > 0.0) {
    grain += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime * 7.0) * 43758.5453) - 0.5) * uGrain * 4.0;
  }

  vec3 light = (lines * 0.12 + uTunnel * body * 0.35 + glow) * uBrightness * fade * grain;
  // Compress brightness with a common gain so highlights retain their hue.
  float peak = max(light.r, max(light.g, light.b));
  vec3 mapped = light * ((1.0 - exp(-peak * 1.4)) / max(peak, 0.0001));
  vec3 stars = uOpening > 0.0 ? uPulse * exitStars() : vec3(0.0);
  outColor = tunnelLayer(mix(mapped, stars, uOpening) * uOpacity);
}`;

const settings = TRANSITION_CONFIG.lightTunnel;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const rgb = color => [1, 3, 5].map(index => Number.parseInt(color.slice(index, index + 2), 16) / 255);

export function createLightTunnelRenderer(gl, vao) {
  const program = gl.createProgram();
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  if (program && vertex && fragment) {
    gl.shaderSource(vertex, VERTEX);
    gl.shaderSource(fragment, FRAGMENT);
    gl.compileShader(vertex);
    gl.compileShader(fragment);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (!program || !vertex || !fragment || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program);
    return null;
  }

  const u = {};
  const uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < uniformCount; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) u[info.name] = gl.getUniformLocation(program, info.name);
  }
  const cable = rgb(settings.cableColor);
  const pulse = rgb(settings.pulseColor);
  const tunnel = rgb(settings.tunnelColor);
  const goldCable = rgb(settings.goldCableColor);
  const goldPulse = rgb(settings.goldPulseColor);
  const pulseLength = clamp(settings.pulseLength, 0.02, 1) * 1.2;
  const blend = clamp(settings.pulseBlend, 0, 1);
  const speed = Math.max(0, settings.speed);

  return {
    render(frame, width, height, cssWidth) {
      const ratio = width / Math.max(1, cssWidth);
      const drift = frame.travelTime * (speed + 0.2);
      const curvature = 1 - frame.opening;
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(u.uResolution, width, height);
      gl.uniform1f(u.uScale, Math.min(width, height) * 0.5);
      gl.uniform1f(u.uRatio, ratio);
      gl.uniform1f(u.uTime, frame.travelTime * speed);
      gl.uniform1f(u.uDrift, drift);
      gl.uniform1f(u.uBend, Math.max(0, settings.bend) * 0.45 * curvature);
      gl.uniform1f(u.uCount, clamp(Math.round(settings.cableCount), 4, 200));
      gl.uniform1f(u.uSwing, Math.sin(drift * 0.9) * Math.max(0, settings.sway) * curvature / (Math.PI * 4));
      gl.uniform1f(u.uWave, Math.max(0, settings.waviness) * 0.15 * curvature);
      gl.uniform1f(u.uWidth, (0.25 + clamp(settings.thickness, 0.05, 2) * 1.5) * ratio);
      gl.uniform1f(u.uPulseWidth, 0.6 + clamp(settings.pulseWidth, 0.1, 3) * 0.9);
      gl.uniform1f(u.uHead, pulseLength * (0.08 + blend * 0.22));
      gl.uniform1f(u.uTail, pulseLength * (0.5 + blend * 0.7));
      gl.uniform1f(u.uChance, clamp(settings.pulseDensity, 0, 1));
      gl.uniform1f(u.uSpacing, 0.4);
      gl.uniform1f(u.uPulseSpeed, Math.max(0, settings.pulseSpeed) * 4);
      gl.uniform1f(u.uFlow, settings.flowDirection === 'outward' ? 1 : -1);
      gl.uniform1f(u.uHalo, 1.2 + clamp(settings.rimWidth, 0, 1) * 8);
      gl.uniform1f(u.uGlow, Math.max(0, settings.glow));
      gl.uniform1f(u.uBrightness, Math.max(0, settings.brightness) * frame.exposure);
      gl.uniform1f(u.uVariance, settings.colorVariance ? 1 : 0);
      gl.uniform1f(u.uBody, clamp(settings.tunnelOpacity, 0, 1));
      gl.uniform1f(u.uFadeNear, Math.max(0.001, settings.fadeNear));
      gl.uniform1f(u.uFadeFar, Math.max(0.01, settings.fadeFar));
      gl.uniform3fv(u.uCable, cable);
      gl.uniform3fv(u.uPulse, pulse);
      gl.uniform3fv(u.uTunnel, tunnel);
      gl.uniform3fv(u.uGoldCable, goldCable);
      gl.uniform3fv(u.uGoldPulse, goldPulse);
      gl.uniform1f(u.uGoldShare, clamp(settings.goldFilamentShare, 0, 1));
      gl.uniform1f(u.uOpening, frame.opening);
      gl.uniform1f(u.uGrain, settings.grain ? 0.05 : 0);
      gl.uniform1f(u.uSeed, 0);
      gl.uniform1f(u.uOpacity, frame.visibility);
      gl.uniform1f(u.uLayerOpacity, frame.layerOpacity ?? 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteProgram(program);
    }
  };
}
