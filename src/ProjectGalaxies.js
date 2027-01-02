import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PROJECT_ALIGNMENT, PROJECT_GALAXIES, PROJECT_GALAXY_ENTRY, PROJECT_TARGETING } from './ProjectGalaxiesConfig.js';
import { createProjectGalaxyTargets, projectTargetGeometry, sampleTargetGeometry } from './ProjectGalaxyTargets.js';
import { computeAlignedView, computeDepartureCamera, computeEntryCamera, computeStarfieldSync, createProjectAlignment } from './ProjectAlignment.js';
import { createGalaxyInterior } from './ProjectGalaxyInterior.js';
import { getDeviceProfile } from './ResponsiveConfig.js';

function scalePreset(preset, particleScale) {
  if (!preset || particleScale >= 0.999 || !preset.counts) return preset;
  const counts = {};
  for (const [key, value] of Object.entries(preset.counts)) {
    counts[key] = typeof value === 'number' ? Math.max(60, Math.round(value * particleScale)) : value;
  }
  return { ...preset, counts };
}

export function projectGalaxyFrame(config, width, height, headerHeight) {
  const isPortrait = width / Math.max(1, height) < 1.12;
  if (!isPortrait) {
    const availableHeight = Math.max(1, height - headerHeight);
    const placement = config.desktop;
    const h = Math.min(Math.min(width, availableHeight) * placement.scale,
      width * placement.maxWidth / config.frameAspect, availableHeight * placement.maxHeight);
    const w = h * config.frameAspect;
    const [x, y] = placement.position;
    return {
      x: Math.max(0, Math.min(width - w, x * width - w / 2)),
      y: headerHeight + Math.max(0, Math.min(availableHeight - h, y * availableHeight - h / 2)),
      width: w,
      height: h
    };
  }
  const placement = config.portrait;
  const topReserve = Math.min(116, Math.max(66, height * 0.115));
  const bottomReserve = Math.min(132, Math.max(100, height * 0.155));
  const safeHeight = Math.max(160, height - headerHeight - topReserve - bottomReserve);
  const h = Math.min(Math.min(width, safeHeight) * placement.scale,
    width * placement.maxWidth / config.frameAspect, safeHeight * placement.maxHeight);
  const w = h * config.frameAspect;
  const [x, y] = placement.position;
  return {
    x: Math.max(8, Math.min(width - w - 8, x * width - w / 2)),
    y: headerHeight + topReserve + Math.max(0, Math.min(safeHeight - h, y * safeHeight - h / 2)),
    width: w,
    height: h
  };
}

function createBloomPass(bloomConfig) {
  const { strength, radius, threshold } = bloomConfig;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), strength, radius, threshold);
  // Filter bright points before downsampling and limit how much energy reaches the broadest mips.
  bloom.highPassUniforms.smoothWidth.value = 0.15;
  bloom.materialHighPassFilter.fragmentShader = `
    uniform sampler2D tDiffuse;
    uniform float luminosityThreshold;
    uniform float smoothWidth;
    varying vec2 vUv;

    vec3 highlight(vec2 offset) {
      vec3 rgb = texture2D(tDiffuse, vUv + offset).rgb;
      float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      float excess = max(luma - 1.15, 0.0);
      float softPeak = min(luma, 1.15) + 0.65 * (1.0 - exp(-excess / 0.65));
      float gain = softPeak / max(luma, 0.001);
      return rgb * gain * smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luma);
    }

    void main() {
      vec2 pixel = 1.0 / vec2(textureSize(tDiffuse, 0));
      vec3 light = highlight(vec2(0.0)) * 4.0;
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          if (x == 0 && y == 0) continue;
          float weight = abs(x) + abs(y) == 1 ? 2.0 : 1.0;
          light += highlight(vec2(float(x), float(y)) * pixel) * weight;
        }
      }
      gl_FragColor = vec4(light / 16.0, 1.0);
    }
  `;
  bloom.bloomTintColors[3].multiplyScalar(0.60);
  bloom.bloomTintColors[4].multiplyScalar(0.30);
  return bloom;
}

function createSystem(renderer, config, hdr, isCompact, galaxyProfile) {
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  rig.rotation.set(...config.orientation);
  rig.position.z = config.depth;
  const parallax = new THREE.Group();
  rig.add(parallax);
  scene.add(rig);

  const particleScale = galaxyProfile?.particleScale ?? 1.0;
  const bloomScale = galaxyProfile?.bloomStrengthScale ?? 1.0;
  const models = config.models.map(([Model, preset]) => {
    const model = new Model(scalePreset(preset, particleScale), 1);
    model.setRotationMultiplier(config.rotation);
    parallax.add(model.root);
    return model;
  });

  const primaryPreset = config.models[0]?.[1] ?? {};
  const galaxyRadius = primaryPreset.radius ?? 14;
  const coreGlows = [];
  scene.traverse(object => {
    const intensity = object.material?.uniforms?.uIntensity;
    if (intensity && typeof intensity.value === 'number') {
      coreGlows.push({ uniform: intensity, baseIntensity: intensity.value });
    }
  });

  const interior = createGalaxyInterior(primaryPreset, isCompact, PROJECT_GALAXY_ENTRY);
  scene.add(interior.group);

  const camera = new THREE.PerspectiveCamera(config.camera.fov, config.frameAspect, 0.1, config.camera.far);
  const baseCameraPos = new THREE.Vector3(...config.camera.position);
  const baseCameraTarget = new THREE.Vector3(...config.camera.target);
  const baseCameraOffset = baseCameraPos.clone().sub(baseCameraTarget);
  const baseCameraRight = new THREE.Vector3(1, 0, 0);
  const baseCameraUp = new THREE.Vector3(0, 1, 0);
  camera.position.copy(baseCameraPos);
  camera.lookAt(baseCameraTarget);
  camera.updateMatrixWorld(true);
  camera.matrixWorld.extractBasis(baseCameraRight, baseCameraUp, new THREE.Vector3());
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: 0
  });
  const composer = new EffectComposer(renderer, target);
  composer.renderToScreen = false;
  const bloom = createBloomPass({
    ...config.bloom,
    strength: config.bloom.strength * bloomScale
  });
  const passes = [
    new RenderPass(scene, camera),
    bloom,
    new OutputPass()
  ];
  for (const pass of passes) composer.addPass(pass);

  return {
    config, scene, models, primaryPreset, galaxyRadius, coreGlows, interior, parallax, camera,
    baseCameraPos, baseCameraTarget, baseCameraOffset, baseCameraRight, baseCameraUp,
    composer, passes, width: 0, height: 0, pixelRatio: 0, elapsed: 0, targetElapsed: 0
  };
}

function disposeSystem(system) {
  system.interior?.dispose();
  system.interior = null;
  for (const model of system.models) model.dispose();
  for (const pass of system.passes) {
    // Three r172's bloom pass leaves its threshold material out of dispose().
    pass.materialHighPassFilter?.dispose();
    pass.dispose();
  }
  system.composer.dispose();
}

const REFERENCE_HEIGHT = 960;

export function createProjectGalaxyLayer(gl, targetHost, onTargetChange, onArrival) {
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, premultipliedAlpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0, 0);
  renderer.autoClear = false;

  const systems = [];
  const material = new THREE.ShaderMaterial({
    uniforms: {
      galaxy: { value: null },
      opacity: { value: 1 },
      edgeFade: { value: 1 },
      rect: { value: new THREE.Vector4(0, 0, 1, 1) }
    },
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D galaxy;
      uniform float opacity;
      uniform float edgeFade;
      uniform vec4 rect;
      varying vec2 screen;
      void main() {
        vec2 local = (screen - rect.xy) / max(rect.zw, vec2(0.0001));
        if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) discard;
        vec2 margin = min(local, 1.0 - local);
        float fade = mix(1.0, smoothstep(0.0, 0.055, min(margin.x, margin.y)), edgeFade);
        vec3 light = texture2D(galaxy, local).rgb * (fade * opacity);
        gl_FragColor = vec4(light, max(light.r, max(light.g, light.b)));
      }`,
    toneMapped: false,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor
  });
  const quad = new FullScreenQuad(material);
  const pointer = new THREE.Vector2();
  const pointerTarget = new THREE.Vector2();
  const hdr = Boolean(gl.getExtension('EXT_color_buffer_float'));
  const FLIGHT_PIXEL_BUDGET = 1350000;
  let flightComposer = null;
  let flightPass = null;
  let flightBloom = null;
  let flightPasses = null;
  let flightWidth = 0;
  let flightHeight = 0;

  function flightDimensions(width, height) {
    const profile = getDeviceProfile(width, height);
    const maxFlightDpr = Math.min(1.35, profile.galaxies.maxDpr);
    const dpr = Math.min(window.devicePixelRatio || 1, maxFlightDpr);
    const budget = profile.galaxies.flightPixelBudget;
    const rawW = Math.max(1, Math.round(width * dpr));
    const rawH = Math.max(1, Math.round(height * dpr));
    const pixels = rawW * rawH;
    if (pixels <= budget) return { flightW: rawW, flightH: rawH, flightDpr: dpr };
    const scale = Math.sqrt(budget / pixels);
    return {
      flightW: Math.max(1, Math.round(rawW * scale)),
      flightH: Math.max(1, Math.round(rawH * scale)),
      flightDpr: dpr * scale
    };
  }

  function ensureFlightComposer(flightW, flightH, dummyScene, dummyCamera, bloomConfig) {
    if (!flightComposer) {
      const rt = new THREE.WebGLRenderTarget(flightW, flightH, {
        type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: 0
      });
      flightComposer = new EffectComposer(renderer, rt);
      flightComposer.renderToScreen = false;
      flightPass = new RenderPass(dummyScene, dummyCamera);
      flightBloom = createBloomPass(bloomConfig);
      flightPasses = [flightPass, flightBloom, new OutputPass()];
      for (const pass of flightPasses) flightComposer.addPass(pass);
      flightWidth = flightW;
      flightHeight = flightH;
      return;
    }
    if (flightW !== flightWidth || flightH !== flightHeight) {
      flightComposer.setSize(flightW, flightH);
      flightWidth = flightW;
      flightHeight = flightH;
    }
  }

  function disposeFlightComposer() {
    if (!flightComposer) return;
    for (const pass of flightPasses) {
      pass.materialHighPassFilter?.dispose();
      pass.dispose();
    }
    flightComposer.dispose();
    flightComposer = null;
    flightPass = null;
    flightBloom = null;
    flightPasses = null;
    flightWidth = 0;
    flightHeight = 0;
  }

  const alignment = createProjectAlignment(PROJECT_ALIGNMENT, PROJECT_GALAXY_ENTRY);
  let lastReducedMotion = false;
  let pendingDetailId;
  let activeDetailId;
  let transitionTick = 0;
  let hud;

  function restoreSystemState(system) {
    if (system.camera.view?.enabled) {
      system.camera.clearViewOffset();
    }
    if (system.camera.fov !== system.config.camera.fov) {
      system.camera.fov = system.config.camera.fov;
      system.camera.updateProjectionMatrix();
    }
    if (system.inFlight) {
      system.inFlight = false;
      system.camera.clearViewOffset();
      if (system.width > 0 && system.height > 0) {
        system.camera.aspect = system.width / system.height;
        system.camera.updateProjectionMatrix();
        const pointScale = system.height / REFERENCE_HEIGHT;
        for (const model of system.models) model.setPixelRatio(pointScale);
      }
    }
    for (const glow of system.coreGlows) glow.uniform.value = glow.baseIntensity;
    if (system.interior) system.interior.group.visible = false;
    system.lockedReady = false;
    system.lockedSkip = false;
    system.lockedDelta = 0;
    system.lockedInteriorDt = 0;
    system.lockedFlightKey = '';
  }

  function suspend() {
    alignment.reset();
    pendingDetailId = undefined;
    activeDetailId = undefined;
    for (const system of systems) {
      restoreSystemState(system);
      system.targetLayout = undefined;
    }
    hud?.dispose();
    hud = undefined;
    material.uniforms.galaxy.value = null;
    material.uniforms.edgeFade.value = 1;
    pointer.set(0, 0);
  }

  function handleSelect(id) {
    if (alignment.select(id, lastReducedMotion)) {
      pendingDetailId = id;
      onTargetChange?.();
    }
  }

  function handleReturn() {
    if (alignment.returnToOverview(lastReducedMotion)) {
      pendingDetailId = undefined;
      onTargetChange?.();
    }
  }

  function syncDetail(detailId) {
    if (detailId === activeDetailId) return;
    const previous = activeDetailId;
    activeDetailId = detailId;
    pendingDetailId = undefined;
    const snapshot = alignment.getSnapshot();
    if (detailId) {
      if (!snapshot.locked || snapshot.selectedId !== detailId) alignment.restoreArrival(detailId);
    } else if (previous) {
      alignment.returnToOverview(lastReducedMotion);
    }
  }

  function stepAlignment({ width, height, headerHeight, elapsed, reducedMotion, detailId }) {
    lastReducedMotion = Boolean(reducedMotion);
    syncDetail(detailId);
    const snapshot = alignment.step(elapsed, lastReducedMotion);
    if (snapshot.locked && pendingDetailId === snapshot.selectedId) {
      pendingDetailId = undefined;
      onArrival?.(snapshot.selectedId);
    }
    const selectedConfig = snapshot.selectedId
      ? PROJECT_GALAXIES.find(item => item.id === snapshot.selectedId)
      : null;
    const selectedFrame = selectedConfig ? projectGalaxyFrame(selectedConfig, width, height, headerHeight) : null;
    const starfieldSync = computeStarfieldSync(selectedFrame, snapshot, width, height, headerHeight, PROJECT_ALIGNMENT);
    return { starfieldSync, animating: snapshot.animating };
  }

  function dispose() {
    suspend();
    disposeFlightComposer();
    for (const system of systems) disposeSystem(system);
    systems.length = 0;
    quad.dispose();
    material.dispose();
    renderer.dispose();
  }

  function warmNextSystem({ width, height, headerHeight }) {
    if (systems.length >= PROJECT_GALAXIES.length) return;
    const profile = getDeviceProfile(width, height);
    const composerDpr = Math.min(window.devicePixelRatio || 1, Math.min(1.5, profile.galaxies.maxDpr));
    const pixelRatio = composerDpr;
    const isCompact = width / Math.max(1, height) < 1.12;
    const config = PROJECT_GALAXIES[systems.length];
    const system = createSystem(renderer, config, hdr, isCompact, profile.galaxies);
    system.focusLight = 1;
    systems.push(system);
    const frame = projectGalaxyFrame(config, width, height, headerHeight);
    const w = Math.max(1, Math.round(frame.width * composerDpr));
    const h = Math.max(1, Math.round(frame.height * composerDpr));
    system.composer.setSize(w, h);
    system.camera.aspect = w / h;
    system.camera.updateProjectionMatrix();
    const pointScale = h / REFERENCE_HEIGHT;
    for (const model of system.models) model.setPixelRatio(pointScale);
    Object.assign(system, { width: w, height: h, pixelRatio });
    renderer.toneMappingExposure = config.exposure;
    // Pre-compile interior particle shaders at zero opacity so flight handoff never stalls
    if (system.interior) system.interior.group.visible = true;
    system.composer.render(0);
    if (system.interior) system.interior.group.visible = false;
    system.targetGeometry = sampleTargetGeometry(system.models);
    if (!flightComposer) {
      const { flightW, flightH } = flightDimensions(width, height);
      ensureFlightComposer(flightW, flightH, system.scene, system.camera, config.bloom);
      flightPass.scene = system.scene;
      flightPass.camera = system.camera;
      flightBloom.strength = config.bloom.strength;
      flightBloom.radius = config.bloom.radius;
      flightBloom.threshold = config.bloom.threshold;
      if (system.interior) system.interior.group.visible = true;
      flightComposer.render(0);
      if (system.interior) system.interior.group.visible = false;
    }
    return system;
  }

  function warmup(params) {
    if (systems.length >= PROJECT_GALAXIES.length) return;
    renderer.resetState();
    try {
      warmNextSystem(params);
    } finally {
      renderer.resetState();
    }
  }

  function render({ width, height, headerHeight, elapsed, reducedMotion, opacity, mouseX, mouseY,
    scale = 1, anchor = [0.5, 0.5], drift = [0, 0], showTargets = false, allowWarmup = true, detailId,
    isTransitioning = false, detailDeparture = null }) {
    lastReducedMotion = Boolean(reducedMotion);
    if (!isTransitioning) syncDetail(detailId);
    const ratioX = gl.drawingBufferWidth / width;
    const ratioY = gl.drawingBufferHeight / height;
    const profile = getDeviceProfile(width, height);
    const composerDpr = Math.min(window.devicePixelRatio || 1, Math.min(1.5, profile.galaxies.maxDpr));
    const pixelRatio = composerDpr;
    const dt = reducedMotion ? 0 : Math.min(elapsed, 0.05);
    if (!reducedMotion) {
      pointerTarget.set(mouseX, mouseY);
      pointer.lerp(pointerTarget, 1 - 0.965 ** (dt * 60));
    }

    const snapshot = alignment.getSnapshot();
    const selectedConfig = snapshot.selectedId
      ? PROJECT_GALAXIES.find(item => item.id === snapshot.selectedId)
      : null;
    const selectedFrame = selectedConfig ? projectGalaxyFrame(selectedConfig, width, height, headerHeight) : null;

    renderer.resetState();
    try {
      const warmingSystem = allowWarmup && systems.length < PROJECT_GALAXIES.length
        ? warmNextSystem({ width, height, headerHeight })
        : undefined;
      const visible = opacity > 0 && systems.length === PROJECT_GALAXIES.length;
      if (targetHost && visible && showTargets && !hud) {
        hud = createProjectGalaxyTargets(targetHost, PROJECT_GALAXIES, onTargetChange, handleSelect, handleReturn);
        for (const system of systems) system.targetGeometry ??= sampleTargetGeometry(system.models);
      }
      if (hud) hud.syncAlignment(snapshot);
      const active = showTargets && !snapshot.interactionLocked ? hud?.active() : undefined;
      const staggerTransition = Boolean(isTransitioning && visible && systems.length === PROJECT_GALAXIES.length);
      if (staggerTransition) transitionTick = (transitionTick + 1) % systems.length;
      for (let systemIndex = 0; systemIndex < systems.length; systemIndex++) {
        const system = systems[systemIndex];
        if (!visible && system !== warmingSystem) continue;
        const { config, scene, models, coreGlows, parallax, camera, baseCameraTarget, baseCameraOffset,
          baseCameraRight, baseCameraUp, composer } = system;
        const frame = projectGalaxyFrame(config, width, height, headerHeight);
        if (detailDeparture && visible) {
          if (config.id !== detailDeparture.id) continue;
          const recedingPhase2 = detailDeparture.direction < 0 && detailDeparture.progress >= 0.48;
          const { flightW, flightH, flightDpr } = flightDimensions(width, height);
          const lockedH = Math.max(1, Math.round(frame.height * (flightH / Math.max(1, height)) * PROJECT_ALIGNMENT.lockedScale));
          const delta = dt * config.animationSpeed;
          const depCam = computeDepartureCamera(system, detailDeparture, flightW, flightH, lockedH, drift,
            PROJECT_ALIGNMENT, PROJECT_GALAXY_ENTRY, REFERENCE_HEIGHT);

          if (recedingPhase2) {
            // Switch back to the small pre-warmed galaxy composer while the Nebula fades in
            const wasInFlight = Boolean(system.inFlight);
            restoreSystemState(system);
            const throttle = !wasInFlight && depCam.recedeScale < 0.55;
            const shouldDraw = !throttle || !system.recedeSkip;
            system.recedeSkip = throttle ? !system.recedeSkip : false;
            if (shouldDraw) {
              const stepDelta = throttle ? delta * 2 : delta;
              system.elapsed += stepDelta;
              camera.position.copy(depCam.position);
              camera.lookAt(depCam.lookAt);
              for (const model of models) model.update(system.elapsed, stepDelta);
              renderer.toneMappingExposure = config.exposure;
              composer.render(stepDelta);
            }
            const s = depCam.recedeScale;
            const cx = anchor[0] + (0.5 - anchor[0]) * s;
            const cy = anchor[1] + (0.5 - anchor[1]) * s;
            const rw = (frame.width * PROJECT_ALIGNMENT.lockedScale / Math.max(1, width)) * s;
            const rh = (frame.height * PROJECT_ALIGNMENT.lockedScale / Math.max(1, height)) * s;
            renderer.setRenderTarget(null);
            renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
            material.uniforms.galaxy.value = composer.readBuffer.texture;
            material.uniforms.opacity.value = opacity * config.opacity;
            material.uniforms.edgeFade.value = 1;
            material.uniforms.rect.value.set(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
            quad.render(renderer);
            break;
          }

          system.inFlight = true;
          system.recedeSkip = false;
          system.lockedReady = false;
          system.lockedSkip = false;
          system.lockedDelta = 0;
          system.lockedInteriorDt = 0;
          system.lockedFlightKey = '';
          ensureFlightComposer(flightW, flightH, scene, camera, config.bloom);
          flightPass.scene = scene;
          flightPass.camera = camera;
          flightBloom.strength = config.bloom.strength;
          flightBloom.radius = config.bloom.radius;
          flightBloom.threshold = config.bloom.threshold;

          system.elapsed += delta;
          camera.fov = depCam.fov;
          camera.aspect = flightW / Math.max(1, flightH);
          camera.clearViewOffset();
          camera.updateProjectionMatrix();
          camera.position.copy(depCam.position);
          camera.lookAt(depCam.lookAt);

          for (const model of models) {
            model.setPixelRatio(depCam.pointScale);
            model.update(system.elapsed, delta);
          }
          for (const glow of coreGlows) glow.uniform.value = glow.baseIntensity * depCam.coreFade;

          system.interior.update(camera, dt, depCam.interiorSpeed, depCam.interiorOpacity,
            depCam.starStreak, flightDpr, reducedMotion);

          renderer.toneMappingExposure = config.exposure * depCam.galaxyBrightness;
          flightComposer.render(delta);

          renderer.setRenderTarget(null);
          renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
          material.uniforms.galaxy.value = flightComposer.readBuffer.texture;
          material.uniforms.opacity.value = opacity * config.opacity;
          material.uniforms.edgeFade.value = 0;
          material.uniforms.rect.value.set(0, 0, 1, 1);
          quad.render(renderer);
          break;
        }
        const isSelected = snapshot.selectedId === config.id;
        const inFullscreen = Boolean(visible && isSelected && snapshot.fullscreen);

        if (inFullscreen) {
          system.inFlight = true;
          const { flightW, flightH, flightDpr } = flightDimensions(width, height);
          ensureFlightComposer(flightW, flightH, scene, camera, config.bloom);
          flightPass.scene = scene;
          flightPass.camera = camera;
          flightBloom.strength = config.bloom.strength;
          flightBloom.radius = config.bloom.radius;
          flightBloom.threshold = config.bloom.threshold;

          const delta = dt * config.animationSpeed;
          const flightKey = `${config.id}:${flightW}x${flightH}`;
          let shouldRenderFlight = true;
          let stepDelta = delta;
          let interiorDt = dt;

          if (snapshot.locked) {
            system.lockedDelta = (system.lockedDelta ?? 0) + delta;
            system.lockedInteriorDt = (system.lockedInteriorDt ?? 0) + dt;
            if (!system.lockedReady || system.lockedFlightKey !== flightKey) {
              shouldRenderFlight = true;
              system.lockedSkip = true;
              system.lockedReady = true;
              system.lockedFlightKey = flightKey;
            } else {
              shouldRenderFlight = !system.lockedSkip;
              system.lockedSkip = !system.lockedSkip;
            }
            if (shouldRenderFlight) {
              stepDelta = system.lockedDelta;
              interiorDt = system.lockedInteriorDt;
              system.lockedDelta = 0;
              system.lockedInteriorDt = 0;
            }
          } else {
            system.lockedReady = false;
            system.lockedSkip = false;
            system.lockedDelta = 0;
            system.lockedInteriorDt = 0;
            system.lockedFlightKey = '';
          }

          if (shouldRenderFlight) {
            system.elapsed += stepDelta;
            const entryCam = computeEntryCamera(system, snapshot, frame, flightW, flightH, width, height, drift,
              PROJECT_ALIGNMENT, PROJECT_GALAXY_ENTRY, REFERENCE_HEIGHT);

            camera.fov = entryCam.fov;
            camera.aspect = flightW / Math.max(1, flightH);
            if (Math.abs(entryCam.viewOffsetX) > 0.01 || Math.abs(entryCam.viewOffsetY) > 0.01) {
              camera.setViewOffset(width, height, entryCam.viewOffsetX, entryCam.viewOffsetY, width, height);
            } else {
              if (camera.view) camera.clearViewOffset();
              camera.updateProjectionMatrix();
            }
            camera.position.copy(entryCam.position);
            camera.lookAt(entryCam.lookAt);

            const pFade = 1 - snapshot.approachProgress * snapshot.approachProgress * (3 - 2 * snapshot.approachProgress);
            parallax.rotation.set(pointer.y * 0.03 * pFade, pointer.x * 0.045 * pFade, 0);

            for (const model of models) {
              model.setPixelRatio(entryCam.pointScale);
              model.update(system.elapsed, stepDelta);
            }
            for (const glow of coreGlows) glow.uniform.value = glow.baseIntensity * entryCam.coreFade;

            system.interior.update(camera, interiorDt, snapshot.interiorSpeed, snapshot.interiorOpacity,
              snapshot.starStreak, flightDpr, reducedMotion);

            renderer.toneMappingExposure = config.exposure * entryCam.galaxyBrightness;
            flightComposer.render(stepDelta);

            if (hud && !snapshot.locked && snapshot.bracketOpacity > 0.01) {
              const fullFrame = { x: 0, y: 0, width, height };
              hud.position(config.id, projectTargetGeometry(system.targetGeometry, camera, fullFrame, false), width, height, false);
            }
          }

          renderer.setRenderTarget(null);
          renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
          material.uniforms.galaxy.value = flightComposer.readBuffer.texture;
          material.uniforms.opacity.value = opacity * config.opacity;
          material.uniforms.edgeFade.value = 0;
          material.uniforms.rect.value.set(0, 0, 1, 1);
          quad.render(renderer);
          continue;
        }

        restoreSystemState(system);
        const aligned = selectedFrame
          ? computeAlignedView(selectedFrame, frame, isSelected, snapshot, width, height, headerHeight,
            drift, PROJECT_ALIGNMENT)
          : null;
        const w = Math.max(1, Math.round(frame.width * ratioX));
        const h = Math.max(1, Math.round(frame.height * ratioY));
        const targetW = Math.max(1, Math.round(frame.width * composerDpr));
        const targetH = Math.max(1, Math.round(frame.height * composerDpr));
        const resized = targetW !== system.width || targetH !== system.height || pixelRatio !== system.pixelRatio;
        if (resized) {
          composer.setSize(targetW, targetH);
          camera.aspect = targetW / targetH;
          camera.updateProjectionMatrix();
          const pointScale = targetH / REFERENCE_HEIGHT;
          for (const model of models) model.setPixelRatio(pointScale);
          Object.assign(system, { width: targetW, height: targetH, pixelRatio });
        }

        const systemOpacity = aligned ? aligned.opacity : 1;
        const drawSystem = !visible || systemOpacity > 0.002;
        const skipNonSelected = Boolean(snapshot.interactionLocked && !isSelected && !resized);
        const staggerDraw = !staggerTransition || resized || systemIndex === transitionTick;
        if (drawSystem && !skipNonSelected && staggerDraw && (!reducedMotion || resized || snapshot.animating || snapshot.locked)) {
          const delta = dt * config.animationSpeed * (staggerTransition ? systems.length : 1);
          system.elapsed += delta;
          if (aligned) {
            const distScale = 1 - aligned.dolly;
            const offsetLength = baseCameraOffset.length();
            camera.position.copy(baseCameraTarget)
              .addScaledVector(baseCameraOffset, distScale)
              .addScaledVector(baseCameraRight, aligned.parallaxX * offsetLength)
              .addScaledVector(baseCameraUp, -aligned.parallaxY * offsetLength);
          } else {
            camera.position.copy(baseCameraTarget).add(baseCameraOffset);
          }
          camera.lookAt(baseCameraTarget);
          parallax.rotation.set(pointer.y * 0.03, pointer.x * 0.045, 0);
          for (const model of models) model.update(system.elapsed, delta);
          renderer.toneMappingExposure = config.exposure;
          composer.render(delta);
        }
        if (!visible || systemOpacity <= 0.002) continue;

        const baseCenterX = frame.x + frame.width / 2;
        const baseCenterY = frame.y + frame.height / 2;
        const alignedWidth = frame.width * (aligned ? aligned.scale : 1);
        const alignedHeight = frame.height * (aligned ? aligned.scale : 1);
        const displayFrame = {
          x: (aligned ? aligned.cx : baseCenterX) - alignedWidth / 2,
          y: (aligned ? aligned.cy : baseCenterY) - alignedHeight / 2,
          width: alignedWidth,
          height: alignedHeight
        };

        if (hud && (!snapshot.interactionLocked || (isSelected && !snapshot.locked))) {
          const hudVisible = !snapshot.interactionLocked || snapshot.bracketOpacity > 0.01 || snapshot.labelOpacity > 0.01;
          if (hudVisible) {
            const layout = [displayFrame.x, displayFrame.y, displayFrame.width, displayFrame.height,
              width, height, snapshot.phase].join(',');
            const needClip = !snapshot.interactionLocked;
            system.targetElapsed += dt;
            const due = resized || !system.targetLayout || system.targetLayout !== layout ||
              (snapshot.interactionLocked ? true : system.targetElapsed >= 0.16);
            if (due) {
              hud.position(config.id, projectTargetGeometry(system.targetGeometry, camera, displayFrame, needClip),
                width, height, needClip);
              system.targetLayout = layout;
              system.targetElapsed = 0;
            }
          }
        }
        const light = snapshot.interactionLocked ? 1
          : !active ? 1
            : active === config.id ? PROJECT_TARGETING.selectedBrightness
              : PROJECT_TARGETING.unselectedOpacity;
        const blend = reducedMotion ? 1 : -Math.expm1(-elapsed * 4000 / Math.max(1, PROJECT_TARGETING.durationMs));
        system.focusLight += (light - system.focusLight) * blend;
        renderer.setRenderTarget(null);
        const totalScale = (aligned ? aligned.scale : 1) * scale;
        const shownWidth = Math.max(1, w * totalScale);
        const shownHeight = Math.max(1, h * totalScale);
        const centerX = (aligned ? aligned.cx : baseCenterX) * ratioX;
        const centerY = (height - (aligned ? aligned.cy : baseCenterY)) * ratioY;
        const anchorX = anchor[0] * gl.drawingBufferWidth;
        const anchorY = (anchor[1]) * gl.drawingBufferHeight;
        const shownCenterX = anchorX + (centerX - anchorX) * scale;
        const shownCenterY = anchorY + (centerY - anchorY) * scale;
        renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        material.uniforms.galaxy.value = composer.readBuffer.texture;
        material.uniforms.opacity.value = opacity * config.opacity * system.focusLight * systemOpacity;
        material.uniforms.edgeFade.value = 1;
        material.uniforms.rect.value.set(
          (shownCenterX - shownWidth / 2) / gl.drawingBufferWidth,
          (shownCenterY - shownHeight / 2) / gl.drawingBufferHeight,
          shownWidth / gl.drawingBufferWidth,
          shownHeight / gl.drawingBufferHeight
        );
        quad.render(renderer);
      }
    } finally {
      renderer.resetState();
    }
  }

  return {
    render,
    warmup,
    stepAlignment,
    isAnimating: () => alignment.getSnapshot().animating,
    ready: () => systems.length === PROJECT_GALAXIES.length,
    suspend,
    dispose
  };
}
