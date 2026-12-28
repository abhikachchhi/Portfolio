import * as THREE from 'three';

/**
 * Reusable three-tier galaxy container:
 *   root      -> world base position + subtle independent floating motion
 *   tiltGroup -> static 3D inclination/roll + gentle orientation breathing
 *   spinGroup -> continuous rotation around the galaxy's own local Y axis
 */
export class GalaxyBase {
  constructor(config = {}) {
    this.name = config.name ?? 'Galaxy';
    this.subtitle = config.subtitle ?? '';
    this.isSatellite = Boolean(config.isSatellite);

    this.root = new THREE.Group();
    this.root.name = `${this.name}-root`;

    this.tiltGroup = new THREE.Group();
    this.tiltGroup.name = `${this.name}-tilt`;

    this.spinGroup = new THREE.Group();
    this.spinGroup.name = `${this.name}-spin`;

    this.root.add(this.tiltGroup);
    this.tiltGroup.add(this.spinGroup);

    const pos = config.position ?? { x: 0, y: 0, z: 0 };
    this.basePosition = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.root.position.copy(this.basePosition);

    const tilt = config.tilt ?? { x: 0, y: 0, z: 0 };
    this.baseTilt = new THREE.Euler(tilt.x, tilt.y, tilt.z, 'XYZ');
    this.tiltGroup.rotation.copy(this.baseTilt);

    this.rotationSpeed = config.rotationSpeed ?? 0.036;
    this.rotationDirection = config.rotationDirection ?? -1;
    this.rotationMultiplier = 1.0;

    const floatCfg = config.float ?? {};
    this.floatConfig = {
      ampX: floatCfg.ampX ?? 0.14,
      ampY: floatCfg.ampY ?? 0.24,
      ampZ: floatCfg.ampZ ?? 0.12,
      freqX: floatCfg.freqX ?? 0.2,
      freqY: floatCfg.freqY ?? 0.31,
      freqZ: floatCfg.freqZ ?? 0.17,
      swayAmplitude: floatCfg.swayAmplitude ?? 0.012,
      swaySpeed: floatCfg.swaySpeed ?? 0.22,
      phaseX: floatCfg.phaseX ?? 0.4,
      phaseY: floatCfg.phaseY ?? 1.1,
      phaseZ: floatCfg.phaseZ ?? 2.3,
    };
    this.floatMultiplier = 1.0;

    this._floatTime = 0;
    this._shaderMaterials = [];
    this._disposables = [];
  }

  registerShaderMaterial(material) {
    this._shaderMaterials.push(material);
    return material;
  }

  registerDisposable(resource) {
    this._disposables.push(resource);
    return resource;
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  setPixelRatio(dpr) {
    for (const mat of this._shaderMaterials) {
      if (mat.uniforms?.uPixelRatio) {
        mat.uniforms.uPixelRatio.value = dpr;
      }
    }
  }

  setRotationMultiplier(val) {
    this.rotationMultiplier = val;
  }

  setFloatMultiplier(val) {
    this.floatMultiplier = val;
  }

  update(elapsed, delta) {
    // 1. Slow continuous spin around the galaxy's own tilted local Y axis
    this.spinGroup.rotation.y +=
      this.rotationSpeed * this.rotationDirection * this.rotationMultiplier * delta;

    // 2. Smooth independent floating translation + subtle orientation breathing
    this._floatTime += delta * this.floatMultiplier;
    const t = this._floatTime;
    const f = this.floatConfig;

    const bobY =
      Math.sin(t * f.freqY + f.phaseY) * f.ampY +
      Math.sin(t * f.freqY * 0.53 + f.phaseZ) * (f.ampY * 0.28);
    const driftX = Math.sin(t * f.freqX + f.phaseX) * f.ampX;
    const driftZ = Math.cos(t * f.freqZ + f.phaseZ) * f.ampZ;

    this.root.position.set(
      this.basePosition.x + driftX,
      this.basePosition.y + bobY,
      this.basePosition.z + driftZ
    );

    const swayX = Math.sin(t * f.swaySpeed + f.phaseX * 1.3) * f.swayAmplitude;
    const swayZ = Math.cos(t * f.swaySpeed * 0.85 + f.phaseY * 1.1) * f.swayAmplitude;

    this.tiltGroup.rotation.set(
      this.baseTilt.x + swayX,
      this.baseTilt.y,
      this.baseTilt.z + swayZ
    );

    // 3. Update shader time uniforms for gentle star twinkle
    for (const mat of this._shaderMaterials) {
      if (mat.uniforms?.uTime) {
        mat.uniforms.uTime.value = elapsed;
      }
    }
  }

  dispose() {
    for (const item of this._disposables) {
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    }
    this._disposables.length = 0;
    this._shaderMaterials.length = 0;
  }
}
