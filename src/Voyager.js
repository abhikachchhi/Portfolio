import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { VOYAGER_CONFIG } from './VoyagerConfig.js';
import { getDeviceProfile } from './ResponsiveConfig.js';

function createSpaceEnvironment(renderer, rimColorHex, goldColorHex) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x030306);

  // Subtle starlight key reflector
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#EFEDF8').multiplyScalar(1.9) })
  );
  keyPanel.position.set(-8, 9, 10);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  // Soft lavender rim reflector
  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(rimColorHex).multiplyScalar(1.2) })
  );
  rimPanel.position.set(10, 3, -9);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  // Very faint warm bounce reflector
  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(goldColorHex).multiplyScalar(0.55) })
  );
  warmPanel.position.set(3, -8, 6);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.06);
  pmrem.dispose();
  for (const child of envScene.children) {
    child.geometry?.dispose();
    child.material?.dispose();
  }
  return envRT;
}

const PULSE_VS = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PULSE_FS = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uWidth;

  varying vec2 vUv;

  void main() {
    // Thin translucent circular ring expanding outward from the antenna bore-sight
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float ring = exp(-pow((r - 0.88) / max(0.012, uWidth), 2.0));
    float innerFade = smoothstep(0.0, 0.35, r);
    float alpha = ring * innerFade * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

function layoutTier(width, height = 900) {
  if (width <= 760) return 'mobile';
  if (width <= 1024 && height > width) return 'tabletPortrait';
  if (width <= 1024) return 'tablet';
  return 'desktop';
}

export function createVoyagerLayer(gl, onReady) {
  const cfg = VOYAGER_CONFIG;
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, premultipliedAlpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.lighting.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0, 0);
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const envRT = createSpaceEnvironment(renderer, cfg.lighting.rimColor, cfg.lighting.goldFillColor);
  scene.environment = envRT.texture;

  // Cinematic deep-space lighting
  const ambient = new THREE.AmbientLight(cfg.lighting.ambientColor, cfg.lighting.ambientIntensity);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(cfg.lighting.keyColor, cfg.lighting.keyIntensity);
  keyLight.position.set(...cfg.lighting.keyPosition);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.03;
  keyLight.shadow.radius = 2.5;
  const d = 5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 22;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(cfg.lighting.rimColor, cfg.lighting.rimIntensity);
  rimLight.position.set(...cfg.lighting.rimPosition);
  scene.add(rimLight);

  const goldFill = new THREE.DirectionalLight(cfg.lighting.goldFillColor, cfg.lighting.goldFillIntensity);
  goldFill.position.set(...cfg.lighting.goldFillPosition);
  scene.add(goldFill);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 280);
  camera.position.set(0, 0, cfg.motion.viewingDistance.desktop);

  // Root transform hierarchy: placement -> idleDrift -> orientation -> model
  const placementGroup = new THREE.Group();
  const driftGroup = new THREE.Group();
  const modelGroup = new THREE.Group();
  modelGroup.rotation.set(...cfg.model.orientation);
  placementGroup.add(driftGroup);
  driftGroup.add(modelGroup);
  scene.add(placementGroup);

  // Local subtle glow light anchored at the high-gain dish for hover transmission pulses
  const antennaLight = new THREE.PointLight(cfg.transmission.signalColor, 0, 5.0, 1.8);
  antennaLight.position.set(0, 0.9, 0);
  modelGroup.add(antennaLight);

  // Restraint expanding signal rings emanating from the high-gain antenna bore-sight (+Y)
  const pulseGeo = new THREE.PlaneGeometry(1, 1);
  const pulseCount = 2;
  const pulses = [];
  for (let i = 0; i < pulseCount; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: PULSE_VS,
      fragmentShader: PULSE_FS,
      uniforms: {
        uColor: { value: new THREE.Color(cfg.transmission.signalColor) },
        uOpacity: { value: 0 },
        uWidth: { value: cfg.transmission.pulseWidth }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(pulseGeo, mat);
    mesh.rotation.x = -Math.PI / 2; // Orient ring plane perpendicular to +Y antenna axis
    mesh.visible = false;
    modelGroup.add(mesh);
    pulses.push({ mesh, mat, age: i * 0.5, active: false });
  }

  // Offscreen target for transparent premultiplied compositing over the persistent starfield
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType,
    samples: (window.devicePixelRatio || 1) >= 1.5 ? 0 : Math.min(2, renderer.capabilities.maxSamples)
  });
  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tVoyager: { value: renderTarget.texture },
      uOpacity: { value: 1 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tVoyager;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(tVoyager, vUv);
        gl_FragColor = texel * uOpacity;
      }`,
    toneMapped: false,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor
  });
  const quad = new FullScreenQuad(compositeMat);

  // Signal interaction state (driven by ContactPage hover/focus events)
  let signalChannel = null;
  let signalLevel = 0;
  let pulseTimer = 0;
  let loaded = false;
  let loadFailed = false;
  let disposed = false;
  let time = 0;
  let targetW = 0;
  let targetH = 0;
  let shadowTick = 0;
  let shadowDirty = true;

  const onSignal = event => {
    const channel = event?.detail?.channel ?? null;
    if (channel && channel !== signalChannel) {
      // Restart a fresh subtle outward pulse from the antenna when switching links
      pulseTimer = 0;
      if (pulses[0]) pulses[0].age = 0;
    }
    signalChannel = channel;
    onReady?.();
  };
  window.addEventListener('voyager:signal', onSignal);

  // Load official NASA Voyager Probe (B).glb locally with bundled Draco decoder
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}${cfg.model.dracoPath}`);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const modelUrl = `${import.meta.env.BASE_URL}${cfg.model.assetPath}`;
  gltfLoader.load(
    modelUrl,
    gltf => {
      if (disposed) {
        disposeObject(gltf.scene);
        return;
      }

      const root = gltf.scene;
      let antennaNode = null;

      root.traverse(node => {
        if (!node.isMesh) return;
        // Hide only the Blender helper cube mesh on _root without hiding its children
        if (node.name === '_root' || node.geometry?.name === 'Cube.004') {
          node.castShadow = false;
          node.receiveShadow = false;
          if (node.material) {
            node.material = node.material.clone();
            node.material.visible = false;
          }
          return;
        }
        node.castShadow = true;
        node.receiveShadow = true;

        const mat = node.material;
        if (mat && mat.isMeshStandardMaterial) {
          const m = cfg.model.materials;
          mat.envMapIntensity = m.envMapIntensity;
          if (node.name === 'tex_02_AO' || mat.name === 'tex_02_AO') {
            // High-gain parabolic white antenna dish
            antennaNode = node;
            mat.color.set(m.antennaColor);
            mat.roughness = m.antennaRoughness;
            mat.metalness = m.antennaMetalness;
          } else if (node.name === 'tex_02_AO_dark' || mat.name === 'tex_02_AO_dark') {
            mat.color.set(m.bodyColor);
            mat.roughness = m.bodyRoughness;
            mat.metalness = m.bodyMetalness;
          } else {
            // Main bus, thermal insulation, booms, RTGs, scan platform
            mat.roughness = m.goldRoughness;
            mat.metalness = m.goldMetalness;
          }
          mat.needsUpdate = true;
        }
      });

      // Center pivot on the high-gain dish / spacecraft body (NOT the 26m magnetometer boom tip)
      root.updateMatrixWorld(true);
      const dishBox = new THREE.Box3();
      if (antennaNode) {
        dishBox.setFromObject(antennaNode);
      } else {
        dishBox.setFromObject(root);
      }
      const dishCenter = new THREE.Vector3();
      const dishSize = new THREE.Vector3();
      dishBox.getCenter(dishCenter);
      dishBox.getSize(dishSize);

      // Normalize so the high-gain dish spans ~3.0 world units
      const dishDiameter = Math.max(dishSize.x, dishSize.z, 1);
      const normScale = 3.0 / dishDiameter;
      root.scale.setScalar(normScale);
      root.position.set(
        -dishCenter.x * normScale,
        -dishCenter.y * normScale + 0.25,
        -dishCenter.z * normScale
      );

      // Position transmission light and pulse origin just above the dish feed horn
      const dishTopY = (dishBox.max.y - dishCenter.y) * normScale + 0.25;
      antennaLight.position.set(0, dishTopY + 0.22, 0);
      for (const p of pulses) {
        p.baseY = dishTopY + 0.12;
        p.mesh.position.set(0, p.baseY, 0);
      }

      modelGroup.add(root);
      loaded = true;
      try {
        renderer.compile(scene, camera);
      } catch {
        // Safe fallback if driver skips precompile
      }
      onReady?.();
    },
    undefined,
    error => {
      loadFailed = true;
      console.warn('Voyager 1 model could not load', error);
      onReady?.();
    }
  );

  function disposeObject(obj) {
    obj.traverse(node => {
      if (node.geometry) node.geometry.dispose();
      const mats = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
      for (const m of mats) {
        for (const value of Object.values(m)) {
          if (value && value.isTexture) value.dispose();
        }
        m.dispose();
      }
    });
  }

  function render({ width, height, elapsed = 0, opacity = 1, scale = 1, anchor = [0.5, 0.5],
    drift = [0, 0], reducedMotion = false }) {
    if (disposed || !loaded || opacity <= 0.002) return;

    const dt = reducedMotion ? 0 : Math.min(0.05, Math.max(0, elapsed));
    if (!reducedMotion) time += dt;

    const profile = getDeviceProfile(width, height);
    const tier = layoutTier(width, height);
    const maxDpr = tier === 'mobile'
      ? Math.min(cfg.performance.mobilePixelRatio, profile.voyager.maxDpr)
      : Math.min(cfg.performance.maxPixelRatio, profile.voyager.maxDpr);
    const maxPixels = tier === 'mobile' ? 550000 : tier === 'desktop' ? 1650000 : 950000;
    const budgetRatio = Math.sqrt(maxPixels / Math.max(1, width * height));
    const ratio = Math.min(window.devicePixelRatio || 1, maxDpr, budgetRatio);
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));

    if (w !== targetW || h !== targetH) {
      targetW = w;
      targetH = h;
      renderTarget.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      shadowDirty = true;
    }

    // Shadow toggle for mobile performance
    const useShadows = profile.voyager.shadows && (tier !== 'mobile' || cfg.performance.mobileShadows);
    if (keyLight.castShadow !== useShadows) {
      keyLight.castShadow = useShadows;
      renderer.shadowMap.enabled = useShadows;
      shadowDirty = true;
    }

    // Placement & scale per viewport tier, projecting strictly from the starfield vanishing point
    const m = cfg.motion;
    const pos = cfg.model.position[tier] ?? cfg.model.position.desktop;
    const sc = cfg.model.scale[tier] ?? cfg.model.scale.desktop;
    const safeScale = Math.max(0.03, Math.min(1, scale));
    const isShortMobile = tier === 'mobile' && height <= 680;
    const baseDist = (m.viewingDistance[tier] ?? m.viewingDistance.desktop) * (isShortMobile ? 1.05 : 1);
    const zDist = baseDist / safeScale;
    const halfH = zDist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const halfW = halfH * camera.aspect;
    const baseHalfW = (m.viewingDistance[tier] ?? m.viewingDistance.desktop) *
      Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.aspect;
    const aspectFit = tier === 'mobile' ? Math.min(1, baseHalfW / Math.max(0.1, sc * 3.1)) : 1;
    const posY = pos[1] + (isShortMobile ? 0.08 : 0);
    const anchorX = (anchor[0] * 2 - 1) * halfW;
    const anchorY = (anchor[1] * 2 - 1) * halfH;
    placementGroup.position.set(
      anchorX + (pos[0] - anchorX) * safeScale,
      anchorY + (posY - anchorY) * safeScale,
      pos[2] * safeScale
    );
    modelGroup.scale.setScalar(sc * aspectFit);

    // Subtle idle interstellar drift & camera hover (frozen under reduced motion)
    if (reducedMotion) {
      driftGroup.position.set(0, 0, 0);
      driftGroup.rotation.set(0, 0, 0);
    } else {
      const fx = Math.sin(time * m.floatingSpeed + 0.5) * m.floatingAmplitude[0];
      const fy = Math.cos(time * m.floatingSpeed * 0.84 + 1.3) * m.floatingAmplitude[1];
      const fz = Math.sin(time * m.floatingSpeed * 0.62 + 2.4) * m.floatingAmplitude[2];
      driftGroup.position.set(
        fx + drift[0] * 0.008 * m.cameraDrift,
        fy - drift[1] * 0.008 * m.cameraDrift,
        fz
      );
      driftGroup.rotation.set(
        Math.sin(time * m.rotationSpeed * 0.9 + 0.3) * m.rotationAmplitude[0],
        Math.sin(time * m.rotationSpeed * 0.72 + 1.7) * m.rotationAmplitude[1],
        Math.cos(time * m.rotationSpeed * 0.55 + 2.9) * m.rotationAmplitude[2]
      );
    }

    // Exact perspective 3D camera travel along Z from far (5% size) to full viewing distance
    camera.position.set(0, 0, zDist);
    camera.lookAt(0, 0, 0);

    // Transmission signal pulse response on contact link hover/focus
    const targetSignal = signalChannel ? 1 : 0;
    const blend = reducedMotion ? 1 : -Math.expm1(-dt * 6);
    signalLevel += (targetSignal - signalLevel) * blend;
    if (Math.abs(signalLevel) < 0.002 && !signalChannel) signalLevel = 0;

    const tx = cfg.transmission;
    const antennaGain = signalChannel === 'github' ? 0.82 : signalChannel === 'linkedin' ? 0.55 : 1.0;
    const rimGain = signalChannel === 'linkedin' ? 1.0 : 0.45;
    antennaLight.intensity = signalLevel * tx.antennaBoost * 2.4 * tx.signalIntensity * antennaGain;
    rimLight.intensity = cfg.lighting.rimIntensity + signalLevel * tx.rimBoost * rimGain;

    const pulseDur = Math.max(0.2, tx.pulseDurationMs / 1000);
    if (signalLevel > 0.01 && !reducedMotion) {
      pulseTimer += dt * tx.pulseSpeed;
      for (let i = 0; i < pulses.length; i++) {
        const p = pulses[i];
        // LinkedIn uses a softer environmental lift with only a faint pulse
        const activePulse = signalChannel === 'linkedin' ? i === 0 : true;
        if (!activePulse) {
          p.mesh.visible = false;
          continue;
        }
        p.age = (pulseTimer / pulseDur + i * 0.5) % 1;
        const t = p.age;
        const size = 1.6 + t * tx.signalDistance * 2.6;
        p.mesh.visible = true;
        p.mesh.position.y = (p.baseY ?? 1.0) + t * tx.signalDistance;
        p.mesh.scale.set(size, size, 1);
        const fade = Math.sin(Math.PI * t) * (1 - t * 0.45);
        p.mat.uniforms.uOpacity.value = fade * tx.signalOpacity * signalLevel * antennaGain;
      }
    } else {
      for (const p of pulses) {
        p.mesh.visible = false;
        p.mat.uniforms.uOpacity.value = 0;
      }
    }

    renderer.resetState();
    try {
      if (keyLight.castShadow && (shadowDirty || (shadowTick % 4 === 0))) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirty = false;
      }
      shadowTick++;
      renderer.toneMappingExposure = cfg.lighting.exposure;
      renderer.setRenderTarget(renderTarget);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);

      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      compositeMat.uniforms.uOpacity.value = opacity;
      quad.render(renderer);
    } finally {
      renderer.resetState();
    }
  }

  function warmup(width, height) {
    if (disposed || !loaded || targetW > 0 || width <= 0 || height <= 0) return;
    const profile = getDeviceProfile(width, height);
    const tier = layoutTier(width, height);
    const maxDpr = tier === 'mobile'
      ? Math.min(cfg.performance.mobilePixelRatio, profile.voyager.maxDpr)
      : Math.min(cfg.performance.maxPixelRatio, profile.voyager.maxDpr);
    const ratio = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    targetW = w;
    targetH = h;
    renderTarget.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();

    const useShadows = profile.voyager.shadows && (tier !== 'mobile' || cfg.performance.mobileShadows);
    if (keyLight.castShadow !== useShadows) {
      keyLight.castShadow = useShadows;
      renderer.shadowMap.enabled = useShadows;
    }

    const pos = cfg.model.position[tier] ?? cfg.model.position.desktop;
    const sc = cfg.model.scale[tier] ?? cfg.model.scale.desktop;
    placementGroup.position.set(pos[0], pos[1], pos[2]);
    modelGroup.scale.setScalar(sc);
    camera.position.set(0, 0, cfg.motion.viewingDistance[tier] ?? cfg.motion.viewingDistance.desktop);
    camera.lookAt(0, 0, 0);

    renderer.resetState();
    try {
      if (keyLight.castShadow && (shadowDirty || (shadowTick % 4 === 0))) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirty = false;
      }
      shadowTick++;
      renderer.toneMappingExposure = cfg.lighting.exposure;
      renderer.setRenderTarget(renderTarget);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    } finally {
      renderer.resetState();
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('voyager:signal', onSignal);
    dracoLoader.dispose();
    disposeObject(scene);
    envRT.dispose();
    renderTarget.dispose();
    quad.dispose();
    compositeMat.dispose();
    renderer.dispose();
  }

  return {
    render,
    warmup,
    warmed: () => targetW > 0,
    ready: () => loaded,
    failed: () => loadFailed,
    isAnimating: () => signalLevel > 0.004 || Boolean(signalChannel),
    dispose
  };
}
