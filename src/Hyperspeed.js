/*! Hyperspeed by React Bits, copyright (c) 2026 David Haz.
 * Original winding curve, camera look and paired traffic adapted to the shared WebGL canvas.
 * See third-party/react-bits-LICENSE.md for the MIT + Commons Clause terms.
 */
import { TRANSITION_CONFIG } from './RouteTransition.js';

const settings = TRANSITION_CONFIG.hyperspeed;

const geometry = `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float TRAVEL = 400.0;
uniform float uTime;
uniform vec4 uCurve; // Curvature, radius, coverage in radians, twist in radians.
uniform float uBendSpacing;
uniform vec3 uRoad; // Side width, median width, lanes per side.
uniform vec3 uCamera;
uniform mat3 uView;
uniform vec2 uProjection;
uniform vec2 uVanishing;

float windX(float p) {
  float wave = cos(PI * p * 8.0 + uTime * 2.0);
  return cos(PI * p * 4.0 + uTime) * 25.0 + wave * wave * 5.0;
}

float windY(float p) {
  float wave = sin(PI * p + uTime / 8.0) * 0.5 + 0.5;
  return -(sin(PI * p * 8.0 + uTime) * 0.5 + 0.5) * 10.0 - pow(wave, 5.0) * 10.0;
}

vec3 centre(float z) {
  float p = z / (TRAVEL * uBendSpacing);
  // Anchor the stretched curve at the same point as the original path.
  return vec3((vec2(windX(p), windY(p)) - vec2(windX(0.0125), windY(0.0125))) * uCurve.x, z);
}

vec3 highway(float z, float lateral, float height) {
  vec3 origin = centre(z);
  if (uCurve.z == 0.0) return origin + vec3(lateral, height, 0.0);

  // A fixed up reference and forward-only tangent keep the cross-section from rolling.
  vec3 tangent = normalize(centre(z + 0.45) - centre(z - 0.45));
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), tangent));
  vec3 up = cross(tangent, right);
  float across = lateral / (2.0 * uRoad.x + uRoad.y);
  if (uCurve.z >= TAU - 0.00001) across = fract(across + 0.5) - 0.5;
  float theta = across * uCurve.z + uCurve.w * z / TRAVEL;
  vec3 radial = sin(theta) * right - cos(theta) * up;
  return origin + radial * (uCurve.y - height);
}

vec4 project(vec3 point) {
  vec3 view = uView * (point - uCamera);
  return vec4(view.xy * uProjection + uVanishing * view.z, view.z * 1.0005 - 0.24, view.z);
}

const vec2 QUAD[6] = vec2[6](
  vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0),
  vec2(0.0, 1.0), vec2(1.0, 0.0), vec2(1.0, 1.0)
);
`;

const backdropVertex = `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
`;

const backdropFragment = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform vec2 uResolution;
uniform float uOpacity;
out vec4 outColor;
void main() { outColor = vec4(texture(uScene, gl_FragCoord.xy / uResolution).rgb * uOpacity, uOpacity); }
`;

const roadVertex = `#version 300 es
precision highp float;
${geometry}
uniform ivec2 uMesh;
out vec2 vRoad;
out float vDepth;

void main() {
  int cell = gl_VertexID / 6;
  vec2 corner = QUAD[gl_VertexID % 6];
  vec2 grid = (vec2(cell % uMesh.x, cell / uMesh.x) + corner) / vec2(uMesh);
  float lateral = (grid.x - 0.5) * (2.0 * uRoad.x + uRoad.y);
  float z = mix(-4.8, TRAVEL, grid.y);
  vRoad = vec2(lateral, z);
  gl_Position = project(highway(z, lateral, 0.0));
  vDepth = gl_Position.w;
}
`;

const roadFragment = `#version 300 es
precision highp float;
in vec2 vRoad;
in float vDepth;
uniform float uTime;
uniform vec3 uRoad;
uniform vec2 uSurface; // Road opacity and lane brightness.
out vec4 outColor;

float stripe(float distance, float width) {
  float edge = max(fwidth(distance), 0.009);
  return (1.0 - smoothstep(width, width + edge, distance)) * min(1.0, width / edge);
}

void main() {
  float across = abs(vRoad.x);
  float side = across - uRoad.y * 0.5;
  float laneWidth = uRoad.x / uRoad.z;
  float lane = floor(side / laneWidth + 0.5);
  float dash = smoothstep(0.18, 0.25, fract((vRoad.y - uTime * 120.0) / 14.0))
    * (1.0 - smoothstep(0.78, 0.84, fract((vRoad.y - uTime * 120.0) / 14.0)));
  float lines = stripe(abs(side), 0.12) + stripe(abs(side - (uRoad.x - 0.27)), 0.09);
  if (lane >= 1.0 && lane < uRoad.z) lines += stripe(abs(side - lane * laneWidth), 0.08) * dash;
  float median = 1.0 - smoothstep(-0.04, 0.04, side);
  float fog = 1.0 - smoothstep(82.0, 230.0, vDepth);
  vec3 surface = mix(vec3(0.11, 0.115, 0.15), vec3(0.13, 0.12, 0.19), median) * uSurface.x;
  vec3 marking = vec3(0.43, 0.46, 0.65) * min(lines, 1.0) * uSurface.y;
  outColor = vec4((surface + marking) * fog, 1.0);
}
`;

const streakVertex = `#version 300 es
precision highp float;
precision highp int;
${geometry}
uniform vec2 uResolution;
uniform vec4 uTraffic; // Boost, trail length, light size, reflection strength.
uniform ivec3 uInstances; // Cars per side, segments per trail, dust pass.
uniform vec3 uTail[3];
uniform vec3 uHead[3];
uniform float uExit;
out vec2 vStroke;
out vec3 vTint;
out float vEnergy;

float hash(float n) {
  n = fract(n * 0.1031);
  n *= n + 33.33;
  return fract(n * (n + n));
}

vec2 screen(vec4 clip) {
  return clip.xy / max(0.14, clip.w) * uResolution;
}

void main() {
  bool dust = uInstances.z > 0;
  int lights = uInstances.x * 4;
  bool reflected = !dust && gl_InstanceID >= lights;
  int id = reflected ? gl_InstanceID - lights : gl_InstanceID;
  bool head = id >= uInstances.x * 2;
  float pair = id % 2 == 0 ? -0.5 : 0.5;
  float seed = float(dust ? id : id / 2) + 12.7;
  float a = hash(seed + 2.3);
  float b = hash(seed + 17.2);
  float c = hash(seed + 51.0);
  float d = hash(seed + 41.4);
  float direction = head ? -1.0 : 1.0;
  float speed = head ? mix(120.0, 160.0, b) : mix(60.0, 80.0, b);
  float lateral;
  float height;
  float tail;

  if (dust) {
    direction = -1.0;
    speed = mix(140.0, 260.0, b);
    lateral = (a - 0.5) * (2.0 * uRoad.x + uRoad.y);
    height = uCurve.z == 0.0 ? mix(1.0, 42.0, c * c) : mix(0.6, uCurve.y * 0.84, c);
    tail = mix(0.6, 1.4, d) * (0.6 + uTraffic.x * 7.0);
    vTint = vec3(0.68, 0.74, 0.91);
  } else {
    float laneWidth = uRoad.x / uRoad.z;
    float lane = min(floor(a * uRoad.z), uRoad.z - 1.0);
    float centreX = (head ? 1.0 : -1.0) * (uRoad.x + uRoad.y) * 0.5;
    lateral = centreX + (lane + 0.5 - uRoad.z * 0.5 + (c - 0.5) * 0.35) * laneWidth
      + pair * mix(0.30, 0.50, d) * laneWidth;
    // Keep the reflection just inside the tessellated wall on lower-resolution meshes.
    height = reflected ? 0.16 : mix(0.24, 0.84, hash(seed + 66.9));
    tail = mix(0.03, 0.2, d) * TRAVEL * uTraffic.y * (1.0 + uTraffic.x * 1.1);
    int tone = min(2, int(hash(seed + 31.5) * 3.0));
    vTint = head ? uHead[tone] : uTail[tone];
  }

  float depth = mod(uTime * speed * direction + hash(seed + 27.0) * TRAVEL, TRAVEL);
  vec2 corner = QUAD[gl_VertexID % 6];
  float along = (float(gl_VertexID / 6) + corner.x) / float(uInstances.y);
  float z = depth - direction * tail * (1.0 - along);
  vec4 clip = project(highway(z, lateral, height));
  vec2 delta = screen(project(highway(z + 0.45, lateral, height)))
    - screen(project(highway(z - 0.45, lateral, height)));
  vec2 normal = length(delta) > 0.001 ? normalize(vec2(-delta.y, delta.x)) : vec2(1.0, 0.0);
  float size = dust ? 0.033 : mix(0.05, 0.14, b) * uTraffic.z;
  float radius = clamp(size * uProjection.y * uResolution.y / max(0.5, clip.w),
    dust ? 0.7 : 1.15, dust ? 1.8 : 5.0);
  clip.xy += normal * (corner.y * 2.0 - 1.0) * radius * (reflected ? 4.3 : 3.0) * clip.w / uResolution;
  gl_Position = clip;

  float cycleFade = smoothstep(0.0, 9.0, depth) * (1.0 - smoothstep(366.0, TRAVEL, depth));
  float fog = (1.0 - smoothstep(86.0, 365.0, clip.w)) * smoothstep(0.4, 5.0, clip.w);
  float intensity = dust ? 0.22 : mix(0.62, 1.24, c) * (1.0 + uTraffic.x * 0.35);
  // Let the receding traffic fall away before the outward streaks meet the galaxy.
  if (!head && !dust) intensity *= 1.0 - smoothstep(0.32, 1.0, uExit);
  if (reflected) intensity *= uTraffic.w * 0.54;
  vStroke = vec2(along, corner.y * 2.0 - 1.0);
  vEnergy = fog * cycleFade * intensity;
}
`;

const streakFragment = `#version 300 es
precision highp float;
in vec2 vStroke;
in vec3 vTint;
in float vEnergy;
uniform vec2 uLight; // Glow and layer opacity.
out vec4 outColor;

void main() {
  float side = vStroke.y * vStroke.y;
  float tip = smoothstep(0.0, 0.57, vStroke.x) * (1.0 - smoothstep(0.95, 1.0, vStroke.x));
  float core = exp(-19.0 * side);
  float halo = exp(-4.0 * side) * (1.0 - smoothstep(0.72, 1.0, abs(vStroke.y)));
  float light = tip * vEnergy * (core + halo * uLight.x * 0.55);
  outColor = vec4(vTint * (1.0 - exp(-light * 1.65)) * uLight.y, 0.0);
}
`;

function link(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  if (program && vertex && fragment) {
    gl.shaderSource(vertex, vertexSource);
    gl.shaderSource(fragment, fragmentSource);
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
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

const radians = degrees => degrees * Math.PI / 180;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rgb = hex => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
const windX = (p, t) => Math.cos(Math.PI * p * 4 + t) * 25 + Math.cos(Math.PI * p * 8 + t * 2) ** 2 * 5;
const windY = (p, t) => -(Math.sin(Math.PI * p * 8 + t) * 0.5 + 0.5) * 10
  - (Math.sin(Math.PI * p + t / 8) * 0.5 + 0.5) ** 5 * 10;

function cameraFor(time, curvature, flat, bendSpacing) {
  const look = 0.025 / bendSpacing;
  const delta = 0.007 / bendSpacing;
  const x = (windX(look + delta, time) - windX(look, time)) * curvature * 2;
  const y = (windY(look + delta, time) - windY(look, time)) * curvature * 5;
  const length = Math.hypot(x, y, 10);
  const forward = [x / length, y / length, 10 / length];
  const horizontal = Math.hypot(forward[0], forward[2]);
  const right = [forward[2] / horizontal, 0, -forward[0] / horizontal];
  const up = [forward[1] * right[2], horizontal, -forward[1] * right[0]];
  return {
    position: [
      (windX(-0.0125 / bendSpacing, time) - windX(0.0125, time)) * curvature,
      (windY(-0.0125 / bendSpacing, time) - windY(0.0125, time)) * curvature + (flat ? 8 : 0),
      -5
    ],
    view: [right[0], up[0], forward[0], right[1], up[1], forward[1], right[2], up[2], forward[2]]
  };
}

export function createHyperspeedRenderer(gl, vao) {
  const passes = [link(gl, backdropVertex, backdropFragment), link(gl, roadVertex, roadFragment),
    link(gl, streakVertex, streakFragment)];
  if (passes.some(pass => !pass)) {
    for (const pass of passes) if (pass) gl.deleteProgram(pass.program);
    return null;
  }
  const [backdrop, road, streaks] = passes;
  const tail = new Float32Array(settings.tailColors.flatMap(rgb));
  const head = new Float32Array(settings.headColors.flatMap(rgb));
  const cars = clamp(Math.round(settings.density), 0, 160);
  const laneCount = Math.max(1, Math.round(settings.lanes));
  const widthPerSide = Math.max(1, settings.roadWidth);
  const median = Math.max(0, settings.medianWidth);
  const segments = 12;
  const target = gl.createFramebuffer();
  const color = gl.createTexture();
  const depth = gl.createRenderbuffer();
  if (!target || !color || !depth) {
    for (const pass of passes) gl.deleteProgram(pass.program);
    gl.deleteFramebuffer(target);
    gl.deleteTexture(color);
    gl.deleteRenderbuffer(depth);
    return null;
  }
  let targetWidth = 0;
  let targetHeight = 0;

  function resizeTarget(width, height) {
    if (width === targetWidth && height === targetHeight) return;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Hyperspeed render target is incomplete');
    }
    targetWidth = width;
    targetHeight = height;
  }

  return {
    render(frame, width, height, compact, galaxyFocal = [0.5, 0.5]) {
      if (frame.layerOpacity <= 0) return;
      const flat = frame.coverageDegrees === 0;
      const coverage = flat ? 0 : clamp(frame.coverageDegrees ?? settings.coverageDegrees, 180, 360);
      const radius = Math.max(2, settings.tunnelRadius);
      const curvature = settings.curvature * (frame.curvatureScale ?? 1);
      // The winding curve's second derivative is bounded by 0.072 per square depth unit.
      // Increase bend spacing before the inside wall could fold into the bend.
      const bendSpacing = Math.max(1, Math.sqrt(radius * Math.abs(curvature) * 0.072 / 0.88));
      const camera = cameraFor(frame.time, curvature, flat, bendSpacing);
      const alignment = frame.alignment ?? 0;
      const roadVisibility = frame.roadVisibility ?? 1;
      const fov = clamp(settings.fov + (settings.boostFov - settings.fov) * frame.boost, 20, 170);
      const lens = 1 / Math.tan(radians(fov) / 2);
      const use = pass => {
        const u = pass.uniforms;
        gl.useProgram(pass.program);
        gl.uniform1f(u.uTime, frame.time);
        gl.uniform4f(u.uCurve, curvature, radius, radians(coverage), radians(settings.twistDegrees));
        gl.uniform1f(u.uBendSpacing, bendSpacing);
        gl.uniform3f(u.uRoad, widthPerSide, median, laneCount);
        gl.uniform3fv(u.uCamera, camera.position);
        gl.uniformMatrix3fv(u.uView, false, camera.view);
        gl.uniform2f(u.uProjection, lens * height / width, lens);
        gl.uniform2f(u.uVanishing, (galaxyFocal[0] * 2 - 1) * alignment, (galaxyFocal[1] * 2 - 1) * alignment);
      };

      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, width, height);
      gl.bindVertexArray(null);
      try {
        resizeTarget(width, height);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (roadVisibility > 0) {
          use(road);
          const slices = compact ? 44 : 72;
          const sections = compact ? 100 : 150;
          gl.uniform2i(road.uniforms.uMesh, slices, sections);
          gl.uniform2f(road.uniforms.uSurface, settings.roadOpacity * roadVisibility, settings.laneBrightness * roadVisibility);
          gl.drawArrays(gl.TRIANGLES, 0, slices * sections * 6);
        }

        // The wall occludes trails on the far side of the bend.
        gl.depthMask(false);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        use(streaks);
        const u = streaks.uniforms;
        gl.uniform2f(u.uResolution, width, height);
        gl.uniform4f(u.uTraffic, frame.boost, settings.trailLength, settings.lightSize, settings.reflections);
        gl.uniform3fv(u.uTail, tail);
        gl.uniform3fv(u.uHead, head);
        gl.uniform1f(u.uExit, frame.exitProgress ?? 0);
        gl.uniform2f(u.uLight, settings.glow, 1);
        if (cars > 0) {
          gl.uniform3i(u.uInstances, cars, segments, 0);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, segments * 6, cars * (settings.reflections > 0 ? 8 : 4));
        }

        const dust = clamp(Math.round(settings.dust * (compact ? settings.mobileDustScale : 1)), 0, 1500);
        if (dust > 0) {
          gl.uniform3i(u.uInstances, cars, 1, 1);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, dust);
        }
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.BLEND);
      }

      gl.bindVertexArray(vao);
      gl.useProgram(backdrop.program);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, color);
      gl.uniform1i(backdrop.uniforms.uScene, 2);
      gl.uniform2f(backdrop.uniforms.uResolution, width, height);
      gl.uniform1f(backdrop.uniforms.uOpacity, frame.layerOpacity);
      if (frame.layerOpacity < 1) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      try {
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } finally {
        gl.disable(gl.BLEND);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
      }
    },
    dispose() {
      for (const pass of passes) gl.deleteProgram(pass.program);
      gl.deleteFramebuffer(target);
      gl.deleteTexture(color);
      gl.deleteRenderbuffer(depth);
    }
  };
}
