import * as THREE from 'three';
import { GalaxyBase } from './GalaxyBase.js';
import {
  CORE_GLOW_FRAGMENT_SHADER,
  CORE_GLOW_VERTEX_SHADER,
  DUST_FRAGMENT_SHADER,
  DUST_VERTEX_SHADER,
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
 * Tidally warped colliding spiral galaxy core (instantiated for both
 * NGC 4038 and NGC 4039 in the Antennae Galaxies merger):
 *   - Golden-orange Population II bulge
 *   - Shock-compressed blue super star clusters along warped arms
 *   - Vivid rose-pink / magenta H-II starburst nebulae
 *   - Dark mahogany-black dust lanes twisting across the core
 */
export class CollidingGalaxyCore extends GalaxyBase {
  constructor(preset = {}, pixelRatio = 1) {
    const windSign = preset.windSign ?? 1;
    super({
      ...preset,
      rotationDirection: preset.rotationDirection ?? -windSign,
    });

    this.preset = preset;
    this.pixelRatio = pixelRatio;
    this.rand = mulberry32(preset.seed ?? 40384039);

    this._radius = preset.radius ?? 7.2;
    this._bulgeRadius = preset.bulgeRadius ?? 2.15;
    this._armCount = preset.armCount ?? 2;
    this._spiralTightness = preset.spiralTightness ?? 2.9;
    this._spiralScale = preset.spiralScale ?? 1.25;
    this._windSign = windSign;
    this._warpAngle = preset.warpAngle ?? 0;
    this._warpStrength = preset.warpStrength ?? 0.24;
    this._starburstArcAngle = preset.starburstArcAngle ?? 0.4;

    this._armAngles = [];
    for (let i = 0; i < this._armCount; i++) {
      this._armAngles.push((i * Math.PI * 2) / this._armCount);
    }

    this._buildPalette();
    this._hiiCenters = [];

    this._buildDiffuseClouds();
    this._buildCoreGlow();
    this._buildStarfield();
    this._buildDustLanes();
    this._buildHIIStarbursts();
  }

  _buildPalette() {
    const p = this.preset.palette ?? {};
    this._colors = {
      coreHot: new THREE.Color(p.coreHot ?? '#fff6dc'),
      coreGold: new THREE.Color(p.coreGold ?? '#ffbd66'),
      coreOrange: new THREE.Color(p.coreOrange ?? '#cf7230'),
      innerDisk: new THREE.Color(p.innerDisk ?? '#e8b97e'),
      midDisk: new THREE.Color(p.midDisk ?? '#c7d3ea'),
      blueCluster: new THREE.Color(p.blueCluster ?? '#66b3ff'),
      deepBlue: new THREE.Color(p.deepBlue ?? '#4684f0'),
      cyanSpark: new THREE.Color(p.cyanSpark ?? '#b8e0ff'),
      pinkHII: new THREE.Color(p.pinkHII ?? '#ff4f8b'),
      magentaHII: new THREE.Color(p.magentaHII ?? '#ff88b8'),
      dustDark: new THREE.Color(p.dustDark ?? '#080405'),
      dustMahogany: new THREE.Color(p.dustMahogany ?? '#1c0c08'),
    };
  }

  _armTheta(baseAngle, r) {
    return (
      baseAngle +
      this._windSign * this._spiralTightness * Math.log(1.0 + r / this._spiralScale)
    );
  }

  _armTangent(theta, r) {
    const dThetaDr = this._windSign * (this._spiralTightness / (r + this._spiralScale));
    const dx = Math.cos(theta) - r * Math.sin(theta) * dThetaDr;
    const dz = Math.sin(theta) + r * Math.cos(theta) * dThetaDr;
    return Math.atan2(dz, dx);
  }

  _applyTidalWarp(r, theta) {
    const warp = 1.0 + this._warpStrength * Math.cos(theta - this._warpAngle);
    return r * warp;
  }

  _buildDiffuseClouds() {
    const count = this.preset.counts?.clouds ?? 1800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      let size = 1.8;
      let alpha = 0.03;

      const pick = rand();
      if (pick < 0.34) {
        const r = Math.abs(gaussianRandom(rand)) * this._bulgeRadius * 1.1;
        const theta = rand() * Math.PI * 2;
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        y = gaussianRandom(rand) * (0.45 * Math.exp(-r * 0.45) + 0.12);
        size = 2.0 + rand() * 2.4;
        alpha = 0.048 * (1.0 - clamp(r / this._radius, 0, 1) * 0.4);
        tmpColor.copy(this._colors.coreGold).lerp(this._colors.coreOrange, rand() * 0.45);
      } else {
        const baseAngle = this._armAngles[Math.floor(rand() * this._armAngles.length)];
        const t = Math.pow(rand(), 0.72);
        let r = 1.1 + t * (this._radius - 1.1);
        const rNorm = clamp(r / this._radius, 0, 1);
        const theta = this._armTheta(baseAngle, r) + gaussianRandom(rand) * (0.28 + rNorm * 0.25);
        r = this._applyTidalWarp(r, theta);

        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        y = gaussianRandom(rand) * (0.14 + 0.28 * (1 - rNorm) + rNorm * 0.18);
        size = 2.1 + rand() * 2.8;
        alpha = 0.03 * (1.0 - smoothstep(0.65, 1.0, rNorm) * 0.65);

        if (rNorm < 0.4) {
          tmpColor.copy(this._colors.innerDisk).lerp(this._colors.midDisk, rNorm / 0.4);
        } else {
          tmpColor.copy(this._colors.midDisk).lerp(this._colors.blueCluster, smoothstep(0.38, 0.9, rNorm));
        }
        // Subtle pink glow near shock-compressed starburst side
        if (Math.cos(theta - this._starburstArcAngle) > 0.35 && rand() < 0.22) {
          tmpColor.lerp(this._colors.pinkHII, 0.45);
        }
      }

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = size;
      alphas[i] = alpha;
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
    points.name = `${this.name}-clouds`;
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

    const layers = [
      {
        scale: this._bulgeRadius * 4.8,
        ellipticity: 1.12,
        inner: this._colors.coreGold,
        outer: this._colors.coreOrange,
        intensity: 0.72,
        billboard: true,
      },
      {
        scale: this._bulgeRadius * 2.4,
        ellipticity: 1.08,
        inner: this._colors.coreHot,
        outer: this._colors.coreGold,
        intensity: 1.15,
        billboard: true,
      },
      {
        scale: this._bulgeRadius * 5.2,
        ellipticity: 1.0,
        inner: this._colors.coreGold,
        outer: this._colors.coreOrange,
        intensity: 0.44,
        billboard: false,
        rotX: -Math.PI / 2,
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
      mesh.name = `${this.name}-core-glow-${idx}`;
      mesh.renderOrder = 2;
      mesh.scale.set(cfg.scale, cfg.scale, 1);
      if (cfg.billboard) {
        mesh.onBeforeRender = makeBillboardCallback(mesh);
      } else {
        mesh.rotation.set(cfg.rotX ?? 0, 0, 0);
      }

      this.spinGroup.add(mesh);
      this.registerDisposable(mat);
      this.registerShaderMaterial(mat);
    });
  }

  _buildStarfield() {
    const counts = this.preset.counts ?? {};
    const bulgeCount = counts.bulgeStars ?? 24000;
    const diskCount = counts.diskStars ?? 52000;
    const clusterStarCount = counts.clusterStars ?? 19000;
    const total = bulgeCount + diskCount + clusterStarCount;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const phases = new Float32Array(total);
    const kinds = new Float32Array(total);

    const rand = this.rand;
    const tmpColor = new THREE.Color();
    let idx = 0;

    // 1. Warm golden-orange Population II bulge
    for (let i = 0; i < bulgeCount; i++, idx++) {
      const u = Math.max(0.001, rand());
      const r = rand() < 0.52
        ? Math.pow(u, 1.8) * this._bulgeRadius * 1.15
        : Math.abs(gaussianRandom(rand)) * this._bulgeRadius;
      const theta = rand() * Math.PI * 2;
      const rNorm = clamp(r / (this._bulgeRadius * 1.9), 0, 1);

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = gaussianRandom(rand) * (0.28 + 0.72 * Math.exp(-r * 0.55));

      if (rNorm < 0.3) {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.coreGold, rand() * 0.55);
      } else {
        tmpColor.copy(this._colors.coreGold).lerp(this._colors.coreOrange, smoothstep(0.2, 0.9, rNorm) * 0.78);
      }

      const bright = rand() < 0.032;
      sizes[idx] = bright ? 0.22 + rand() * 0.22 : 0.09 + Math.pow(rand(), 2.15) * 0.2;
      alphas[idx] = clamp((bright ? 0.9 : 0.28 + rand() * 0.34) * (1.0 - smoothstep(0.75, 1.0, rNorm) * 0.35), 0.04, 0.94);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = 0.0;
    }

    // 2. Tidally warped spiral disk stars
    for (let i = 0; i < diskCount; i++, idx++) {
      const isArm = rand() < 0.76;
      let r = 0;
      let theta = 0;

      if (isArm) {
        const baseAngle = this._armAngles[Math.floor(rand() * this._armAngles.length)];
        const t = Math.pow(rand(), 0.72);
        r = 0.95 + t * (this._radius - 0.95);
        const rNorm0 = clamp(r / this._radius, 0, 1);
        const spread = 0.24 + rNorm0 * 0.34;
        const spur = rand() < 0.16 ? (rand() - 0.4) * 0.48 : 0;
        theta = this._armTheta(baseAngle, r) + gaussianRandom(rand) * spread + spur;
      } else {
        r = Math.pow(rand(), 0.65) * this._radius;
        theta = rand() * Math.PI * 2;
      }

      r = this._applyTidalWarp(r, theta);
      const rNorm = clamp(r / (this._radius * (1 + this._warpStrength)), 0, 1);
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = gaussianRandom(rand) * (0.14 + 0.34 * Math.exp(-rNorm * 2.5) + rNorm * 0.28);

      if (rNorm < 0.32) {
        tmpColor.copy(this._colors.coreGold).lerp(this._colors.innerDisk, rNorm / 0.32);
      } else if (rNorm < 0.56) {
        tmpColor.copy(this._colors.innerDisk).lerp(this._colors.midDisk, (rNorm - 0.32) / 0.24);
      } else {
        tmpColor.copy(this._colors.midDisk).lerp(this._colors.blueCluster, smoothstep(0.45, 0.88, rNorm));
      }

      if (isArm && rNorm > 0.36 && rand() < 0.4) {
        tmpColor.lerp(this._colors.deepBlue, 0.32 + rand() * 0.4);
      }

      const bright = rand() < 0.035;
      sizes[idx] = bright ? 0.21 + rand() * 0.24 : 0.088 + Math.pow(rand(), 2.2) * 0.18;
      alphas[idx] = clamp(
        (bright ? 0.92 : (isArm ? 0.38 : 0.22) + rand() * 0.28) *
          (1.0 - smoothstep(0.75, 1.02, rNorm) * 0.68),
        0.04,
        0.95
      );

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = bright ? 2.0 : 1.0;
    }

    // 3. Shock-compressed super star clusters (electric blue OB + pink H-II starbursts)
    const clusterCount = 220;
    const clusters = [];
    for (let c = 0; c < clusterCount; c++) {
      const baseAngle = this._armAngles[c % this._armAngles.length];
      let r = 2.0 + Math.pow(rand(), 0.72) * (this._radius * 0.86 - 2.0);
      // Concentrate starburst knots on the shock-compressed outer arc
      const theta =
        rand() < 0.62
          ? this._starburstArcAngle + gaussianRandom(rand) * 0.95
          : this._armTheta(baseAngle, r) + gaussianRandom(rand) * 0.25;
      r = this._applyTidalWarp(r, theta);

      const isHII = rand() < 0.46;
      const cl = {
        x: Math.cos(theta) * r,
        y: gaussianRandom(rand) * (0.28 + (r / this._radius) * 0.22),
        z: Math.sin(theta) * r,
        spread: isHII ? 0.16 + rand() * 0.24 : 0.18 + rand() * 0.28,
        isHII,
      };
      clusters.push(cl);
      if (isHII) this._hiiCenters.push(cl);
    }

    for (let i = 0; i < clusterStarCount; i++, idx++) {
      const cl = clusters[i % clusterCount];
      const x = cl.x + gaussianRandom(rand) * cl.spread;
      const y = cl.y + gaussianRandom(rand) * 0.12;
      const z = cl.z + gaussianRandom(rand) * cl.spread;

      if (cl.isHII && rand() < 0.56) {
        tmpColor.copy(this._colors.pinkHII).lerp(this._colors.magentaHII, rand() * 0.55);
      } else if (rand() < 0.78) {
        tmpColor.copy(this._colors.blueCluster).lerp(this._colors.cyanSpark, rand() * 0.45);
      } else {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.blueCluster, 0.35);
      }

      const sparkle = rand() < 0.14;
      sizes[idx] = sparkle ? 0.24 + rand() * 0.26 : 0.1 + Math.pow(rand(), 1.8) * 0.18;
      alphas[idx] = sparkle ? 0.95 : 0.52 + rand() * 0.34;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = cl.isHII ? 3.0 : 2.0;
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

  _buildDustLanes() {
    const count = this.preset.counts?.dust ?? 2200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const baseAngle = this._armAngles[Math.floor(rand() * this._armAngles.length)];
      const t = Math.pow(rand(), 0.72);
      let r = 1.4 + t * (this._radius * 0.88 - 1.4);
      const rNorm = clamp(r / this._radius, 0, 1);

      // Wide organic scatter so dust reads as wispy brown veins instead of solid ribbons
      const lag = -this._windSign * (0.14 + gaussianRandom(rand) * 0.24);
      const theta = this._armTheta(baseAngle, r) + lag + gaussianRandom(rand) * 0.26;
      r = this._applyTidalWarp(r + gaussianRandom(rand) * 0.52, theta);

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = gaussianRandom(rand) * (0.14 + rNorm * 0.16);
      const tangent = this._armTangent(theta, r);

      tmpColor.copy(this._colors.dustDark).lerp(this._colors.dustMahogany, 0.35 + rand() * 0.65);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = 0.7 + rand() * 1.15 + rNorm * 0.5;
      alphas[i] = (0.28 - 0.08 * rNorm) * smoothstep(0.14, 0.3, rNorm);
      rotations[i] = -tangent + gaussianRandom(rand) * 0.45;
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
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: DUST_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uSizeScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.name = `${this.name}-dust`;
    points.renderOrder = 4;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }

  _buildHIIStarbursts() {
    const count = this.preset.counts?.hiiClouds ?? 200;
    const sources = this._hiiCenters;
    const rand = this.rand;

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      if (sources.length > 0) {
        const src = sources[i % sources.length];
        x = src.x + gaussianRandom(rand) * 0.24;
        y = src.y + gaussianRandom(rand) * 0.1;
        z = src.z + gaussianRandom(rand) * 0.24;
      } else {
        const theta = this._starburstArcAngle + gaussianRandom(rand) * 0.9;
        const r = 2.6 + rand() * (this._radius * 0.65);
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
      }

      tmpColor.copy(this._colors.pinkHII).lerp(this._colors.magentaHII, rand() * 0.55);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = 1.15 + rand() * 1.45;
      alphas[i] = 0.22 + rand() * 0.16;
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
    points.name = `${this.name}-hii-nebulae`;
    points.renderOrder = 5;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }
}
