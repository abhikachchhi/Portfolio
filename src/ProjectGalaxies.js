import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PROJECT_ALIGNMENT, PROJECT_GALAXIES, PROJECT_GALAXY_ENTRY, PROJECT_TARGETING } from './ProjectGalaxiesConfig.js';
import { createProjectGalaxyTargets, projectTargetGeometry, sampleTargetGeometry } from './ProjectGalaxyTargets.js';
import { computeAlignedView, computeEntryCamera, computeStarfieldSync, createProjectAlignment } from './ProjectAlignment.js';
import { createGalaxyInterior } from './ProjectGalaxyInterior.js';

export function projectGalaxyFrame(config, width, height, headerHeight) {
  const availableHeight = Math.max(1, height - headerHeight);
  const placement = width / height < 1.12 ? config.portrait : config.desktop;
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

function createSystem(renderer, config, hdr) {
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  rig.rotation.set(...config.orientation);
  rig.position.z = config.depth;
  const parallax = new THREE.Group();
  rig.add(parallax);
  scene.add(rig);

  const models = config.models.map(([Model, preset]) => {
    const model = new Model(preset, 1);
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
    samples: Math.min(4, renderer.capabilities.maxSamples)
  });
  const composer = new EffectComposer(renderer, target);
  composer.renderToScreen = false;
  const { strength, radius, threshold } = config.bloom;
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
  const passes = [
    new RenderPass(scene, camera),
    bloom,
    new OutputPass()
  ];
  for (const pass of passes) composer.addPass(pass);

  return {
    config, scene, models, primaryPreset, galaxyRadius, coreGlows, interior: null, parallax, camera,
    baseCameraPos, baseCameraTarget, baseCameraOffset, baseCameraRight, baseCameraUp,
    composer, passes, width: 0, height: 0, pixelRatio: 0, elapsed: 0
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
  const alignment = createProjectAlignment(PROJECT_ALIGNMENT, PROJECT_GALAXY_ENTRY);
  let lastReducedMotion = false;
  let pendingDetailId;
  let activeDetailId;
  let hud;

  function restoreSystemState(system) {
    if (system.camera.fov !== system.config.camera.fov) {
      system.camera.fov = system.config.camera.fov;
      system.camera.updateProjectionMatrix();
    }
    for (const glow of system.coreGlows) glow.uniform.value = glow.baseIntensity;
    if (system.interior) system.interior.group.visible = false;
  }

  function suspend() {
    alignment.reset();
    pendingDetailId = undefined;
    activeDetailId = undefined;
    for (const system of systems) restoreSystemState(system);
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
    for (const system of systems) disposeSystem(system);
    systems.length = 0;
    quad.dispose();
    material.dispose();
    renderer.dispose();
  }

  function warmNextSystem({ width, height, headerHeight }) {
    if (systems.length >= PROJECT_GALAXIES.length) return;
    const ratioX = gl.drawingBufferWidth / width;
    const ratioY = gl.drawingBufferHeight / height;
    const pixelRatio = Math.min(ratioX, ratioY, 2);
    const config = PROJECT_GALAXIES[systems.length];
    const system = createSystem(renderer, config, hdr);
    system.focusLight = 1;
    systems.push(system);
    const frame = projectGalaxyFrame(config, width, height, headerHeight);
    const w = Math.max(1, Math.round(frame.width * ratioX));
    const h = Math.max(1, Math.round(frame.height * ratioY));
    system.composer.setSize(w, h);
    system.camera.aspect = w / h;
    system.camera.updateProjectionMatrix();
    const pointScale = h / REFERENCE_HEIGHT;
    for (const model of system.models) model.setPixelRatio(pointScale);
    Object.assign(system, { width: w, height: h, pixelRatio });
    renderer.toneMappingExposure = config.exposure;
    system.composer.render(0);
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
    scale = 1, anchor = [0.5, 0.5], drift = [0, 0], showTargets = false, allowWarmup = true, detailId }) {
    lastReducedMotion = Boolean(reducedMotion);
    syncDetail(detailId);
    const ratioX = gl.drawingBufferWidth / width;
    const ratioY = gl.drawingBufferHeight / height;
    const pixelRatio = Math.min(ratioX, ratioY, 2);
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
        for (const system of systems) system.targetGeometry = sampleTargetGeometry(system.models);
      }
      if (hud) hud.syncAlignment(snapshot);
      const active = showTargets && !snapshot.interactionLocked ? hud?.active() : undefined;
      for (const system of systems) {
        if (!visible && system !== warmingSystem) continue;
        const { config, scene, models, primaryPreset, coreGlows, parallax, camera, baseCameraTarget, baseCameraOffset,
          baseCameraRight, baseCameraUp, composer } = system;
        const frame = projectGalaxyFrame(config, width, height, headerHeight);
        const isSelected = snapshot.selectedId === config.id;
        const inFullscreen = Boolean(visible && isSelected && snapshot.fullscreen);

        if (inFullscreen) {
          const fullW = gl.drawingBufferWidth;
          const fullH = gl.drawingBufferHeight;
          const lockedH = Math.max(1, Math.round(frame.height * ratioY * PROJECT_ALIGNMENT.lockedScale));
          const resized = fullW !== system.width || fullH !== system.height || pixelRatio !== system.pixelRatio;
          if (resized) {
            composer.setSize(fullW, fullH);
            Object.assign(system, { width: fullW, height: fullH, pixelRatio });
          }

          const delta = dt * config.animationSpeed;
          system.elapsed += delta;
          const entryCam = computeEntryCamera(system, snapshot, fullW, fullH, lockedH, drift,
            PROJECT_ALIGNMENT, PROJECT_GALAXY_ENTRY, REFERENCE_HEIGHT);

          camera.fov = entryCam.fov;
          camera.aspect = fullW / Math.max(1, fullH);
          camera.updateProjectionMatrix();
          camera.position.copy(entryCam.position);
          camera.lookAt(entryCam.lookAt);

          for (const model of models) {
            model.setPixelRatio(entryCam.pointScale);
            model.update(system.elapsed, delta);
          }
          for (const glow of coreGlows) glow.uniform.value = glow.baseIntensity * entryCam.coreFade;

          const compact = width / height < 1.12;
          system.interior ??= createGalaxyInterior(primaryPreset, compact, PROJECT_GALAXY_ENTRY);
          if (!system.interior.group.parent) scene.add(system.interior.group);
          system.interior.update(camera, dt, snapshot.interiorSpeed, snapshot.interiorOpacity,
            snapshot.starStreak, pixelRatio, reducedMotion);

          renderer.toneMappingExposure = config.exposure * entryCam.galaxyBrightness;
          composer.render(delta);

          if (hud && !snapshot.locked) {
            const fullFrame = { x: 0, y: 0, width, height };
            hud.position(config.id, projectTargetGeometry(system.targetGeometry, camera, fullFrame), width, height);
          }

          renderer.setRenderTarget(null);
          renderer.setViewport(0, 0, fullW, fullH);
          material.uniforms.galaxy.value = composer.readBuffer.texture;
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
        const renderScale = isSelected && snapshot.interactionLocked ? PROJECT_ALIGNMENT.lockedScale : 1;
        const targetW = Math.max(1, Math.round(frame.width * ratioX * renderScale));
        const targetH = Math.max(1, Math.round(frame.height * ratioY * renderScale));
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
        if (drawSystem && (!reducedMotion || resized || snapshot.animating || snapshot.locked)) {
          const delta = dt * config.animationSpeed;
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
          const layout = [displayFrame.x, displayFrame.y, displayFrame.width, displayFrame.height,
            width, height, snapshot.phase].join(',');
          if (resized || !reducedMotion || snapshot.animating || system.targetLayout !== layout) {
            hud.position(config.id, projectTargetGeometry(system.targetGeometry, camera, displayFrame), width, height);
            system.targetLayout = layout;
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
