import * as THREE from 'three';
import { GalaxyBase } from './GalaxyBase.js';
import {
  CORE_GLOW_FRAGMENT_SHADER,
  CORE_GLOW_VERTEX_SHADER,
  NEBULA_FRAGMENT_SHADER,
  NEBULA_VERTEX_SHADER,
  STAR_FRAGMENT_SHADER,
  STAR_VERTEX_SHADER,
} from '../shaders/galaxyShaders.js';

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

function gaussianRandom(rand) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Reusable dwarf elliptical galaxy generator (used for Andromeda's companions
 * M32 and M110) with smooth triaxial de Vaucouleurs-like density falloff,
 * soft diffuse haze, volumetric core glow, and independent rotation/float.
 */
export class EllipticalGalaxy extends GalaxyBase {
  constructor(preset = {}, pixelRatio = 1) {
    super(preset);

    this.preset = preset;
    this.pixelRatio = pixelRatio;
    this.rand = mulberry32(preset.seed ?? 32110);

    this._radius = preset.radius ?? 2.2;
    const s = preset.scale ?? [1.0, 0.82, 0.85];
    this._scaleVec = new THREE.Vector3(s[0], s[1], s[2]);

    const p = preset.palette ?? {};
    this._colors = {
      coreHot: new THREE.Color(p.coreHot ?? '#fff9eb'),
      coreWarm: new THREE.Color(p.coreWarm ?? '#f4d9a6'),
      outer: new THREE.Color(p.outer ?? '#b7a68d'),
      haze: new THREE.Color(p.haze ?? '#d7be93'),
    };

    this._buildDiffuseHaze();
    this._buildCoreGlow();
    this._buildStars();
  }

  _buildDiffuseHaze() {
    const count = this.preset.counts?.clouds ?? 260;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = Math.abs(gaussianRandom(rand)) * this._radius * 0.42;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);

      const x = r * Math.sin(phi) * Math.cos(theta) * this._scaleVec.x;
      const y = r * Math.cos(phi) * this._scaleVec.y;
      const z = r * Math.sin(phi) * Math.sin(theta) * this._scaleVec.z;
      const rNorm = clamp(r / this._radius, 0, 1);

      tmpColor.copy(this._colors.haze).lerp(this._colors.outer, rNorm * 0.65);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      sizes[i] = (this._radius * 0.55 + rand() * this._radius * 0.55);
      alphas[i] = (this.preset.hazeAlpha ?? 0.036) * (1.0 - rNorm * 0.7);
      rotations[i] = rand() * Math.PI * 2;
      seeds[i] = rand();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aRotation', new THREE.BufferAttribute(rotations, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uSizeScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.name = `${this.name}-haze`;
    points.renderOrder = 1;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }

  _buildCoreGlow() {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    this.registerDisposable(planeGeo);

    const parentQuat = new THREE.Quaternion();
    const makeBillboardCallback = (mesh) => (_renderer, _scene, camera) => {
      if (mesh.parent) {
        mesh.parent.getWorldQuaternion(parentQuat);
        mesh.quaternion.copy(parentQuat).invert().multiply(camera.quaternion);
      } else {
        mesh.quaternion.copy(camera.quaternion);
      }
    };

    const glowStrength = this.preset.glowIntensity ?? 0.72;
    const layers = [
      {
        scaleX: this._radius * 2.15 * this._scaleVec.x,
        scaleY: this._radius * 2.15 * this._scaleVec.y,
        inner: this._colors.coreWarm,
        outer: this._colors.outer,
        intensity: glowStrength * 0.56,
        ellipticity: 1.0,
      },
      {
        scaleX: this._radius * 1.15 * this._scaleVec.x,
        scaleY: this._radius * 1.15 * this._scaleVec.y,
        inner: this._colors.coreHot,
        outer: this._colors.coreWarm,
        intensity: glowStrength * 0.96,
        ellipticity: 1.0,
      },
    ];

    layers.forEach((cfg, idx) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CORE_GLOW_VERTEX_SHADER,
        fragmentShader: CORE_GLOW_FRAGMENT_SHADER,
        uniforms: {
          uColorInner: { value: cfg.inner.clone() },
          uColorOuter: { value: cfg.outer.clone() },
          uIntensity: { value: cfg.intensity },
          uEllipticity: { value: cfg.ellipticity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.name = `${this.name}-glow-${idx}`;
      mesh.renderOrder = 2;
      mesh.scale.set(cfg.scaleX, cfg.scaleY, 1);
      mesh.onBeforeRender = makeBillboardCallback(mesh);

      this.spinGroup.add(mesh);
      this.registerDisposable(mat);
      this.registerShaderMaterial(mat);
    });
  }

  _buildStars() {
    const count = this.preset.counts?.stars ?? 16000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const phases = new Float32Array(count);
    const kinds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const u = Math.max(0.0008, rand());
      // Steep central concentration characteristic of elliptical galaxies (M32/M110)
      const r = Math.pow(u, this.preset.concentration ?? 2.2) * this._radius;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);

      const x = r * Math.sin(phi) * Math.cos(theta) * this._scaleVec.x;
      const y = r * Math.cos(phi) * this._scaleVec.y;
      const z = r * Math.sin(phi) * Math.sin(theta) * this._scaleVec.z;
      const rNorm = clamp(r / this._radius, 0, 1);

      if (rNorm < 0.25) {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.coreWarm, rand() * 0.45);
      } else {
        tmpColor.copy(this._colors.coreWarm).lerp(this._colors.outer, smoothstep(0.2, 0.92, rNorm) * 0.78);
      }

      const bright = rand() < 0.03;
      sizes[i] = bright ? 0.19 + rand() * 0.18 : 0.08 + Math.pow(rand(), 2.2) * 0.16;
      alphas[i] = clamp(
        (bright ? 0.86 : 0.28 + rand() * 0.34) * (1.0 - smoothstep(0.45, 1.0, rNorm) * 0.78),
        0.04,
        0.92
      );

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      phases[i] = rand() * Math.PI * 2;
      kinds[i] = 0.0;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aTwinklePhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uSizeScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.name = `${this.name}-stars`;
    points.renderOrder = 3;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }
}
