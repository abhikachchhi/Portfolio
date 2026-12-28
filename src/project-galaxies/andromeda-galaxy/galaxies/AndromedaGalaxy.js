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

function normalizeAngleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * High-resolution Andromeda Galaxy (M31 · SA(s)b) generator:
 *   - Unbarred, massive golden-amber 3D oblate bulge (Pop II stars)
 *   - Tightly wound grand spiral arms + iconic 10-kpc star-forming ring
 *   - Dramatic concentric & sweeping dark chocolate-brown dust arcs
 *   - Shimmering sapphire-blue OB clusters + delicate rose-pink H-alpha knots
 */
export class AndromedaGalaxy extends GalaxyBase {
  constructor(preset = {}, pixelRatio = 1) {
    const windSign = preset.windSign ?? 1;
    super({
      ...preset,
      rotationDirection: preset.rotationDirection ?? -windSign,
    });

    this.preset = preset;
    this.pixelRatio = pixelRatio;
    this.rand = mulberry32(preset.seed ?? 3100031);

    this._radius = preset.radius ?? 17.5;
    this._bulgeRadius = preset.bulgeRadius ?? 3.6;
    this._ringRadius = preset.ringRadius ?? this._radius * 0.56;
    this._ringWidth = preset.ringWidth ?? 2.15;
    this._armCount = preset.armCount ?? 2;
    this._secondaryArms = preset.secondaryArms ?? 2;
    this._spiralTightness = preset.spiralTightness ?? 5.6;
    this._spiralScale = preset.spiralScale ?? 1.55;
    this._windSign = windSign;

    this._buildArmAngles();
    this._buildPalette();

    this._hAlphaCenters = [];

    this._buildDiffuseClouds();
    this._buildCoreGlow();
    this._buildStarfield();
    this._buildDustLanes();
    this._buildHAlphaKnots();
  }

  _buildArmAngles() {
    this._primaryAngles = [];
    for (let i = 0; i < this._armCount; i++) {
      this._primaryAngles.push((i * Math.PI * 2) / this._armCount);
    }
    this._secondaryAngles = [];
    const offset = Math.PI / this._armCount;
    for (let i = 0; i < this._secondaryArms; i++) {
      this._secondaryAngles.push(offset + (i * Math.PI * 2) / this._secondaryArms);
    }
  }

  _buildPalette() {
    const p = this.preset.palette ?? {};
    this._colors = {
      coreHot: new THREE.Color(p.coreHot ?? '#fff8e0'),
      coreGold: new THREE.Color(p.coreGold ?? '#ffd480'),
      coreAmber: new THREE.Color(p.coreAmber ?? '#c7883f'),
      innerDisk: new THREE.Color(p.innerDisk ?? '#e8cfa0'),
      midDisk: new THREE.Color(p.midDisk ?? '#cfd4e2'),
      outerBlue: new THREE.Color(p.outerBlue ?? '#8cb9ff'),
      deepBlue: new THREE.Color(p.deepBlue ?? '#588bf0'),
      obStar: new THREE.Color(p.obStar ?? '#c8e0ff'),
      haloGold: new THREE.Color(p.haloGold ?? '#b8986b'),
      haloCool: new THREE.Color(p.haloCool ?? '#667ca6'),
      nebulaCore: new THREE.Color(p.nebulaCore ?? '#f2c47c'),
      nebulaMid: new THREE.Color(p.nebulaMid ?? '#9f9486'),
      nebulaOuter: new THREE.Color(p.nebulaOuter ?? '#5473b0'),
      dustDark: new THREE.Color(p.dustDark ?? '#070405'),
      dustBrown: new THREE.Color(p.dustBrown ?? '#1a0e08'),
      hAlphaDeep: new THREE.Color(p.hAlphaDeep ?? '#e85f94'),
      hAlphaBright: new THREE.Color(p.hAlphaBright ?? '#ff9bc0'),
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

  /**
   * Estimates dust absorption proximity [0..1] across both spiral lanes
   * and M31's concentric inner/mid-disk dust rings.
   */
  _dustProximity(r, theta) {
    if (r < 1.9 || r > this._radius * 0.92) return 0;

    // Concentric dust rings around ~0.34R and ~0.51R (just inside the 10-kpc ring)
    const rNorm = r / this._radius;
    const ring1 = Math.exp(-Math.pow((rNorm - 0.34) / 0.042, 2));
    const ring2 = Math.exp(-Math.pow((rNorm - 0.49) / 0.036, 2));
    const ring3 = Math.exp(-Math.pow((rNorm - 0.67) / 0.04, 2)) * 0.72;
    const concentric = Math.max(ring1, ring2, ring3);

    // Spiral lane alignment
    let minDiff = Infinity;
    const lag = -this._windSign * 0.16;
    for (let i = 0; i < this._primaryAngles.length; i++) {
      const t = this._armTheta(this._primaryAngles[i], r) + lag;
      const d = Math.abs(normalizeAngleDiff(theta, t));
      if (d < minDiff) minDiff = d;
    }
    const spiral = 1.0 - smoothstep(0.0, 0.14 + rNorm * 0.12, minDiff);

    return clamp(Math.max(concentric * 0.85, spiral * 0.92), 0, 1);
  }

  _buildDiffuseClouds() {
    const counts = this.preset.counts ?? {};
    const cloudCount = counts.clouds ?? 4400;

    const positions = new Float32Array(cloudCount * 3);
    const colors = new Float32Array(cloudCount * 3);
    const sizes = new Float32Array(cloudCount);
    const alphas = new Float32Array(cloudCount);
    const rotations = new Float32Array(cloudCount);
    const seeds = new Float32Array(cloudCount);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < cloudCount; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      let rNorm = 0;
      let size = 2.0;
      let alpha = 0.03;

      const pick = rand();

      if (pick < 0.28) {
        // Massive smooth golden-amber bulge haze (no bar)
        const r = Math.abs(gaussianRandom(rand)) * this._bulgeRadius * 1.15;
        const theta = rand() * Math.PI * 2;
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        rNorm = clamp(r / this._radius, 0, 1);
        y = gaussianRandom(rand) * (0.65 * Math.exp(-r * 0.28) + 0.14);
        size = 3.0 + rand() * 3.8;
        alpha = 0.056 * (1.0 - rNorm * 0.35);
        tmpColor.copy(this._colors.nebulaCore).lerp(this._colors.coreAmber, rand() * 0.42);
      } else if (pick < 0.68) {
        // Tightly wound spiral arms haze
        const isPrimary = rand() < 0.62;
        const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];
        const t = Math.pow(rand(), 0.78);
        const r = 1.9 + t * (this._radius * 0.96 - 1.9);
        rNorm = clamp(r / this._radius, 0, 1);

        const spread = (isPrimary ? 0.22 : 0.28) + rNorm * 0.24;
        const theta = this._armTheta(baseAngle, r) + gaussianRandom(rand) * spread;
        const rJitter = gaussianRandom(rand) * (0.35 + rNorm * 0.85);

        x = Math.cos(theta) * (r + rJitter);
        z = Math.sin(theta) * (r + rJitter);
        y = gaussianRandom(rand) * (0.11 + 0.26 * (1 - rNorm));

        size = 2.8 + rand() * 3.8 + rNorm * 1.5;
        alpha = (isPrimary ? 0.042 : 0.031) * (1.0 - smoothstep(0.68, 1.0, rNorm) * 0.7);

        if (rNorm < 0.32) {
          tmpColor.copy(this._colors.nebulaCore).lerp(this._colors.nebulaMid, rNorm / 0.32);
        } else {
          tmpColor
            .copy(this._colors.nebulaMid)
            .lerp(this._colors.nebulaOuter, smoothstep(0.28, 0.82, rNorm));
        }
        if (rNorm > 0.44 && rand() < 0.45) {
          tmpColor.lerp(this._colors.outerBlue, 0.36);
        }
      } else if (pick < 0.88) {
        // Iconic 10-kpc luminous sapphire-blue star-forming ring
        const theta = rand() * Math.PI * 2;
        const r = this._ringRadius + gaussianRandom(rand) * this._ringWidth;
        rNorm = clamp(r / this._radius, 0, 1);
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        y = gaussianRandom(rand) * 0.14;
        size = 3.1 + rand() * 3.6;
        alpha = 0.038 * (0.75 + 0.25 * Math.sin(theta * 2.0 + 0.8));
        tmpColor.copy(this._colors.nebulaOuter).lerp(this._colors.outerBlue, 0.42 + rand() * 0.32);
      } else {
        // Soft broad warm-to-cool oval disk envelope
        const theta = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * this._radius * 1.02;
        rNorm = clamp(r / this._radius, 0, 1);
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        y = gaussianRandom(rand) * (0.35 + 0.25 * (1 - rNorm));
        size = 4.6 + rand() * 4.4;
        alpha = 0.02 * (1.0 - smoothstep(0.55, 1.0, rNorm));
        tmpColor.copy(this._colors.haloGold).lerp(this._colors.haloCool, smoothstep(0.24, 0.9, rNorm));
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
    points.name = `${this.name}-diffuse-clouds`;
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
      // Broad honey-amber bulge halo (billboarded)
      {
        scale: 15.8,
        ellipticity: 1.24,
        inner: this._colors.coreGold,
        outer: this._colors.coreAmber,
        intensity: 0.56,
        billboard: true,
      },
      // Tight brilliant cream-gold galactic nucleus (billboarded)
      {
        scale: 7.4,
        ellipticity: 1.28,
        inner: this._colors.coreHot,
        outer: this._colors.coreGold,
        intensity: 0.96,
        billboard: true,
      },
      // Disk-plane warm golden inner bulge glow
      {
        scale: 14.5,
        ellipticity: 1.0,
        inner: this._colors.coreGold,
        outer: this._colors.coreAmber,
        intensity: 0.44,
        billboard: false,
        rotX: -Math.PI / 2,
      },
      // Wide subtle golden-taupe oval disk wash
      {
        scale: 25.5,
        ellipticity: 1.0,
        inner: this._colors.coreAmber,
        outer: this._colors.haloGold,
        intensity: 0.2,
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
    const bulgeCount = counts.bulgeStars ?? 40000;
    const armCount = counts.armStars ?? 115000;
    const clusterStarCount = counts.clusterStars ?? 32000;
    const haloCount = counts.haloStars ?? 18000;
    const total = bulgeCount + armCount + clusterStarCount + haloCount;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const phases = new Float32Array(total);
    const kinds = new Float32Array(total);

    const rand = this.rand;
    const tmpColor = new THREE.Color();
    let idx = 0;

    // --- 1. Massive Smooth Golden-Amber Bulge (unbarred Pop II stars) ---
    for (let i = 0; i < bulgeCount; i++, idx++) {
      const isCore = rand() < 0.54;
      // de Vaucouleurs-like smooth radial falloff
      const u = Math.max(0.001, rand());
      const r = isCore
        ? Math.pow(u, 1.85) * this._bulgeRadius * 1.15
        : Math.abs(gaussianRandom(rand)) * this._bulgeRadius * 1.05;
      const theta = rand() * Math.PI * 2;
      const rNorm = clamp(r / (this._bulgeRadius * 2.0), 0, 1);

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = gaussianRandom(rand) * (0.28 + 1.05 * Math.exp(-r * 0.42));

      if (rNorm < 0.28) {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.coreGold, rand() * 0.5);
      } else {
        tmpColor
          .copy(this._colors.coreGold)
          .lerp(this._colors.coreAmber, smoothstep(0.22, 0.92, rNorm) * 0.72);
      }

      const bright = rand() < 0.032;
      const size = bright ? 0.22 + rand() * 0.22 : 0.088 + Math.pow(rand(), 2.2) * 0.21;
      const alpha = (bright ? 0.88 : 0.28 + rand() * 0.34) * (1.0 - smoothstep(0.76, 1.0, rNorm) * 0.35);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = alpha;
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = 0.0;
    }

    // --- 2. Tightly Wound Spiral Arms & 10-kpc Star-Forming Ring ---
    for (let i = 0; i < armCount; i++, idx++) {
      const p = rand();
      let r = 0;
      let theta = 0;
      let rNorm = 0;
      let isArmOrRing = true;

      if (p < 0.56) {
        // Primary & secondary tightly wound spiral arms
        const isPrimary = rand() < 0.62;
        const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];
        const t = Math.pow(rand(), 0.74);
        r = 1.6 + t * (this._radius - 1.6);
        rNorm = clamp(r / this._radius, 0, 1);

        const spread = (isPrimary ? 0.19 : 0.26) + rNorm * 0.28;
        const spur = rand() < 0.15 ? (rand() - 0.35) * 0.42 : 0;
        theta = this._armTheta(baseAngle, r) + gaussianRandom(rand) * spread + spur;
        r = clamp(r + gaussianRandom(rand) * (0.25 + rNorm * 0.72), 0.8, this._radius * 1.05);
        rNorm = clamp(r / this._radius, 0, 1);
      } else if (p < 0.84) {
        // Iconic 10-kpc concentric ring (and faint outer secondary ring)
        const outerRing = rand() < 0.24;
        const targetR = outerRing ? this._radius * 0.76 : this._ringRadius;
        const width = outerRing ? this._ringWidth * 0.9 : this._ringWidth * 0.82;
        r = clamp(targetR + gaussianRandom(rand) * width, 2.0, this._radius * 1.04);
        rNorm = clamp(r / this._radius, 0, 1);
        theta = rand() * Math.PI * 2;
      } else {
        // Smooth inter-arm stellar disk fill
        isArmOrRing = false;
        r = Math.pow(rand(), 0.64) * this._radius * 0.98;
        rNorm = clamp(r / this._radius, 0, 1);
        theta = rand() * Math.PI * 2;
      }

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const diskThickness = 0.08 + 0.38 * Math.exp(-rNorm * 3.2);
      const y = gaussianRandom(rand) * diskThickness;

      // Color gradient: warm golden-ivory inner disk -> silver-white -> sapphire/ice-blue outer ring
      if (rNorm < 0.3) {
        tmpColor.copy(this._colors.coreGold).lerp(this._colors.innerDisk, rNorm / 0.3);
      } else if (rNorm < 0.52) {
        tmpColor.copy(this._colors.innerDisk).lerp(this._colors.midDisk, (rNorm - 0.3) / 0.22);
      } else {
        tmpColor
          .copy(this._colors.midDisk)
          .lerp(this._colors.outerBlue, smoothstep(0.46, 0.88, rNorm));
      }

      if (isArmOrRing && rNorm > 0.42 && rand() < 0.36) {
        tmpColor.lerp(this._colors.deepBlue, 0.3 + rand() * 0.42);
      } else if (rand() < 0.14) {
        tmpColor.lerp(this._colors.coreGold, 0.5);
      }

      const dustExt = this._dustProximity(r, theta);
      const extinctionDim = 1.0 - dustExt * 0.52;
      if (dustExt > 0.05) {
        tmpColor.lerp(this._colors.coreAmber, dustExt * 0.35);
      }

      const isBrightStar = rand() < 0.032;
      const size = isBrightStar
        ? 0.2 + rand() * 0.22
        : 0.082 + Math.pow(rand(), 2.35) * 0.18;
      const baseAlpha = isBrightStar ? 0.9 : (isArmOrRing ? 0.38 : 0.24) + rand() * 0.26;
      const outerFade = 1.0 - smoothstep(0.78, 1.05, rNorm) * 0.72;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = clamp(baseAlpha * outerFade * extinctionDim, 0.04, 0.95);
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = isBrightStar ? 2.0 : 1.0;
    }

    // --- 3. Blue OB Star-Forming Clusters & H-Alpha Seed Knots ---
    const clusterCount = 460;
    const clusters = [];
    for (let c = 0; c < clusterCount; c++) {
      let r = 0;
      let theta = 0;
      if (rand() < 0.58) {
        // Concentrated along M31's iconic 10-kpc ring
        r = this._ringRadius + gaussianRandom(rand) * (this._ringWidth * 0.72);
        theta = rand() * Math.PI * 2;
      } else {
        const isPrimary = rand() < 0.68;
        const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];
        r = 4.2 + Math.pow(rand(), 0.78) * (this._radius * 0.88 - 4.2);
        theta = this._armTheta(baseAngle, r) + this._windSign * (0.04 + gaussianRandom(rand) * 0.1);
      }

      const isHAlpha = c < 155;
      const cl = {
        x: Math.cos(theta) * r,
        y: gaussianRandom(rand) * 0.08,
        z: Math.sin(theta) * r,
        spread: isHAlpha ? 0.14 + rand() * 0.2 : 0.18 + rand() * 0.34,
        rNorm: clamp(r / this._radius, 0, 1),
        isHAlpha,
      };
      clusters.push(cl);
      if (isHAlpha) {
        this._hAlphaCenters.push(cl);
      }
    }

    for (let i = 0; i < clusterStarCount; i++, idx++) {
      const cl = clusters[i % clusterCount];
      const x = cl.x + gaussianRandom(rand) * cl.spread;
      const y = cl.y + gaussianRandom(rand) * 0.075;
      const z = cl.z + gaussianRandom(rand) * cl.spread;

      if (cl.isHAlpha && rand() < 0.45) {
        tmpColor.copy(this._colors.hAlphaDeep).lerp(this._colors.hAlphaBright, rand() * 0.6);
      } else if (rand() < 0.68) {
        tmpColor.copy(this._colors.obStar).lerp(this._colors.deepBlue, rand() * 0.52);
      } else {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.obStar, rand() * 0.5);
      }

      const isSparkle = rand() < 0.11;
      const size = isSparkle ? 0.21 + rand() * 0.22 : 0.092 + Math.pow(rand(), 1.85) * 0.16;
      const alpha = (isSparkle ? 0.92 : 0.46 + rand() * 0.32) *
        (1.0 - smoothstep(0.8, 1.0, cl.rNorm) * 0.4);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = clamp(alpha, 0.08, 0.96);
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = cl.isHAlpha ? 3.0 : 2.0;
    }

    // --- 4. Extended Golden-Silver Outer Halo ---
    for (let i = 0; i < haloCount; i++, idx++) {
      const theta = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.56) * this._radius * 1.18;
      const rNorm = clamp(r / (this._radius * 1.18), 0, 1);

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = gaussianRandom(rand) * (0.85 + 1.8 * (1.0 - rNorm * 0.42));

      if (rand() < 0.58) {
        tmpColor.copy(this._colors.haloGold).lerp(this._colors.innerDisk, rand() * 0.35);
      } else {
        tmpColor.copy(this._colors.haloCool).lerp(this._colors.outerBlue, rand() * 0.35);
      }

      const size = 0.075 + Math.pow(rand(), 2.4) * 0.16;
      const alpha = (0.14 + rand() * 0.24) * (1.0 - smoothstep(0.56, 1.0, rNorm) * 0.85);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = clamp(alpha, 0.02, 0.52);
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = 0.0;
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
    const counts = this.preset.counts ?? {};
    const dustCount = counts.dust ?? 4600;

    const positions = new Float32Array(dustCount * 3);
    const colors = new Float32Array(dustCount * 3);
    const sizes = new Float32Array(dustCount);
    const alphas = new Float32Array(dustCount);
    const rotations = new Float32Array(dustCount);
    const seeds = new Float32Array(dustCount);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < dustCount; i++) {
      let r = 0;
      let theta = 0;
      let y = 0;
      let size = 1.2;
      let alpha = 0.5;
      let tangent = 0;

      const pick = rand();
      // Smoothly bulge outward from the nucleus so the dust lanes never pinch the core
      if (pick < 0.54) {
        // Sweeping concentric dust arcs carving across M31's bright golden face
        const ringBand = rand();
        let targetR = this._radius * 0.38;
        if (ringBand < 0.34) {
          targetR = this._radius * 0.38;
        } else if (ringBand < 0.74) {
          targetR = this._radius * 0.52;
        } else {
          targetR = this._radius * 0.69;
        }

        r = clamp(targetR + gaussianRandom(rand) * (0.52 + (targetR / this._radius) * 0.55), 3.4, this._radius * 0.94);
        theta = rand() * Math.PI * 2;
        const rNorm = r / this._radius;

        // Tangent to circle (slightly spiraled)
        tangent = theta + Math.PI / 2 + this._windSign * 0.16;
        y = gaussianRandom(rand) * (0.045 + 0.045 * rNorm);
        size = 1.15 + rand() * 1.85 + rNorm * 0.85;
        alpha = (0.52 - 0.1 * rNorm) * smoothstep(0.19, 0.3, rNorm);
      } else {
        // Tightly wound inner-arm spiral dust lanes
        const isPrimary = rand() < 0.66;
        const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];
        const t = Math.pow(rand(), 0.78);
        r = 3.2 + t * (this._radius * 0.91 - 3.2);
        const rNorm = clamp(r / this._radius, 0, 1);

        const lagOffset = -this._windSign * (0.14 + 0.1 * (1 - rNorm) + gaussianRandom(rand) * 0.06);
        theta = this._armTheta(baseAngle, r) + lagOffset + gaussianRandom(rand) * 0.075;
        r = clamp(r + gaussianRandom(rand) * (0.18 + rNorm * 0.38), 3.0, this._radius * 0.95);
        tangent = this._armTangent(theta, r);

        y = gaussianRandom(rand) * (0.04 + 0.055 * rNorm);
        size = 1.1 + rand() * 1.7 + rNorm * 0.8;
        alpha = (isPrimary ? 0.54 : 0.38) *
          smoothstep(0.18, 0.32, rNorm) *
          (1.0 - smoothstep(0.74, 0.96, rNorm) * 0.52);
      }

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      tmpColor.copy(this._colors.dustDark).lerp(this._colors.dustBrown, rand() * 0.68);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      sizes[i] = size;
      alphas[i] = clamp(alpha, 0.06, 0.78);
      rotations[i] = -tangent + gaussianRandom(rand) * 0.18;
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
    points.name = `${this.name}-dust-lanes`;
    points.renderOrder = 4;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }

  _buildHAlphaKnots() {
    const counts = this.preset.counts ?? {};
    const knotCount = counts.hAlphaKnots ?? 240;
    const rand = this.rand;
    const sources = this._hAlphaCenters;

    const positions = new Float32Array(knotCount * 3);
    const colors = new Float32Array(knotCount * 3);
    const sizes = new Float32Array(knotCount);
    const alphas = new Float32Array(knotCount);
    const rotations = new Float32Array(knotCount);
    const seeds = new Float32Array(knotCount);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < knotCount; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      if (sources.length > 0) {
        const src = sources[i % sources.length];
        x = src.x + gaussianRandom(rand) * 0.14;
        y = src.y + gaussianRandom(rand) * 0.04;
        z = src.z + gaussianRandom(rand) * 0.14;
      } else {
        const theta = rand() * Math.PI * 2;
        const r = this._ringRadius + gaussianRandom(rand) * this._ringWidth;
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
      }

      tmpColor.copy(this._colors.hAlphaDeep).lerp(this._colors.hAlphaBright, rand() * 0.55);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      sizes[i] = 0.65 + rand() * 0.85;
      alphas[i] = 0.11 + rand() * 0.12;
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
    points.name = `${this.name}-h-alpha-knots`;
    points.renderOrder = 5;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }
}
