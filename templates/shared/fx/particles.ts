/**
 * Universal Non-Clipart FX & Procedural Particle Module
 * -----------------------------------------------------
 * Strictly replaces emoji-like sprites, thick-outlined cartoon stickers, symmetrical
 * bean-puffs, and flat geometric shards with physically grounded, soft procedural FX:
 *  - Asymmetric noise-driven translucent dust, smoke, and mist puffs tinted by scene ambient light
 *  - Soft radial HDR-safe additive glow flashes at contact/impact points
 *  - Fine velocity-aligned debris specks and spark streaks with gravity + drag
 *  - Single smooth-fading ground-hugging shockwave rings aligned to local surface normals
 *  - Un-outlined glowing atmospheric motes (dust motes, embers, fireflies, pollen, petals)
 *
 * Every mesh/sprite generated here is automatically placed on `NOINK_LAYER` with
 * `userData.noInk = true` and `depthWrite = false` so the ink pass NEVER puts heavy
 * cartoon outlines around dust, smoke, fire, splashes, or glowing motes.
 *
 * All controllers are 100% deterministic functions of `(frame, fps)` for Remotion seeking.
 */
import * as THREE from "three";
import { fbm2D, NOINK_LAYER, seededRng } from "../materials/proceduralPBR";
import {
  getMoodPreset,
  MAX_ADDITIVE_GLOW_OPACITY,
  MAX_EMISSIVE_INTENSITY,
  type MoodLike,
} from "../lighting/moods";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3 - 2 * t);
};

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("CanvasRenderingContext2D unavailable for FX textures");
  return [c, ctx];
}

function tagFxObject(obj: THREE.Object3D): void {
  obj.layers.set(NOINK_LAYER);
  obj.userData.noInk = true;
}

// ============================================================================
// 1. PROCEDURAL SOFT FX TEXTURE GENERATORS (ZERO HARD OUTLINES / ZERO CLIPART)
// ============================================================================

const fxTextureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates an asymmetric, multi-octave fBM soft translucent puff texture for dust,
 * smoke, steam, or spray. Deliberately breaks circular symmetry via angular + domain
 * noise warping and applies soft internal directional shading (no hard edges or ink).
 */
export function createSoftPuffTexture(seed = 101, size = 256): THREE.CanvasTexture {
  const key = `softPuff:${seed}:${size}`;
  const cached = fxTextureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rng = seededRng(seed);
  const offX = rng() * 0.5;
  const offY = rng() * 0.5;
  const skewX = 0.86 + rng() * 0.28;
  const skewY = 0.86 + rng() * 0.28;

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const u = (x / size + offX) % 1;
      const v = (y / size + offY) % 1;

      // Domain-warped asymmetric boundary so puffs never look like symmetrical bean ovals
      const warpX = (fbm2D(u, v, 3, 3, 4, seed + 11) - 0.5) * 0.44;
      const warpY = (fbm2D(u, v, 3, 3, 4, seed + 29) - 0.5) * 0.44;
      const dx = nx * skewX + warpX;
      const dy = ny * skewY + warpY;
      const r = Math.hypot(dx, dy);

      const detail = fbm2D(u, v, 5, 5, 4, seed + 53);
      const radialFalloff = 1 - smoothstep(0.18, 0.96, r);
      const density = clamp01(radialFalloff * (0.58 + detail * 0.72));
      const alpha = Math.pow(density, 1.35);

      // Subtle top-lit volumetric puff shading (brighter upper crest, cooler shaded base)
      const lightGrad = clamp01(0.68 - ny * 0.24 + (detail - 0.5) * 0.28);
      const lum = Math.round(lightGrad * 255);

      const idx = (y * size + x) * 4;
      d[idx] = lum;
      d[idx + 1] = lum;
      d[idx + 2] = lum;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  fxTextureCache.set(key, tex);
  return tex;
}

/**
 * Generates a smooth exponential radial glow disc for additive contact flashes,
 * atmospheric motes, embers, and soft optical blooms (zero clipping rings).
 */
export function createSoftGlowTexture(size = 128): THREE.CanvasTexture {
  const key = `softGlow:${size}`;
  const cached = fxTextureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x - half) / half, (y - half) / half);
      const core = Math.exp(-Math.pow(r / 0.24, 2)) * 0.75;
      const halo = Math.exp(-Math.pow(r / 0.56, 2)) * 0.45;
      const edgeFade = 1 - smoothstep(0.75, 1.0, r);
      const a = clamp01((core + halo) * edgeFade);
      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  fxTextureCache.set(key, tex);
  return tex;
}

/**
 * Generates a fine, soft-edged organic debris speck / spark streak texture (replaces
 * flat cartoon yellow diamonds and jagged polygonal shards).
 */
export function createDebrisSpeckTexture(seed = 202, size = 64): THREE.CanvasTexture {
  const key = `debrisSpeck:${seed}:${size}`;
  const cached = fxTextureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    const ny = (y - half) / half;
    for (let x = 0; x < size; x++) {
      const nx = (x - half) / half;
      const n = fbm2D(x / size, y / size, 4, 4, 3, seed);
      // Tapered organic streak/chip rather than geometric diamond
      const rx = nx * 1.15;
      const ry = ny * (0.58 + Math.abs(nx) * 0.45);
      const dist = Math.hypot(rx, ry) + (n - 0.5) * 0.26;
      const a = 1 - smoothstep(0.35, 0.88, dist);
      const bright = Math.round((0.72 + (1 - dist) * 0.28) * 255);
      const idx = (y * size + x) * 4;
      d[idx] = bright;
      d[idx + 1] = bright;
      d[idx + 2] = bright;
      d[idx + 3] = Math.round(clamp01(a) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  fxTextureCache.set(key, tex);
  return tex;
}

/**
 * Generates a single smooth, subtly noise-broken concentric pressure/shockwave ring
 * with feathered inner and outer falloffs (never a hard stencil ring or spiky comic star).
 */
export function createShockwaveTexture(seed = 303, size = 256): THREE.CanvasTexture {
  const key = `shockwave:${seed}:${size}`;
  const cached = fxTextureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      const ang = (Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2);
      const breakup = fbm2D(ang, r * 0.6, 6, 3, 3, seed);

      // Soft Gaussian band around r = 0.72 with trailing inner haze
      const ring = Math.exp(-Math.pow((r - 0.72) / 0.11, 2));
      const innerTail = smoothstep(0.32, 0.68, r) * (1 - smoothstep(0.68, 0.86, r)) * 0.35;
      const edgeFade = 1 - smoothstep(0.84, 0.99, r);
      const a = clamp01((ring + innerTail) * edgeFade * (0.68 + breakup * 0.52));

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  fxTextureCache.set(key, tex);
  return tex;
}

// ============================================================================
// 2. IMPACT BURST FX (DUST PUFFS + CONTACT GLOW + DEBRIS SPECKS + SHOCKWAVE)
// ============================================================================

export type ImpactBurstOptions = {
  /** Frame when impact occurs. */
  triggerFrame: number;
  /** World-space contact point (y should derive from `getSurfaceY(x, z)`). */
  origin: THREE.Vector3;
  /** Local surface normal at contact point (defaults to +Y). */
  surfaceNormal?: THREE.Vector3;
  /** Ambient light tint (e.g. `mood.fxAmbientTint`) applied to dust/smoke puffs. */
  ambientTint?: THREE.ColorRepresentation;
  /** Brief contact flash color (warm amber, cool arc, etc.). */
  flashColor?: THREE.ColorRepresentation;
  /** Debris/speck color (wood dust, stone chips, sparks). */
  debrisColor?: THREE.ColorRepresentation;
  /** Overall scale multiplier (1.0 = human-scale prop/foot impact). */
  scale?: number;
  /** Total visible lifetime in seconds (default 0.85s). */
  durationSec?: number;
  /** Number of asymmetric dust puffs (default 14). */
  puffCount?: number;
  /** Number of fine debris/spark specks (default 26). */
  debrisCount?: number;
  /** Deterministic RNG seed. */
  seed?: number;
  /** Optional additive mode for sparks instead of dusty debris. */
  emissiveSparks?: boolean;
};

type PuffParticle = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  dir: THREE.Vector3;
  speed: number;
  startScale: number;
  endScale: number;
  rot0: number;
  rotSpeed: number;
  delay: number;
  life: number;
  maxOpacity: number;
  lift: number;
};

type DebrisParticle = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  gravity: number;
  drag: number;
  size: number;
  delay: number;
  life: number;
  rotZ: number;
};

export class ImpactBurstFX {
  readonly group = new THREE.Group();
  private triggerFrame: number;
  private durationSec: number;
  private origin: THREE.Vector3;
  private scale: number;
  private puffs: PuffParticle[] = [];
  private debris: DebrisParticle[] = [];
  private flashMesh: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private ringMesh: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private surfaceQuat = new THREE.Quaternion();

  constructor(opts: ImpactBurstOptions) {
    this.group.name = "ImpactBurstFX";
    tagFxObject(this.group);

    this.triggerFrame = opts.triggerFrame;
    this.durationSec = opts.durationSec ?? 0.88;
    this.origin = opts.origin.clone();
    this.scale = opts.scale ?? 1.0;

    const normal = (opts.surfaceNormal ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
    this.surfaceQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);

    const rng = seededRng(opts.seed ?? 701);
    const ambientCol = new THREE.Color(opts.ambientTint ?? "#9aa4b4");
    const flashCol = new THREE.Color(opts.flashColor ?? "#ffb86c");
    const debrisCol = new THREE.Color(opts.debrisColor ?? "#c7b093");

    // 1. Asymmetric ambient-tinted translucent dust puffs (3 seeded variants to avoid cloning)
    const puffVariants = [
      createSoftPuffTexture((opts.seed ?? 701) + 1),
      createSoftPuffTexture((opts.seed ?? 701) + 2),
      createSoftPuffTexture((opts.seed ?? 701) + 3),
    ];
    const quadGeo = new THREE.PlaneGeometry(1, 1);
    const puffCount = opts.puffCount ?? 14;

    for (let i = 0; i < puffCount; i++) {
      // Irregular angular spacing so the burst never looks radially symmetrical
      const angle = (i / puffCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const elev = 0.08 + rng() * 0.42;
      const dir = new THREE.Vector3(
        Math.cos(angle) * Math.cos(elev),
        Math.sin(elev),
        Math.sin(angle) * Math.cos(elev),
      ).normalize();

      const tint = ambientCol.clone().multiplyScalar(0.84 + rng() * 0.32);
      const mat = new THREE.MeshBasicMaterial({
        map: puffVariants[i % puffVariants.length],
        color: tint,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(quadGeo, mat);
      mesh.renderOrder = 6;
      tagFxObject(mesh);
      this.group.add(mesh);

      this.puffs.push({
        mesh,
        mat,
        dir,
        speed: (1.1 + rng() * 1.9) * this.scale,
        startScale: (0.28 + rng() * 0.25) * this.scale,
        endScale: (0.95 + rng() * 0.85) * this.scale,
        rot0: rng() * Math.PI * 2,
        rotSpeed: (rng() - 0.5) * 1.6,
        delay: rng() * 0.05,
        life: this.durationSec * (0.62 + rng() * 0.38),
        maxOpacity: 0.34 + rng() * 0.24,
        lift: (0.22 + rng() * 0.45) * this.scale,
      });
    }

    // 2. Brief HDR-safe warm additive contact glow flash
    const glowTex = createSoftGlowTexture();
    // Clamp multiplier below MAX_EMISSIVE_INTENSITY so glow stays rich, never flat white
    const flashHdr = flashCol.clone().multiplyScalar(Math.min(1.45, MAX_EMISSIVE_INTENSITY));
    this.flashMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: flashHdr,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flashMesh = new THREE.Mesh(quadGeo, this.flashMat);
    this.flashMesh.renderOrder = 8;
    tagFxObject(this.flashMesh);
    this.group.add(this.flashMesh);

    // 3. Fine flying debris / wood-dust specks / spark streaks
    const speckTex = createDebrisSpeckTexture((opts.seed ?? 701) + 19);
    const debrisCount = opts.debrisCount ?? 26;
    for (let i = 0; i < debrisCount; i++) {
      const ang = rng() * Math.PI * 2;
      const spd = (1.6 + rng() * 3.4) * this.scale;
      const up = (1.4 + rng() * 2.8) * this.scale;
      const tint = debrisCol.clone().multiplyScalar(0.78 + rng() * 0.48);
      if (opts.emissiveSparks) tint.multiplyScalar(1.35);

      const mat = new THREE.MeshBasicMaterial({
        map: speckTex,
        color: tint,
        transparent: true,
        opacity: 0,
        blending: opts.emissiveSparks ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(quadGeo, mat);
      mesh.renderOrder = 7;
      tagFxObject(mesh);
      this.group.add(mesh);

      this.debris.push({
        mesh,
        mat,
        vel: new THREE.Vector3(Math.cos(ang) * spd, up, Math.sin(ang) * spd),
        gravity: (6.8 + rng() * 3.2) * this.scale,
        drag: 1.6 + rng() * 1.4,
        size: (0.045 + rng() * 0.075) * this.scale,
        delay: rng() * 0.03,
        life: this.durationSec * (0.45 + rng() * 0.45),
        rotZ: rng() * Math.PI * 2,
      });
    }

    // 4. Single softer surface-aligned fading shockwave ring
    const ringTex = createShockwaveTexture((opts.seed ?? 701) + 37);
    this.ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      color: ambientCol.clone().lerp(flashCol, 0.35),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.ringMesh = new THREE.Mesh(quadGeo, this.ringMat);
    this.ringMesh.quaternion.copy(this.surfaceQuat);
    this.ringMesh.renderOrder = 5;
    tagFxObject(this.ringMesh);
    this.group.add(this.ringMesh);

    this.group.visible = false;
  }

  /** Deterministically updates all burst sub-effects for `frame` at `fps`. */
  update(frame: number, fps: number, camera: THREE.Camera): void {
    const dt = (frame - this.triggerFrame) / Math.max(1, fps);
    if (dt < 0 || dt > this.durationSec + 0.1) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    // 1. Contact glow flash (sharp onset, smooth exponential decay over ~0.18s)
    const flashU = dt / 0.18;
    if (flashU <= 1.0) {
      this.flashMesh.visible = true;
      const env = Math.sin(Math.min(1, flashU * 3.5) * (Math.PI * 0.5)) * Math.pow(1 - flashU, 1.8);
      const sz = (0.45 + 0.95 * Math.sqrt(flashU)) * this.scale;
      this.flashMesh.position.copy(this.origin).add(new THREE.Vector3(0, 0.06 * this.scale, 0));
      this.flashMesh.quaternion.copy(camera.quaternion);
      this.flashMesh.scale.set(sz, sz, 1);
      this.flashMat.opacity = Math.min(MAX_ADDITIVE_GLOW_OPACITY, clamp01(env * MAX_ADDITIVE_GLOW_OPACITY));
    } else {
      this.flashMesh.visible = false;
    }

    // 2. Single soft ground shockwave ring (~0.42s expansion & dissolve)
    const ringU = dt / 0.44;
    if (ringU <= 1.0) {
      this.ringMesh.visible = true;
      const easeOut = 1 - Math.pow(1 - ringU, 2.4);
      const rScale = (0.35 + 2.55 * easeOut) * this.scale;
      this.ringMesh.position.copy(this.origin).add(new THREE.Vector3(0, 0.025, 0));
      this.ringMesh.quaternion.copy(this.surfaceQuat);
      this.ringMesh.scale.set(rScale, rScale, 1);
      const fadeIn = smoothstep(0.0, 0.12, ringU);
      const fadeOut = Math.pow(1 - ringU, 1.85);
      this.ringMat.opacity = clamp01(fadeIn * fadeOut * 0.52);
    } else {
      this.ringMesh.visible = false;
    }

    // 3. Asymmetric dust puffs (damped outward motion + buoyancy + smooth alpha dissolve)
    for (const p of this.puffs) {
      const age = dt - p.delay;
      if (age < 0 || age > p.life) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      const u = age / p.life;
      // Exponential drag displacement: integral of v0 * exp(-k*t)
      const k = 2.8;
      const disp = (p.speed / k) * (1 - Math.exp(-k * age));
      p.mesh.position.set(
        this.origin.x + p.dir.x * disp,
        this.origin.y + 0.08 * this.scale + p.dir.y * disp + p.lift * u * u,
        this.origin.z + p.dir.z * disp,
      );
      p.mesh.quaternion.copy(camera.quaternion);
      p.mesh.rotateZ(p.rot0 + p.rotSpeed * age);
      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, 1 - Math.pow(1 - u, 1.9));
      p.mesh.scale.set(sc, sc * 0.88, 1);
      const alpha = smoothstep(0.0, 0.14, u) * Math.pow(1 - u, 1.65) * p.maxOpacity;
      p.mat.opacity = clamp01(alpha);
    }

    // 4. Fine debris specks / spark streaks (ballistic arc + drag)
    for (const d of this.debris) {
      const age = dt - d.delay;
      if (age < 0 || age > d.life) {
        d.mesh.visible = false;
        continue;
      }
      const u = age / d.life;
      const dragTerm = (1 - Math.exp(-d.drag * age)) / d.drag;
      const px = this.origin.x + d.vel.x * dragTerm;
      const py = this.origin.y + 0.04 * this.scale + d.vel.y * dragTerm - 0.5 * d.gravity * age * age;
      const pz = this.origin.z + d.vel.z * dragTerm;

      if (py < this.origin.y - 0.05) {
        d.mesh.visible = false;
        continue;
      }
      d.mesh.visible = true;
      d.mesh.position.set(px, py, pz);
      d.mesh.quaternion.copy(camera.quaternion);
      d.mesh.rotateZ(d.rotZ + age * 4.0);
      const shrink = 1 - u * 0.55;
      d.mesh.scale.set(d.size * 1.45 * shrink, d.size * 0.65 * shrink, 1);
      d.mat.opacity = clamp01(smoothstep(0.0, 0.08, u) * Math.pow(1 - u, 1.35) * 0.85);
    }
  }
}

// ============================================================================
// 3. UN-OUTLINED GLOWING ATMOSPHERIC MOTES (FIREFLIES / EMBERS / DUST / PETALS)
// ============================================================================

export type AtmosphericMotePreset = "motes" | "embers" | "pollen" | "petals" | "mist_flecks";

export type AtmosphericMotesOptions = {
  preset?: AtmosphericMotePreset;
  /** Center of the drifting volume. */
  center: THREE.Vector3;
  /** Half-extents [x, y, z] of the volume in meters. */
  extents: THREE.Vector3;
  /** Particle count (default 28). */
  count?: number;
  /** Override tint color. */
  color?: THREE.ColorRepresentation;
  /** Ambient wind drift velocity in m/s. */
  wind?: THREE.Vector3;
  /** Scale multiplier. */
  scale?: number;
  seed?: number;
};

type MoteItem = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  base: THREE.Vector3;
  phase: number;
  freq: number;
  bobAmp: number;
  size: number;
  pulseSpeed: number;
  maxOpacity: number;
};

export class AtmosphericMotesFX {
  readonly group = new THREE.Group();
  private items: MoteItem[] = [];
  private center: THREE.Vector3;
  private extents: THREE.Vector3;
  private wind: THREE.Vector3;
  private preset: AtmosphericMotePreset;

  constructor(opts: AtmosphericMotesOptions) {
    this.group.name = "AtmosphericMotesFX";
    tagFxObject(this.group);

    this.preset = opts.preset ?? "motes";
    this.center = opts.center.clone();
    this.extents = opts.extents.clone();
    this.wind = (opts.wind ?? new THREE.Vector3(0.28, 0.08, 0.06)).clone();

    const rng = seededRng(opts.seed ?? 913);
    const count = opts.count ?? 28;
    const sc = opts.scale ?? 1.0;

    const defaults: Record<
      AtmosphericMotePreset,
      { color: string; additive: boolean; baseSize: number; opacity: number }
    > = {
      motes: { color: "#ffd98c", additive: true, baseSize: 0.14, opacity: 0.78 },
      embers: { color: "#ff8c3a", additive: true, baseSize: 0.11, opacity: 0.85 },
      pollen: { color: "#fff0c4", additive: false, baseSize: 0.075, opacity: 0.55 },
      petals: { color: "#e8cfd6", additive: false, baseSize: 0.13, opacity: 0.68 },
      mist_flecks: { color: "#b8c9de", additive: false, baseSize: 0.22, opacity: 0.35 },
    };

    const cfg = defaults[this.preset];
    const baseCol = new THREE.Color(opts.color ?? cfg.color);
    const tex =
      this.preset === "petals"
        ? createDebrisSpeckTexture((opts.seed ?? 913) + 7)
        : createSoftGlowTexture();
    const quad = new THREE.PlaneGeometry(1, 1);

    for (let i = 0; i < count; i++) {
      const col = baseCol.clone().multiplyScalar(0.82 + rng() * 0.36);
      if (cfg.additive) col.multiplyScalar(1.22);

      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: col,
        transparent: true,
        opacity: cfg.opacity,
        blending: cfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(quad, mat);
      mesh.renderOrder = 7;
      tagFxObject(mesh);
      this.group.add(mesh);

      this.items.push({
        mesh,
        mat,
        base: new THREE.Vector3(
          (rng() * 2 - 1) * this.extents.x,
          (rng() * 2 - 1) * this.extents.y,
          (rng() * 2 - 1) * this.extents.z,
        ),
        phase: rng() * Math.PI * 2,
        freq: 0.55 + rng() * 0.95,
        bobAmp: (0.12 + rng() * 0.3) * sc,
        size: cfg.baseSize * (0.65 + rng() * 0.85) * sc,
        pulseSpeed: 1.1 + rng() * 2.1,
        maxOpacity: cfg.opacity * (0.65 + rng() * 0.35),
      });
    }
  }

  /** Deterministically advances drifting atmospheric motes for `frame` at `fps`. */
  update(frame: number, fps: number, camera: THREE.Camera): void {
    const t = frame / Math.max(1, fps);
    const wrap = (v: number, h: number) => {
      if (h <= 1e-4) return 0;
      const span = h * 2;
      return ((((v + h) % span) + span) % span) - h;
    };

    for (const item of this.items) {
      const lx = wrap(
        item.base.x + this.wind.x * t + Math.sin(t * item.freq + item.phase) * item.bobAmp,
        this.extents.x,
      );
      const ly = wrap(
        item.base.y + this.wind.y * t + Math.cos(t * item.freq * 0.83 + item.phase) * item.bobAmp,
        this.extents.y,
      );
      const lz = wrap(
        item.base.z + this.wind.z * t + Math.sin(t * item.freq * 0.67 + item.phase * 1.4) * item.bobAmp,
        this.extents.z,
      );

      item.mesh.position.set(this.center.x + lx, this.center.y + ly, this.center.z + lz);
      item.mesh.quaternion.copy(camera.quaternion);
      if (this.preset === "petals") {
        item.mesh.rotateZ(item.phase + t * 1.4);
        item.mesh.scale.set(item.size * 1.35, item.size * 0.72, 1);
      } else {
        const pulse = 0.78 + 0.22 * Math.sin(t * item.pulseSpeed + item.phase);
        item.mesh.scale.set(item.size * pulse, item.size * pulse, 1);
      }

      // Soft edge fade near volume boundaries so wrapped particles never pop
      const edgeX = 1 - smoothstep(0.78, 1.0, Math.abs(lx) / Math.max(0.01, this.extents.x));
      const edgeY = 1 - smoothstep(0.78, 1.0, Math.abs(ly) / Math.max(0.01, this.extents.y));
      const pulseAlpha =
        this.preset === "motes" || this.preset === "embers"
          ? 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(t * item.pulseSpeed + item.phase))
          : 0.85 + 0.15 * Math.sin(t * item.pulseSpeed + item.phase);

      item.mat.opacity = clamp01(item.maxOpacity * pulseAlpha * edgeX * edgeY);
    }
  }
}

// ============================================================================
// 4. CONTINUOUS ASYMMETRIC SMOKE / STEAM / MIST PLUME
// ============================================================================

export type ContinuousPlumeOptions = {
  origin: THREE.Vector3;
  /** Ambient-light tint (e.g. `mood.fxAmbientTint`). */
  ambientTint?: THREE.ColorRepresentation;
  /** Wind drift velocity (m/s). */
  wind?: THREE.Vector3;
  /** Vertical rise speed (m/s). */
  riseSpeed?: number;
  /** Cycle duration in seconds per puff. */
  cycleSec?: number;
  /** Start & end puff diameter in meters. */
  startSize?: number;
  endSize?: number;
  /** Max opacity per puff. */
  opacity?: number;
  count?: number;
  seed?: number;
};

type PlumeItem = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  offset: number;
  wobblePhase: number;
  wobbleAmp: number;
  rotDir: number;
};

export class ContinuousPlumeFX {
  readonly group = new THREE.Group();
  private items: PlumeItem[] = [];
  private origin: THREE.Vector3;
  private wind: THREE.Vector3;
  private riseSpeed: number;
  private cycleSec: number;
  private startSize: number;
  private endSize: number;
  private opacity: number;

  constructor(opts: ContinuousPlumeOptions) {
    this.group.name = "ContinuousPlumeFX";
    tagFxObject(this.group);

    this.origin = opts.origin.clone();
    this.wind = (opts.wind ?? new THREE.Vector3(0.75, 0, 0.25)).clone();
    this.riseSpeed = opts.riseSpeed ?? 1.1;
    this.cycleSec = opts.cycleSec ?? 5.5;
    this.startSize = opts.startSize ?? 0.65;
    this.endSize = opts.endSize ?? 3.4;
    this.opacity = opts.opacity ?? 0.42;

    const count = opts.count ?? 12;
    const rng = seededRng(opts.seed ?? 419);
    const col = new THREE.Color(opts.ambientTint ?? "#a8b2bf");
    const variants = [
      createSoftPuffTexture((opts.seed ?? 419) + 1),
      createSoftPuffTexture((opts.seed ?? 419) + 2),
      createSoftPuffTexture((opts.seed ?? 419) + 3),
    ];
    const quad = new THREE.PlaneGeometry(1, 1);

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: variants[i % variants.length],
        color: col.clone().multiplyScalar(0.88 + rng() * 0.24),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(quad, mat);
      mesh.renderOrder = 6;
      tagFxObject(mesh);
      this.group.add(mesh);

      this.items.push({
        mesh,
        mat,
        offset: i / count,
        wobblePhase: rng() * Math.PI * 2,
        wobbleAmp: 0.15 + rng() * 0.35,
        rotDir: (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.4),
      });
    }
  }

  update(frame: number, fps: number, camera: THREE.Camera): void {
    const t = frame / Math.max(1, fps);
    for (const item of this.items) {
      const u = (t / this.cycleSec + item.offset) % 1;
      const age = u * this.cycleSec;
      const curlX = Math.sin(age * 1.1 + item.wobblePhase) * item.wobbleAmp * u;
      const curlZ = Math.cos(age * 0.9 + item.wobblePhase) * item.wobbleAmp * u;

      item.mesh.position.set(
        this.origin.x + this.wind.x * age * (0.4 + 0.6 * u) + curlX,
        this.origin.y + this.riseSpeed * age + this.wind.y * age,
        this.origin.z + this.wind.z * age * (0.4 + 0.6 * u) + curlZ,
      );
      item.mesh.quaternion.copy(camera.quaternion);
      item.mesh.rotateZ(item.wobblePhase + item.rotDir * age);

      const sz = THREE.MathUtils.lerp(this.startSize, this.endSize, Math.pow(u, 0.85));
      item.mesh.scale.set(sz, sz * 0.92, 1);

      const fadeIn = smoothstep(0.0, 0.16, u);
      const fadeOut = Math.pow(1 - u, 1.45);
      item.mat.opacity = clamp01(this.opacity * fadeIn * fadeOut);
    }
  }
}

export type ContrastSmokePalette = {
  /** Deep cool charcoal/indigo outer smoke plume tint (preserves silhouette depth & sky contrast). */
  outerSmokeColor: string;
  /** Mid-plume transitional soot tint. */
  midSmokeColor: string;
  /** Crisp localized hot core tint for small inner glow/ember cores (capped to HDR-safe opacity). */
  hotCoreColor: string;
  /** Safe max opacity for outer smoke puffs so background architecture remains readable. */
  maxSmokeOpacity: number;
  /** Safe max opacity for additive inner glow cores (<= MAX_ADDITIVE_GLOW_OPACITY). */
  maxCoreGlowOpacity: number;
};

/**
 * Returns a split-toned smoke & glowing-core palette calibrated to `mood` so fire, explosions,
 * steam, or hazy beats retain dark cool charcoal/indigo smoke contrast around tight warm cores
 * instead of flooding the frame with mono-hue orange/yellow soup.
 */
export function createContrastSmokePalette(mood: MoodLike): ContrastSmokePalette {
  const preset = getMoodPreset(mood);
  const darkCool = new THREE.Color(preset.hemi.groundColor).lerp(new THREE.Color("#1c2230"), 0.55);
  const midCool = new THREE.Color(preset.fxAmbientTint).lerp(new THREE.Color("#313644"), 0.58);
  return {
    outerSmokeColor: `#${darkCool.getHexString()}`,
    midSmokeColor: `#${midCool.getHexString()}`,
    hotCoreColor: preset.practical.color,
    maxSmokeOpacity: 0.44,
    maxCoreGlowOpacity: Math.min(0.48, MAX_ADDITIVE_GLOW_OPACITY),
  };
}

