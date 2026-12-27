// Seeded scene geometry from cosmic_nebula.html.

function lerp3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// Fast deterministic 3D gradient-like value noise for organic 3D filament curl warping
function hash3f(ix, iy, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function noise3D(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3f(ix,   iy,   iz,   seed);
  const n100 = hash3f(ix+1, iy,   iz,   seed);
  const n010 = hash3f(ix,   iy+1, iz,   seed);
  const n110 = hash3f(ix+1, iy+1, iz,   seed);
  const n001 = hash3f(ix,   iy,   iz+1, seed);
  const n101 = hash3f(ix+1, iy,   iz+1, seed);
  const n011 = hash3f(ix,   iy+1, iz+1, seed);
  const n111 = hash3f(ix+1, iy+1, iz+1, seed);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function curlWarp3D(x, y, z) {
  const s1 = 0.16, s2 = 0.38;
  const wx = (noise3D(x * s1, y * s1, z * s1, 17) - 0.5) * 3.4 + (noise3D(x * s2, y * s2, z * s2, 53) - 0.5) * 1.15;
  const wy = (noise3D(x * s1, y * s1, z * s1, 31) - 0.5) * 3.0 + (noise3D(x * s2, y * s2, z * s2, 71) - 0.5) * 1.05;
  const wz = (noise3D(x * s1, y * s1, z * s1, 47) - 0.5) * 2.6 + (noise3D(x * s2, y * s2, z * s2, 97) - 0.5) * 0.90;
  return [x + wx, y + wy, z + wz];
}

export function generateNebulaData(NEBULA_CONFIG, PAL) {
  let seed = 918273;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  }
  function randn() {
    // Fast Box-Muller Gaussian
    const u = Math.max(1e-6, rand());
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v);
  }

  // Define 26 asymmetric sweeping 3D cosmic ribbons & filament ridges across Z = [-6..-88]
  // Concentrated strongly toward right (+X) and upper-right (+Y), continuing beyond screen edges,
  // while leaving left & lower-left ~50% ink-black #020205 negative space!
  const ribbons = [];
  for (let i = 0; i < 26; i++) {
    const zStart = -4.5 - i * 3.2 - rand() * 3.5;
    const zLen   = 11.0 + rand() * 14.0;
    const laneType = i % 5;

    // Asymmetric right / upper-right placement (no centered circles!)
    let baseX, baseY, spreadX, spreadY;
    if (laneType === 0) {
      // Primary sweeping upper-right cosmic arch
      baseX = 4.2 + rand() * 5.8;
      baseY = 2.4 + rand() * 4.4;
      spreadX = 2.6 + rand() * 2.2;
      spreadY = 1.4 + rand() * 1.4;
    } else if (laneType === 1) {
      // Far-right deep towering nebula wall extending off-screen
      baseX = 7.5 + rand() * 6.5;
      baseY = -1.2 + rand() * 5.8;
      spreadX = 3.2 + rand() * 2.6;
      spreadY = 2.4 + rand() * 2.2;
    } else if (laneType === 2) {
      // Delicate high-altitude sweeping veil across upper-right to upper-center
      baseX = 1.4 + rand() * 5.2;
      baseY = 4.2 + rand() * 3.5;
      spreadX = 2.4 + rand() * 1.9;
      spreadY = 0.9 + rand() * 0.9;
    } else if (laneType === 3) {
      // Lower-right trailing dusty blue/indigo wing
      baseX = 5.4 + rand() * 6.0;
      baseY = -3.8 + rand() * 3.0;
      spreadX = 2.5 + rand() * 2.2;
      spreadY = 1.4 + rand() * 1.4;
    } else {
      // Grazing foreground/midground wispy tendril for dramatic 3D camera parallax
      baseX = 2.0 + rand() * 4.2;
      baseY = 0.2 + rand() * 3.4;
      spreadX = 1.4 + rand() * 1.2;
      spreadY = 0.7 + rand() * 0.8;
    }

    // Select 6 ribbons to carry sparing Champagne Gold ionized edges
    const hasGoldRim = (i === 2 || i === 6 || i === 10 || i === 14 || i === 19 || i === 23);
    const paletteBias = rand(); // 0=indigo/violet, 1=dusty blue/violet

    ribbons.push({
      zStart, zLen, baseX, baseY, spreadX, spreadY,
      slopeX: (rand() - 0.35) * 0.38,
      slopeY: (rand() - 0.42) * 0.28,
      curveAmpX: 1.6 + rand() * 2.6,
      curveAmpY: 1.1 + rand() * 2.0,
      curveFreq: 0.18 + rand() * 0.22,
      curvePhase: rand() * 6.283,
      tilt: (rand() - 0.35) * 1.1,
      hasGoldRim,
      paletteBias,
    });
  }

  function evalRibbonPoint(rb, u) {
    const z = rb.zStart - u * rb.zLen;
    const a = u * rb.zLen * rb.curveFreq + rb.curvePhase;
    const x = rb.baseX + u * rb.zLen * rb.slopeX + Math.sin(a) * rb.curveAmpX;
    const y = rb.baseY + u * rb.zLen * rb.slopeY + Math.cos(a * 0.82) * rb.curveAmpY;
    return [x, y, z];
  }

  // --- 1. Generate 360 Depth-Interleaved 3D Volumetric Gas & Dark Dust Sheets ---
  const sheets = [];
  for (let i = 0; i < ribbons.length; i++) {
    const rb = ribbons[i];
    const sheetsPerRibbon = 11;
    for (let j = 0; j < sheetsPerRibbon; j++) {
      const u = (j + rand()) / sheetsPerRibbon;
      const [cx, cy, cz] = evalRibbonPoint(rb, u);
      const ox = randn() * rb.spreadX * 0.62;
      const oy = randn() * rb.spreadY * 0.62;
      const oz = randn() * 1.8;
      const [wx, wy, wz] = curlWarp3D(cx + ox, cy + oy, cz + oz);

      // Keep left negative space clean
      if (wx < -1.8 && wy < 1.8) continue;

      // 28% dark absorbing dust clouds carved inside/in front of glowing gas!
      const isDust = (j % 4 === 1 || j % 7 === 0) ? 1.0 : 0.0;
      const isGold = (!isDust && rb.hasGoldRim && j % 5 === 2) ? 1.0 : 0.0;

      let col, alpha, tile, sizeX, sizeY, rim = 0.0;
      if (isDust > 0.5) {
        col = PAL.indigo;
        alpha = 0.52 + rand() * 0.32;
        tile = 2; // Irregular Bok-globule / dust lane silhouette
        sizeX = 4.5 + rand() * 5.2;
        sizeY = sizeX * (0.45 + rand() * 0.42);
        rim = rb.hasGoldRim ? (0.45 + rand() * 0.45) : (0.12 + rand() * 0.18);
      } else if (isGold > 0.5) {
        col = lerp3(PAL.gold, PAL.lavender, 0.22);
        alpha = 0.14 + rand() * 0.11;
        tile = 1; // Crisp filament silk
        sizeX = 5.0 + rand() * 4.5;
        sizeY = sizeX * (0.40 + rand() * 0.35);
      } else {
        const cBase = lerp3(PAL.indigo, PAL.violet, 0.32 + rand() * 0.58);
        col = lerp3(cBase, PAL.blue, rb.paletteBias * (0.28 + rand() * 0.52));
        if (rand() > 0.78) col = lerp3(col, PAL.lavender, 0.26);
        tile = rand() > 0.45 ? 0 : (rand() > 0.3 ? 1 : 3);
        alpha = tile === 3 ? (0.12 + rand() * 0.10) : (0.18 + rand() * 0.16);
        sizeX = 6.2 + rand() * 7.8;
        sizeY = sizeX * (0.48 + rand() * 0.46);
      }

      sheets.push({
        x: wx, y: wy, z: wz,
        sizeX, sizeY,
        rot: rb.tilt + (rand() - 0.5) * 2.2,
        tile,
        r: col[0], g: col[1], b: col[2], a: alpha,
        isDust, isGold,
        phase: rand() * 6.283,
        rim,
      });
    }
  }

  // --- 2. Generate 115,000 Razor-Sharp 3D Filament, Dust & Star-Nursery Particles ---
  const count = NEBULA_CONFIG.nebula.particleCount;
  const pRaw = new Array(count);
  let written = 0;

  for (let i = 0; i < count; i++) {
    const rb = ribbons[Math.floor(rand() * ribbons.length)];
    const u = rand();
    const [cx, cy, cz] = evalRibbonPoint(rb, u);

    const rPop = rand();
    let kind, spreadMul, size, col, alphaScale;

    if (rPop < 0.44) {
      // 0: Deep velvet micro-dust gas grains (Deep Indigo, Cosmic Violet, Dusty Blue)
      kind = 0.0;
      spreadMul = 1.05;
      size = 0.048 + Math.pow(rand(), 2.2) * 0.095;
      const m = rand();
      const c0 = lerp3(PAL.indigo, PAL.violet, 0.35 + m * 0.65);
      col = lerp3(c0, PAL.blue, rb.paletteBias * (0.35 + rand() * 0.55));
      alphaScale = 0.34 + rand() * 0.26;
    } else if (rPop < 0.78) {
      // 1: Crisp thread-like illuminated cosmic filaments (tight thin sinuous strands!)
      kind = 1.0;
      spreadMul = 0.28 + rand() * 0.16; // Narrow filament core!
      size = 0.032 + Math.pow(rand(), 2.6) * 0.068;
      const hot = Math.pow(rand(), 2.0);
      const cBase = lerp3(PAL.blue, PAL.lavender, 0.35 + rand() * 0.65);
      col = lerp3(cBase, PAL.white, hot * 0.58);
      alphaScale = 0.48 + hot * 0.42;
    } else if (rPop < 0.87 && rb.hasGoldRim) {
      // 2: Sparing Champagne Gold ionized edge rim filaments
      kind = 2.0;
      spreadMul = 0.24;
      size = 0.036 + Math.pow(rand(), 2.4) * 0.072;
      col = lerp3(PAL.gold, PAL.white, Math.pow(rand(), 3.0) * 0.42);
      alphaScale = 0.52 + rand() * 0.38;
    } else {
      // 3: Embedded pinpoint star-cluster & nursery stars inside the filaments!
      kind = 3.0;
      spreadMul = 0.55;
      size = 0.035 + Math.pow(rand(), 5.5) * 0.135;
      const sp = rand();
      if (sp > 0.90) col = PAL.gold;
      else if (sp > 0.62) col = PAL.lavender;
      else if (sp > 0.38) col = PAL.blue;
      else col = PAL.white;
      alphaScale = 0.65 + Math.pow(rand(), 2.0) * 0.55;
    }

    // Anisotropic ribbon cross-section (flat tilted cosmic sheet/thread, not a sphere)
    const cosT = Math.cos(rb.tilt), sinT = Math.sin(rb.tilt);
    const lx = randn() * rb.spreadX * spreadMul;
    const ly = randn() * rb.spreadY * spreadMul * (kind === 1.0 || kind === 2.0 ? 0.55 : 0.85);
    // Offset gold rim slightly to the upper/outer illuminated edge of the ribbon
    const rimShiftX = kind === 2.0 ? rb.spreadX * 0.35 : 0.0;
    const rimShiftY = kind === 2.0 ? rb.spreadY * 0.32 : 0.0;

    const rx = (lx + rimShiftX) * cosT - (ly + rimShiftY) * sinT;
    const ry = (lx + rimShiftX) * sinT + (ly + rimShiftY) * cosT;
    const rz = randn() * (kind === 1.0 ? 0.65 : 1.45);

    const [wx, wy, wz] = curlWarp3D(cx + rx, cy + ry, cz + rz);

    // Preserve ~50% near-black void on the left/lower-left (allow only occasional wispy tendrils & stars)
    if (wx < -2.4 && wy < 1.6 && kind < 2.5) {
      // Push gently right to enrich right-side filament density without creating a hard cutoff
      const shift = 4.8 + rand() * 4.5;
      const nx = wx + shift;
      // Carve organic dark dust cavities where noise dips
      const cav = noise3D(nx * 0.28, wy * 0.28, wz * 0.28, 311);
      const cavAtten = cav < 0.32 ? 0.16 : 1.0;
      pRaw[written++] = {
        x: nx, y: wy, z: wz,
        r: col[0] * alphaScale * cavAtten,
        g: col[1] * alphaScale * cavAtten,
        b: col[2] * alphaScale * cavAtten,
        size, phase: rand(), kind,
      };
      continue;
    }

    // Carve genuine dark dust lanes & organic hollow cavities through the particle field!
    const dustN = noise3D(wx * 0.30, wy * 0.34, wz * 0.26, 233);
    const dustRidge = 1.0 - Math.abs(dustN * 2.0 - 1.0);
    const inDustRift = dustRidge > 0.78 && kind < 2.5;
    const atten = inDustRift ? 0.10 : 1.0;

    pRaw[written++] = {
      x: wx, y: wy, z: wz,
      r: col[0] * alphaScale * atten,
      g: col[1] * alphaScale * atten,
      b: col[2] * alphaScale * atten,
      size, phase: rand(), kind,
    };
  }

  // Sort static 3D particles ONCE by world Z ascending (farthest -Z first)
  // so we can interleave 3D depth bands with dark dust sheets at zero per-frame sort cost!
  pRaw.length = written;
  pRaw.sort((a, b) => a.z - b.z);

  // Build interleaved depth bands (6 Z-slices from farthest to nearest)
  const BANDS = 6;
  const bandRanges = [];
  const perBand = Math.ceil(written / BANDS);
  for (let b = 0; b < BANDS; b++) {
    const start = b * perBand;
    const end = Math.min(written, start + perBand);
    if (start < end) {
      bandRanges.push({
        start,
        count: end - start,
        zMin: pRaw[start].z,
        zMax: pRaw[end - 1].z,
      });
    }
  }

  if (!bandRanges.length) bandRanges.push({ start: 0, count: 0, zMin: 0, zMax: 0 });

  // Pack typed arrays for GPU upload
  const pPos   = new Float32Array(written * 3);
  const pCol   = new Float32Array(written * 3);
  const pSize  = new Float32Array(written);
  const pMeta  = new Float32Array(written * 2);

  for (let i = 0; i < written; i++) {
    const p = pRaw[i];
    pPos[i * 3]     = p.x;
    pPos[i * 3 + 1] = p.y;
    pPos[i * 3 + 2] = p.z;
    pCol[i * 3]     = p.r;
    pCol[i * 3 + 1] = p.g;
    pCol[i * 3 + 2] = p.b;
    pSize[i]        = p.size;
    pMeta[i * 2]    = p.phase;
    pMeta[i * 2 + 1]= p.kind;
  }

  return { sheets, pPos, pCol, pSize, pMeta, bandRanges };
}

export function generateStarData(count, PAL) {
  let seed = 42197;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  }

  const positions = new Float32Array(count * 3);
  const sizes     = new Float32Array(count);
  const colors    = new Float32Array(count * 3);
  const twinkles  = new Float32Array(count);

  const spectral = [
    PAL.white,
    PAL.white,
    PAL.lavender,
    PAL.blue,
    PAL.gold,
  ];

  for (let i = 0; i < count; i++) {
    positions[i * 3]     = rand();
    positions[i * 3 + 1] = rand();
    positions[i * 3 + 2] = rand();

    const r = rand();
    // ~2.8% crisp bright hero stars with 4-point diffraction spikes; rest fine pinpoints
    sizes[i] = r > 0.972 ? (1.72 + rand() * 0.72) : (0.58 + Math.pow(r, 4.6) * 0.98);

    const pick = r > 0.92 ? 4 : Math.floor(rand() * 4);
    const c = spectral[pick];
    colors[i * 3]     = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
    twinkles[i]       = rand();
  }

  return { positions, sizes, colors, twinkles };
}
