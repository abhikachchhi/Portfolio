// Original GLSL from cosmic_nebula.html.

export const FULLSCREEN_VS = `#version 300 es
      const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
      out vec2 vUv;
      void main() {
        vec2 p = POS[gl_VertexID];
        vUv = p * 0.5 + 0.5;
        gl_Position = vec4(p, 0.0, 1.0);
      }
    `;

export const ATLAS_FS = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      const mat2 ROT = mat2(0.80, -0.60, 0.60, 0.80);

      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 6; i++) {
          v += a * vnoise(p);
          p = ROT * p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      float ridged(vec2 p) {
        float v = 0.0, a = 0.55;
        for (int i = 0; i < 5; i++) {
          float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
          v += a * (n * n * n);
          p = ROT * p * 2.12 + vec2(-3.1, 4.7);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec2 cell = floor(vUv * 2.0);
        vec2 local = fract(vUv * 2.0) * 2.0 - 1.0;

        // Irregular organic radial mask (never a clean circle!)
        vec2 wMask = vec2(fbm(local * 2.1 + cell * 7.3) - 0.5, fbm(local * 2.1 + cell * 7.3 + vec2(5.2, 1.3)) - 0.5);
        float r = length(local + wMask * 0.48);
        float radial = smoothstep(0.96, 0.14, r);

        float val = 0.0;
        float ridgeDetail = 0.0;

        if (cell.x < 0.5 && cell.y < 0.5) {
          // Tile 0: Sweeping domain-warped wispy filament gas veil
          vec2 q = local * 2.8 + vec2(1.4, -0.8);
          vec2 warp = vec2(fbm(q), fbm(q + vec2(4.2, 2.7))) - 0.5;
          vec2 q2 = q + warp * 2.4;
          float body = fbm(q2 * 1.15);
          float silk = ridged(vec2(q2.x * 1.4, q2.y * 2.2));
          val = radial * smoothstep(0.24, 0.82, body * 0.72 + silk * 0.46);
          ridgeDetail = radial * pow(clamp(silk, 0.0, 1.0), 1.9);
        } else if (cell.x >= 0.5 && cell.y < 0.5) {
          // Tile 1: Razor-crisp cosmic silk filaments (anisotropic Veil-like strands)
          vec2 q = vec2(local.x * 2.4, local.y * 3.8) + vec2(-2.3, 3.1);
          vec2 warp = vec2(fbm(q * 0.9), fbm(q * 0.9 + vec2(3.1, 6.4))) - 0.5;
          float silk1 = ridged(q + warp * 2.1);
          float silk2 = ridged(ROT * (q * 1.65) - warp * 1.6);
          float threads = pow(clamp(silk1 * 0.62 + silk2 * 0.55, 0.0, 1.0), 1.65);
          val = radial * threads * 1.25;
          ridgeDetail = radial * pow(clamp(silk1 * silk2 * 2.2, 0.0, 1.0), 1.5);
        } else if (cell.x < 0.5 && cell.y >= 0.5) {
          // Tile 2: Sculpted irregular dark dust cloud & sinuous Bok-globule silhouette
          vec2 q = local * 2.6 + vec2(6.1, -3.4);
          vec2 warp = vec2(fbm(q), fbm(q + vec2(2.8, 5.1))) - 0.5;
          float d1 = fbm(q + warp * 2.2);
          float d2 = ridged(q * 1.45 + warp * 1.8);
          float dust = smoothstep(0.30, 0.78, d1 * 0.75 + d2 * 0.35);
          val = smoothstep(0.92, 0.16, r) * dust;
          // Delicate glowing rim around dark dust edges
          ridgeDetail = smoothstep(0.92, 0.42, r) * smoothstep(0.15, 0.55, d2) * smoothstep(0.68, 0.22, dust);
        } else {
          // Tile 3: Soft asymmetric internal stellar glow + fine wispy halo
          vec2 q = local * 2.2 + vec2(-4.2, -1.9);
          float w = fbm(q);
          float core = exp(-dot(local, local) * 3.6) * (0.68 + 0.48 * w);
          val = clamp(core * radial * 1.15, 0.0, 1.0);
          ridgeDetail = val;
        }

        fragColor = vec4(val, ridgeDetail, radial, 1.0);
      }
    `;

export const SHEET_VS = `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aCorner;
      layout(location = 1) in vec3 aPos;
      layout(location = 2) in vec4 aParams; // x=sizeX, y=sizeY, z=rot, w=tileIdx (0..3)
      layout(location = 3) in vec4 aColor;  // rgb=color, a=opacity
      layout(location = 4) in vec4 aMeta;   // x=isDarkDust(0/1), y=isGold(0/1), z=driftPhase, w=rimStrength

      uniform mat4  uViewProj;
      uniform vec3  uCamPos;
      uniform vec3  uCamRight;
      uniform vec3  uCamUp;
      uniform vec3  uCamForward;
      uniform float uTime;
      uniform float uTurbulence;
      uniform float uGasDensity;
      uniform float uDustLanes;
      uniform float uGoldAccent;

      out vec2  vUv;
      out vec3  vColor;
      out float vAlpha;
      out float vIsDust;
      out float vRim;

      void main() {
        // Extremely subtle ancient internal breathing in world space
        float ph = aMeta.z;
        vec3 pos = aPos + vec3(
          sin(uTime * 0.055 + ph) * 0.14,
          cos(uTime * 0.048 + ph * 1.3) * 0.12,
          sin(uTime * 0.040 + ph * 0.7) * 0.10
        ) * uTurbulence;

        vec3 toObj = pos - uCamPos;
        float vz = dot(toObj, uCamForward);

        if (vz < 0.8 || vz > 86.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0;
          return;
        }

        // Gentle rotation of billboard around view axis
        float ang = aParams.z + uTime * 0.008 * uTurbulence * (mod(ph, 2.0) > 1.0 ? 1.0 : -1.0);
        float c = cos(ang), s = sin(ang);
        vec2 rotCorner = vec2(
          aCorner.x * c - aCorner.y * s,
          aCorner.x * s + aCorner.y * c
        ) * vec2(aParams.x, aParams.y);

        vec3 worldPos = pos + uCamRight * rotCorner.x + uCamUp * rotCorner.y;
        gl_Position = uViewProj * vec4(worldPos, 1.0);

        // Atlas UV for tile 0..3 (2x2 grid)
        float tile = floor(aParams.w + 0.5);
        vec2 tileOrigin = vec2(mod(tile, 2.0), floor(tile * 0.5)) * 0.5;
        vUv = tileOrigin + (aCorner * 0.5 + 0.5) * 0.5;

        // Smooth lens near/far fade so crossing through clouds feels seamless
        float nearFade = smoothstep(0.9, 6.2, vz);
        float farFade  = smoothstep(86.0, 52.0, vz);

        float isDust = aMeta.x;
        float isGold = aMeta.y;
        float densityMul = mix(uGasDensity, uDustLanes, isDust);
        densityMul *= mix(1.0, uGoldAccent, isGold);

        vColor = aColor.rgb;
        vAlpha = aColor.a * nearFade * farFade * densityMul;
        vIsDust = isDust;
        vRim = aMeta.w * mix(1.0, uGoldAccent, isGold);
      }
    `;

export const SHEET_FS = `#version 300 es
      precision highp float;

      in vec2  vUv;
      in vec3  vColor;
      in float vAlpha;
      in float vIsDust;
      in float vRim;

      uniform sampler2D uAtlas;
      uniform vec3 uColSpace;
      uniform vec3 uColGold;

      out vec4 fragColor;

      void main() {
        if (vAlpha <= 0.002) discard;
        vec4 tex = texture(uAtlas, vUv);
        float body = tex.r;
        float detail = tex.g;

        if (vIsDust > 0.5) {
          // Dark absorbing dust lane: premultiplied alpha darkens background glow cleanly to #020205!
          float a = clamp(body * vAlpha * 1.18, 0.0, 0.96);
          if (a < 0.004) discard;
          // Delicate backlit ionized edge on select dark dust cliffs
          vec3 edgeTint = mix(vColor, uColGold, 0.50) * detail * vRim * 0.30;
          fragColor = vec4(uColSpace * a + edgeTint * a, a);
        } else {
          // Crisp wispy volumetric gas veil (premultiplied soft additive/screen feel)
          float intensity = (body * 0.72 + detail * 0.62) * vAlpha;
          if (intensity < 0.003) discard;
          vec3 col = vColor * (0.85 + 0.58 * detail);
          // Low alpha lets glowing gas layer richly without washing out behind it
          fragColor = vec4(col * intensity, clamp(intensity * 0.34, 0.0, 0.65));
        }
      }
    `;

export const PARTICLE_VS = `#version 300 es
      precision highp float;

      layout(location = 0) in vec3  aPos;
      layout(location = 1) in vec3  aColor;
      layout(location = 2) in float aSize;     // Intrinsic particle diameter
      layout(location = 3) in vec2  aMeta;     // x=phase, y=kind (0=dust, 1=filament, 2=goldRim, 3=embeddedStar)

      uniform mat4  uViewProj;
      uniform vec3  uCamPos;
      uniform vec3  uCamForward;
      uniform float uProjScale; // viewportHeight * 0.5 / tanHalfFov
      uniform float uDpr;
      uniform float uTime;
      uniform float uTurbulence;
      uniform float uFilamentGain;
      uniform float uGoldAccent;

      out vec3  vColor;
      out float vAlpha;
      out float vKind;

      void main() {
        float ph = aMeta.x;
        float kind = aMeta.y;

        // Ultra-subtle organic world-space shimmer (nebula stays anchored in 3D space)
        vec3 drift = vec3(
          sin(uTime * 0.11 + ph * 6.283),
          cos(uTime * 0.09 + ph * 9.424),
          sin(uTime * 0.07 + ph * 4.112)
        ) * (0.045 * uTurbulence);

        vec3 worldPos = aPos + drift;
        float vz = dot(worldPos - uCamPos, uCamForward);

        if (vz < 0.45 || vz > 88.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          return;
        }

        gl_Position = uViewProj * vec4(worldPos, 1.0);

        // Perspective-scaled ultra-fine point size at full native Retina DPR (zero chunky dots!)
        float perspSize = (aSize * uProjScale) / (vz + 1.4);
        float minPx = (kind > 2.5) ? (1.05 * uDpr) : (0.85 * uDpr);
        float maxPx = (kind > 2.5) ? (3.8 * uDpr)  : (2.8 * uDpr);
        gl_PointSize = clamp(perspSize, minPx, maxPx);

        // Distance-based fine detail reveal: finer dust/micro-filaments emerge smoothly as camera approaches!
        float nearFade = smoothstep(0.45, 2.8, vz);
        float farFade  = smoothstep(88.0, 46.0, vz);
        float proximityReveal = mix(0.66, 1.25, smoothstep(32.0, 5.5, vz));

        float twinkle = (kind > 2.5)
          ? (0.82 + 0.18 * sin(uTime * (1.2 + fract(ph * 13.7) * 2.0) + ph * 62.83))
          : 1.0;

        float gain = uFilamentGain;
        if (kind > 1.5 && kind < 2.5) gain *= uGoldAccent; // Champagne gold rim control

        // Sub-pixel size compensation keeps density smooth & velvety at all distances
        float areaComp = clamp(perspSize / max(gl_PointSize, 0.001), 0.24, 1.0);

        vColor = aColor;
        vAlpha = nearFade * farFade * proximityReveal * twinkle * gain * areaComp;
        vKind  = kind;
      }
    `;

export const PARTICLE_FS = `#version 300 es
      precision highp float;

      in vec3  vColor;
      in float vAlpha;
      in float vKind;

      out vec4 fragColor;

      void main() {
        if (vAlpha <= 0.003) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;

        // Crisp Airy-like PSF for embedded stars; velvety fine dust kernel for gas/filament micro-grains
        float falloff = (vKind > 2.5)
          ? (exp(-r2 * 13.0) * 1.15 + exp(-r2 * 3.8) * 0.24)
          : (exp(-r2 * 5.2) * 0.72 + exp(-r2 * 2.0) * 0.22);

        float alpha = clamp(falloff * vAlpha, 0.0, 1.0);
        if (alpha < 0.004) discard;

        // Slight hot white-lavender core on crisp stars & bright filament crests
        vec3 col = mix(vColor, vec3(0.95, 0.94, 0.99), (vKind > 2.5 ? exp(-r2 * 14.0) * 0.65 : 0.0));
        fragColor = vec4(col * alpha, alpha * 0.16);
      }
    `;

export const STAR_VS = `#version 300 es
      precision highp float;

      layout(location = 0) in vec2  aCorner;
      layout(location = 1) in vec3  aSeedPos;
      layout(location = 2) in float aSize;
      layout(location = 3) in vec3  aColor;
      layout(location = 4) in float aTwinkle;

      uniform vec3  uCamPos;
      uniform vec3  uCamRight;
      uniform vec3  uCamUp;
      uniform vec3  uCamForward;
      uniform float uTanHalfFov;
      uniform float uAspect;
      uniform vec2  uResolution;
      uniform float uDpr;
      uniform float uTime;
      uniform float uStreakFactor;
      uniform float uBrightness;
      uniform vec2 uScreenOffset;

      out vec2  vLocal;
      out vec3  vColor;
      out float vAlpha;
      out float vStreak;
      out float vHasSpikes;

      void main() {
        vec3 boxSize = vec3(62.0, 44.0, 74.0);
        vec3 rel = fract(aSeedPos - (uCamPos / boxSize)) - 0.5;
        vec3 worldRel = rel * boxSize;

        float vx = dot(worldRel, uCamRight);
        float vy = dot(worldRel, uCamUp);
        float vz = dot(worldRel, uCamForward);

        if (vz < 0.6 || vz > 36.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0;
          return;
        }

        vec2 ndc = vec2(
          vx / (vz * uAspect * uTanHalfFov),
          vy / (vz * uTanHalfFov)
        );

        float streakLenWorld = uStreakFactor * (0.8 + 3.4 * (1.0 - vz / 37.0));
        float vzPrev = max(0.32, vz - streakLenWorld);
        vec2 ndcPrev = vec2(
          vx / (vzPrev * uAspect * uTanHalfFov),
          vy / (vzPrev * uTanHalfFov)
        );

        vec2 deltaPx = (ndcPrev - ndc) * 0.5 * uResolution;
        float streakPx = length(deltaPx);
        vec2 dir = streakPx > 0.001 ? deltaPx / streakPx : vec2(1.0, 0.0);
        vec2 perp = vec2(-dir.y, dir.x);

        float distFade = smoothstep(36.5, 18.0, vz) * smoothstep(0.6, 2.8, vz);
        float isHero = (aSize > 1.65) ? 1.0 : 0.0;
        float pxRadius = clamp(aSize * (16.5 * uDpr / (vz + 2.2)), 1.1 * uDpr, (isHero > 0.5 ? 11.5 : 5.5) * uDpr);

        float twinkle = 0.85 + 0.15 * sin(uTime * (1.1 + fract(aTwinkle * 7.3) * 1.7) + aTwinkle * 62.83);

        float halfLen = pxRadius + min(streakPx * 0.55, 150.0 * uDpr);
        float halfWid = pxRadius * mix(1.0, 0.45, clamp(uStreakFactor, 0.0, 1.0));

        vec2 offsetPx = dir * (aCorner.x * halfLen) + perp * (aCorner.y * halfWid);
        vec2 centerPx = ((ndc + uScreenOffset) * 0.5 + 0.5) * uResolution
          + dir * (min(streakPx * 0.28, 75.0 * uDpr));
        vec2 finalNdc = ((centerPx + offsetPx) / uResolution) * 2.0 - 1.0;

        gl_Position = vec4(finalNdc, 0.0, 1.0);
        vLocal = aCorner;
        vColor = aColor;
        float magBoost = 0.55 + smoothstep(0.7, 1.9, aSize) * 0.85;
        vAlpha = distFade * twinkle * uBrightness * magBoost;
        vStreak = clamp(streakPx / (16.0 * uDpr), 0.0, 1.0);
        vHasSpikes = (isHero > 0.5 && uStreakFactor < 0.25) ? 1.0 : 0.0;
      }
    `;

export const STAR_FS = `#version 300 es
      precision highp float;

      in vec2  vLocal;
      in vec3  vColor;
      in float vAlpha;
      in float vStreak;
      in float vHasSpikes;

      out vec4 fragColor;

      void main() {
        if (vAlpha <= 0.002) discard;
        float r2 = dot(vLocal, vLocal);

        // Razor-sharp telescope PSF core + subtle atmospheric halo
        float core = exp(-r2 * 22.0) * 1.25;
        float halo = exp(-r2 * 4.5) * 0.32;

        // Tapered relativistic hyperspeed streak
        float streakCore = exp(-vLocal.y * vLocal.y * 18.0)
          * smoothstep(1.0, -0.35, vLocal.x)
          * smoothstep(-1.0, -0.08, vLocal.x);

        float intensity = mix(core + halo, streakCore * 1.35, vStreak);

        // Crisp 4-point JWST/Hubble optical diffraction spikes on bright hero stars
        if (vHasSpikes > 0.5) {
          float sx = exp(-abs(vLocal.y) * 28.0) * exp(-abs(vLocal.x) * 2.4);
          float sy = exp(-abs(vLocal.x) * 28.0) * exp(-abs(vLocal.y) * 2.4);
          intensity += (sx + sy) * 0.45;
        }

        vec3 col = mix(vColor, vec3(0.95, 0.94, 0.99), clamp(core * 0.80, 0.0, 1.0));
        float outAlpha = clamp(intensity * vAlpha, 0.0, 1.0);
        if (outAlpha < 0.004) discard;
        fragColor = vec4(col * outAlpha, outAlpha * 0.15);
      }
    `;

export const BLOOM_EXTRACT_FS = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uScene;
      void main() {
        vec3 c = texture(uScene, vUv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float knee = smoothstep(0.24, 0.85, lum);
        fragColor = vec4(c * knee, 1.0);
      }
    `;

export const BLUR_FS = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uTex;
      uniform vec2 uDir;
      void main() {
        vec2 texel = uDir / vec2(textureSize(uTex, 0));
        vec3 sum = texture(uTex, vUv).rgb * 0.227027;
        sum += texture(uTex, vUv + texel * 1.3846).rgb * 0.316216;
        sum += texture(uTex, vUv - texel * 1.3846).rgb * 0.316216;
        sum += texture(uTex, vUv + texel * 3.2307).rgb * 0.070270;
        sum += texture(uTex, vUv - texel * 3.2307).rgb * 0.070270;
        fragColor = vec4(sum, 1.0);
      }
    `;

export const FINAL_COMPOSITE_FS = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uScene;
      uniform sampler2D uBloom;
      uniform float uBloomStrength;
      uniform vec3 uColSpace;

      vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec3 sharp = texture(uScene, vUv).rgb;
        vec3 glow  = texture(uBloom, vUv).rgb;
        vec3 col   = sharp + glow * uBloomStrength;

        // Filmic curve preserves tack-sharp stars and deep #020205 negative space
        col = aces(col);
        col = max(col, uColSpace);

        // Gentle edge vignette
        vec2 ndc = vUv * 2.0 - 1.0;
        float vig = 1.0 - dot(ndc * vec2(0.45, 0.52), ndc * vec2(0.45, 0.52)) * 0.25;
        col *= clamp(vig, 0.70, 1.0);

        // Micro-dither eliminates 8-bit gradient banding without any visible grain
        col += (hash12(gl_FragCoord.xy) - 0.5) * (0.45 / 255.0);
        fragColor = vec4(col, 1.0);
      }
    `;
