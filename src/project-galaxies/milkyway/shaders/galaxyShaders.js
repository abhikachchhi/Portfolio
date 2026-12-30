const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += a * valueNoise(p);
      p = rot * p * 2.05 + vec2(13.7, 7.3);
      a *= 0.5;
    }
    return v;
  }
`;

export const STAR_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aTwinklePhase;
  attribute float aKind;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;
  varying float vKind;
  varying float vSubpixel;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vPhase = aTwinklePhase;
    vKind = aKind;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    if (-mvPosition.z <= 0.25) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float dist = max(-mvPosition.z, 1.0);

    float sizePx = aSize * uPixelRatio * uSizeScale * (290.0 / dist);
    float nearFade = smoothstep(0.25, 1.8, -mvPosition.z);
    vSubpixel = clamp(sizePx / 0.9, 0.35, 1.0) * nearFade;
    gl_PointSize = clamp(sizePx, 0.9, 28.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const STAR_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;
  varying float vKind;
  varying float vSubpixel;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float r2 = dot(centered, centered);
    if (r2 > 0.25) discard;

    // Crisp Airy-like radial profile: pinpoint bright core + restrained optical halo
    float core = exp(-r2 * 26.0);
    float halo = exp(-r2 * 6.0) * 0.24;
    float profile = core + halo;

    float twinkle = 0.92 + 0.08 * sin(uTime * 1.8 + vPhase);

    // Slight crispness boost for bright young OB cluster stars
    float kindBoost = vKind > 1.5 ? 1.18 : (vKind < 0.5 ? 0.85 : 0.92);

    // Keep HDR energy controlled so overlapping arms stay crisp instead of washing white
    vec3 col = vColor * (0.58 + 0.62 * core) * kindBoost;
    float alpha = clamp(profile * vAlpha * twinkle * vSubpixel, 0.0, 0.95);

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

export const NEBULA_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRotation;
  attribute float aSeed;

  uniform float uPixelRatio;
  uniform float uSizeScale;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vRotation;
  varying float vSeed;

  void main() {
    vColor = aColor;
    vRotation = aRotation;
    vSeed = aSeed;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    if (-mvPosition.z <= 0.8) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float dist = max(-mvPosition.z, 1.0);
    vAlpha = aAlpha * smoothstep(0.8, 3.6, -mvPosition.z);

    float sizePx = aSize * uPixelRatio * uSizeScale * (320.0 / dist);
    gl_PointSize = clamp(sizePx, 2.0, 180.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const NEBULA_FRAGMENT_SHADER = /* glsl */ `
  ${NOISE_GLSL}

  varying vec3 vColor;
  varying float vAlpha;
  varying float vRotation;
  varying float vSeed;

  void main() {
    if (vAlpha < 0.004) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float dist = length(uv);
    if (dist > 0.5) discard;

    float s = sin(vRotation);
    float c = cos(vRotation);
    vec2 ruv = mat2(c, -s, s, c) * uv;

    // Slightly elongated silky milky cloud structure
    vec2 noiseUv = vec2(ruv.x * 3.1, ruv.y * 4.4) + vec2(vSeed * 19.3, vSeed * 11.7);
    float n = fbm3(noiseUv);
    float n2 = fbm3(noiseUv * 1.9 + vec2(4.2, -2.7));

    float radial = pow(smoothstep(0.5, 0.0, dist), 1.8);
    float cloud = mix(0.55, 1.15, n) * mix(0.75, 1.1, n2);
    float alpha = radial * cloud * vAlpha;

    gl_FragColor = vec4(vColor * alpha, alpha);
  }
`;

export const DUST_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRotation;
  attribute float aSeed;

  uniform float uPixelRatio;
  uniform float uSizeScale;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vRotation;
  varying float vSeed;

  void main() {
    vColor = aColor;
    vRotation = aRotation;
    vSeed = aSeed;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    if (-mvPosition.z <= 0.8) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float dist = max(-mvPosition.z, 1.0);
    vAlpha = aAlpha * smoothstep(0.8, 3.6, -mvPosition.z);

    float sizePx = aSize * uPixelRatio * uSizeScale * (320.0 / dist);
    gl_PointSize = clamp(sizePx, 2.0, 160.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const DUST_FRAGMENT_SHADER = /* glsl */ `
  ${NOISE_GLSL}

  varying vec3 vColor;
  varying float vAlpha;
  varying float vRotation;
  varying float vSeed;

  void main() {
    if (vAlpha < 0.004) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float s = sin(vRotation);
    float c = cos(vRotation);
    vec2 ruv = mat2(c, -s, s, c) * uv;

    // Stretched filament UV so dark lanes read as wispy absorption ribbons
    vec2 stretched = vec2(ruv.x * 0.58, ruv.y * 1.72);
    float dist = length(stretched);
    if (dist > 0.5) discard;

    float n = fbm3(stretched * 5.6 + vec2(vSeed * 23.1, vSeed * 9.7));
    float detail = fbm3(stretched * 11.2 + vec2(-vSeed * 5.4, vSeed * 15.2));
    float wispy = smoothstep(0.24, 0.78, n * 0.7 + detail * 0.4);

    float edge = pow(smoothstep(0.5, 0.04, dist), 1.45);
    float alpha = clamp(edge * wispy * vAlpha, 0.0, 0.92);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(vColor, alpha);
  }
`;

export const CORE_GLOW_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const CORE_GLOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorInner;
  uniform vec3 uColorOuter;
  uniform float uIntensity;
  uniform float uEllipticity;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    p.y *= uEllipticity;
    float r = length(p);
    if (r > 1.0) discard;

    float core = exp(-r * 3.8);
    float halo = 0.35 * exp(-r * 1.4);
    float edgeFade = smoothstep(1.0, 0.52, r);
    float glow = (core + halo) * edgeFade * uIntensity;

    vec3 col = mix(uColorOuter, uColorInner, smoothstep(0.58, 0.0, r));
    gl_FragColor = vec4(col * glow, clamp(glow, 0.0, 1.0));
  }
`;

export const BG_STAR_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vPhase = aPhase;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio, 0.85, 5.5);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const BG_STAR_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r2 = dot(p, p);
    if (r2 > 0.25) discard;

    float core = exp(-r2 * 26.0);
    float halo = exp(-r2 * 7.0) * 0.28;
    float twinkle = 0.88 + 0.12 * sin(uTime * 1.15 + vPhase);

    float alpha = (core + halo) * vAlpha * twinkle;
    gl_FragColor = vec4(vColor * alpha, alpha);
  }
`;
