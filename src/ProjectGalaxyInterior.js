import * as THREE from 'three';
import { PROJECT_GALAXY_ENTRY } from './ProjectGalaxiesConfig.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function extractPalette(preset) {
  const p = preset?.palette ?? {};
  const hexes = [
    p.coreHot ?? p.tailWarm ?? '#fff8e8',
    p.coreWarm ?? p.coreGold ?? p.tailSilver ?? '#e8d0aa',
    p.midArm ?? p.midDisk ?? p.tailBlue ?? '#c7d5ec',
    p.outerArmBlue ?? p.outerBlue ?? p.blueCluster ?? '#7eaef5',
    p.hAlphaBright ?? p.pinkHII ?? p.deepArmBlue ?? p.deepBlue ?? '#5f82db',
  ];
  return hexes.map(hex => new THREE.Color(hex));
}

function extractWispPalette(preset) {
  const p = preset?.palette ?? {};
  const hexes = [
    p.nebulaCore ?? p.coreGold ?? p.tailWarm ?? '#e8c494',
    p.nebulaMid ?? p.midDisk ?? p.tailSilver ?? '#9ca2b8',
    p.nebulaOuter ?? p.deepBlue ?? p.tailBlue ?? '#4b6ca8',
    p.hAlphaDeep ?? p.pinkHII ?? p.deepArmBlue ?? '#5b72a3',
  ];
  return hexes.map(hex => new THREE.Color(hex));
}

const VOLUME_DEPTH = 60.0;
const NEAR_Z = 4.0;

const INTERIOR_STAR_VS = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aDepthSpeed;
  attribute float aPhase;

  uniform float uZOffset;
  uniform float uPixelRatio;
  uniform float uStreak;
  uniform float uTime;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vStreak;
  varying float vPhase;
  varying vec2 vRadial;

  void main() {
    vec3 p = position;
    // Wrap seamlessly along Z without visible resets
    float wrappedZ = mod(p.z + uZOffset * aDepthSpeed + ${VOLUME_DEPTH.toFixed(1)} - ${NEAR_Z.toFixed(1)}, ${VOLUME_DEPTH.toFixed(1)}) - (${VOLUME_DEPTH.toFixed(1)} - ${NEAR_Z.toFixed(1)});
    p.z = wrappedZ;

    float depthNorm = (wrappedZ + ${VOLUME_DEPTH.toFixed(1)} - ${NEAR_Z.toFixed(1)}) / ${VOLUME_DEPTH.toFixed(1)};
    float farFade = smoothstep(0.0, 0.22, depthNorm);
    float nearFade = 1.0 - smoothstep(0.84, 1.0, depthNorm);

    // Subtle radial velocity direction for streaking when travelling forward
    vec2 xy = p.xy;
    float xyLen = max(length(xy), 0.001);
    vRadial = xy / xyLen;
    vStreak = uStreak * aDepthSpeed * smoothstep(0.0, 0.35, depthNorm);
    vPhase = aPhase;
    vColor = aColor;
    vAlpha = aAlpha * farFade * nearFade;
    if (vAlpha < 0.002) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float dist = max(-p.z + 1.5, 1.5);
    float sizePx = aSize * uPixelRatio * (34.0 / dist) * (1.0 + vStreak * 1.9);
    gl_PointSize = clamp(sizePx, 0.9, 26.0);
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }
`;

const INTERIOR_STAR_FS = /* glsl */ `
  uniform float uOpacity;
  uniform float uVisibility;
  uniform float uTime;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vStreak;
  varying float vPhase;
  varying vec2 vRadial;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    // Flip Y to align point-sprite coords with camera view XY
    centered.y = -centered.y;
    float along = dot(centered, vRadial);
    float perp = dot(centered, vec2(-vRadial.y, vRadial.x));
    float stretch = 1.0 + vStreak * 2.4;
    vec2 shaped = vec2(along / stretch, perp * (1.0 + vStreak * 0.45));
    float r2 = dot(shaped, shaped);
    if (r2 > 0.25) discard;

    float core = exp(-r2 * 28.0);
    float halo = exp(-r2 * 7.5) * 0.25;
    float twinkle = 0.9 + 0.1 * sin(uTime * 1.5 + vPhase);
    float alpha = clamp((core + halo) * vAlpha * uOpacity * uVisibility * twinkle, 0.0, 0.9);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(vColor * (0.65 + 0.55 * core) * alpha, alpha);
  }
`;

const INTERIOR_WISP_VS = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aDepthSpeed;
  attribute float aSeed;

  uniform float uZOffset;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vec3 p = position;
    float wrappedZ = mod(p.z + uZOffset * aDepthSpeed + ${VOLUME_DEPTH.toFixed(1)} - ${NEAR_Z.toFixed(1)}, ${VOLUME_DEPTH.toFixed(1)}) - (${VOLUME_DEPTH.toFixed(1)} - ${NEAR_Z.toFixed(1)});
    p.z = wrappedZ;

    float depthNorm = (wrappedZ + ${VOLUME_DEPTH.toFixed(1)} - ${NEAR_Z.toFixed(1)}) / ${VOLUME_DEPTH.toFixed(1)};
    float farFade = smoothstep(0.0, 0.25, depthNorm);
    float nearFade = 1.0 - smoothstep(0.72, 1.0, depthNorm);

    vColor = aColor;
    vAlpha = aAlpha * farFade * nearFade;
    if (vAlpha < 0.002) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vSeed = aSeed;

    float dist = max(-p.z + 4.0, 4.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (46.0 / dist), 6.0, 140.0);
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }
`;

const INTERIOR_WISP_FS = /* glsl */ `
  uniform float uOpacity;
  uniform float uVisibility;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSeed;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float n = vnoise(uv * 4.5 + vSeed * 19.0) * 0.65 + vnoise(uv * 9.0 - vSeed * 11.0) * 0.35;
    float radial = pow(smoothstep(0.5, 0.0, d), 2.1);
    float alpha = radial * mix(0.45, 1.15, n) * vAlpha * uOpacity * uVisibility;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(vColor * alpha, alpha);
  }
`;

export function createGalaxyInterior(preset = {}, isCompact = false, entryConfig = PROJECT_GALAXY_ENTRY) {
  const rand = mulberry32((preset.seed ?? 1337) + 90123);
  const density = Math.max(0.1, entryConfig.interiorDensity ?? 1);
  const starCount = Math.round((isCompact ? 900 : 1800) * density);
  const wispCount = Math.round((isCompact ? 45 : 90) * density);
  const starPalette = extractPalette(preset);
  const wispPalette = extractWispPalette(preset);

  const group = new THREE.Group();
  group.name = `${preset.name ?? 'galaxy'}-interior`;
  group.visible = false;
  group.renderOrder = 10;

  // --- Stars ---
  const sPos = new Float32Array(starCount * 3);
  const sCol = new Float32Array(starCount * 3);
  const sSize = new Float32Array(starCount);
  const sAlpha = new Float32Array(starCount);
  const sSpeed = new Float32Array(starCount);
  const sPhase = new Float32Array(starCount);

  for (let i = 0; i < starCount; i++) {
    // Tunnel exclusion around (0, 0) so particles pass gracefully around the camera
    let x = (rand() - 0.5) * 52;
    let y = (rand() - 0.5) * 32;
    const r = Math.hypot(x, y);
    if (r < 2.2) {
      const angle = rand() * Math.PI * 2;
      x = Math.cos(angle) * (2.2 + rand() * 3.5);
      y = Math.sin(angle) * (2.2 + rand() * 3.5);
    }
    const z = NEAR_Z - rand() * VOLUME_DEPTH;

    const cIdx = rand() < 0.14 ? 4 : Math.floor(rand() * 4);
    const col = starPalette[Math.min(cIdx, starPalette.length - 1)];

    sPos[i * 3] = x;
    sPos[i * 3 + 1] = y;
    sPos[i * 3 + 2] = z;
    sCol[i * 3] = col.r;
    sCol[i * 3 + 1] = col.g;
    sCol[i * 3 + 2] = col.b;
    const isBright = rand() < 0.12;
    sSize[i] = isBright ? 1.55 + rand() * 1.15 : 0.65 + rand() * 0.95;
    sAlpha[i] = isBright ? 0.52 + rand() * 0.28 : 0.22 + rand() * 0.28;
    sSpeed[i] = 0.65 + rand() * 0.9;
    sPhase[i] = rand() * Math.PI * 2;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  starGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));
  starGeo.setAttribute('aDepthSpeed', new THREE.BufferAttribute(sSpeed, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));

  const starMat = new THREE.ShaderMaterial({
    vertexShader: INTERIOR_STAR_VS,
    fragmentShader: INTERIOR_STAR_FS,
    uniforms: {
      uZOffset: { value: 0 },
      uPixelRatio: { value: 1 },
      uStreak: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uVisibility: { value: entryConfig.particleVisibility ?? 1 }
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending
  });

  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  starPoints.renderOrder = 12;
  group.add(starPoints);

  // --- Wisps ---
  const wPos = new Float32Array(wispCount * 3);
  const wCol = new Float32Array(wispCount * 3);
  const wSize = new Float32Array(wispCount);
  const wAlpha = new Float32Array(wispCount);
  const wSpeed = new Float32Array(wispCount);
  const wSeed = new Float32Array(wispCount);

  for (let i = 0; i < wispCount; i++) {
    let x = (rand() - 0.5) * 48;
    let y = (rand() - 0.5) * 28;
    if (Math.hypot(x, y) < 4.5) {
      const a = rand() * Math.PI * 2;
      x = Math.cos(a) * (4.5 + rand() * 5.5);
      y = Math.sin(a) * (4.5 + rand() * 5.5);
    }
    const z = NEAR_Z - rand() * VOLUME_DEPTH;
    const col = wispPalette[Math.floor(rand() * wispPalette.length)];
    wPos[i * 3] = x;
    wPos[i * 3 + 1] = y;
    wPos[i * 3 + 2] = z;
    wCol[i * 3] = col.r;
    wCol[i * 3 + 1] = col.g;
    wCol[i * 3 + 2] = col.b;
    wSize[i] = 16 + rand() * 18;
    wAlpha[i] = 0.032 + rand() * 0.03;
    wSpeed[i] = 0.35 + rand() * 0.35;
    wSeed[i] = rand();
  }

  const wispGeo = new THREE.BufferGeometry();
  wispGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
  wispGeo.setAttribute('aColor', new THREE.BufferAttribute(wCol, 3));
  wispGeo.setAttribute('aSize', new THREE.BufferAttribute(wSize, 1));
  wispGeo.setAttribute('aAlpha', new THREE.BufferAttribute(wAlpha, 1));
  wispGeo.setAttribute('aDepthSpeed', new THREE.BufferAttribute(wSpeed, 1));
  wispGeo.setAttribute('aSeed', new THREE.BufferAttribute(wSeed, 1));

  const wispMat = new THREE.ShaderMaterial({
    vertexShader: INTERIOR_WISP_VS,
    fragmentShader: INTERIOR_WISP_FS,
    uniforms: {
      uZOffset: { value: 0 },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 0 },
      uVisibility: { value: entryConfig.particleVisibility ?? 1 }
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending
  });

  const wispPoints = new THREE.Points(wispGeo, wispMat);
  wispPoints.frustumCulled = false;
  wispPoints.renderOrder = 11;
  group.add(wispPoints);

  let zOffset = 0;
  let time = 0;

  function update(camera, dt, speed, opacity, streak, pixelRatio, reducedMotion = false) {
    const active = opacity > 0.002;
    group.visible = active;
    if (!active) return;

    // Anchor the interior volume to the camera so it always wraps around the viewer in 3D space
    group.position.copy(camera.position);
    group.quaternion.copy(camera.quaternion);

    if (!reducedMotion) {
      zOffset += dt * speed;
      time += dt;
    }

    starMat.uniforms.uZOffset.value = zOffset;
    starMat.uniforms.uPixelRatio.value = pixelRatio;
    starMat.uniforms.uStreak.value = reducedMotion ? 0 : streak;
    starMat.uniforms.uTime.value = time;
    starMat.uniforms.uOpacity.value = opacity;
    starMat.uniforms.uVisibility.value = entryConfig.particleVisibility ?? 1;

    wispMat.uniforms.uZOffset.value = zOffset;
    wispMat.uniforms.uPixelRatio.value = pixelRatio;
    wispMat.uniforms.uOpacity.value = opacity;
    wispMat.uniforms.uVisibility.value = entryConfig.particleVisibility ?? 1;
  }

  function dispose() {
    starGeo.dispose();
    starMat.dispose();
    wispGeo.dispose();
    wispMat.dispose();
  }

  return { group, update, dispose };
}
