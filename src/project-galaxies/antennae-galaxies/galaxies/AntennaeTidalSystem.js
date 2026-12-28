import * as THREE from 'three';
import { GalaxyBase } from './GalaxyBase.js';
import {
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
 * Builds the Antennae Galaxies' signature wide-field features:
 *   - Two sweeping 3D CatmullRomCurve3 tidal antennae tails (silky tapering
 *     starlight streamers + scattered blue star-forming dwarf knots)
 *   - Central shock-front overlap bridge (dark twisting mahogany dust bridge,
 *     blazing electric-blue super star clusters, and vivid pink H-II nebulae)
 */
export class AntennaeTidalSystem extends GalaxyBase {
  constructor(preset = {}, pixelRatio = 1) {
    super(preset);

    this.preset = preset;
    this.pixelRatio = pixelRatio;
    this.rand = mulberry32(preset.seed ?? 2440244);

    this._buildPalette();
    this._buildCurves();

    this._buildTidalClouds();
    this._buildTidalAndOverlapStars();
    this._buildOverlapDustBridge();
    this._buildOverlapHII();
  }

  _buildPalette() {
    const p = this.preset.palette ?? {};
    this._colors = {
      tailWarm: new THREE.Color(p.tailWarm ?? '#e0c7a4'),
      tailSilver: new THREE.Color(p.tailSilver ?? '#b5c6e4'),
      tailBlue: new THREE.Color(p.tailBlue ?? '#6ea2f5'),
      blueCluster: new THREE.Color(p.blueCluster ?? '#66b3ff'),
      cyanSpark: new THREE.Color(p.cyanSpark ?? '#c2e6ff'),
      pinkHII: new THREE.Color(p.pinkHII ?? '#ff4f8b'),
      magentaHII: new THREE.Color(p.magentaHII ?? '#ff8fbe'),
      dustDark: new THREE.Color(p.dustDark ?? '#080405'),
      dustMahogany: new THREE.Color(p.dustMahogany ?? '#1c0c08'),
    };
  }

  _buildCurves() {
    const northPts = (this.preset.northTail ?? []).map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2]));
    const southPts = (this.preset.southTail ?? []).map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2]));

    this._tails = [
      {
        curve: new THREE.CatmullRomCurve3(northPts, false, 'catmullrom', 0.55),
        baseWidth: 2.35,
        tipWidth: 0.72,
        weight: 0.48,
      },
      {
        curve: new THREE.CatmullRomCurve3(southPts, false, 'catmullrom', 0.55),
        baseWidth: 2.55,
        tipWidth: 0.78,
        weight: 0.52,
        dwarfKnotT: 0.72,
      },
    ];
  }

  _sampleTailPoint(tail, t, rand, spreadScale = 1.0) {
    const pt = tail.curve.getPointAt(clamp(t, 0, 1));
    const tan = tail.curve.getTangentAt(clamp(t, 0, 1));

    // Build orthonormal frame perpendicular to the tail curve
    const up = Math.abs(tan.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(tan, up).normalize();
    const binorm = new THREE.Vector3().crossVectors(side, tan).normalize();

    const width = (tail.baseWidth * (1 - t) + tail.tipWidth * t) * spreadScale;
    const o1 = gaussianRandom(rand) * width * 0.55;
    const o2 = gaussianRandom(rand) * width * 0.36;

    return {
      x: pt.x + side.x * o1 + binorm.x * o2,
      y: pt.y + side.y * o1 + binorm.y * o2,
      z: pt.z + side.z * o1 + binorm.z * o2,
      t,
    };
  }

  _buildTidalClouds() {
    const count = this.preset.counts?.tailClouds ?? 2800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const tail = rand() < this._tails[0].weight ? this._tails[0] : this._tails[1];
      // Concentrate gently closer to root, smoothly fading out toward far antennae tips
      const t = Math.pow(rand(), 0.92);
      const sp = this._sampleTailPoint(tail, t, rand, 1.0);

      const fade = (1.0 - smoothstep(0.45, 1.0, t) * 0.8) * smoothstep(0.0, 0.08, t);
      if (t < 0.25) {
        tmpColor.copy(this._colors.tailWarm).lerp(this._colors.tailSilver, t / 0.25);
      } else {
        tmpColor.copy(this._colors.tailSilver).lerp(this._colors.tailBlue, smoothstep(0.22, 0.88, t) * 0.72);
      }

      positions[i * 3] = sp.x;
      positions[i * 3 + 1] = sp.y;
      positions[i * 3 + 2] = sp.z;
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = (3.8 * (1 - t * 0.42) + rand() * 2.6);
      alphas[i] = clamp(0.044 * fade + 0.009, 0.009, 0.072);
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
    points.name = `${this.name}-tail-clouds`;
    points.renderOrder = 1;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }

  _buildTidalAndOverlapStars() {
    const counts = this.preset.counts ?? {};
    const tailStars = counts.tailStars ?? 54000;
    const overlapStars = counts.overlapStars ?? 16000;
    const total = tailStars + overlapStars;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const phases = new Float32Array(total);
    const kinds = new Float32Array(total);

    const rand = this.rand;
    const tmpColor = new THREE.Color();
    let idx = 0;

    // 1. Streaming pinpoint stars along both sweeping antennae feelers
    const southDwarfPt = this._tails[1].curve.getPointAt(this._tails[1].dwarfKnotT ?? 0.72);

    for (let i = 0; i < tailStars; i++, idx++) {
      // Reserve ~4% for the bright blue tidal dwarf knot near the southern outer tail
      if (i > tailStars * 0.96) {
        const x = southDwarfPt.x + gaussianRandom(rand) * 0.55;
        const y = southDwarfPt.y + gaussianRandom(rand) * 0.42;
        const z = southDwarfPt.z + gaussianRandom(rand) * 0.42;
        tmpColor.copy(this._colors.blueCluster).lerp(this._colors.cyanSpark, rand() * 0.55);

        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;
        colors[idx * 3] = tmpColor.r;
        colors[idx * 3 + 1] = tmpColor.g;
        colors[idx * 3 + 2] = tmpColor.b;
        sizes[idx] = 0.14 + Math.pow(rand(), 1.9) * 0.24;
        alphas[idx] = 0.58 + rand() * 0.34;
        phases[idx] = rand() * Math.PI * 2;
        kinds[idx] = 2.0;
        continue;
      }

      const tail = rand() < this._tails[0].weight ? this._tails[0] : this._tails[1];
      const t = Math.pow(rand(), 0.9);
      const sp = this._sampleTailPoint(tail, t, rand, rand() < 0.16 ? 1.45 : 0.92);

      if (t < 0.25) {
        tmpColor.copy(this._colors.tailWarm).lerp(this._colors.tailSilver, t / 0.25);
      } else {
        tmpColor.copy(this._colors.tailSilver).lerp(this._colors.tailBlue, smoothstep(0.2, 0.9, t) * 0.75);
      }

      const isKnot = t > 0.2 && rand() < 0.08;
      if (isKnot) {
        tmpColor.copy(this._colors.blueCluster).lerp(this._colors.cyanSpark, rand() * 0.4);
      }

      const fade = (1.0 - smoothstep(0.4, 1.0, t) * 0.72) * smoothstep(0.0, 0.04, t);
      sizes[idx] = isKnot ? 0.18 + rand() * 0.18 : 0.09 + Math.pow(rand(), 2.2) * 0.17;
      alphas[idx] = clamp((isKnot ? 0.85 : 0.32 + rand() * 0.3) * fade, 0.05, 0.92);

      positions[idx * 3] = sp.x;
      positions[idx * 3 + 1] = sp.y;
      positions[idx * 3 + 2] = sp.z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = isKnot ? 2.0 : 0.0;
    }

    // 2. Blazing central overlap starburst bridge (NGC 4038 <-> NGC 4039 collision zone)
    const knotCount = 120;
    const knots = [];
    for (let k = 0; k < knotCount; k++) {
      const s = (rand() - 0.5) * 6.8;
      const perp = gaussianRandom(rand) * 1.45;
      // Diagonal shock-front interface between the two cores
      const x = s * 0.72 - perp * 0.68;
      const y = -s * 0.68 - perp * 0.72;
      const z = gaussianRandom(rand) * 0.9;
      knots.push({ x, y, z, isHII: rand() < 0.48, spread: 0.16 + rand() * 0.28 });
    }

    for (let i = 0; i < overlapStars; i++, idx++) {
      const kn = knots[i % knotCount];
      const x = kn.x + gaussianRandom(rand) * kn.spread;
      const y = kn.y + gaussianRandom(rand) * kn.spread;
      const z = kn.z + gaussianRandom(rand) * 0.18;

      if (kn.isHII && rand() < 0.58) {
        tmpColor.copy(this._colors.pinkHII).lerp(this._colors.magentaHII, rand() * 0.55);
      } else {
        tmpColor.copy(this._colors.blueCluster).lerp(this._colors.cyanSpark, rand() * 0.5);
      }

      const bright = rand() < 0.14;
      sizes[idx] = bright ? 0.25 + rand() * 0.26 : 0.1 + Math.pow(rand(), 1.8) * 0.19;
      alphas[idx] = bright ? 0.96 : 0.56 + rand() * 0.34;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
      phases[idx] = rand() * Math.PI * 2;
      kinds[idx] = kn.isHII ? 3.0 : 2.0;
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

  _buildOverlapDustBridge() {
    const count = this.preset.counts?.overlapDust ?? 1400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Wispy twisting mahogany dust filaments across the collision interface
      const s = gaussianRandom(rand) * 2.9;
      const w = gaussianRandom(rand) * 1.35;
      const x = s * 0.7 + w * 0.71;
      const y = -s * 0.7 + w * 0.71;
      const z = gaussianRandom(rand) * 0.72;

      tmpColor.copy(this._colors.dustDark).lerp(this._colors.dustMahogany, 0.4 + rand() * 0.6);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = 0.78 + rand() * 1.25;
      alphas[i] = 0.26 + rand() * 0.12;
      rotations[i] = 0.78 + gaussianRandom(rand) * 0.65;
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
    points.name = `${this.name}-dust-bridge`;
    points.renderOrder = 4;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }

  _buildOverlapHII() {
    const count = this.preset.counts?.overlapHII ?? 220;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rotations = new Float32Array(count);
    const seeds = new Float32Array(count);

    const rand = this.rand;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const s = gaussianRandom(rand) * 2.6;
      const w = gaussianRandom(rand) * 1.15;
      const x = s * 0.72 - w * 0.68;
      const y = -s * 0.68 - w * 0.72;
      const z = gaussianRandom(rand) * 0.62;

      tmpColor.copy(this._colors.pinkHII).lerp(this._colors.magentaHII, rand() * 0.55);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = 1.35 + rand() * 1.75;
      alphas[i] = 0.24 + rand() * 0.16;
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
    points.name = `${this.name}-overlap-hii`;
    points.renderOrder = 5;
    points.frustumCulled = false;

    this.spinGroup.add(points);
    this.registerDisposable(geometry);
    this.registerDisposable(material);
    this.registerShaderMaterial(material);
  }
}
