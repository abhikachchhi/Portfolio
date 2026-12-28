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

export class SpiralGalaxy extends GalaxyBase {
  constructor(preset = {}, pixelRatio = 1) {
    const windSign = preset.windSign ?? 1;
    super({
      ...preset,
      // Arms trail behind the direction of rotation
      rotationDirection: preset.rotationDirection ?? -windSign,
    });

    this.preset = preset;
    this.pixelRatio = pixelRatio;
    this.rand = mulberry32(preset.seed ?? 42077);

    this._radius = preset.radius ?? 14;
    this._barLength = preset.barLength ?? 3.1;
    this._barWidth = preset.barWidth ?? 1.15;
    this._barAngle = preset.barAngle ?? 0;
    this._primaryArms = preset.primaryArms ?? 2;
    this._secondaryArms = preset.secondaryArms ?? 2;
    this._spiralTightness = preset.spiralTightness ?? 3.35;
    this._spiralScale = preset.spiralScale ?? 1.45;
    this._windSign = windSign;

    this._buildArmAngles();
    this._buildPalette();

    this._buildMilkyClouds();
    this._buildCoreGlow();
    this._buildStarfield();
    this._buildDustLanes();
  }

  _buildArmAngles() {
    this._primaryAngles = [];
    for (let i = 0; i < this._primaryArms; i++) {
      this._primaryAngles.push(this._barAngle + (i * Math.PI * 2) / this._primaryArms);
    }

    this._secondaryAngles = [];
    const offset = Math.PI / this._primaryArms;
    for (let i = 0; i < this._secondaryArms; i++) {
      this._secondaryAngles.push(
        this._barAngle + offset + (i * Math.PI * 2) / this._secondaryArms
      );
    }
  }

  _buildPalette() {
    const p = this.preset.palette ?? {};
    this._colors = {
      coreHot: new THREE.Color(p.coreHot ?? '#fffdf4'),
      coreWarm: new THREE.Color(p.coreWarm ?? '#ffebc2'),
      coreAmber: new THREE.Color(p.coreAmber ?? '#d6ab78'),
      innerArm: new THREE.Color(p.innerArm ?? '#f2ede4'),
      midArm: new THREE.Color(p.midArm ?? '#dce3f2'),
      outerArmBlue: new THREE.Color(p.outerArmBlue ?? '#a6c4ff'),
      deepArmBlue: new THREE.Color(p.deepArmBlue ?? '#7394e6'),
      obStar: new THREE.Color(p.obStar ?? '#cfe2ff'),
      haloWarm: new THREE.Color(p.haloWarm ?? '#c9b399'),
      haloCool: new THREE.Color(p.haloCool ?? '#7b8aa8'),
      nebulaCore: new THREE.Color(p.nebulaCore ?? '#f8dfb5'),
      nebulaMid: new THREE.Color(p.nebulaMid ?? '#c4b8aa'),
      nebulaOuter: new THREE.Color(p.nebulaOuter ?? '#6d82b0'),
      dustDark: new THREE.Color(p.dustDark ?? '#060408'),
      dustWarm: new THREE.Color(p.dustWarm ?? '#140c0a'),
    };
  }

  /**
   * Computes logarithmic spiral angle at radius r for a given arm base angle.
   */
  _armTheta(baseAngle, r) {
    return baseAngle + this._windSign * this._spiralTightness * Math.log(1.0 + r / this._spiralScale);
  }

  /**
   * Tangent angle of a logarithmic spiral at radius r (used to orient dust ribbons & clouds).
   */
  _armTangent(theta, r) {
    const dThetaDr = this._windSign * (this._spiralTightness / (r + this._spiralScale));
    const dx = Math.cos(theta) - r * Math.sin(theta) * dThetaDr;
    const dz = Math.sin(theta) + r * Math.cos(theta) * dThetaDr;
    return Math.atan2(dz, dx);
  }

  /**
   * Estimates proximity [0..1] to the concave inner dust-lane ridge of any arm.
   * Used to apply subtle realistic dust extinction (dimming + warming) to stars behind/inside dust.
   */
  _dustProximity(r, theta) {
    if (r < this._barLength * 0.65 || r > this._radius * 0.94) return 0;

    let minDiff = Infinity;
    const dustLag = -this._windSign * 0.21;

    for (let i = 0; i < this._primaryAngles.length; i++) {
      const armT = this._armTheta(this._primaryAngles[i], r) + dustLag;
      const d = Math.abs(normalizeAngleDiff(theta, armT));
      if (d < minDiff) minDiff = d;
    }

    for (let i = 0; i < this._secondaryAngles.length; i++) {
      const armT = this._armTheta(this._secondaryAngles[i], r) + dustLag * 0.9;
      const d = Math.abs(normalizeAngleDiff(theta, armT)) * 1.18;
      if (d < minDiff) minDiff = d;
    }

    const laneWidth = 0.08 + (r / this._radius) * 0.13;
    const radialFade = smoothstep(this._barLength * 0.65, this._barLength * 1.25, r) *
      (1.0 - smoothstep(this._radius * 0.72, this._radius * 0.94, r));

    return (1.0 - smoothstep(0.0, laneWidth, minDiff)) * radialFade;
  }

  _buildMilkyClouds() {
    const counts = this.preset.counts ?? {};
    const cloudCount = counts.clouds ?? 3800;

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
      let size = 1;
      let alpha = 0.05;

      const pick = rand();

      if (pick < 0.22) {
        // Warm diffuse bulge & galactic bar haze
        const u = gaussianRandom(rand) * this._barLength * 0.56;
        const v = gaussianRandom(rand) * this._barWidth * 0.72;
        const cosB = Math.cos(this._barAngle);
        const sinB = Math.sin(this._barAngle);
        x = u * cosB - v * sinB;
        z = u * sinB + v * cosB;
        const r = Math.hypot(x, z);
        rNorm = clamp(r / this._radius, 0, 1);
        y = gaussianRandom(rand) * (0.42 + 0.18 * (1 - rNorm));
        size = 2.6 + rand() * 3.1;
        alpha = 0.056 * (1.0 - rNorm * 0.4);
        tmpColor.copy(this._colors.nebulaCore).lerp(this._colors.coreAmber, rand() * 0.35);
      } else if (pick < 0.84) {
        // Continuous milky light band tracing primary & secondary spiral arms
        const isPrimary = rand() < 0.62;
        const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];

        const t = Math.pow(rand(), 0.76);
        const r = (isPrimary ? this._barLength * 0.55 : this._barLength * 0.85) +
          t * (this._radius * (isPrimary ? 0.94 : 0.86) - this._barLength * 0.55);
        rNorm = clamp(r / this._radius, 0, 1);

        const armSpread = (isPrimary ? 0.24 : 0.30) + rNorm * 0.28;
        const theta = this._armTheta(baseAngle, r) + gaussianRandom(rand) * armSpread;
        const radialJitter = gaussianRandom(rand) * (0.4 + rNorm * 0.9);

        x = Math.cos(theta) * (r + radialJitter);
        z = Math.sin(theta) * (r + radialJitter);
        y = gaussianRandom(rand) * (0.11 + 0.24 * (1 - rNorm) + 0.07 * rNorm);

        size = 2.5 + rand() * 3.5 + rNorm * 1.4;
        alpha = (isPrimary ? 0.040 : 0.029) * (1.0 - smoothstep(0.66, 1.0, rNorm) * 0.72);

        if (rNorm < 0.32) {
          tmpColor.copy(this._colors.nebulaCore).lerp(this._colors.nebulaMid, rNorm / 0.32);
        } else {
          tmpColor
            .copy(this._colors.nebulaMid)
            .lerp(this._colors.nebulaOuter, smoothstep(0.28, 0.88, rNorm));
        }
        // Subtle blue-white lift in outer star-forming bands
        if (rNorm > 0.38 && rand() < 0.35) {
          tmpColor.lerp(this._colors.outerArmBlue, 0.28);
        }
      } else {
        // Broad soft outer disk taupe/slate haze (matches photo's soft glowing flanks)
        const theta = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * this._radius * 0.96;
        rNorm = clamp(r / this._radius, 0, 1);
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        y = gaussianRandom(rand) * (0.28 + 0.22 * (1 - rNorm));
        size = 4.4 + rand() * 4.4;
        alpha = 0.028 * (1.0 - smoothstep(0.58, 1.0, rNorm));
        tmpColor.copy(this._colors.haloWarm).lerp(this._colors.haloCool, smoothstep(0.25, 0.95, rNorm));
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
    points.name = `${this.name}-milky-clouds`;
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
      // Wide soft warm-cream halo around the bulge (billboarded)
      {
        scale: 12.2,
        ellipticity: 1.22,
        inner: this._colors.coreWarm,
        outer: this._colors.coreAmber,
        intensity: 0.56,
        billboard: true,
      },
      // Tight incandescent white-gold galactic nucleus (billboarded)
      {
        scale: 6.2,
        ellipticity: 1.34,
        inner: this._colors.coreHot,
        outer: this._colors.coreWarm,
        intensity: 1.08,
        billboard: true,
      },
      // Disk-plane elongated galactic bar glow
      {
        scaleX: this._barLength * 4.4,
        scaleY: this._barWidth * 5.2,
        ellipticity: 1.0,
        inner: this._colors.coreHot,
        outer: this._colors.coreAmber,
        intensity: 0.62,
        billboard: false,
        rotX: -Math.PI / 2,
        rotZ: this._barAngle,
      },
      // Secondary slightly tilted wide disk warm wash
      {
        scale: 19.0,
        ellipticity: 1.0,
        inner: this._colors.coreAmber,
        outer: this._colors.haloWarm,
        intensity: 0.24,
        billboard: false,
        rotX: -Math.PI / 2,
        rotZ: 0,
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

      if (cfg.billboard) {
        mesh.scale.set(cfg.scale, cfg.scale, 1);
        mesh.onBeforeRender = makeBillboardCallback(mesh);
      } else {
        mesh.scale.set(cfg.scaleX ?? cfg.scale, cfg.scaleY ?? cfg.scale, 1);
        mesh.rotation.set(cfg.rotX ?? 0, 0, cfg.rotZ ?? 0);
      }

      this.spinGroup.add(mesh);
      this.registerDisposable(mat);
      this.registerShaderMaterial(mat);
    });
  }

  _buildDustLanes() {
    const counts = this.preset.counts ?? {};
    const dustCount = counts.dust ?? 3400;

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
      let size = 1;
      let alpha = 0.5;
      let rNorm = 0;

      const pick = rand();
      if (pick < 0.78) {
        // Sharp primary/secondary inner-concave spiral dust ribbons
        const isPrimary = rand() < 0.68;
        const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];

        const t = Math.pow(rand(), 0.78);
        r = this._barLength * 0.72 + t * (this._radius * 0.92 - this._barLength * 0.72);
        rNorm = clamp(r / this._radius, 0, 1);

        // Offset inward/trailing relative to the bright ridge so dust carves dark silhouettes
        const lagOffset = -this._windSign * (0.16 + 0.14 * (1 - rNorm) + gaussianRandom(rand) * 0.06);
        theta = this._armTheta(baseAngle, r) + lagOffset + gaussianRandom(rand) * 0.075;
        const radialOffset = gaussianRandom(rand) * (0.16 + rNorm * 0.42);
        r = clamp(r + radialOffset, this._barLength * 0.58, this._radius * 0.96);

        y = gaussianRandom(rand) * (0.045 + 0.055 * rNorm);
        size = 1.05 + rand() * 1.7 + rNorm * 0.85;
        alpha = (isPrimary ? 0.56 : 0.40) *
          smoothstep(0.18, 0.34, rNorm) *
          (1.0 - smoothstep(0.72, 0.96, rNorm) * 0.58);
      } else {
        // Subtle branching inter-arm dust spurs & outer dark streaks
        const armSet = this._primaryAngles;
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];
        const t = Math.pow(rand(), 0.65);
        r = this._barLength * 0.9 + t * (this._radius * 0.95 - this._barLength * 0.9);
        rNorm = clamp(r / this._radius, 0, 1);

        const spurShift = (rand() < 0.5 ? -1 : 1) * (0.32 + rand() * 0.48);
        theta = this._armTheta(baseAngle, r) + spurShift + gaussianRandom(rand) * 0.12;
        y = gaussianRandom(rand) * 0.065;
        size = 1.2 + rand() * 1.9 + rNorm * 0.7;
        alpha = 0.36 * (1.0 - smoothstep(0.72, 0.96, rNorm) * 0.55);
      }

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      // Orient each dark ribbon along the local spiral tangent
      const tangent = this._armTangent(theta, r);
      const jitter = gaussianRandom(rand) * 0.22;

      tmpColor.copy(this._colors.dustDark).lerp(this._colors.dustWarm, rand() * 0.55);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      sizes[i] = size;
      alphas[i] = clamp(alpha, 0.05, 0.85);
      rotations[i] = -tangent + jitter;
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

  _buildStarfield() {
    const counts = this.preset.counts ?? {};
    const bulgeCount = counts.bulgeStars ?? 25000;
    const armCount = counts.armStars ?? 110000;
    const clusterStarCount = counts.clusterStars ?? 35000;
    const haloCount = counts.haloStars ?? 15000;
    const total = bulgeCount + armCount + clusterStarCount + haloCount;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const phases = new Float32Array(total);
    const kinds = new Float32Array(total);

    const rand = this.rand;
    const tmpColor = new THREE.Color();
    const cosB = Math.cos(this._barAngle);
    const sinB = Math.sin(this._barAngle);

    let idx = 0;

    // --- 1. Central Bulge & Bar Stars ---
    for (let i = 0; i < bulgeCount; i++, idx++) {
      const isCoreDense = rand() < 0.52;
      const barFactor = isCoreDense ? 0.58 : 1.05;
      const u = gaussianRandom(rand) * this._barLength * barFactor;
      const v = gaussianRandom(rand) * this._barWidth * (isCoreDense ? 0.68 : 0.92);

      const x = u * cosB - v * sinB;
      const z = u * sinB + v * cosB;
      const r = Math.hypot(x, z);
      const rNorm = clamp(r / (this._barLength * 2.2), 0, 1);

      // Oblate Gaussian vertical profile for thick glowing central bulge
      const y = gaussianRandom(rand) * (0.28 + 0.62 * Math.exp(-r * 0.42));

      if (rNorm < 0.35) {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.coreWarm, rand() * 0.45);
      } else {
        tmpColor.copy(this._colors.coreWarm).lerp(this._colors.coreAmber, smoothstep(0.25, 0.95, rNorm) * 0.72);
      }

      const bright = rand() < 0.036;
      const size = bright ? 0.22 + rand() * 0.24 : 0.088 + Math.pow(rand(), 2.1) * 0.22;
      const alpha = (bright ? 0.92 : 0.30 + rand() * 0.38) * (1.0 - smoothstep(0.75, 1.0, rNorm) * 0.35);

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

    // --- 2. Spiral Arm & Inter-Arm Disk Stars ---
    for (let i = 0; i < armCount; i++, idx++) {
      const p = rand();
      const isPrimary = p < 0.48;
      const isSecondary = !isPrimary && p < 0.78;
      const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;

      let r = 0;
      let theta = 0;
      let y = 0;
      let rNorm = 0;

      if (isPrimary || isSecondary) {
        const baseAngle = armSet[Math.floor(rand() * armSet.length)];
        // Skew slightly inward for smooth dense inner-arm-to-bar transition
        const t = Math.pow(rand(), 0.72);
        const startR = isPrimary ? this._barLength * 0.42 : this._barLength * 0.78;
        r = startR + t * (this._radius - startR);
        rNorm = clamp(r / this._radius, 0, 1);

        const baseSpread = isPrimary ? 0.22 : 0.28;
        const spread = baseSpread + rNorm * 0.32;
        // Slight feathering/spurs along outer edge of arms
        const spur = rand() < 0.18 ? (rand() - 0.3) * 0.48 : 0;
        theta = this._armTheta(baseAngle, r) + gaussianRandom(rand) * spread + spur;

        const rJitter = gaussianRandom(rand) * (0.22 + rNorm * 0.65);
        r = clamp(r + rJitter, 0.35, this._radius * 1.06);
        rNorm = clamp(r / this._radius, 0, 1);
      } else {
        // Inter-arm disk fill for natural continuity
        r = Math.pow(rand(), 0.62) * this._radius * 0.98;
        rNorm = clamp(r / this._radius, 0, 1);
        theta = rand() * Math.PI * 2;
      }

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const diskThickness = 0.08 + 0.34 * Math.exp(-rNorm * 3.4);
      y = gaussianRandom(rand) * diskThickness;

      // Color gradient matching reference photo: warm cream-white -> silver-white -> ice-blue outer arms
      if (rNorm < 0.28) {
        tmpColor.copy(this._colors.coreWarm).lerp(this._colors.innerArm, rNorm / 0.28);
      } else if (rNorm < 0.56) {
        tmpColor.copy(this._colors.innerArm).lerp(this._colors.midArm, (rNorm - 0.28) / 0.28);
      } else {
        tmpColor
          .copy(this._colors.midArm)
          .lerp(this._colors.outerArmBlue, smoothstep(0.52, 0.94, rNorm));
      }

      // Sprinkle cool young blue-white stars along the outer arm crests
      const isBlueSpark = (isPrimary || isSecondary) && rNorm > 0.34 && rand() < 0.28;
      if (isBlueSpark) {
        tmpColor.lerp(this._colors.deepArmBlue, 0.35 + rand() * 0.4);
      } else if (rand() < 0.14) {
        // Occasional older warm gold giant
        tmpColor.lerp(this._colors.coreWarm, 0.55);
      }

      // Dust extinction attenuation near inner dark lanes
      const dustExt = this._dustProximity(r, theta);
      const extinctionDim = 1.0 - dustExt * 0.62;
      if (dustExt > 0.05) {
        tmpColor.lerp(this._colors.coreAmber, dustExt * 0.32);
      }

      const isBrightStar = rand() < 0.034;
      const size = isBrightStar
        ? 0.21 + rand() * 0.22
        : 0.085 + Math.pow(rand(), 2.3) * 0.19;
      const baseAlpha = isBrightStar ? 0.92 : (isPrimary ? 0.42 : 0.33) + rand() * 0.28;
      const outerFade = 1.0 - smoothstep(0.78, 1.05, rNorm) * 0.7;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = clamp(baseAlpha * outerFade * extinctionDim, 0.04, 1.0);
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = isBrightStar ? 2.0 : 1.0;
    }

    // --- 3. Tight Star-Forming OB Clusters / Glittering Knots ---
    const clusterCount = 420;
    const clusters = [];
    for (let c = 0; c < clusterCount; c++) {
      const isPrimary = rand() < 0.72;
      const armSet = isPrimary ? this._primaryAngles : this._secondaryAngles;
      const baseAngle = armSet[Math.floor(rand() * armSet.length)];

      const t = 0.08 + Math.pow(rand(), 0.78) * 0.86;
      const r = this._barLength * 0.78 + t * (this._radius * 0.92 - this._barLength * 0.78);
      // Place clusters slightly outside the dust-lane ridge for authentic spiral contrast
      const outerShift = this._windSign * (0.04 + gaussianRandom(rand) * 0.09);
      const theta = this._armTheta(baseAngle, r) + outerShift;

      clusters.push({
        x: Math.cos(theta) * r,
        y: gaussianRandom(rand) * 0.08,
        z: Math.sin(theta) * r,
        spread: 0.16 + rand() * 0.36,
        rNorm: clamp(r / this._radius, 0, 1),
        coolBias: clamp(0.25 + (r / this._radius) * 0.85, 0, 1),
      });
    }

    for (let i = 0; i < clusterStarCount; i++, idx++) {
      const cl = clusters[i % clusterCount];
      const x = cl.x + gaussianRandom(rand) * cl.spread;
      const y = cl.y + gaussianRandom(rand) * 0.075;
      const z = cl.z + gaussianRandom(rand) * cl.spread;

      // Sparkling ice-blue and pure-white knots matching the reference photo
      if (rand() < cl.coolBias * 0.65) {
        tmpColor.copy(this._colors.obStar).lerp(this._colors.deepArmBlue, rand() * 0.55);
      } else if (rand() < 0.85) {
        tmpColor.copy(this._colors.coreHot).lerp(this._colors.obStar, rand() * 0.55);
      } else {
        tmpColor.copy(this._colors.coreWarm);
      }

      const isSparkle = rand() < 0.12;
      const size = isSparkle ? 0.22 + rand() * 0.22 : 0.095 + Math.pow(rand(), 1.8) * 0.17;
      const alpha = (isSparkle ? 0.95 : 0.48 + rand() * 0.34) *
        (1.0 - smoothstep(0.78, 1.0, cl.rNorm) * 0.4);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = clamp(alpha, 0.08, 1.0);
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = 2.0;
    }

    // --- 4. Faint Outer Disk & Extended Halo Stars ---
    for (let i = 0; i < haloCount; i++, idx++) {
      const theta = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.55) * this._radius * 1.18;
      const rNorm = clamp(r / (this._radius * 1.18), 0, 1);

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = gaussianRandom(rand) * (0.65 + 1.45 * (1.0 - rNorm * 0.45));

      if (rand() < 0.52) {
        tmpColor.copy(this._colors.haloWarm).lerp(this._colors.innerArm, rand() * 0.35);
      } else {
        tmpColor.copy(this._colors.haloCool).lerp(this._colors.outerArmBlue, rand() * 0.4);
      }

      const size = 0.075 + Math.pow(rand(), 2.5) * 0.16;
      const alpha = (0.14 + rand() * 0.24) * (1.0 - smoothstep(0.55, 1.0, rNorm) * 0.85);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      sizes[idx] = size;
      alphas[idx] = clamp(alpha, 0.02, 0.55);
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
}
