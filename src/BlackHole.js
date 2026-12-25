// Position and size use viewport fractions. Disk radii use half the resting diameter.
export const BLACK_HOLE_OPTIONS = {
  horizontalPosition: 0.65, //0.55
  verticalPosition: 0.4, //0.40
  size: 0.20, //0.20
  minDiameter: 180, // CSS pixels
  maxDiameter: 760,
  shadowRadius: 0.215,
  diskInnerRadius: 0.255,
  diskOuterRadius: 1.7, //1.06
  diskInclinationDegrees: 8, // Degrees above edge-on
  diskTiltDegrees: 8, // Counterclockwise from horizontal
  diskHalfOpeningDegrees: 0.85, // Half-thickness of the emitting gas layer
  diskRotationSpeed: 1.15, // Radians per second at the inner edge
  orbitalSpeedMultiplier: 1.0,
  differentialRotationStrength: 1.0, // 0 is a shared angular speed, 1 is Keplerian
  orbitalTextureBands: 9,
  textureDetail: 0.64,
  filamentDensity: 88, // Fine lanes across the disk's radial span
  filamentSharpness: 0.74,
  textureContrast: 0.57,
  angularBrightnessVariation: 1,
  luminousFilamentContrast: 0.7,
  luminousStructureDensity: 8, // Number of highlighted orbital tracks
  luminousStructureLength: 0.1, // Fraction of a full orbit occupied by a streak
  luminousStructureWidth: 0.009, // Half-width as a fraction of the disk's radial span
  turbulenceIntensity: 0.88,
  turbulenceEvolutionSpeed: 0.28,
  diskBrightness: 1.04,
  dopplerStrength: 0.27,
  exposure: 1.24,
  secondaryImageIntensity: 0.042,
  photonRingIntensity: 0.09,
  rimColor: '#EEF3FF',
  rimGlowColor: '#A395EE',
  rimIntensity: 1.85,
  rimGlowIntensity: 0.32,
  rimWidth: 0.020, // Relative to the shadow radius
  rimGlowWidth: 0.17,
  glowIntensity: 0.23,
  atmosphereBlend: 0.28, // Light contributed by the upper and lower gas layer
  outerEdgeSoftness: 0.46, // Fraction of the radial span used for the outer taper
  starLensingStrength: 0.74,
  starLensingDepthVariation: 0.22,
  starFadeStartRadius: 1.05, // Radii in multiples of the rendered shadow radius
  nearStarFadeRadius: 1.60,
  distantStarFadeRadius: 2.25,
  diskStarOcclusion: 0.92,
  diskHighlightColor: '#F5F2FF',
  diskInnerColor: '#D8CCFF',
  diskMidColor: '#B29AE7',
  diskOuterColor: '#8E72C2',
  surroundingGlowColor: '#302340',
  initialScale: 0.83,
  approachDuration: 6.5, // Seconds
  desktopPixelBudget: 1250000,
  mobilePixelBudget: 650000,
  quality: 'auto' // 'auto', 'low', 'medium', or 'high'
};

const QUALITY = {
  low: { impacts: 513, angles: 193, images: 2 },
  medium: { impacts: 769, angles: 257, images: 3 },
  high: { impacts: 1025, angles: 385, images: 3 }
};
const MAX_ANGLE = Math.PI * 3;
// In units of the critical impact parameter, one Schwarzschild mass is 1/(3 sqrt(3)).
const MASS = 1 / (3 * Math.sqrt(3));
const HORIZON_INVERSE_RADIUS = 1 / (2 * MASS);
const acceleration = u => 3 * MASS * u * u - u;

const colorInLinearLight = hex => [1, 3, 5].map(index => {
  const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});
const palette = [
  BLACK_HOLE_OPTIONS.diskHighlightColor,
  BLACK_HOLE_OPTIONS.diskInnerColor,
  BLACK_HOLE_OPTIONS.diskMidColor,
  BLACK_HOLE_OPTIONS.diskOuterColor,
  BLACK_HOLE_OPTIONS.surroundingGlowColor
].flatMap(colorInLinearLight);
const rimColors = [BLACK_HOLE_OPTIONS.rimColor, BLACK_HOLE_OPTIONS.rimGlowColor].flatMap(colorInLinearLight);

export function createBlackHoleRays(gl, mobile) {
  const options = BLACK_HOLE_OPTIONS;
  const quality = QUALITY[options.quality] ?? (mobile ? QUALITY.low : QUALITY.high);
  const { angles, impacts, images } = quality;
  const step = MAX_ANGLE / (angles - 1);
  const reach = Math.max(options.diskOuterRadius * 1.24, options.shadowRadius * 1.5);
  const maxImpact = reach / options.shadowRadius;
  // R stores 1/r along the ray. G at angle zero stores the angle at which the ray escapes.
  const table = new Float32Array(angles * impacts * 2);

  for (let row = 0; row < impacts; row++) {
    const distanceFromCritical = 2 * row / (impacts - 1) - 1;
    const curve = distanceFromCritical * distanceFromCritical;
    const impact = distanceFromCritical < 0 ? 1 - curve : 1 + curve * (maxImpact - 1);
    const first = row * angles * 2;
    let u = 0;
    let slope = 1 / Math.max(impact, 0.001);

    // Integrate the Schwarzschild null orbit in its ray plane with fourth-order Runge–Kutta.
    for (let col = 1; col < angles; col++) {
      const a = acceleration(u);
      const slopeB = slope + 0.5 * step * a;
      const b = acceleration(u + 0.5 * step * slope);
      const slopeC = slope + 0.5 * step * b;
      const c = acceleration(u + 0.5 * step * slopeB);
      const slopeD = slope + step * c;
      const d = acceleration(u + step * slopeC);
      const next = u + step * (slope + 2 * slopeB + 2 * slopeC + slopeD) / 6;
      slope += step * (a + 2 * b + 2 * c + d) / 6;

      const index = first + col * 2;
      if (next <= 0) {
        table[first + 1] = step * (col - 1 + u / (u - next));
        break;
      }
      if (next >= HORIZON_INVERSE_RADIUS) {
        // Captured rays stay inside the inner disk edge for all remaining angles.
        for (let i = index; i < first + angles * 2; i += 2) table[i] = HORIZON_INVERSE_RADIUS;
        break;
      }
      u = next;
      table[index] = u;
    }
  }

  const texture = gl.createTexture();
  if (!texture) return null;

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, angles, impacts, 0, gl.RG, gl.FLOAT, table);
  return { texture, reach, images };
}

export function setBlackHoleUniforms(gl, u, rays, width, height, pixelRatio, time, skipApproach,
  {
    blackHoleApproachProgress = 0,
    blackHoleShadowFill = 0,
    blackHoleCrossingProgress = 0,
    shadowOverscan = 1
  } = {}, farthestCorner = 0) {
  if (!rays) {
    gl.uniform2f(u.uHoleScale, 0, 0);
    return;
  }

  const options = BLACK_HOLE_OPTIONS;
  const maxDiameter = Math.min(options.maxDiameter, width * 0.88, height * 0.8);
  const minDiameter = Math.min(options.minDiameter, maxDiameter);
  const diameter = Math.min(maxDiameter, Math.max(minDiameter, width * options.size));
  const approach = skipApproach ? 1 : Math.min(1, time / Math.max(0.001, options.approachDuration));
  const apparentScale = 1 - (1 - options.initialScale) * (1 - approach) ** 3;
  const cruiseRadius = diameter * apparentScale * pixelRatio / 2;
  // Scale the same projection used by the disk, lensing and star exclusion.
  const approachRadius = Math.min(width, height) * blackHoleShadowFill * pixelRatio / (2 * options.shadowRadius);
  // Include the shadow's one-pixel antialias band beyond the farthest corner.
  const coveringRadius = (farthestCorner * shadowOverscan + 2) / options.shadowRadius;
  const targetRadius = approachRadius + Math.max(0, coveringRadius - approachRadius) * blackHoleCrossingProgress;
  const radius = Math.max(1, cruiseRadius + Math.max(0, targetRadius - cruiseRadius) * blackHoleApproachProgress);
  const elevation = options.diskInclinationDegrees * Math.PI / 180;
  const tilt = options.diskTiltDegrees * Math.PI / 180;

  gl.uniform2f(u.uHoleScale, radius, 1 / radius);
  gl.uniform4f(u.uHoleGeometry, options.shadowRadius, options.diskInnerRadius, options.diskOuterRadius, rays.reach);
  gl.uniform4f(u.uHoleOrientation, Math.sin(elevation), Math.cos(elevation), Math.sin(tilt), Math.cos(tilt));
  gl.uniform4f(u.uHoleFlow, options.diskRotationSpeed * options.orbitalSpeedMultiplier, options.turbulenceIntensity, options.turbulenceEvolutionSpeed, time);
  gl.uniform4f(u.uGasLayer, options.differentialRotationStrength, options.orbitalTextureBands, options.textureDetail, options.diskHalfOpeningDegrees * Math.PI / 180);
  gl.uniform4f(u.uGasFilaments, options.filamentDensity, options.filamentSharpness, options.textureContrast, options.outerEdgeSoftness);
  gl.uniform4f(u.uGasStructures, options.angularBrightnessVariation, options.luminousFilamentContrast, options.luminousStructureDensity, options.luminousStructureLength);
  gl.uniform1f(u.uGasStreakWidth, options.luminousStructureWidth);
  gl.uniform1f(u.uGasAtmosphereBlend, options.atmosphereBlend);
  gl.uniform4f(u.uHoleLighting, options.diskBrightness, options.dopplerStrength, options.exposure, options.glowIntensity);
  gl.uniform4f(u.uHoleImages, options.secondaryImageIntensity, options.photonRingIntensity, options.starLensingStrength, options.starLensingDepthVariation);
  gl.uniform4f(u.uHoleStarVisibility, options.starFadeStartRadius, options.nearStarFadeRadius, options.distantStarFadeRadius, options.diskStarOcclusion);
  gl.uniform3fv(u.uHolePalette, palette);
  gl.uniform4f(u.uHoleRim, options.rimIntensity, options.rimGlowIntensity, options.rimWidth, options.rimGlowWidth);
  gl.uniform3fv(u.uHoleRimColors, rimColors);
  gl.uniform1i(u.uHoleRays, 0);
  gl.uniform1i(u.uHoleImageCount, rays.images);
}

export const BLACK_HOLE_GLSL = `
uniform highp sampler2D uHoleRays;
uniform int uHoleImageCount;
uniform vec2 uHoleScale;
uniform vec4 uHoleGeometry;
uniform vec4 uHoleOrientation;
uniform vec4 uHoleFlow;
uniform vec4 uGasLayer;
uniform vec4 uGasFilaments;
uniform vec4 uGasStructures;
uniform float uGasStreakWidth;
uniform float uGasAtmosphereBlend;
uniform vec4 uHoleLighting;
uniform vec4 uHoleImages;
uniform vec4 uHoleStarVisibility;
uniform vec3 uHolePalette[5];
uniform vec4 uHoleRim;
uniform vec3 uHoleRimColors[2];

const float HOLE_PI = 3.14159265359;
const float HOLE_MAX_ANGLE = ${MAX_ANGLE};

vec2 holeCoordinates(vec2 pixel) {
  return (pixel - uFocal * uResolution) * uHoleScale.y;
}

float holeRayRow(float impact) {
  float b = impact / uHoleGeometry.x;
  float maxB = uHoleGeometry.w / uHoleGeometry.x;
  float offset = b < 1.0 ? -sqrt(1.0 - b) : sqrt((b - 1.0) / (maxB - 1.0));
  return (0.5 + 0.5 * offset) * float(textureSize(uHoleRays, 0).y - 1);
}

vec3 holeRaySample(float row, float angle) {
  ivec2 last = textureSize(uHoleRays, 0) - 1;
  vec2 sampleAt = clamp(vec2(angle / HOLE_MAX_ANGLE * float(last.x), row), vec2(0.0), vec2(last));
  ivec2 lo = ivec2(sampleAt);
  ivec2 hi = min(lo + 1, last);
  vec2 weight = fract(sampleAt);
  float a = texelFetch(uHoleRays, lo, 0).r;
  float b = texelFetch(uHoleRays, ivec2(hi.x, lo.y), 0).r;
  float c = texelFetch(uHoleRays, ivec2(lo.x, hi.y), 0).r;
  float d = texelFetch(uHoleRays, hi, 0).r;
  float lower = mix(a, b, weight.x);
  float upper = mix(c, d, weight.x);
  // The other channels are derivatives with respect to angle and impact table indices.
  return vec3(mix(lower, upper, weight.y), mix(b - a, d - c, weight.y), upper - lower);
}

vec2 holeStarDeflection(vec2 point, float impact, float row) {
  int lo = int(row);
  int hi = min(lo + 1, textureSize(uHoleRays, 0).y - 1);
  float a = texelFetch(uHoleRays, ivec2(0, lo), 0).g;
  float b = texelFetch(uHoleRays, ivec2(0, hi), 0).g;
  float angle = mix(a > 0.0 ? a : HOLE_MAX_ANGLE, b > 0.0 ? b : HOLE_MAX_ANGLE, fract(row));
  float falloff = 1.0 - smoothstep(uHoleGeometry.z * 0.48, uHoleGeometry.w, impact);
  // The distant-star remap is deliberately soft around the unresolved critical curve.
  float coreFade = smoothstep(uHoleGeometry.x, uHoleGeometry.x * 1.27, impact);
  float offset = min(0.26, max(0.0, angle - HOLE_PI) * 0.12) * falloff * coreFade * uHoleImages.z;
  return -point / max(impact, 0.001) * offset * uHoleScale.x;
}

float visibleStarFraction(float impact, float depth, float gasCoverage) {
  float start = max(1.0, uHoleStarVisibility.x) * uHoleGeometry.x;
  float end = mix(uHoleStarVisibility.z, uHoleStarVisibility.y, depth) * uHoleGeometry.x;
  float clearance = smoothstep(start, max(end, start + max(uHoleScale.y, 0.0001)), impact);
  float diskOpacity = clamp(uHoleStarVisibility.w * gasCoverage, 0.0, 1.0);
  return clearance * (1.0 - diskOpacity * mix(1.0, 0.35, depth));
}

float gasHash(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float gasNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 f = fract(point);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(gasHash(cell), gasHash(cell + vec2(1.0, 0.0)), f.x),
    mix(gasHash(cell + vec2(0.0, 1.0)), gasHash(cell + vec2(1.0)), f.x),
    f.y
  );
}

float orbitalAngularVelocity(float radius) {
  float keplerian = pow(clamp(uHoleGeometry.y / max(radius, 0.001), 0.0, 1.0), 1.5);
  float differential = mix(1.0, keplerian, clamp(uGasLayer.x, 0.0, 1.0));
  return clamp(uHoleFlow.x, -3.0, 3.0) * differential;
}

float filteredStreakProfile(float distance, float width, float pixelSpread) {
  float filteredWidth = length(vec2(width, pixelSpread));
  float x = distance / filteredWidth;
  return width / filteredWidth * exp(-0.5 * x * x);
}

float luminousStreak(float angle, float diskRadius, float radialFootprint) {
  float count = round(clamp(uGasStructures.z, 0.0, 16.0));
  if (count < 1.0 || uGasStructures.w <= 0.0 || uGasStreakWidth <= 0.0) return 0.0;

  float span = uHoleGeometry.z - uHoleGeometry.y;
  float track = min(floor(pow(clamp(diskRadius, 0.0, 1.0), 0.78) * count), count - 1.0);
  float seed = gasHash(vec2(track, 31.7));
  float trackRadius = pow((track + mix(0.37, 0.63, seed)) / count, 1.0 / 0.78);
  float distance = (diskRadius - trackRadius) * span;
  float halfWidth = min(uGasStreakWidth, 0.08 / count) * span * mix(0.74, 1.18, seed);
  float pixelSpread = 0.289 * radialFootprint;
  float radialReach = 3.6 * length(vec2(halfWidth, pixelSpread));
  if (abs(distance) >= radialReach) return 0.0;

  float radius = uHoleGeometry.y + trackRadius * span;
  float angularSpeed = orbitalAngularVelocity(radius);
  float start = gasHash(vec2(track, 13.1));
  float turn = fract(angle / (2.0 * HOLE_PI) - uHoleFlow.w * angularSpeed / (2.0 * HOLE_PI) - start + 0.5) - 0.5;
  float direction = angularSpeed < 0.0 ? -1.0 : 1.0;
  float along = turn * direction;
  float arcLength = min(0.53, uGasStructures.w * mix(0.63, 1.24, seed));
  float end = arcLength * (along < 0.0 ? 0.73 : 0.27);
  float progress = abs(along) / max(end, 0.0001);
  if (progress >= 1.13) return 0.0;

  // Fade the head and let a wider, dimmer wake keep flowing on the same orbit.
  float time = uHoleFlow.w * uHoleFlow.z;
  float turbulence = gasNoise(vec2(along / arcLength * 5.1 + track * 2.7, time * 0.32 + seed * 17.0));
  float envelope = exp2(-2.65 * progress * progress) * (1.0 - smoothstep(0.78, 1.13, progress));
  float coreWidth = halfWidth * mix(0.64, 0.39, progress) * mix(0.84, 1.13, turbulence);
  float core = filteredStreakProfile(distance, coreWidth, pixelSpread);
  float wake = filteredStreakProfile(distance, coreWidth * 1.85, pixelSpread);
  float wakeWeight = mix(0.17, 0.39, smoothstep(0.0, 0.78, -along / arcLength));
  float life = 0.5 + 0.5 * sin(time * mix(0.48, 1.1, seed) + seed * 19.0);
  return mix(core, wake, wakeWeight) * envelope * mix(0.72, 1.08, turbulence) * mix(0.76, 1.0, life);
}

vec3 gasAtOrbitalBand(float angle, float radius, float band, float lane) {
  float phase = angle - mod(uHoleFlow.w * orbitalAngularVelocity(radius), 2.0 * HOLE_PI);
  vec2 wind = vec2(cos(phase), sin(phase));
  vec2 seed = vec2(21.7, 37.2) + band * vec2(0.72, -0.53);
  float cloud = gasNoise(wind * 2.3 + seed);
  float filament = gasNoise(wind * 6.4 + seed + vec2(1.9 * cloud, 0.0));
  float detail = clamp(uGasLayer.z, 0.0, 1.0);
  float knots = smoothstep(0.47, 0.85, filament) * smoothstep(0.24, 0.78, cloud);
  float shimmer = sin(uHoleFlow.w * uHoleFlow.z + band * 1.17 + filament * 6.1);
  float stream = mix(cloud, filament, 0.54 * detail) + detail * knots * (0.30 + 0.10 * shimmer);
  float seedLane = gasHash(vec2(lane, 29.0));
  float arc = sin(phase * (2.0 + floor(seedLane * 4.0)) + seedLane * 2.0 * HOLE_PI);
  float knotsAlongLane = sin(phase * 7.0 - seedLane * 19.0);
  float continuity = smoothstep(-0.55, 0.57, 0.72 * arc + 0.28 * knotsAlongLane);
  return vec3(cloud, clamp(stream, 0.0, 1.0), continuity);
}

vec3 orbitingGas(float angle, float radius, float lane) {
  float inner = max(uHoleGeometry.y, 0.001);
  float ratio = max(1.001, uHoleGeometry.z / inner);
  float intervals = clamp(round(uGasLayer.y), 2.0, 16.0) - 1.0;
  float station = clamp(log(radius / inner) / log(ratio), 0.0, 1.0) * intervals;
  float lower = floor(station);
  float upper = min(lower + 1.0, intervals);
  float lowerRadius = inner * pow(ratio, lower / intervals);
  float upperRadius = inner * pow(ratio, upper / intervals);
  // Blend adjacent orbits using fixed radial weights. Only the angular sample moves.
  vec3 lowGas = gasAtOrbitalBand(angle, lowerRadius, lower, lane);
  vec3 highGas = gasAtOrbitalBand(angle, upperRadius, upper, lane);
  return mix(lowGas, highGas, smoothstep(0.0, 1.0, fract(station)));
}

float filamentCoordinate(float phase) {
  return phase + 0.22 * sin(phase * 0.41) + 0.13 * sin(phase * 1.7);
}

float filamentProfile(float phase, float phaseFootprint, float sharpness, float gas) {
  // Lane centres are fixed in radius. Orbiting gas controls their widths and interruptions.
  float irregularPhase = filamentCoordinate(phase);
  float lane = floor(irregularPhase + 0.5);
  float seed = gasHash(vec2(lane, 5.0));
  float halfWidth = mix(0.10, 0.24, seed) * mix(0.80, 1.24, gas);
  float edge = max(0.017, 0.5 * phaseFootprint + 0.13 * (1.0 - sharpness));
  float offset = abs(irregularPhase - lane);
  float ridge = 1.0 - smoothstep(halfWidth - edge, halfWidth + edge, offset);
  float resolved = 1.0 - smoothstep(0.40, 1.10, phaseFootprint);
  float laneBrightness = mix(0.64, 1.0, seed);
  return mix(2.0 * halfWidth * 0.82, ridge * laneBrightness, resolved);
}

vec4 sampleOrbitingGas(vec3 point, float radius, float radialFootprint, float weight) {
  float inner = uHoleGeometry.y;
  float outer = uHoleGeometry.z;
  float span = max(outer - inner, 0.001);
  float distanceFromInner = (radius - inner) / span;
  if (distanceFromInner <= 0.0 || distanceFromInner >= 1.10) return vec4(0.0);

  float filaments = max(1.0, uGasFilaments.x);
  float frequency = filaments / span;
  float footprint = radialFootprint * frequency * 1.25;
  float phase = distanceFromInner * filaments;
  float lane = floor(filamentCoordinate(phase) + 0.5);
  vec2 orbit = vec2(point.x, dot(point.yz, vec2(-uHoleOrientation.x, uHoleOrientation.y)));
  float angle = atan(orbit.y, orbit.x);
  vec3 gas = orbitingGas(angle, radius, lane);
  float turbulence = clamp(uHoleFlow.y, 0.0, 1.0);
  float sharpness = clamp(uGasFilaments.y, 0.0, 1.0);
  float breaks = mix(0.70, smoothstep(0.15, 0.74, gas.y), turbulence);
  float laneBreak = mix(1.0, mix(0.16, 1.0, gas.z), turbulence);
  float fine = filamentProfile(phase, footprint, sharpness, gas.y) * laneBreak;
  float broad = filamentProfile(phase * 0.34 + 6.9, footprint * 0.34, sharpness, gas.y);
  float streams = mix(broad, fine, 0.73 * (1.0 - smoothstep(0.55, 1.15, footprint)));
  float cloud = mix(0.65, mix(0.46, 0.82, gas.x), turbulence);
  float textureGain = 1.0 + clamp(uGasFilaments.z, 0.0, 1.0) * (streams * breaks * 2.5 - 0.61);
  float density = cloud * textureGain;

  float edge = smoothstep(0.0, 0.045, distanceFromInner);
  float taper = clamp(uGasFilaments.w, 0.01, 1.0);
  float body = edge * (1.0 - smoothstep(1.0 - taper, 1.0, distanceFromInner));
  float temperature = exp(-2.8 * distanceFromInner);
  float hotspot = streams * breaks * temperature;
  vec3 color = mix(uHolePalette[1], uHolePalette[2], smoothstep(0.06, 0.54, distanceFromInner));
  color = mix(color, uHolePalette[3], smoothstep(0.39, 0.93, distanceFromInner));
  float whiteCore = 0.73 * exp(-1.72 * distanceFromInner) + 0.38 * hotspot;
  color = mix(color, uHolePalette[0], clamp(whiteCore, 0.0, 1.0));

  float beta = uHoleLighting.y * sqrt(inner / radius);
  float lineOfSight = -point.x * uHoleOrientation.y / radius;
  float doppler = sqrt(1.0 - beta * beta) / max(0.1, 1.0 - beta * lineOfSight);
  float beam = pow(doppler, 2.7) * uHoleLighting.x;
  float intensity = beam * density * (0.19 + 1.05 * temperature);
  float haze = edge * (1.0 - smoothstep(0.62, 1.10, distanceFromInner)) * density * uHoleLighting.w;
  float streak = luminousStreak(angle, distanceFromInner, radialFootprint);
  float contrast = clamp(uGasStructures.x, 0.0, 1.0) * max(0.0, uGasStructures.y);
  float streakLight = streak * contrast * beam * (0.85 + 1.35 * temperature);
  vec3 radiance = (color * intensity + mix(color, uHolePalette[0], 0.68) * streakLight) * body + uHolePalette[4] * haze;
  return vec4(radiance * weight, body * (0.20 + 0.45 * density) * weight);
}

vec4 gasAlongRay(float row, vec2 axis, float angle, vec2 rowGradient, vec2 angleGradient, float weight) {
  vec3 ray = holeRaySample(row, angle);
  float radius = uHoleGeometry.x / max(ray.x, 0.0001);
  if (radius <= uHoleGeometry.y || radius >= uHoleGeometry.z * 1.10) return vec4(0.0);
  // Apply the chain rule through the geodesic lookup to filter projected lanes.
  // This stays defined even when adjacent fragments hit different parts of the disk.
  vec2 radiusGradient = -(radius / ray.x) * (ray.y * angleGradient + ray.z * rowGradient);
  float radialFootprint = length(radiusGradient) * uHoleScale.y;
  return sampleOrbitingGas(vec3(axis * sin(angle), cos(angle)) * radius, radius, radialFootprint, weight);
}

vec2 inDiskFrame(vec2 direction) {
  mat2 tilt = mat2(uHoleOrientation.w, -uHoleOrientation.z, uHoleOrientation.z, uHoleOrientation.w);
  return tilt * direction;
}

// Every image is another intersection of the same bent ray with the same gas plane.
vec4 traceAccretionDisk(vec2 screen, float impact, float row) {
  if (impact < 0.0001) return vec4(0.0);
  vec2 axis = inDiskFrame(screen / impact);
  float firstAngle = atan(uHoleOrientation.x, -uHoleOrientation.y * axis.y);
  float incidence = length(vec2(uHoleOrientation.x, uHoleOrientation.y * axis.y));
  float spread = min(0.16, uGasLayer.w / max(incidence, 0.05));
  vec2 tableExtent = vec2(textureSize(uHoleRays, 0) - 1);
  float b = impact / uHoleGeometry.x;
  float impactRange = b < 1.0 ? 1.0 : uHoleGeometry.w / uHoleGeometry.x - 1.0;
  float rowSlope = 0.25 * tableExtent.y / (uHoleGeometry.x * sqrt(max(abs(b - 1.0) * impactRange, 0.0001)));
  vec2 rowGradient = rowSlope * axis;
  float angleSlope = uHoleOrientation.x * uHoleOrientation.y / max(incidence * incidence * impact, 0.0001);
  vec2 angleGradient = (vec2(0.0, 1.0) - axis.y * axis) * (angleSlope * tableExtent.x / HOLE_MAX_ANGLE);
  vec4 gas = vec4(0.0);

  for (int image = 0; image < 3; image++) {
    if (image >= uHoleImageCount) break;
    float angle = firstAngle + float(image) * HOLE_PI;
    float weight = image == 0 ? 1.0 : (image == 1 ? uHoleImages.x : uHoleImages.y);
    if (image > 0) {
      float fromCriticalRay = impact - uHoleGeometry.x;
      weight *= smoothstep(-0.1, 1.25, fromCriticalRay / uHoleScale.y);
    }
    float atmosphere = clamp(uGasAtmosphereBlend, 0.0, 1.0);
    int taps = image == 0 && spread > 0.002 && atmosphere > 0.0 ? 3 : 1;
    vec4 layer = vec4(0.0);
    // Sample the thin emitting atmosphere without duplicating the shader's gas evaluation.
    for (int tap = 0; tap < taps; tap++) {
      float offset = tap == 0 ? 0.0 : (tap == 1 ? -spread : spread);
      float contribution = taps == 1 ? 1.0 : (tap == 0 ? 1.0 - atmosphere : atmosphere * 0.5);
      layer += gasAlongRay(row, axis, angle + offset, rowGradient, angleGradient, weight * contribution);
    }
    gas += layer * (1.0 - gas.a);
  }
  return gas;
}

vec3 shadowRimLight(vec2 point, float impact, float gasCoverage) {
  float shadow = uHoleGeometry.x;
  float pixel = uHoleScale.y / shadow;
  float edge = impact / shadow - 1.012;
  float coreWidth = max(0.0001, uHoleRim.z);
  float filteredWidth = length(vec2(coreWidth, 0.289 * pixel));
  float glowWidth = max(uHoleRim.w, filteredWidth);
  float reach = 3.4 * glowWidth;
  if (impact < 0.0001 || abs(edge) >= reach) return vec3(0.0);

  // A bright far-side arc and a faint underside, partially obscured by the disk.
  vec2 axis = inDiskFrame(point / impact);
  float upperArc = smoothstep(-0.27, 0.46, axis.y);
  float azimuth = mix(0.085, 1.0, upperArc) * mix(0.69, 1.08, 0.5 - 0.5 * axis.x);
  float transmission = 1.0 - 0.92 * smoothstep(0.08, 0.62, gasCoverage);

  float coreDistance = edge / filteredWidth;
  float core = exp(-0.5 * coreDistance * coreDistance) * coreWidth / filteredWidth;
  float glowDistance = edge / (glowWidth * (edge < 0.0 ? 0.77 : 1.0));
  float glow = exp(-0.5 * glowDistance * glowDistance);
  float falloff = 1.0 - smoothstep(2.35 * glowWidth, reach, abs(edge));
  vec3 light = uHoleRimColors[0] * core * uHoleRim.x + uHoleRimColors[1] * glow * uHoleRim.y;
  return light * azimuth * transmission * falloff;
}

vec3 displayGas(vec3 linearLight) {
  float peak = max(max(linearLight.r, linearLight.g), linearLight.b);
  // Compress intensity without clipping individual channels, then encode for the sRGB canvas.
  vec3 mapped = linearLight * ((1.0 - exp(-peak * uHoleLighting.z)) / max(peak, 0.00001));
  return mix(mapped * 12.92, 1.055 * pow(mapped, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), mapped));
}
`;
