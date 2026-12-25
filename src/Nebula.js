import { smoothstep } from './RouteTransition.js';

const images = new Map();
const clamp = value => Math.max(0, Math.min(1, value));

function loadImage(url) {
  return new Promise(resolve => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = async () => {
      try {
        await image.decode?.();
      } catch {
        // The loaded image can still be uploaded when decode() is unavailable.
      }
      resolve(image.naturalWidth ? image : null);
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export function preloadNebula(settings) {
  const base = document.querySelector('.wordmark').href;
  const url = new URL(settings.imageUrl, base).href;
  if (!images.has(url)) {
    images.set(url, loadImage(url).then(image => image ??
      (settings.fallbackUrl ? loadImage(new URL(settings.fallbackUrl, base).href) : null)));
  }
  return images.get(url);
}

export function nebulaFrame(settings, imageAspect, width, height, drift, compact) {
  const scale = settings.scale * (compact ? settings.mobileScale : 1);
  const imageWidth = Math.min(width, height * imageAspect) * scale;
  const imageHeight = imageWidth / imageAspect;
  const focusX = (compact ? settings.mobilePositionX : settings.positionX) * width + drift[0] * settings.parallaxIntensity;
  const focusY = (1 - settings.positionY) * height - drift[1] * settings.parallaxIntensity;

  return [
    (focusX - settings.sourcePositionX * imageWidth) / width,
    (focusY - (1 - settings.sourcePositionY) * imageHeight) / height,
    imageWidth / width,
    imageHeight / height
  ];
}

export function nebulaVisibility(settings, transition) {
  if (!transition.inProgress || transition.preview) return 1;
  if (transition.phase === 'departing') {
    return settings.departureFade > 0 ? 1 - smoothstep(clamp(transition.phaseElapsed / settings.departureFade)) : 0;
  }
  if (transition.phase === 'arriving') {
    return settings.arrivalFade > 0 ? smoothstep(clamp(transition.phaseElapsed / settings.arrivalFade)) : 1;
  }
  return 0;
}

export function createNebulaLayer(gl, wake) {
  const texture = gl.createTexture();
  if (!texture) return null;
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);

  const decoded = new Map();
  let uploaded;
  let disposed = false;

  function prepare(settings) {
    if (!settings || decoded.has(settings)) return;
    const asset = {};
    decoded.set(settings, asset);
    preloadNebula(settings).then(image => {
      if (disposed || !image) return;
      asset.image = image;
      asset.readyAt = performance.now();
      wake();
    });
  }

  function upload(asset) {
    if (uploaded === asset) return true;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, asset.image);
      uploaded = asset;
      return true;
    } catch {
      asset.image = null;
      return false;
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  return {
    prepare,
    setUniforms(uniforms, settings, transition, width, height, drift, compact, reducedMotion) {
      gl.uniform1i(uniforms.uNebulaImage, 3);
      const asset = decoded.get(settings);
      const routeFade = settings ? nebulaVisibility(settings, transition) : 0;
      if (!asset?.image || routeFade <= 0 || !upload(asset)) {
        gl.uniform3f(uniforms.uNebulaStyle, 0, 0, 0);
        return;
      }
      const readyFade = reducedMotion || settings.arrivalFade <= 0 ? 1
        : smoothstep(clamp((performance.now() - asset.readyAt) / settings.arrivalFade));
      const visibility = Math.min(routeFade, readyFade);
      const frame = nebulaFrame(settings, asset.image.naturalWidth / asset.image.naturalHeight, width, height, drift, compact);
      gl.uniform4f(uniforms.uNebulaFrame, ...frame);
      gl.uniform3f(uniforms.uNebulaStyle, clamp(settings.opacity) * visibility,
        Math.max(0, settings.brightness), Math.max(0.001, Math.min(0.5, settings.edgeFade)));
      gl.uniform2f(uniforms.uNebulaStars, 1 - (1 - clamp(settings.starBrightness)) * visibility,
        clamp(settings.starOcclusion) * visibility);
    },
    dispose() {
      disposed = true;
      decoded.clear();
      gl.deleteTexture(texture);
    }
  };
}

export const NEBULA_GLSL = `
uniform sampler2D uNebulaImage;
uniform vec4 uNebulaFrame;
uniform vec3 uNebulaStyle;
uniform vec2 uNebulaStars;

vec4 compositeNebula(vec4 stars, vec2 screen) {
  if (uNebulaStyle.x <= 0.0) return stars;
  stars *= uNebulaStars.x;
  vec2 uv = (screen - uNebulaFrame.xy) / uNebulaFrame.zw;
  vec2 edge = min(uv, 1.0 - uv);
  if (min(edge.x, edge.y) <= 0.0) return stars;
  vec2 feather = smoothstep(vec2(0.0), vec2(uNebulaStyle.z), edge);
  vec3 gas = texture(uNebulaImage, uv).rgb;
  float feathering = feather.x * feather.y;
  float density = smoothstep(0.05, 0.33, dot(gas, vec3(0.299, 0.587, 0.114)));
  // Use the same image sample for the soft star mask so it follows the cloud's drift.
  stars *= 1.0 - density * feathering * uNebulaStars.y;
  vec3 cloud = gas * (feathering * uNebulaStyle.x * uNebulaStyle.y);
  // Galaxy output is premultiplied. Keep moving stars over the darker parts of the image.
  return vec4(min(stars.rgb + cloud * (1.0 - stars.a), vec3(1.0)), 1.0);
}
`;
