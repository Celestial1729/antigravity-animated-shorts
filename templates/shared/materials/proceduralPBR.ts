/**
 * Universal Offline Procedural PBR Texture & Surface Material Factory
 * -------------------------------------------------------------------
 * Generates deterministic, seamless tileable CanvasTexture PBR sets (albedo `map`,
 * linear `roughnessMap`, optional linear `metalnessMap`, Sobel-derived tangent-space
 * `normalMap`, and optional `alphaMap`) completely offline with zero external URLs.
 *
 * Enforces core Three.js PBR invariants automatically:
 *  - `wrapS = wrapT = THREE.RepeatWrapping` and max renderer anisotropy
 *  - `THREE.SRGBColorSpace` ONLY on `map` (albedo); `THREE.NoColorSpace` (linear) on
 *    `normalMap`, `roughnessMap`, `metalnessMap`, and `alphaMap`
 *  - Lit `THREE.MeshStandardMaterial` output so directional raking lights and normal/roughness
 *    maps carve real surface relief (never flat unlit solid-color fills)
 *  - World-dimension UV repeat scaling helpers to eliminate stretched or blurry smears
 *
 * Applies universally to any 3D animated short regardless of setting, era, or time of day.
 */
import * as THREE from "three";

export const NOINK_LAYER = 3;

// ============================================================================
// 1. DETERMINISTIC SEEDED NOISE & SEAMLESS PERIODIC GENERATORS
// ============================================================================

export function seededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2Periodic(ix: number, iy: number, px: number, py: number, seed: number): number {
  const x = ((ix % px) + px) % px;
  const y = ((iy % py) + py) % py;
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Seamless periodic 2D value noise on u, v in [0, 1) with integer wrap periods (px, py). */
export function valueNoise2D(u: number, v: number, px: number, py: number, seed: number): number {
  const fx = u * px;
  const fy = v * py;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fade(fx - ix);
  const ty = fade(fy - iy);
  const v00 = hash2Periodic(ix, iy, px, py, seed);
  const v10 = hash2Periodic(ix + 1, iy, px, py, seed);
  const v01 = hash2Periodic(ix, iy + 1, px, py, seed);
  const v11 = hash2Periodic(ix + 1, iy + 1, px, py, seed);
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
}

/** Seamless multi-octave fractional Brownian motion (output in [0, 1]). */
export function fbm2D(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves = 4,
  seed = 1,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let px = Math.max(1, Math.round(basePeriodX));
  let py = Math.max(1, Math.round(basePeriodY));
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise2D(u, v, px, py, seed + o * 1013) * amp;
    norm += amp;
    amp *= gain;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

/** Seamless ridged multifractal fBM for rock crags, bark fissures, and weathered crevices. */
export function ridgedFbm2D(
  u: number,
  v: number,
  px: number,
  py: number,
  octaves = 4,
  seed = 1,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let cx = Math.max(1, Math.round(px));
  let cy = Math.max(1, Math.round(py));
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise2D(u, v, cx, cy, seed + o * 1777);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += r * r * amp;
    norm += amp;
    amp *= 0.5;
    cx *= 2;
    cy *= 2;
  }
  return sum / norm;
}

/** Seamless periodic Worley / Voronoi distance field on u, v in [0, 1). */
export function worley2D(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  seed: number,
  jitter = 0.85,
): { f1: number; f2: number; edge: number; cellId: number } {
  const gx = u * cellsX;
  const gy = v * cellsY;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let f1 = 1e9;
  let f2 = 1e9;
  let bestId = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const ox = 0.5 + (hash2Periodic(cx, cy, cellsX, cellsY, seed + 17) - 0.5) * jitter;
      const oy = 0.5 + (hash2Periodic(cx, cy, cellsX, cellsY, seed + 53) - 0.5) * jitter;
      const dist = Math.hypot(cx + ox - gx, cy + oy - gy);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        bestId = hash2Periodic(cx, cy, cellsX, cellsY, seed + 97);
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }
  return { f1, f2, edge: f2 - f1, cellId: bestId };
}

// ============================================================================
// 2. COLOR & CANVAS / SOBEL NORMAL MAP UTILITIES
// ============================================================================

type RGB = [number, number, number];

function parseColor(c: THREE.ColorRepresentation): RGB {
  const col = new THREE.Color(c);
  // Convert linear THREE.Color back to sRGB 0..255 working space for Canvas2D albedo synthesis
  const toSrgb = (x: number) =>
    x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
  return [toSrgb(col.r) * 255, toSrgb(col.g) * 255, toSrgb(col.b) * 255];
}

function mixRGB(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function scaleRGB(a: RGB, k: number): RGB {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  return cv;
}

/** Derive a seamless tangent-space normal map from a tileable scalar heightfield [0..1] via 3x3 Sobel. */
export function heightFieldToNormalCanvas(
  heights: Float32Array,
  w: number,
  h: number,
  strength = 2.4,
): HTMLCanvasElement {
  const cv = makeCanvas(w, h);
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const sample = (x: number, y: number) => heights[((y + h) % h) * w + ((x + w) % w)];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const tc = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y);
      const mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const bc = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      let nx = -dX;
      let ny = dY; // Three.js OpenGL normal convention (+Y green up)
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      d[idx] = Math.round(clamp01(nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(clamp01(ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(clamp01(nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function scalarFieldToCanvas(field: Float32Array, w: number, h: number): HTMLCanvasElement {
  const cv = makeCanvas(w, h);
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(clamp01(field[i]) * 255);
    const k = i * 4;
    d[k] = v;
    d[k + 1] = v;
    d[k + 2] = v;
    d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ============================================================================
// 3. PBR TEXTURE SET, ANISOTROPY & AUTO-SCALED UV HELPERS
// ============================================================================

let defaultMaxAnisotropy = 8;

/** Call once after creating WebGLRenderer so every procedural PBR texture uses maximum crisp anisotropy. */
export function configureProceduralAnisotropy(renderer: THREE.WebGLRenderer, cap = 16): number {
  defaultMaxAnisotropy = Math.min(cap, Math.max(1, renderer.capabilities.getMaxAnisotropy()));
  return defaultMaxAnisotropy;
}

export type PBRTextureSet = {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  alphaMap?: THREE.CanvasTexture;
  /** Recommended real-world meters represented by one UV tile [widthM, heightM]. */
  tileMeters: [number, number];
  /** Dispose all GPU textures in this set cleanly. */
  dispose: () => void;
};

function configureTexture(
  cv: HTMLCanvasElement,
  isColorAlbedo: boolean,
  anisotropy: number,
  repeat: [number, number] = [1, 1],
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = Math.max(1, anisotropy);
  // CRITICAL Three.js rule: SRGBColorSpace ONLY on albedo `map`; linear NoColorSpace on all data maps!
  tex.colorSpace = isColorAlbedo ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clone texture handles with calibrated repeat counts derived from real-world mesh dimensions
 * so surfaces of different sizes never stretch or blur a shared procedural texture canvas.
 */
export function cloneForWorldSize(
  set: PBRTextureSet,
  worldWidthMeters: number,
  worldHeightMeters: number,
): PBRTextureSet {
  const rx = Math.max(0.25, worldWidthMeters / set.tileMeters[0]);
  const ry = Math.max(0.25, worldHeightMeters / set.tileMeters[1]);
  const cloneTex = (t: THREE.CanvasTexture) => {
    const c = t.clone();
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  };
  const map = cloneTex(set.map);
  const normalMap = cloneTex(set.normalMap);
  const roughnessMap = cloneTex(set.roughnessMap);
  const metalnessMap = set.metalnessMap ? cloneTex(set.metalnessMap) : undefined;
  const alphaMap = set.alphaMap ? cloneTex(set.alphaMap) : undefined;
  return {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    alphaMap,
    tileMeters: set.tileMeters,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap?.dispose();
      alphaMap?.dispose();
    },
  };
}

/**
 * Recompute box/planar world-space UVs directly on a BufferGeometry so every face maps
 * 1 UV unit to `tileMeters` real-world meters (prevents stretched UVs on scaled primitives).
 */
export function applyWorldScaleUVs(
  geometry: THREE.BufferGeometry,
  tileMetersX = 2.0,
  tileMetersY = tileMetersX,
): THREE.BufferGeometry {
  const pos = geometry.attributes.position;
  let norm = geometry.attributes.normal;
  if (!norm) {
    geometry.computeVertexNormals();
    norm = geometry.attributes.normal;
  }
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    let u = x;
    let v = y;
    if (ay >= ax && ay >= az) {
      u = x;
      v = z;
    } else if (ax >= az) {
      u = z;
      v = y;
    }
    uvs[i * 2] = u / Math.max(0.05, tileMetersX);
    uvs[i * 2 + 1] = v / Math.max(0.05, tileMetersY);
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

export type PBRSurfacePreset =
  | "timberDeck"
  | "paintedWood"
  | "masonryStone"
  | "agedPlaster"
  | "roofTiles"
  | "rockStrata"
  | "treeBark"
  | "dappledFoliage"
  | "tarnishedMetal"
  | "translucentPaper";

export type PBRMaterialOptions = {
  preset: PBRSurfacePreset;
  /** Resolution in pixels (512 default; use 1024 for hero foreground surfaces). */
  size?: 256 | 512 | 1024;
  seed?: number;
  /** Primary surface albedo color (sRGB hex or THREE.Color). */
  baseColor?: THREE.ColorRepresentation;
  /** Secondary variation / undercoat / weathered tint. */
  accentColor?: THREE.ColorRepresentation;
  /** Crevice / mortar / seam darkening color. */
  creviceColor?: THREE.ColorRepresentation;
  /** Normal relief strength (Sobel multiplier, default varies per preset). */
  normalStrength?: number;
  /** Overall normalScale multiplier on MeshStandardMaterial. */
  normalScale?: number;
  /** Roughness multiplier (material.roughness, default 1.0 so roughnessMap controls exact response). */
  roughness?: number;
  /** Metalness scalar (used when preset has no metalnessMap; 1.0 when metalnessMap drives it). */
  metalness?: number;
  /** Optional world-space dimensions `[widthM, heightM]` to auto-calibrate UV repeat. */
  worldSize?: [number, number];
  /** Override meters per UV tile. */
  tileMeters?: [number, number];
  /** Optional moisture / damp sheen intensity (0..1) lowering roughness in pooled patches. */
  dampness?: number;
  /** Optional directional grime / waterline darkening at the bottom UV edge (0..1). */
  bottomGrime?: number;
  /** Optional lattice grid lines on translucentPaper preset (0 = off, >0 = grid cells). */
  latticeCells?: number;
  /** Renderer or explicit anisotropy override. */
  anisotropy?: number;
  /** Optional side override (e.g., DoubleSide for foliage cards). */
  side?: THREE.Side;
  /** Optional subtle emissive tint (HDR-clamped; useful for backlit translucent paper). */
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
};

type SynthOutput = {
  albedo: HTMLCanvasElement;
  height: Float32Array;
  rough: Float32Array;
  metal?: Float32Array;
  alpha?: Float32Array;
  defaultTile: [number, number];
  defaultNormalStrength: number;
  defaultNormalScale: number;
};

const pbrCache = new Map<string, PBRTextureSet>();

function synthesizePreset(opts: PBRMaterialOptions, size: number): SynthOutput {
  const seed = opts.seed ?? 101;
  const damp = clamp01(opts.dampness ?? 0.2);
  const grime = clamp01(opts.bottomGrime ?? 0.25);
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  let metal: Float32Array | undefined;
  let alpha: Float32Array | undefined;

  const preset = opts.preset;
  let defaultTile: [number, number] = [2.0, 2.0];
  let defaultNormalStrength = 2.6;
  let defaultNormalScale = 1.0;

  if (preset === "timberDeck") {
    defaultTile = [2.4, 2.4];
    defaultNormalStrength = 3.2;
    const base = parseColor(opts.baseColor ?? "#7d5b42");
    const alt = parseColor(opts.accentColor ?? "#5b3f2b");
    const seamC = parseColor(opts.creviceColor ?? "#1b130e");
    const planks = 8;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const pRow = Math.floor(v * planks);
        const pv = (v * planks) % 1;
        const rowHash = hash2Periodic(pRow, 3, planks, 11, seed);
        const buttOff = hash2Periodic(pRow, 7, planks, 17, seed + 19);
        const pu = (u + buttOff) % 1;
        const seamH = smoothstep(0.0, 0.045, pv) * smoothstep(0.0, 0.045, 1 - pv);
        const seamV = smoothstep(0.0, 0.012, pu) * smoothstep(0.0, 0.012, 1 - pu);
        const seam = seamH * seamV;

        const warp = fbm2D(u, v, 4, 8, 3, seed + 31) * 0.06;
        const grain = fbm2D(u, (v + warp) % 1, 6, 48, 4, seed + pRow * 37);
        const fineFiber = valueNoise2D(u, v, 16, 128, seed + 71);
        // Deterministic knots per plank
        const knotU = hash2Periodic(pRow, 13, planks, 23, seed + 43);
        const knotD = Math.hypot((u - knotU + 1.5) % 1 - 0.5, (pv - 0.5) * 0.25);
        const knot = 1 - smoothstep(0.018, 0.055, knotD);

        const dampPatch = smoothstep(0.54, 0.78, fbm2D(u, v, 3, 3, 3, seed + 211)) * damp;
        const plankTone = mixRGB(base, alt, 0.25 + rowHash * 0.55);
        let col = scaleRGB(plankTone, 0.78 + grain * 0.34 + (fineFiber - 0.5) * 0.10);
        col = mixRGB(col, seamC, knot * 0.45);
        col = scaleRGB(col, 1.0 - dampPatch * 0.28);
        col = mixRGB(seamC, col, seam);

        const i = y * size + x;
        height[i] = seam * (0.45 + grain * 0.38 + fineFiber * 0.12 - knot * 0.25);
        rough[i] = clamp01(lerp(0.88, 0.58 + (1 - grain) * 0.24, seam) - dampPatch * 0.34);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "paintedWood") {
    defaultTile = [1.8, 1.8];
    defaultNormalStrength = 2.4;
    const paint = parseColor(opts.baseColor ?? "#8a3228");
    const underWood = parseColor(opts.accentColor ?? "#6b4b34");
    const grimeC = parseColor(opts.creviceColor ?? "#221614");
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const brush = fbm2D(u, v, 36, 6, 4, seed + 13);
        const wearNoise = fbm2D(u, v, 6, 6, 4, seed + 89);
        const edgeBand = 1 - smoothstep(0.0, 0.11, v) * smoothstep(0.0, 0.11, 1 - v);
        const chip = smoothstep(0.58, 0.74, wearNoise * 0.78 + edgeBand * 0.42);
        const streak = smoothstep(0.62, 0.85, fbm2D(u, v, 14, 3, 3, seed + 149)) * (1 - v) * grime;

        let col = scaleRGB(paint, 0.85 + brush * 0.25);
        col = mixRGB(col, scaleRGB(underWood, 0.82 + brush * 0.3), chip * 0.85);
        col = mixRGB(col, grimeC, streak * 0.55 + edgeBand * grime * 0.35);

        const i = y * size + x;
        height[i] = 0.6 + brush * 0.25 - chip * 0.32 - edgeBand * 0.15;
        rough[i] = clamp01(0.42 + brush * 0.18 + chip * 0.34 + streak * 0.2);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "masonryStone") {
    defaultTile = [2.2, 2.2];
    defaultNormalStrength = 3.8;
    const base = parseColor(opts.baseColor ?? "#86827c");
    const moss = parseColor(opts.accentColor ?? "#4e5e46");
    const mortarC = parseColor(opts.creviceColor ?? "#2c2a2a");
    const cols = 4;
    const rows = 8;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const rIdx = Math.floor(v * rows);
        const stagger = (rIdx % 2) * 0.5;
        const su = (u * cols + stagger) % cols;
        const cIdx = Math.floor(su);
        const fu = su - cIdx;
        const fv = (v * rows) - rIdx;

        const jitter = (fbm2D(u, v, 12, 12, 3, seed + 17) - 0.5) * 0.05;
        const mH = smoothstep(0.03, 0.10, fv + jitter) * smoothstep(0.03, 0.10, 1 - fv - jitter);
        const mV = smoothstep(0.025, 0.08, fu + jitter) * smoothstep(0.025, 0.08, 1 - fu - jitter);
        const stoneMask = mH * mV;

        const blockVar = hash2Periodic(cIdx, rIdx, cols, rows, seed + 59);
        const speckle = fbm2D(u, v, 18, 18, 4, seed + 107);
        const micro = valueNoise2D(u, v, 64, 64, seed + 163);
        const mossMask = smoothstep(0.56, 0.78, fbm2D(u, v, 4, 4, 3, seed + 223) + (1 - stoneMask) * 0.25) * 0.45;
        const waterDark = smoothstep(0.32, 0.0, v) * grime;

        let col = scaleRGB(base, 0.74 + blockVar * 0.34 + (speckle - 0.5) * 0.26 + (micro - 0.5) * 0.14);
        col = mixRGB(col, moss, mossMask);
        col = mixRGB(mortarC, col, stoneMask);
        col = scaleRGB(col, 1.0 - waterDark * 0.42);

        const i = y * size + x;
        height[i] = stoneMask * (0.52 + speckle * 0.34 + micro * 0.14) + (1 - stoneMask) * 0.12;
        rough[i] = clamp01(lerp(0.95, 0.74 + (1 - speckle) * 0.2, stoneMask) - waterDark * 0.32);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "agedPlaster") {
    defaultTile = [3.0, 3.0];
    defaultNormalStrength = 1.9;
    const base = parseColor(opts.baseColor ?? "#dfd3be");
    const warm = parseColor(opts.accentColor ?? "#bfb097");
    const grimeC = parseColor(opts.creviceColor ?? "#5b5147");
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const mottle = fbm2D(u, v, 4, 4, 4, seed + 11);
        const trowel = fbm2D(u, v, 14, 18, 3, seed + 47);
        const rainStreak = smoothstep(0.55, 0.85, fbm2D(u, v, 18, 2, 3, seed + 83)) * smoothstep(0.1, 0.9, 1 - v);
        const topEave = smoothstep(0.75, 1.0, v) * grime * 0.55;
        const baseDirt = smoothstep(0.24, 0.0, v) * grime * 0.72;

        let col = mixRGB(base, warm, mottle * 0.7);
        col = scaleRGB(col, 0.92 + (trowel - 0.5) * 0.14);
        col = mixRGB(col, grimeC, clamp01(rainStreak * 0.22 + topEave + baseDirt));

        const i = y * size + x;
        height[i] = 0.5 + (trowel - 0.5) * 0.35 + (mottle - 0.5) * 0.25;
        rough[i] = clamp01(0.84 + (1 - trowel) * 0.12 - baseDirt * 0.12);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "roofTiles") {
    defaultTile = [1.8, 1.8];
    defaultNormalStrength = 4.2;
    const base = parseColor(opts.baseColor ?? "#424a58");
    const moss = parseColor(opts.accentColor ?? "#4d5e48");
    const shadowC = parseColor(opts.creviceColor ?? "#171a22");
    const cols = 10;
    const rows = 8;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const rIdx = Math.floor(v * rows);
        const cIdx = Math.floor(u * cols);
        const fu = (u * cols) % 1;
        const fv = (v * rows) % 1;
        // Curved concave/convex course profile + horizontal overlapping lip shadow
        const barrel = 0.5 + 0.5 * Math.cos((fu - 0.5) * Math.PI * 2);
        const lapLip = smoothstep(0.0, 0.14, fv);
        const tileVar = hash2Periodic(cIdx, rIdx, cols, rows, seed + 37);
        const weather = fbm2D(u, v, 5, 5, 4, seed + 127);
        const mossK = smoothstep(0.62, 0.82, weather + (1 - barrel) * 0.18) * 0.35;

        let col = scaleRGB(base, 0.72 + tileVar * 0.32 + barrel * 0.24);
        col = mixRGB(col, moss, mossK);
        col = mixRGB(shadowC, col, 0.32 + 0.68 * lapLip);

        const i = y * size + x;
        height[i] = clamp01((barrel * 0.55 + fv * 0.45) * (0.4 + 0.6 * lapLip));
        rough[i] = clamp01(0.46 + (1 - barrel) * 0.22 + weather * 0.22 + mossK * 0.2);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "rockStrata") {
    defaultTile = [6.0, 6.0];
    defaultNormalStrength = 4.0;
    const rock = parseColor(opts.baseColor ?? "#5b5d66");
    const foliage = parseColor(opts.accentColor ?? "#425844");
    const crackC = parseColor(opts.creviceColor ?? "#202229");
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const warp = fbm2D(u, v, 4, 4, 3, seed + 23) * 0.18;
        const strata = 0.5 + 0.5 * Math.sin(((v + warp) * 7.0) * Math.PI * 2);
        const crag = ridgedFbm2D(u, v, 5, 5, 4, seed + 61);
        const w = worley2D(u, v, 6, 6, seed + 131);
        const fissure = smoothstep(0.0, 0.14, w.edge);
        const veg = smoothstep(0.55, 0.82, fbm2D(u, v, 3, 3, 4, seed + 251) + strata * 0.18) * 0.45;

        let col = scaleRGB(rock, 0.65 + strata * 0.25 + crag * 0.35);
        col = mixRGB(col, foliage, veg);
        col = mixRGB(crackC, col, 0.35 + 0.65 * fissure);

        const i = y * size + x;
        height[i] = clamp01((crag * 0.58 + strata * 0.24 + (1 - w.f1) * 0.18) * (0.4 + 0.6 * fissure));
        rough[i] = clamp01(0.84 + (1 - crag) * 0.14);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "treeBark") {
    defaultTile = [1.2, 2.4];
    defaultNormalStrength = 4.4;
    const bark = parseColor(opts.baseColor ?? "#544134");
    const lichen = parseColor(opts.accentColor ?? "#5f6e52");
    const furrowC = parseColor(opts.creviceColor ?? "#1d1510");
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const warp = fbm2D(u, v, 4, 3, 3, seed + 19) * 0.08;
        const ridge = ridgedFbm2D((u + warp) % 1, v, 14, 3, 4, seed + 41);
        const flake = fbm2D(u, v, 24, 12, 3, seed + 97);
        const mossK = smoothstep(0.68, 0.86, fbm2D(u, v, 5, 5, 3, seed + 193)) * 0.35;

        let col = mixRGB(furrowC, scaleRGB(bark, 0.8 + flake * 0.36), smoothstep(0.18, 0.78, ridge));
        col = mixRGB(col, lichen, mossK);

        const i = y * size + x;
        height[i] = clamp01(ridge * 0.75 + flake * 0.25);
        rough[i] = clamp01(0.88 + (1 - ridge) * 0.10);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else if (preset === "dappledFoliage") {
    defaultTile = [1.8, 1.8];
    defaultNormalStrength = 2.6;
    const litLeaf = parseColor(opts.baseColor ?? "#477542");
    const shadeLeaf = parseColor(opts.accentColor ?? "#244028");
    const tipLeaf = parseColor(opts.creviceColor ?? "#6e9a54");
    alpha = new Float32Array(size * size);
    const rng = seededRng(seed + 409);

    // Draw organic layered botanical sprig/needle clusters on canvas for crisp alpha-tested foliage cards
    const aCv = makeCanvas(size, size);
    const aCtx = aCv.getContext("2d")!;
    aCtx.clearRect(0, 0, size, size);
    ctx.clearRect(0, 0, size, size);

    const clusters = 42;
    for (let c = 0; c < clusters; c++) {
      const ang = (c / clusters) * Math.PI * 2 + rng() * 0.5;
      const rad = Math.sqrt(rng()) * size * 0.34;
      const cx = size * 0.5 + Math.cos(ang) * rad;
      const cy = size * 0.5 + Math.sin(ang) * rad;
      const shadeT = clamp01(0.2 + 0.65 * (1 - cy / size) + (rng() - 0.5) * 0.25);
      const rgb = shadeT > 0.72 ? mixRGB(litLeaf, tipLeaf, (shadeT - 0.72) / 0.28) : mixRGB(shadeLeaf, litLeaf, shadeT / 0.72);

      const needles = 10 + Math.floor(rng() * 8);
      for (let n = 0; n < needles; n++) {
        const na = ang + (rng() - 0.5) * 2.4;
        const len = size * (0.06 + rng() * 0.08);
        const wid = size * (0.014 + rng() * 0.015);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(na);
        ctx.fillStyle = `rgb(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])})`;
        ctx.beginPath();
        ctx.ellipse(len * 0.5, 0, len * 0.55, wid, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        aCtx.save();
        aCtx.translate(cx, cy);
        aCtx.rotate(na);
        aCtx.fillStyle = "#ffffff";
        aCtx.beginPath();
        aCtx.ellipse(len * 0.5, 0, len * 0.55, wid, 0, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.restore();
      }
    }
    const alData = ctx.getImageData(0, 0, size, size).data;
    const mData = aCtx.getImageData(0, 0, size, size).data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const k = i * 4;
        const aVal = mData[k + 3] / 255;
        alpha[i] = aVal;
        const dapple = fbm2D(u, v, 10, 10, 3, seed + 503);
        height[i] = aVal * (0.4 + 0.6 * dapple);
        rough[i] = clamp01(0.72 + (1 - dapple) * 0.2);
        // Bleed albedo slightly so mipmaps never get dark halos around alpha edges
        px[k] = aVal > 0.05 ? alData[k] : shadeLeaf[0];
        px[k + 1] = aVal > 0.05 ? alData[k + 1] : shadeLeaf[1];
        px[k + 2] = aVal > 0.05 ? alData[k + 2] : shadeLeaf[2];
        px[k + 3] = 255;
      }
    }
  } else if (preset === "tarnishedMetal") {
    defaultTile = [1.4, 1.4];
    defaultNormalStrength = 2.0;
    const base = parseColor(opts.baseColor ?? "#8f7a52");
    const patina = parseColor(opts.accentColor ?? "#4b6962");
    const dark = parseColor(opts.creviceColor ?? "#2c241c");
    metal = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const brush = fbm2D(u, v, 44, 6, 3, seed + 29);
        const ox = fbm2D(u, v, 5, 5, 4, seed + 73);
        const patinaMask = smoothstep(0.56, 0.80, ox);
        const edgeWear = smoothstep(0.68, 0.88, fbm2D(u, v, 9, 9, 3, seed + 137));

        let col = scaleRGB(base, 0.78 + brush * 0.34);
        col = mixRGB(col, patina, patinaMask * 0.68);
        col = mixRGB(col, dark, smoothstep(0.28, 0.05, ox) * 0.35);
        col = scaleRGB(col, 1.0 + edgeWear * 0.16);

        const i = y * size + x;
        height[i] = 0.5 + brush * 0.25 + patinaMask * 0.18;
        rough[i] = clamp01(0.28 + brush * 0.16 + patinaMask * 0.45 - edgeWear * 0.12);
        metal[i] = clamp01(0.88 - patinaMask * 0.65);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  } else {
    // "translucentPaper" — fibrous paper / woven cloth with optional dark structural lattice frame
    defaultTile = [1.5, 1.5];
    defaultNormalStrength = 1.6;
    const base = parseColor(opts.baseColor ?? "#f2e5c6");
    const fiberC = parseColor(opts.accentColor ?? "#d7c39a");
    const frameC = parseColor(opts.creviceColor ?? "#261d17");
    const lattice = Math.max(0, Math.round(opts.latticeCells ?? 0));
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const weaveX = fbm2D(u, v, 32, 6, 3, seed + 17);
        const weaveY = fbm2D(u, v, 6, 32, 3, seed + 41);
        const pulp = fbm2D(u, v, 8, 8, 4, seed + 83);
        let col = mixRGB(base, fiberC, 0.25 + 0.5 * ((weaveX + weaveY) * 0.5));
        col = scaleRGB(col, 0.90 + pulp * 0.18);

        let isBar = 0;
        if (lattice > 0) {
          const fu = (u * lattice) % 1;
          const fv = (v * lattice) % 1;
          const bar = Math.min(fu, 1 - fu, fv, 1 - fv);
          isBar = 1 - smoothstep(0.045, 0.065, bar);
          col = mixRGB(col, frameC, isBar);
        }

        const i = y * size + x;
        height[i] = isBar > 0.5 ? 0.92 : 0.35 + (weaveX + weaveY) * 0.18 + pulp * 0.12;
        rough[i] = isBar > 0.5 ? 0.65 : clamp01(0.82 + pulp * 0.12);
        const k = i * 4;
        px[k] = clamp01(col[0] / 255) * 255;
        px[k + 1] = clamp01(col[1] / 255) * 255;
        px[k + 2] = clamp01(col[2] / 255) * 255;
        px[k + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return { albedo, height, rough, metal, alpha, defaultTile, defaultNormalStrength, defaultNormalScale };
}

/** Generate (or fetch cached) seamless procedural PBR texture set. */
export function createPBRTextureSet(opts: PBRMaterialOptions): PBRTextureSet {
  const size = opts.size ?? 512;
  const aniso = opts.anisotropy ?? defaultMaxAnisotropy;
  const key = JSON.stringify([
    opts.preset,
    size,
    opts.seed ?? 101,
    opts.baseColor ?? "",
    opts.accentColor ?? "",
    opts.creviceColor ?? "",
    opts.normalStrength ?? "",
    opts.dampness ?? 0.2,
    opts.bottomGrime ?? 0.25,
    opts.latticeCells ?? 0,
  ]);

  let baseSet = pbrCache.get(key);
  if (!baseSet) {
    const out = synthesizePreset(opts, size);
    const nStrength = opts.normalStrength ?? out.defaultNormalStrength;
    const nCanvas = heightFieldToNormalCanvas(out.height, size, size, nStrength);
    const rCanvas = scalarFieldToCanvas(out.rough, size, size);
    const mCanvas = out.metal ? scalarFieldToCanvas(out.metal, size, size) : undefined;
    const aCanvas = out.alpha ? scalarFieldToCanvas(out.alpha, size, size) : undefined;

    const map = configureTexture(out.albedo, true, aniso);
    const normalMap = configureTexture(nCanvas, false, aniso);
    const roughnessMap = configureTexture(rCanvas, false, aniso);
    const metalnessMap = mCanvas ? configureTexture(mCanvas, false, aniso) : undefined;
    const alphaMap = aCanvas ? configureTexture(aCanvas, false, aniso) : undefined;
    const tileMeters = opts.tileMeters ?? out.defaultTile;

    baseSet = {
      map,
      normalMap,
      roughnessMap,
      metalnessMap,
      alphaMap,
      tileMeters,
      dispose: () => {
        map.dispose();
        normalMap.dispose();
        roughnessMap.dispose();
        metalnessMap?.dispose();
        alphaMap?.dispose();
      },
    };
    pbrCache.set(key, baseSet);
  }

  if (opts.worldSize) {
    return cloneForWorldSize(baseSet, opts.worldSize[0], opts.worldSize[1]);
  }
  return baseSet;
}

/**
 * Create a lit `THREE.MeshStandardMaterial` backed by a seamless procedural PBR texture set.
 * Enforces normal/roughness response and linear data maps so surfaces catch directional raking light.
 */
export function createPBRMaterial(opts: PBRMaterialOptions): THREE.MeshStandardMaterial {
  const set = createPBRTextureSet(opts);
  const nScale = opts.normalScale ?? 1.0;
  const mat = new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(nScale, nScale),
    roughnessMap: set.roughnessMap,
    roughness: opts.roughness ?? 1.0,
    metalnessMap: set.metalnessMap ?? null,
    metalness: set.metalnessMap ? (opts.metalness ?? 1.0) : (opts.metalness ?? 0.04),
    alphaMap: set.alphaMap ?? null,
    alphaTest: set.alphaMap ? 0.45 : 0,
    side: opts.side ?? (set.alphaMap ? THREE.DoubleSide : THREE.FrontSide),
  });
  if (opts.emissive !== undefined) {
    mat.emissive.set(opts.emissive);
    // HDR-safe emissive ceiling so backlit surfaces glow warm/colored instead of clipping flat white
    mat.emissiveIntensity = Math.min(opts.emissiveIntensity ?? 0.85, 1.65);
  }
  return mat;
}

// ============================================================================
// 4. LAYERED SCROLLING RIPPLE-NORMAL WATER MATERIAL
// ============================================================================

export type WaterMaterialOptions = {
  /** Deep absorption color (e.g., deep navy at night, turquoise/slate by day). */
  deepColor?: THREE.ColorRepresentation;
  /** Shallow/grazing tint blended with deep color. */
  shallowColor?: THREE.ColorRepresentation;
  /** Roughness range driven by ripple map (default 0.16..0.38). */
  roughness?: number;
  /** Metalness / specular reflectance weight (default 0.25). */
  metalness?: number;
  /** Normal wave relief strength (default 0.85). */
  normalScale?: number;
  /** World-space UV tile scale in meters per ripple tile (default 8 m). */
  tileMeters?: number;
  /** Plane dimensions `[width, depth]` for calibrated repeat count. */
  worldSize?: [number, number];
  /** Drift speed vector in UV tiles/sec. */
  flowSpeed?: [number, number];
  size?: 256 | 512;
  seed?: number;
  anisotropy?: number;
};

export type ProceduralWater = {
  material: THREE.MeshStandardMaterial;
  /** Call every frame with elapsed time in seconds to scroll dual-frequency ripple normals smoothly. */
  update: (timeSec: number) => void;
  dispose: () => void;
};

/**
 * Physically-lit scrolling ripple-normal water surface (MeshStandardMaterial with dual-octave
 * seamless wave normal map + roughness variation). Catches real specular moonlight, sunlight,
 * and local practical point-light reflections with zero flat drawn squiggles.
 */
export function createWaterMaterial(opts: WaterMaterialOptions = {}): ProceduralWater {
  const size = opts.size ?? 512;
  const seed = opts.seed ?? 707;
  const aniso = opts.anisotropy ?? defaultMaxAnisotropy;
  const tile = opts.tileMeters ?? 8.0;
  const [wM, dM] = opts.worldSize ?? [240, 240];
  const repX = Math.max(1, wM / tile);
  const repY = Math.max(1, dM / tile);

  const deep = parseColor(opts.deepColor ?? "#0b1a36");
  const shallow = parseColor(opts.shallowColor ?? "#173c64");
  const albCv = makeCanvas(size, size);
  const ctx = albCv.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Dual cross-angled organic wave octaves (fully periodic on [0, 1))
      const w1 = fbm2D(u, v, 6, 10, 4, seed);
      const w2 = fbm2D((u + 0.37) % 1, (v + 0.61) % 1, 14, 8, 3, seed + 91);
      const swell = 0.5 + 0.5 * Math.sin((v * 5 + w1 * 0.9) * Math.PI * 2);
      const h = clamp01(w1 * 0.45 + w2 * 0.35 + swell * 0.20);
      const col = mixRGB(deep, shallow, smoothstep(0.28, 0.85, h) * 0.65);

      const i = y * size + x;
      height[i] = h;
      rough[i] = clamp01(0.14 + (1 - h) * 0.22);
      const k = i * 4;
      px[k] = col[0];
      px[k + 1] = col[1];
      px[k + 2] = col[2];
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = configureTexture(albCv, true, aniso, [repX, repY]);
  const normalMap = configureTexture(heightFieldToNormalCanvas(height, size, size, 2.8), false, aniso, [repX, repY]);
  const roughnessMap = configureTexture(scalarFieldToCanvas(rough, size, size), false, aniso, [repX, repY]);

  const nScale = opts.normalScale ?? 0.85;
  const material = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(nScale, nScale),
    roughnessMap,
    roughness: opts.roughness ?? 1.0,
    metalness: opts.metalness ?? 0.24,
  });

  const [vx, vy] = opts.flowSpeed ?? [0.06, 0.025];
  return {
    material,
    update: (timeSec: number) => {
      normalMap.offset.set((timeSec * vx) % 1, (timeSec * vy) % 1);
      roughnessMap.offset.set((timeSec * vx * 0.72) % 1, (-timeSec * vy * 0.85) % 1);
      map.offset.set((timeSec * vx * 0.35) % 1, (timeSec * vy * 0.35) % 1);
    },
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      material.dispose();
    },
  };
}

// ============================================================================
// 5. LAYERED FOLIAGE CLUSTER HELPER (REPLACES BARE SMOOTH CONES / SPHERES)
// ============================================================================

/**
 * Build a multi-tiered crossed botanical canopy group using alpha-tested `dappledFoliage`
 * cards around a tapered `treeBark` trunk — ensures vegetation reads with layered silhouette
 * depth instead of untextured primitive cones or balls.
 */
export function buildLayeredTree(opts: {
  height?: number;
  canopyRadius?: number;
  tiers?: number;
  seed?: number;
  barkColor?: THREE.ColorRepresentation;
  foliageBase?: THREE.ColorRepresentation;
  foliageShade?: THREE.ColorRepresentation;
  foliageTip?: THREE.ColorRepresentation;
  noInkFoliage?: boolean;
}): THREE.Group {
  const g = new THREE.Group();
  const h = opts.height ?? 7.5;
  const rad = opts.canopyRadius ?? 2.6;
  const tiers = opts.tiers ?? 5;
  const seed = opts.seed ?? 303;
  const rng = seededRng(seed);

  const barkMat = createPBRMaterial({
    preset: "treeBark",
    baseColor: opts.barkColor ?? "#4d3c30",
    seed,
    worldSize: [1.2, h * 0.75],
  });
  const folMat = createPBRMaterial({
    preset: "dappledFoliage",
    baseColor: opts.foliageBase ?? "#3e693c",
    accentColor: opts.foliageShade ?? "#1f3823",
    creviceColor: opts.foliageTip ?? "#628c4e",
    seed: seed + 17,
    side: THREE.DoubleSide,
  });

  const trunkGeo = applyWorldScaleUVs(new THREE.CylinderGeometry(rad * 0.07, rad * 0.14, h * 0.78, 8), 1.0, 2.0);
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.position.y = h * 0.39;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const cardGeo = new THREE.PlaneGeometry(1, 1);
  for (let t = 0; t < tiers; t++) {
    const frac = t / Math.max(1, tiers - 1);
    const y = h * (0.36 + frac * 0.58);
    const rTier = rad * (1.05 - frac * 0.62);
    const cards = 4 + (t % 2);
    for (let c = 0; c < cards; c++) {
      const a = (c / cards) * Math.PI * 2 + t * 0.85 + (rng() - 0.5) * 0.35;
      const card = new THREE.Mesh(cardGeo, folMat);
      card.position.set(Math.cos(a) * rTier * 0.36, y + (rng() - 0.5) * 0.25, Math.sin(a) * rTier * 0.36);
      card.rotation.set(-0.35 - rng() * 0.35, a + Math.PI / 2, (rng() - 0.5) * 0.3);
      const s = rTier * (1.25 + rng() * 0.35);
      card.scale.set(s, s * 0.82, 1);
      card.castShadow = true;
      card.receiveShadow = true;
      if (opts.noInkFoliage) {
        card.layers.set(NOINK_LAYER);
        card.userData.noInk = true;
      }
      g.add(card);
    }
  }
  return g;
}

// ============================================================================
// 6. SOFT CELESTIAL BODY & WISPY NOISE CLOUDS (ZERO BLACK OUTLINES)
// ============================================================================

export type CelestialOptions = {
  /** Base disc color (e.g. pale silver-ivory for moon, warm amber-gold for sun). */
  discColor?: THREE.ColorRepresentation;
  /** Subtle surface shading/maria tint (ignored when `craterContrast = 0`). */
  shadingColor?: THREE.ColorRepresentation;
  /** Soft halo glow color (HDR-safe, never clipped pure white). */
  haloColor?: THREE.ColorRepresentation;
  /** Surface shading contrast (0.35 for cratered celestial disc, 0.08 for glowing solar disc). */
  craterContrast?: number;
  /** HDR-safe disc radiance multiplier (keep <= 1.8 to prevent flat white clipping). */
  radiance?: number;
  size?: number;
  seed?: number;
};

/**
 * Create a shaded, subtly textured celestial disc + soft radial atmospheric halo sprite pair.
 * Placed automatically on `NOINK_LAYER` so world ink never outlines celestial discs.
 */
export function createCelestialBody(opts: CelestialOptions = {}): {
  group: THREE.Group;
  disc: THREE.Sprite;
  halo: THREE.Sprite;
  dispose: () => void;
} {
  const size = opts.size ?? 256;
  const seed = opts.seed ?? 911;
  const contrast = clamp01(opts.craterContrast ?? 0.32);
  const discRGB = parseColor(opts.discColor ?? "#eae6d8");
  const shadeRGB = parseColor(opts.shadingColor ?? "#9da4b8");

  // 1) Textured celestial disc with subtle maria/crater noise & gentle limb darkening
  const dCv = makeCanvas(size, size);
  const dCtx = dCv.getContext("2d")!;
  const dImg = dCtx.createImageData(size, size);
  const dp = dImg.data;
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / (half * 0.92);
      const dy = (y + 0.5 - half) / (half * 0.92);
      const r = Math.hypot(dx, dy);
      const k = (y * size + x) * 4;
      if (r >= 1.0) {
        dp[k + 3] = 0;
        continue;
      }
      const u = clamp01(dx * 0.5 + 0.5);
      const v = clamp01(dy * 0.5 + 0.5);
      const maria = fbm2D(u, v, 4, 4, 4, seed);
      const crater = worley2D(u, v, 6, 6, seed + 31);
      const pit = smoothstep(0.08, 0.28, crater.f1);
      const limb = Math.sqrt(Math.max(0, 1 - r * r));
      const shadeT = clamp01((1 - maria) * 0.65 + (1 - pit) * 0.35) * contrast;
      const rgb = scaleRGB(mixRGB(discRGB, shadeRGB, shadeT), 0.78 + 0.22 * limb);
      const edgeAA = 1 - smoothstep(0.93, 1.0, r);

      dp[k] = clamp01(rgb[0] / 255) * 255;
      dp[k + 1] = clamp01(rgb[1] / 255) * 255;
      dp[k + 2] = clamp01(rgb[2] / 255) * 255;
      dp[k + 3] = Math.round(edgeAA * 255);
    }
  }
  dCtx.putImageData(dImg, 0, 0);

  // 2) Soft exponential atmospheric halo
  const hCv = makeCanvas(size, size);
  const hCtx = hCv.getContext("2d")!;
  const hImg = hCtx.createImageData(size, size);
  const hp = hImg.data;
  const haloRGB = parseColor(opts.haloColor ?? "#b6c8ec");
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5 - half) / half, (y + 0.5 - half) / half);
      const glow = (0.58 * Math.exp(-(r * r) / 0.08) + 0.34 * Math.exp(-(r * r) / 0.32)) * (1 - smoothstep(0.78, 1.0, r));
      const k = (y * size + x) * 4;
      hp[k] = haloRGB[0];
      hp[k + 1] = haloRGB[1];
      hp[k + 2] = haloRGB[2];
      hp[k + 3] = Math.round(clamp01(glow) * 255);
    }
  }
  hCtx.putImageData(hImg, 0, 0);

  const dTex = new THREE.CanvasTexture(dCv);
  dTex.colorSpace = THREE.SRGBColorSpace;
  const hTex = new THREE.CanvasTexture(hCv);
  hTex.colorSpace = THREE.SRGBColorSpace;

  const rad = Math.min(opts.radiance ?? 1.35, 1.85);
  const disc = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: dTex,
      color: new THREE.Color(rad, rad, rad),
      fog: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: hTex,
      color: new THREE.Color(0.95, 0.95, 0.95),
      fog: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
    }),
  );

  disc.renderOrder = -0.5;
  halo.renderOrder = -0.4;
  disc.layers.set(NOINK_LAYER);
  halo.layers.set(NOINK_LAYER);
  disc.userData.noInk = true;
  halo.userData.noInk = true;
  disc.frustumCulled = false;
  halo.frustumCulled = false;

  const group = new THREE.Group();
  group.add(halo, disc);
  group.userData.noInk = true;
  return {
    group,
    disc,
    halo,
    dispose: () => {
      dTex.dispose();
      hTex.dispose();
      disc.material.dispose();
      halo.material.dispose();
    },
  };
}

/**
 * Generate a wispy, soft-edged multi-octave noise cloud texture with top-lit / bottom-shaded
 * volume and strictly NO thick black cartoon outlines. Always mount on `NOINK_LAYER`.
 */
export function createSoftCloudTexture(
  seed: number,
  palette: { lit: THREE.ColorRepresentation; mid: THREE.ColorRepresentation; shade: THREE.ColorRepresentation },
  width = 512,
  height = 256,
): THREE.CanvasTexture {
  const cv = makeCanvas(width, height);
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(width, height);
  const d = img.data;
  const lit = parseColor(palette.lit);
  const mid = parseColor(palette.mid);
  const shd = parseColor(palette.shade);

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const ny = (v - 0.56) / 0.44;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const nx = (u - 0.5) / 0.46;
      const envelope = 1 - clamp01(nx * nx * 0.92 + ny * ny * 1.15);
      // Flatten cloud underside gently & add billowing wispy noise tufts
      const n1 = fbm2D(u, v, 5, 3, 4, seed + 19);
      const n2 = fbm2D(u, v, 10, 6, 3, seed + 73);
      const density = smoothstep(0.24, 0.72, envelope * 1.15 + (n1 - 0.45) * 0.65 + (n2 - 0.5) * 0.22);
      const k = (y * width + x) * 4;
      if (density <= 0.002) {
        d[k + 3] = 0;
        continue;
      }
      // Smooth internal volumetric top-to-bottom illumination
      const litFactor = clamp01((1 - v) * 0.85 + n1 * 0.35 - 0.15);
      const col = litFactor > 0.5 ? mixRGB(mid, lit, (litFactor - 0.5) * 2) : mixRGB(shd, mid, litFactor * 2);
      d[k] = clamp01(col[0] / 255) * 255;
      d[k + 1] = clamp01(col[1] / 255) * 255;
      d[k + 2] = clamp01(col[2] / 255) * 255;
      d[k + 3] = Math.round(density * 238);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
