import { NEBULA_CONFIG } from './NebulaConfig.js';
import { getDeviceProfile } from './ResponsiveConfig.js';
import { generateNebulaData, generateStarData } from './NebulaGeometry.js';
import { smoothstep, TRANSITION_CONFIG } from './RouteTransition.js';
import {
  FULLSCREEN_VS, ATLAS_FS, SHEET_VS, SHEET_FS, PARTICLE_VS, PARTICLE_FS,
  STAR_VS, STAR_FS, BLOOM_EXTRACT_FS, BLUR_FS, FINAL_COMPOSITE_FS
} from './NebulaShaders.js';

export const NEBULA_COMPOSITE_GLSL = `
uniform sampler2D uNebulaScene;
uniform float uNebulaOpacity;

vec4 compositeNebula(vec4 stars, vec2 screen) {
  if (uNebulaOpacity <= 0.0) return stars;
  // Galaxy stars emit light. Their halo coverage should not absorb the gas behind them.
  float opacity = clamp(uNebulaOpacity, 0.0, 1.0);
  vec3 background = texture(uNebulaScene, screen).rgb * opacity;
  vec3 color = min(stars.rgb + background, vec3(1.0));
  float coverage = stars.a + (1.0 - stars.a) * opacity;
  float alpha = max(coverage, max(color.r, max(color.g, color.b)));
  return vec4(color, alpha);
}
`;

function hexToRGB(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function projectNebulaFlightTarget(target, minDistance, camPos, right, up, forward, tanHalfFov, aspect) {
  const offset = [
    target[0] - camPos[0],
    target[1] - camPos[1],
    Math.min(target[2] - camPos[2], -minDistance)
  ];
  const depth = dot3(offset, forward);
  if (depth <= 0) return [0.5, 0.5];
  return [
    0.5 + dot3(offset, right) / (2 * depth * aspect * tanHalfFov),
    0.5 + dot3(offset, up) / (2 * depth * tanHalfFov)
  ];
}

function scaleProjection(matrix, scale, x, y) {
  // Scale and offset clip XY before the divide so the scene stays pinned to its anchor.
  for (let column = 0; column < 16; column += 4) {
    matrix[column] = scale * matrix[column] + x * matrix[column + 3];
    matrix[column + 1] = scale * matrix[column + 1] + y * matrix[column + 3];
  }
}

export function sampleNebulaTransition(transition, direction, reducedMotion) {
  const { foregroundOpacity } = transition.controls;
  if (!direction || reducedMotion) return { opacity: foregroundOpacity, scale: 1 };

  const { startScale, revealMs } = NEBULA_CONFIG.arrival;
  const { travelling, arriving } = TRANSITION_CONFIG.durations;
  const travelShare = travelling / Math.max(1, travelling + arriving * 0.5);
  const reverse = direction < 0;
  const progress = reverse ? 1 - transition.phaseProgress : transition.phaseProgress;
  if (transition.phase === 'travelling') {
    const elapsed = reverse ? transition.phaseDuration - transition.phaseElapsed : transition.phaseElapsed;
    const reveal = Math.min(1, elapsed / Math.max(1, Math.min(revealMs, transition.phaseDuration)));
    return { opacity: smoothstep(reveal), scale: startScale ** (1 - travelShare * progress) };
  }
  if (transition.phase === (reverse ? 'departing' : 'arriving')) {
    // Integrate the starfield's 1 - smoothstep(t) warp decay into distance.
    const distance = progress * (2 - progress * progress * (2 - progress));
    return { opacity: 1, scale: startScale ** ((1 - travelShare) * (1 - distance)) };
  }
  return { opacity: 0, scale: startScale };
}

// Build column-major ViewProjection matrix directly from camera basis
function buildViewProj(camPos, right, up, forward, fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);

  // View matrix rows: right, up, -forward
  const rx = right[0], ry = right[1], rz = right[2];
  const ux = up[0],    uy = up[1],    uz = up[2];
  const bx = -forward[0], by = -forward[1], bz = -forward[2];
  const tx = -dot3(right, camPos);
  const ty = -dot3(up, camPos);
  const tz = dot3(forward, camPos);

  const p00 = f / aspect;
  const p11 = f;
  const p22 = (far + near) * nf;
  const p23 = 2.0 * far * near * nf;

  return new Float32Array([
    p00 * rx, p11 * ux, p22 * bx, -bx,
    p00 * ry, p11 * uy, p22 * by, -by,
    p00 * rz, p11 * uz, p22 * bz, -bz,
    p00 * tx, p11 * ty, p22 * tz + p23, -tz,
  ]);
}

export function createNebulaLayer(gl) {
  const resources = new Map();

  function resource(kind) {
    const object = gl['create' + kind]();
    if (!object) throw new Error('Could not allocate nebula ' + kind);
    resources.set(object, kind);
    return object;
  }

  function release(object) {
    gl['delete' + resources.get(object)](object);
    resources.delete(object);
  }

  function dispose() {
    for (const object of resources.keys()) release(object);
  }

  try {
    return initialize(gl, resource, release, dispose);
  } catch (error) {
    dispose();
    throw error;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

function initialize(gl, resource, release, dispose) {
  function compileShader(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not allocate nebula shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(vertex, fragment) {
    const program = resource('Program');
    const vs = compileShader(gl.VERTEX_SHADER, vertex);
    let fs;
    try {
      fs = compileShader(gl.FRAGMENT_SHADER, fragment);
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      return program;
    } finally {
      gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
    }
  }

  function checkFramebuffer() {
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Nebula framebuffer is unavailable');
    }
  }

  // These units are independent of the Galaxy ray table and black hole video.
  gl.activeTexture(gl.TEXTURE5);

  function generateNebulaAtlas(size) {
    const tex = resource('Texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = resource('Framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    checkFramebuffer();
    const prog = createProgram(FULLSCREEN_VS, ATLAS_FS);
    const vao = resource('VertexArray');
    gl.viewport(0, 0, size, size);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    release(fbo);
    release(prog);
    release(vao);
    return tex;
  }
  const PAL = {
    space:    hexToRGB(NEBULA_CONFIG.palette.pureSpace),
    indigo:   hexToRGB(NEBULA_CONFIG.palette.deepIndigo),
    violet:   hexToRGB(NEBULA_CONFIG.palette.cosmicViolet),
    blue:     hexToRGB(NEBULA_CONFIG.palette.dustyBlue),
    lavender: hexToRGB(NEBULA_CONFIG.palette.softLavender),
    gold:     hexToRGB(NEBULA_CONFIG.palette.champagneGold),
    white:    hexToRGB(NEBULA_CONFIG.palette.starlightWhite),
  };

  const sheetProg = createProgram(SHEET_VS, SHEET_FS);
  const particleProg = createProgram(PARTICLE_VS, PARTICLE_FS);
  const starsEnabled = NEBULA_CONFIG.stars.enabled && NEBULA_CONFIG.stars.count > 0;
  const starProg = starsEnabled ? createProgram(STAR_VS, STAR_FS) : null;
  const bloomExtractProg = createProgram(FULLSCREEN_VS, BLOOM_EXTRACT_FS);
  const blurProg = createProgram(FULLSCREEN_VS, BLUR_FS);
  const finalProg = createProgram(FULLSCREEN_VS, FINAL_COMPOSITE_FS);
  const initProfile = getDeviceProfile(window.innerWidth, window.innerHeight);
  const adaptiveConfig = {
    ...NEBULA_CONFIG,
    nebula: {
      ...NEBULA_CONFIG.nebula,
      particleCount: Math.max(12000, Math.round(NEBULA_CONFIG.nebula.particleCount * initProfile.nebula.particleScale))
    },
    stars: {
      ...NEBULA_CONFIG.stars,
      count: Math.max(600, Math.round(NEBULA_CONFIG.stars.count * initProfile.nebula.starScale))
    }
  };
  const starCount = adaptiveConfig.stars.count;
  const atlasTex = generateNebulaAtlas(NEBULA_CONFIG.rendering.atlasSize);
  const nebulaData = generateNebulaData(adaptiveConfig, PAL);
  const emptyVao = resource('VertexArray');

  function uploadAttr(location, data, size) {
    const buffer = resource('Buffer');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    return buffer;
  }

  const particleVao = resource('VertexArray');
  gl.bindVertexArray(particleVao);
  uploadAttr(0, nebulaData.pPos, 3);
  uploadAttr(1, nebulaData.pCol, 3);
  uploadAttr(2, nebulaData.pSize, 1);
  uploadAttr(3, nebulaData.pMeta, 2);

  // Sheet VAO (back-to-front instanced gas and dust sheets)
  const sheetCount = nebulaData.sheets.length;
  const sheetPosArr    = new Float32Array(sheetCount * 3);
  const sheetParamsArr = new Float32Array(sheetCount * 4);
  const sheetColArr    = new Float32Array(sheetCount * 4);
  const sheetMetaArr   = new Float32Array(sheetCount * 4);

  // Sort sheets once by world Z ascending (farthest -Z first) to align cleanly with particle depth bands
  nebulaData.sheets.sort((a, b) => a.z - b.z);
  for (let i = 0; i < sheetCount; i++) {
    const s = nebulaData.sheets[i];
    sheetPosArr[i * 3]       = s.x;
    sheetPosArr[i * 3 + 1]   = s.y;
    sheetPosArr[i * 3 + 2]   = s.z;
    sheetParamsArr[i * 4]    = s.sizeX;
    sheetParamsArr[i * 4 + 1]= s.sizeY;
    sheetParamsArr[i * 4 + 2]= s.rot;
    sheetParamsArr[i * 4 + 3]= s.tile;
    sheetColArr[i * 4]       = s.r;
    sheetColArr[i * 4 + 1]   = s.g;
    sheetColArr[i * 4 + 2]   = s.b;
    sheetColArr[i * 4 + 3]   = s.a;
    sheetMetaArr[i * 4]      = s.isDust;
    sheetMetaArr[i * 4 + 1]  = s.isGold;
    sheetMetaArr[i * 4 + 2]  = s.phase;
    sheetMetaArr[i * 4 + 3]  = s.rim;
  }

  // Group sheets into the same Z-bands as the particles so dark dust sheets physically
  // occlude background glowing gas & particles behind them!
  const sheetBands = nebulaData.bandRanges.map((br, idx) => {
    const zMin = idx === 0 ? -1e9 : br.zMin;
    const zMax = idx === nebulaData.bandRanges.length - 1 ? 1e9 : br.zMax;
    let start = -1, count = 0;
    for (let i = 0; i < sheetCount; i++) {
      const z = nebulaData.sheets[i].z;
      if (z >= zMin && (idx === nebulaData.bandRanges.length - 1 ? z <= zMax : z < zMax)) {
        if (start === -1) start = i;
        count++;
      }
    }
    return { start: start === -1 ? 0 : start, count };
  });

  const sheetVao = resource('VertexArray');
  gl.bindVertexArray(sheetVao);
  const quadVerts = new Float32Array([-1, -1,  1, -1,  1, 1,  -1, -1,  1, 1,  -1, 1]);
  uploadAttr(0, quadVerts, 2);
  function uploadInstanced(loc, data, size) {
    const buf = uploadAttr(loc, data, size);
    gl.vertexAttribDivisor(loc, 1);
    return buf;
  }
  const sheetBufPos    = uploadInstanced(1, sheetPosArr, 3);
  const sheetBufParams = uploadInstanced(2, sheetParamsArr, 4);
  const sheetBufCol    = uploadInstanced(3, sheetColArr, 4);
  const sheetBufMeta   = uploadInstanced(4, sheetMetaArr, 4);
  gl.bindVertexArray(null);

  let starVao;
  if (starProg) {
    starVao = resource('VertexArray');
    gl.bindVertexArray(starVao);
    uploadAttr(0, quadVerts, 2);
    const { positions, sizes, colors, twinkles } = generateStarData(starCount, PAL);
    uploadInstanced(1, positions, 3);
    uploadInstanced(2, sizes, 1);
    uploadInstanced(3, colors, 3);
    uploadInstanced(4, twinkles, 1);
    gl.bindVertexArray(null);
  }

  const hdr = Boolean(gl.getExtension('EXT_color_buffer_float'));

  function createTarget() {
    const tex = resource('Texture');
    const fbo = resource('Framebuffer');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fbo, tex, w: 0, h: 0 };
  }

  function resizeTarget(target, width, height, floatingPoint) {
    target.w = width;
    target.h = height;
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, floatingPoint ? gl.RGBA16F : gl.RGBA8, width, height, 0,
      gl.RGBA, floatingPoint ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    checkFramebuffer();
  }

  const sceneRT = createTarget();
  const bloomRT0 = createTarget();
  const bloomRT1 = createTarget();
  const outputRT = createTarget();
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);

  function getUniforms(prog, names) {
    const out = {};
    names.forEach(n => out[n] = gl.getUniformLocation(prog, n));
    return out;
  }

  const uSheet = getUniforms(sheetProg, [
    'uViewProj', 'uCamPos', 'uCamRight', 'uCamUp', 'uCamForward',
    'uTime', 'uTurbulence', 'uGasDensity', 'uDustLanes', 'uGoldAccent',
    'uAtlas', 'uColSpace', 'uColGold'
  ]);
  const uPart = getUniforms(particleProg, [
    'uViewProj', 'uCamPos', 'uCamForward', 'uProjScale', 'uDpr',
    'uTime', 'uTurbulence', 'uFilamentGain', 'uGoldAccent'
  ]);
  const uStar = starProg && getUniforms(starProg, [
    'uCamPos', 'uCamRight', 'uCamUp', 'uCamForward', 'uTanHalfFov',
    'uAspect', 'uResolution', 'uDpr', 'uTime', 'uStreakFactor', 'uBrightness', 'uScreenOffset'
  ]);
  const uBloomEx = getUniforms(bloomExtractProg, ['uScene']);
  const uBlur    = getUniforms(blurProg, ['uTex', 'uDir']);
  const uFinal   = getUniforms(finalProg, ['uScene', 'uBloom', 'uBloomStrength', 'uColSpace']);

  // =========================================================================

  const state = { cruiseOffset: 0, smoothMouseX: 0, smoothMouseY: 0 };
  let t;
  let starView;

  function draw({ width, height, dpr, elapsed, mouseX, mouseY, reducedMotion, anchor, scale = 1, cameraOffset = 0 }) {
    const profile = getDeviceProfile(width, height);
    const maxPixels = profile.tier === 'mobile' ? 550000 : profile.tier === 'tablet' ? 1100000 : 2100000;
    const budgetRatio = Math.sqrt(maxPixels / Math.max(1, width * height));
    const currentDpr = Math.min(dpr, NEBULA_CONFIG.rendering.maxDpr, profile.nebula.maxDpr, budgetRatio, maxTextureSize / Math.max(width, height));
    const w = Math.max(1, Math.floor(width * currentDpr));
    const h = Math.max(1, Math.floor(height * currentDpr));
    const resized = w !== sceneRT.w || h !== sceneRT.h;
    if (reducedMotion && !resized && starView?.focal.every((value, index) => value === anchor[index])) return starView;

    gl.activeTexture(gl.TEXTURE5);
    if (resized) {
      resizeTarget(sceneRT, w, h, hdr);
      const { bloomMinSize } = NEBULA_CONFIG.rendering;
      const bloomScale = Math.min(NEBULA_CONFIG.rendering.bloomScale, profile.nebula.bloomScale);
      const bw = Math.max(bloomMinSize, Math.floor(w * bloomScale));
      const bh = Math.max(bloomMinSize, Math.floor(h * bloomScale));
      resizeTarget(bloomRT0, bw, bh, hdr);
      resizeTarget(bloomRT1, bw, bh, hdr);
      resizeTarget(outputRT, w, h, false);
    }

    const dt = reducedMotion ? 0 : Math.min(elapsed, 0.05);
    t = t === undefined ? (reducedMotion ? 0 : performance.now() * 0.001) : t + elapsed * (reducedMotion ? 0 : 1);
    state.cruiseOffset += NEBULA_CONFIG.camera.autoCruiseSpeed * dt;
    const loopDistance = NEBULA_CONFIG.camera.cruiseLoopDistance;
    if (loopDistance > 0 && state.cruiseOffset > loopDistance) state.cruiseOffset -= loopDistance;
    state.smoothMouseX += (mouseX - state.smoothMouseX) * Math.min(1, dt * 3.5);
    state.smoothMouseY += (mouseY - state.smoothMouseY) * Math.min(1, dt * 3.5);

    // 3. Spaceship hovering perspective camera
    const hover = NEBULA_CONFIG.camera.hoverIntensity;
    const travelZ = cameraOffset - (NEBULA_CONFIG.camera.startProgress * NEBULA_CONFIG.camera.journeyLength + state.cruiseOffset);
    const pathX = Math.sin(travelZ * 0.042) * 0.75;
    const pathY = Math.cos(travelZ * 0.036) * 0.42;

    const hoverX = (Math.sin(t * 0.42) * 0.22 + Math.sin(t * 0.91) * 0.07) * hover;
    const hoverY = (Math.cos(t * 0.36) * 0.16 + Math.sin(t * 0.77) * 0.06) * hover;
    const camPos = [
      pathX + hoverX + state.smoothMouseX * 0.45 * NEBULA_CONFIG.camera.mouseParallax,
      pathY + hoverY + state.smoothMouseY * 0.32 * NEBULA_CONFIG.camera.mouseParallax,
      travelZ,
    ];

    const yaw   = -state.smoothMouseX * 0.11 * NEBULA_CONFIG.camera.mouseParallax + Math.sin(t * 0.28) * 0.016 * hover;
    const pitch =  state.smoothMouseY * 0.08 * NEBULA_CONFIG.camera.mouseParallax + Math.cos(t * 0.31) * 0.013 * hover;
    const roll  = -state.smoothMouseX * 0.024 * NEBULA_CONFIG.camera.mouseParallax + Math.sin(t * 0.24) * 0.015 * hover;

    const forward = normalize3([Math.sin(yaw), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]);
    const worldUp = [Math.sin(roll), Math.cos(roll), 0];
    const right   = normalize3(cross3(forward, worldUp));
    const up      = normalize3(cross3(right, forward));

    const fovRad = (NEBULA_CONFIG.camera.baseFovDeg * Math.PI) / 180;
    const tanHalfFov = Math.tan(fovRad * 0.5);
    const aspect = sceneRT.w / Math.max(1, sceneRT.h);
    const viewProj = buildViewProj(camPos, right, up, forward, fovRad, aspect, 0.2, 140.0);
    const projScale = (sceneRT.h * 0.5) / tanHalfFov;
    const { starFlightTarget, starFlightMinDistance } = NEBULA_CONFIG.camera;
    const projectedTarget = projectNebulaFlightTarget(starFlightTarget, starFlightMinDistance,
      camPos, right, up, forward, tanHalfFov, aspect);
    const screenOffset = anchor.map((value, index) => 2 * (value - 0.5 - scale * (projectedTarget[index] - 0.5)));
    scaleProjection(viewProj, scale, ...screenOffset);
    starView = { focal: anchor, roll };
    // PASS 1: RENDER FULL-RES 3D SCENE INTO NATIVE DPR HDR FRAMEBUFFER
    // =======================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRT.fbo);
    gl.viewport(0, 0, sceneRT.w, sceneRT.h);
    gl.clearColor(PAL.space[0], PAL.space[1], PAL.space[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Prepare sheet & particle uniforms once
    gl.useProgram(sheetProg);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.uniform1i(uSheet.uAtlas, 5);
    gl.uniformMatrix4fv(uSheet.uViewProj, false, viewProj);
    gl.uniform3fv(uSheet.uCamPos, camPos);
    gl.uniform3fv(uSheet.uCamRight, right);
    gl.uniform3fv(uSheet.uCamUp, up);
    gl.uniform3fv(uSheet.uCamForward, forward);
    gl.uniform1f(uSheet.uTime, t);
    gl.uniform1f(uSheet.uTurbulence, NEBULA_CONFIG.nebula.turbulence);
    gl.uniform1f(uSheet.uGasDensity, NEBULA_CONFIG.nebula.gasDensity);
    gl.uniform1f(uSheet.uDustLanes,  NEBULA_CONFIG.nebula.dustLanes);
    gl.uniform1f(uSheet.uGoldAccent, NEBULA_CONFIG.nebula.goldAccent);
    gl.uniform3fv(uSheet.uColSpace, PAL.space);
    gl.uniform3fv(uSheet.uColGold,  PAL.gold);

    gl.useProgram(particleProg);
    gl.uniformMatrix4fv(uPart.uViewProj, false, viewProj);
    gl.uniform3fv(uPart.uCamPos, camPos);
    gl.uniform3fv(uPart.uCamForward, forward);
    gl.uniform1f(uPart.uProjScale, projScale * scale);
    gl.uniform1f(uPart.uDpr, currentDpr * scale);
    gl.uniform1f(uPart.uTime, t);
    gl.uniform1f(uPart.uTurbulence, NEBULA_CONFIG.nebula.turbulence);
    gl.uniform1f(uPart.uFilamentGain, NEBULA_CONFIG.nebula.filamentGain);
    gl.uniform1f(uPart.uGoldAccent, NEBULA_CONFIG.nebula.goldAccent);

    // Interleave 6 3D depth bands (farthest -Z to nearest) so foreground dark dust lanes
    // physically occlude glowing gas & filament particles behind them in true 3D!
    for (let b = 0; b < nebulaData.bandRanges.length; b++) {
      const sb = sheetBands[b];
      if (sb.count > 0) {
        gl.useProgram(sheetProg);
        gl.bindVertexArray(sheetVao);
        // Re-point instanced attribute byte offsets cleanly for this depth slice
        gl.bindBuffer(gl.ARRAY_BUFFER, sheetBufPos);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, sb.start * 12);
        gl.bindBuffer(gl.ARRAY_BUFFER, sheetBufParams);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, sb.start * 16);
        gl.bindBuffer(gl.ARRAY_BUFFER, sheetBufCol);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, sb.start * 16);
        gl.bindBuffer(gl.ARRAY_BUFFER, sheetBufMeta);
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, sb.start * 16);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, sb.count);
      }

      const pb = nebulaData.bandRanges[b];
      if (pb.count > 0) {
        gl.useProgram(particleProg);
        gl.bindVertexArray(particleVao);
        gl.drawArrays(gl.POINTS, pb.start, pb.count);
      }
    }

    if (starVao) {
      gl.useProgram(starProg);
      gl.bindVertexArray(starVao);
      gl.uniform3fv(uStar.uCamPos, camPos);
      gl.uniform3fv(uStar.uCamRight, right);
      gl.uniform3fv(uStar.uCamUp, up);
      gl.uniform3fv(uStar.uCamForward, forward);
      gl.uniform1f(uStar.uTanHalfFov, tanHalfFov);
      gl.uniform1f(uStar.uAspect, aspect);
      gl.uniform2f(uStar.uResolution, sceneRT.w, sceneRT.h);
      gl.uniform1f(uStar.uDpr, currentDpr);
      gl.uniform1f(uStar.uTime, t);
      gl.uniform1f(uStar.uStreakFactor, 0);
      gl.uniform2fv(uStar.uScreenOffset, anchor.map((value, index) => 2 * (value - projectedTarget[index])));
      gl.uniform1f(uStar.uBrightness, NEBULA_CONFIG.stars.brightness * scale);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, starCount);
    }

    // =======================================================================
    // PASS 2: SUBTLE RESTRAINED OPTICAL BLOOM (Quarter-Res Separable Blur)
    // =======================================================================
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT0.fbo);
    gl.viewport(0, 0, bloomRT0.w, bloomRT0.h);
    gl.useProgram(bloomExtractProg);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
    gl.uniform1i(uBloomEx.uScene, 5);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Horizontal blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo);
    gl.viewport(0, 0, bloomRT1.w, bloomRT1.h);
    gl.useProgram(blurProg);
    gl.bindTexture(gl.TEXTURE_2D, bloomRT0.tex);
    gl.uniform1i(uBlur.uTex, 5);
    gl.uniform2f(uBlur.uDir, NEBULA_CONFIG.rendering.bloomRadius, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Vertical blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT0.fbo);
    gl.viewport(0, 0, bloomRT0.w, bloomRT0.h);
    gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex);
    gl.uniform2f(uBlur.uDir, 0, NEBULA_CONFIG.rendering.bloomRadius);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // =======================================================================
    // PASS 3: FINAL COMPOSITE FOR GALAXY
    // =======================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, outputRT.fbo);
    gl.viewport(0, 0, outputRT.w, outputRT.h);
    gl.useProgram(finalProg);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
    gl.uniform1i(uFinal.uScene, 5);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, bloomRT0.tex);
    gl.uniform1i(uFinal.uBloom, 6);
    gl.uniform1f(uFinal.uBloomStrength, NEBULA_CONFIG.nebula.bloomStrength);
    gl.uniform3fv(uFinal.uColSpace, PAL.space);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    return starView;
  }

  return {
    render(frame) {
      try {
        return draw(frame);
      } finally {
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.activeTexture(gl.TEXTURE0);
      }
    },
    composite(uniforms, opacity) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, outputRT.tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uniforms.uNebulaScene, 3);
      gl.uniform1f(uniforms.uNebulaOpacity, opacity);
    },
    dispose
  };
}
