// Measured in the source clip. The shader maps this shadow onto the existing shadow.
const SOURCE_CENTER = [640 / 1280, 1 - 367 / 720];
const SOURCE_RADIUS = [181 / 1280, 181 / 720];

export function createBlackHoleVideo(gl, video) {
  if (!video) return null;
  const texture = gl.createTexture();
  if (!texture) return null;

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.activeTexture(gl.TEXTURE0);

  const rate = Number(video.dataset.playbackRate);
  const playbackRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  video.muted = true;
  video.defaultPlaybackRate = playbackRate;
  video.playbackRate = playbackRate;
  let loaded = false;
  let uploadedAt = -Infinity;
  let uploadFailed = false;
  let textureWidth = 1;
  let textureHeight = 1;

  function load() {
    if (loaded || !video.dataset.src) return;
    loaded = true;
    video.src = video.dataset.src;
    video.load();
  }

  return {
    texture,
    load,
    syncPlayback(reducedMotion) {
      if (reducedMotion || document.hidden) {
        video.pause();
      } else {
        load();
        video.play().catch(() => {});
      }
    },
    upload() {
      if (uploadFailed || video.error) return false;
      const hasFrame = Number.isFinite(uploadedAt);
      if (video.readyState < 2 || !video.videoWidth) return hasFrame;
      const time = video.currentTime;
      // Cap uploads independently of the render rate. A loop or seek can go backwards.
      const advance = time - uploadedAt;
      if (advance === 0 || (!video.paused && advance > 0 && advance < video.playbackRate / 60)) return hasFrame;
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      try {
        if (video.videoWidth === textureWidth && video.videoHeight === textureHeight) {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
          textureWidth = video.videoWidth;
          textureHeight = video.videoHeight;
        }
        uploadedAt = time;
        return true;
      } catch {
        uploadFailed = true;
        video.pause();
        return false;
      } finally {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.activeTexture(gl.TEXTURE0);
      }
    },
    setUniforms(uniforms) {
      gl.uniform4f(uniforms.uHoleVideoFrame, ...SOURCE_CENTER, ...SOURCE_RADIUS);
    },
    pause() {
      video.pause();
    },
    dispose() {
      gl.deleteTexture(texture);
      video.removeAttribute('src');
      video.load();
    }
  };
}

export const BLACK_HOLE_VIDEO_GLSL = `
uniform bool uHoleVideoActive;
uniform sampler2D uHoleVideo;
uniform vec4 uHoleVideoFrame;

float videoOrbitalX(float x, float diskEdge, float sourceEdge) {
  // Preserve a round shadow. Widen only the outer disk, with a smooth transition.
  float range = max(0.001, diskEdge - 1.0);
  float transition = min(0.75, range * 0.5);
  float slope = max(0.01, (sourceEdge - 1.0 - transition * 0.5) / (range - transition * 0.5));
  float outside = max(abs(x) - 1.0, 0.0);
  float t = min(outside / transition, 1.0);
  float integratedEase = transition * t * t * t * (1.0 - 0.5 * t) + max(outside - transition, 0.0);
  return x - sign(x) * (1.0 - slope) * integratedEase;
}

vec4 videoBlackHole(vec2 point) {
  vec2 disk = inDiskFrame(point) / uHoleGeometry.x;
  float diskEdge = uHoleGeometry.z / uHoleGeometry.x;
  if (abs(disk.x) >= diskEdge || abs(disk.y) >= 1.92) return vec4(0.0);
  float sourceEdge = 0.48 / uHoleVideoFrame.z;
  vec2 samplePoint = vec2(videoOrbitalX(disk.x, diskEdge, sourceEdge), disk.y);
  vec2 uv = uHoleVideoFrame.xy + samplePoint * uHoleVideoFrame.zw;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);

  vec3 color = texture(uHoleVideo, uv).rgb;
  float peak = max(max(color.r, color.g), color.b);
  float key = smoothstep(0.065, 0.22, peak);
  float feather = (1.0 - smoothstep(0.82, 1.0, abs(disk.x) / diskEdge))
    * (1.0 - smoothstep(1.50, 1.92, abs(disk.y)));
  float coverage = feather * key;
  return vec4(color * coverage, coverage * smoothstep(0.14, 0.70, peak));
}
`;
