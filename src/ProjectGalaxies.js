import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PROJECT_GALAXIES, PROJECT_TARGETING } from './ProjectGalaxiesConfig.js';
import { createProjectGalaxyTargets, projectTargetGeometry, sampleTargetGeometry } from './ProjectGalaxyTargets.js';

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

  const camera = new THREE.PerspectiveCamera(config.camera.fov, config.frameAspect, 0.1, config.camera.far);
  camera.position.set(...config.camera.position);
  camera.lookAt(...config.camera.target);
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

  return { config, models, parallax, camera, composer, passes, width: 0, height: 0, pixelRatio: 0, elapsed: 0 };
}

function disposeSystem(system) {
  for (const model of system.models) model.dispose();
  for (const pass of system.passes) {
    // Three r172's bloom pass leaves its threshold material out of dispose().
    pass.materialHighPassFilter?.dispose();
    pass.dispose();
  }
  system.composer.dispose();
}

const REFERENCE_HEIGHT = 960;

export function createProjectGalaxyLayer(gl, targetHost, onTargetChange) {
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, premultipliedAlpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0, 0);
  renderer.autoClear = false;

  const systems = [];
  const material = new THREE.ShaderMaterial({
    uniforms: { galaxy: { value: null }, opacity: { value: 1 } },
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D galaxy;
      uniform float opacity;
      varying vec2 screen;
      void main() {
        vec2 margin = min(screen, 1.0 - screen);
        float fade = smoothstep(0.0, 0.055, min(margin.x, margin.y));
        vec3 light = texture2D(galaxy, screen).rgb * (fade * opacity);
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
  let hud;

  function suspend() {
    hud?.dispose();
    hud = undefined;
    if (!systems.length) return;
    for (const system of systems) disposeSystem(system);
    systems.length = 0;
    material.uniforms.galaxy.value = null;
    pointer.set(0, 0);
  }

  function dispose() {
    suspend();
    quad.dispose();
    material.dispose();
    renderer.dispose();
  }

  function render({ width, height, headerHeight, elapsed, reducedMotion, opacity, mouseX, mouseY }) {
    const ratioX = gl.drawingBufferWidth / width;
    const ratioY = gl.drawingBufferHeight / height;
    const pixelRatio = Math.min(ratioX, ratioY, 2);
    const dt = reducedMotion ? 0 : Math.min(elapsed, 0.05);
    if (!reducedMotion) {
      pointerTarget.set(mouseX, mouseY);
      pointer.lerp(pointerTarget, 1 - 0.965 ** (dt * 60));
    }

    renderer.resetState();
    try {
      if (!systems.length) {
        if (targetHost) hud = createProjectGalaxyTargets(targetHost, PROJECT_GALAXIES, onTargetChange);
        for (const config of PROJECT_GALAXIES) {
          const system = createSystem(renderer, config, hdr);
          system.focusLight = 1;
          if (hud) system.targetGeometry = sampleTargetGeometry(system.models);
          systems.push(system);
        }
      }
      const active = hud?.active();
      for (const system of systems) {
        const { config, models, parallax, camera, composer } = system;
        const frame = projectGalaxyFrame(config, width, height, headerHeight);
        const w = Math.max(1, Math.round(frame.width * ratioX));
        const h = Math.max(1, Math.round(frame.height * ratioY));
        const resized = w !== system.width || h !== system.height || pixelRatio !== system.pixelRatio;
        if (resized) {
          composer.setSize(w, h);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          const pointScale = h / REFERENCE_HEIGHT;
          for (const model of models) model.setPixelRatio(pointScale);
          Object.assign(system, { width: w, height: h, pixelRatio });
        }

        if (!reducedMotion || resized) {
          const delta = dt * config.animationSpeed;
          system.elapsed += delta;
          parallax.rotation.set(pointer.y * 0.03, pointer.x * 0.045, 0);
          for (const model of models) model.update(system.elapsed, delta);
          renderer.toneMappingExposure = config.exposure;
          composer.render(delta);
        }

        if (hud) {
          const layout = [frame.x, frame.y, frame.width, frame.height, width, height].join(',');
          if (resized || !reducedMotion || system.targetLayout !== layout) {
            hud.position(config.id, projectTargetGeometry(system.targetGeometry, camera, frame), width, height);
            system.targetLayout = layout;
          }
        }
        const light = !active ? 1 : active === config.id ? PROJECT_TARGETING.selectedBrightness : PROJECT_TARGETING.unselectedOpacity;
        const blend = reducedMotion ? 1 : -Math.expm1(-elapsed * 4000 / Math.max(1, PROJECT_TARGETING.durationMs));
        system.focusLight += (light - system.focusLight) * blend;
        renderer.setRenderTarget(null);
        renderer.setViewport(Math.round(frame.x * ratioX),
          Math.round((height - frame.y - frame.height) * ratioY), w, h);
        material.uniforms.galaxy.value = composer.readBuffer.texture;
        material.uniforms.opacity.value = opacity * config.opacity * system.focusLight;
        quad.render(renderer);
      }
    } finally {
      renderer.resetState();
    }
  }

  return { render, suspend, dispose };
}
