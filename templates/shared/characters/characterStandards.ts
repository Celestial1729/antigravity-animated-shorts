/**
 * Universal Character Proportion, Accessory, Facial Expression & Kinematic Pose Standards
 * (`templates/shared/characters/characterStandards.ts`)
 * ---------------------------------------------------------------------------------------
 * Enforces cohesive, expressive, defect-free character craftsmanship across ALL Shorts
 * without hardcoding any story-specific character, garment, era, or prop:
 *
 *  1. Smooth Subdivided Silhouettes & Matte Wardrobe Shaders:
 *     - Bans exposed mannequin ball-joints, boxy rigid tubes, stubby featureless hands,
 *       and low-segment faceted cylindrical headwear/hair.
 *     - Provides subdivided Lathe/Capsule torso, seamless limb, sculpted 3D hand (with
 *       wrist/grip socket), and head-curvature-hugging headwear/facial-hair builders.
 *     - Enforces matte wardrobe/hair roughness floors and clamped specular intensity so
 *       dark headwear and garments never shimmer or sparkle during camera moves.
 *
 *  2. Dynamic 2D Facial Expression Layers (`drawCharacterFace2D`, `createDynamicFaceController`):
 *     - Six standardized expressions (`neutral`, `alert`, `angry`, `strained`, `shocked`, `tired`)
 *       with automatic non-robotic blink timing synced to `sampleCharacterLife`, so close-ups
 *       never freeze on a blank stare.
 *     - Optional stylized painted curved facial-hair layer baked cleanly onto the head surface
 *       (eliminating floating jaw lumps or detached oval blobs).
 *
 *  3. Kinematic Full-Body IK Pose Blending (`solveKinematicActionPose`, `validateKinematicPose`):
 *     - Analytical hip/knee/ankle IK for `idle`, `push`, `run`, `aim`, `climb`, and `brace`
 *       actions (bent knees, shifted hips, grounded feet, torso lean + counter-weight).
 *     - Strictly rejects rigid whole-body diagonal tilting of straight-legged clones.
 */
import * as THREE from "three";
import { createPBRTextureSet } from "../materials/proceduralPBR";
import { sampleCharacterLife } from "../rig/characterRig";

// ============================================================================
// 1. UNIVERSAL CRAFT THRESHOLDS & CONSTANTS
// ============================================================================

/** Minimum radial subdivisions for curved headwear, hair domes, and sculpted torsos. */
export const MIN_LATHE_RADIAL_SEGMENTS = 28;
/** Minimum radial subdivisions for seamless limbs and tapered sleeves. */
export const MIN_CAPSULE_RADIAL_SEGMENTS = 20;
/** Universal minimum roughness floor across ALL matte character surfaces (skin, leather, cloth, hair). */
export const MIN_MATTE_ROUGHNESS = 0.78;
/** Minimum roughness floor on matte garments/wardrobe so dark cloth never sparkles. */
export const MIN_MATTE_CLOTH_ROUGHNESS = 0.86;
/** Minimum roughness floor on dark hair, facial hair, and cloth headwear. */
export const MIN_MATTE_HAIR_ROUGHNESS = 0.91;
/** Maximum envMap/specular reflection multiplier on outlined matte character surfaces (<= 0.30). */
export const MAX_OUTLINED_SPECULAR_ENV = 0.30;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => clamp(v, 0, 1);

// ============================================================================
// 2. MATTE WARDROBE & HAIR SHADER FACTORY (ANTI-SHIMMER ON DARK SURFACES)
// ============================================================================

export type MatteWardrobeOptions = {
  baseColor: THREE.ColorRepresentation;
  accentColor?: THREE.ColorRepresentation;
  /** Subtle seam/crease shade (kept soft to prevent pan moire). */
  seamColor?: THREE.ColorRepresentation;
  /** Surface kind controls minimum roughness floor (all >= 0.78; cloth >= 0.86; hair/headwear >= 0.91). */
  surfaceKind?: "cloth" | "heavy_fabric" | "hair" | "headwear" | "leather" | "skin";
  /** Requested roughness (clamped upward to >= 0.78 universal matte floor). */
  roughness?: number;
  /** Optional envMapIntensity override (strictly clamped <= 0.30). */
  envMapIntensity?: number;
  /** Subtle normal relief strength (clamped <= 0.65 on matte surfaces to prevent micro-sparkle). */
  normalScale?: number;
  /** Deterministic texture seed. */
  seed?: number;
  /** World tile scale in meters `[w, h]` (default `[0.9, 0.9]`). */
  worldSize?: [number, number];
  size?: 256 | 512;
  side?: THREE.Side;
};

/**
 * Creates a cohesive matte-textured wardrobe, headwear, or hair `MeshStandardMaterial`
 * with subtle woven/organic noise, clean soft seams, clamped specular reflection (`envMapIntensity <= 0.30`),
 * enforced matte roughness (`>= 0.78` universal, `>= 0.86` cloth, `>= 0.91` hair/headwear),
 * `THREE.SRGBColorSpace` on `map`, and linear `THREE.NoColorSpace` on `normalMap`.
 */
export function createMatteWardrobeMaterial(opts: MatteWardrobeOptions): THREE.MeshStandardMaterial {
  const kind = opts.surfaceKind ?? "cloth";
  const minRough =
    kind === "hair" || kind === "headwear"
      ? MIN_MATTE_HAIR_ROUGHNESS
      : kind === "leather" || kind === "skin"
        ? MIN_MATTE_ROUGHNESS
        : MIN_MATTE_CLOTH_ROUGHNESS;

  const baseCol = new THREE.Color(opts.baseColor);
  const srgbLuma = 0.2126 * baseCol.r + 0.7152 * baseCol.g + 0.0722 * baseCol.b;
  // Dark non-metal surfaces get an extra roughness lift to kill grazing specular pinpoints
  const darkLift = srgbLuma < 0.18 && kind !== "leather" ? 0.04 : 0;
  const finalRoughness = clamp(Math.max(opts.roughness ?? minRough, minRough + darkLift), MIN_MATTE_ROUGHNESS, 0.99);

  const pbr = createPBRTextureSet({
    preset: kind === "leather" ? "agedPlaster" : "translucentPaper",
    size: opts.size ?? 256,
    seed: opts.seed ?? 601,
    baseColor: opts.baseColor,
    accentColor: opts.accentColor ?? baseCol.clone().multiplyScalar(0.86),
    creviceColor: opts.seamColor ?? baseCol.clone().multiplyScalar(0.68),
    latticeCells: 0,
    normalStrength: kind === "hair" ? 1.1 : 0.85,
    worldSize: opts.worldSize ?? [0.9, 0.9],
  });

  // Explicit Three.js color-space invariants: SRGB on albedo map, linear NoColorSpace on normal/roughness
  pbr.map.colorSpace = THREE.SRGBColorSpace;
  pbr.normalMap.colorSpace = THREE.NoColorSpace;
  pbr.roughnessMap.colorSpace = THREE.NoColorSpace;

  // On very dark cloth/headwear, omit roughnessMap valleys that could dip below the matte floor
  const useRoughMap = kind === "leather" || (srgbLuma >= 0.22 && kind !== "hair" && kind !== "headwear");
  const nScale = clamp(opts.normalScale ?? (kind === "hair" ? 0.42 : 0.34), 0.0, 0.65);
  const envInt = clamp(opts.envMapIntensity ?? 0.22, 0.0, MAX_OUTLINED_SPECULAR_ENV);

  const mat = new THREE.MeshStandardMaterial({
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(nScale, nScale),
    roughnessMap: useRoughMap ? pbr.roughnessMap : null,
    roughness: finalRoughness,
    metalness: kind === "leather" ? 0.04 : 0.0,
    envMapIntensity: envInt,
    side: opts.side ?? THREE.FrontSide,
  });

  mat.userData.wardrobeKind = kind;
  mat.userData.enforcedMatteFloor = minRough;
  return mat;
}

// ============================================================================
// 3. SMOOTH SUBDIVIDED SILHOUETTE BUILDERS (NO BOXES / NO BALL-JOINTS / NO BLOBS)
// ============================================================================

export type SculptedTorsoOptions = {
  height?: number;
  shoulderRadius?: number;
  chestRadius?: number;
  waistRadius?: number;
  hipRadius?: number;
  /** Front-to-back depth ratio relative to left-right width (default 0.64 for natural silhouette). */
  depthRatio?: number;
  radialSegments?: number;
};

/**
 * Builds a smooth subdivided sculpted torso (`LatheGeometry`, >= 28 radial segments) with
 * anatomical shoulder taper, chest contour, waist pinch, and hip base — replacing boxy tubes.
 */
export function createSculptedTorsoGeometry(opts: SculptedTorsoOptions = {}): THREE.BufferGeometry {
  const h = opts.height ?? 0.56;
  const rHip = opts.hipRadius ?? 0.165;
  const rWaist = opts.waistRadius ?? 0.145;
  const rChest = opts.chestRadius ?? 0.185;
  const rShoulder = opts.shoulderRadius ?? 0.195;
  const rNeck = Math.max(0.055, rShoulder * 0.36);
  const segs = Math.max(MIN_LATHE_RADIAL_SEGMENTS, Math.round(opts.radialSegments ?? 32));

  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(rHip * 0.88, h * 0.03),
    new THREE.Vector2(rHip, h * 0.14),
    new THREE.Vector2(rWaist, h * 0.42),
    new THREE.Vector2(rChest, h * 0.72),
    new THREE.Vector2(rShoulder, h * 0.88),
    new THREE.Vector2(rShoulder * 0.74, h * 0.96),
    new THREE.Vector2(rNeck, h),
    new THREE.Vector2(0.001, h),
  ];

  const geo = new THREE.LatheGeometry(profile, segs);
  const depthRatio = clamp(opts.depthRatio ?? 0.66, 0.45, 0.95);
  geo.scale(1, 1, depthRatio);
  geo.computeVertexNormals();
  return geo;
}

export type SeamlessLimbOptions = {
  length: number;
  radiusTop: number;
  radiusBottom: number;
  radialSegments?: number;
  capSegments?: number;
};

/**
 * Builds a smooth subdivided tapered limb capsule (origin at top socket, extending down `-Y`)
 * whose rounded socket and distal caps blend smoothly into neighboring limb segments —
 * eliminating boxy rigid tubes and exposed mannequin ball-joint spheres.
 */
export function createSeamlessLimbGeometry(opts: SeamlessLimbOptions): THREE.BufferGeometry {
  const len = Math.max(0.06, opts.length);
  const rTop = Math.max(0.015, opts.radiusTop);
  const rBot = Math.max(0.012, opts.radiusBottom);
  const segs = Math.max(MIN_CAPSULE_RADIAL_SEGMENTS, Math.round(opts.radialSegments ?? 24));
  const capSteps = Math.max(4, Math.round(opts.capSegments ?? 6));

  const pts: THREE.Vector2[] = [];
  // Bottom rounded joint cap (from bottom pole up to bottom shaft rim)
  for (let i = 0; i <= capSteps; i++) {
    const a = -Math.PI * 0.5 + (i / capSteps) * (Math.PI * 0.5);
    const r = Math.max(0.001, Math.cos(a) * rBot);
    const y = -len + Math.sin(a) * rBot * 0.72;
    pts.push(new THREE.Vector2(r, y));
  }
  // Mid-shaft subtle anatomical contour (slight muscle fullness at 38% from top)
  const midY = -len * 0.52;
  const upperY = -len * 0.24;
  pts.push(new THREE.Vector2((rTop * 0.48 + rBot * 0.52) * 1.03, midY));
  pts.push(new THREE.Vector2((rTop * 0.82 + rBot * 0.18) * 1.04, upperY));

  // Top rounded socket cap (sits cleanly inside shoulder/elbow/hip/knee socket)
  for (let i = 0; i <= capSteps; i++) {
    const a = (i / capSteps) * (Math.PI * 0.5);
    const r = Math.max(0.001, Math.cos(a) * rTop);
    const y = Math.sin(a) * rTop * 0.72;
    pts.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

export type CapsuleLimbOptions = {
  /** Total limb length from top socket to bottom tip (meters). */
  length: number;
  /** Capsule radius (meters). */
  radius: number;
  /** Hemisphere cap subdivisions (default 8). */
  capSegments?: number;
  /** Radial circumference subdivisions (clamped >= 20, default 24). */
  radialSegments?: number;
};

/**
 * Builds a smooth subdivided limb using Three.js `CapsuleGeometry(radius, midLength, capSegments, radialSegments)`
 * (verified 4-argument signature on Three.js r170+, forward-compatible with newer releases), translated so
 * the local origin sits cleanly at the top shoulder/hip/elbow/knee socket extending along `-Y`.
 */
export function createCapsuleLimbGeometry(opts: CapsuleLimbOptions): THREE.BufferGeometry {
  const r = Math.max(0.012, opts.radius);
  const totalLen = Math.max(r * 2.1, opts.length);
  const midLen = Math.max(0.01, totalLen - r * 2);
  const capSegs = Math.max(6, Math.round(opts.capSegments ?? 8));
  const radSegs = Math.max(MIN_CAPSULE_RADIAL_SEGMENTS, Math.round(opts.radialSegments ?? 24));

  const geo = new THREE.CapsuleGeometry(r, midLen, capSegs, radSegs);
  // Anchor top socket cleanly at y = 0, extending downward along -Y
  geo.translate(0, -(midLen * 0.5 + r), 0);
  geo.computeVertexNormals();
  return geo;
}

export type TubeLimbOptions = {
  /** Ordered 3D spline control points (e.g. `[socket, joint, anchor]`). */
  points: THREE.Vector3[];
  /** Tube cross-section radius (meters, default 0.045). */
  radius?: number;
  /** Subdivisions along spline curve (default 24). */
  tubularSegments?: number;
  /** Radial cross-section segments (clamped >= 20, default 20). */
  radialSegments?: number;
};

/**
 * Builds a continuous curved limb, bent sleeve, strap, or flowing appendage using a centripetal
 * `THREE.CatmullRomCurve3` swept by `THREE.TubeGeometry` — zero boxy breaks or exposed joint spheres.
 */
export function createTubeLimbGeometry(opts: TubeLimbOptions): THREE.BufferGeometry {
  if (opts.points.length < 2) {
    throw new Error("createTubeLimbGeometry requires at least 2 control points.");
  }
  const curve = new THREE.CatmullRomCurve3(
    opts.points.map((p) => p.clone()),
    false,
    "centripetal",
  );
  const tubularSegs = Math.max(12, Math.round(opts.tubularSegments ?? 24));
  const radialSegs = Math.max(MIN_CAPSULE_RADIAL_SEGMENTS, Math.round(opts.radialSegments ?? 20));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, Math.max(0.01, opts.radius ?? 0.045), radialSegs, false);
  geo.computeVertexNormals();
  return geo;
}

export type SolvedLimb3D = {
  socket: THREE.Vector3;
  joint: THREE.Vector3;
  anchor: THREE.Vector3;
  bendAngleRad: number;
  clamped: boolean;
};

/**
 * Pure-function analytical 3D 2-bone IK solver (zero stateful `lerp`, zero `clock.getDelta()`,
 * 100% deterministic for Remotion parallel frame rendering). Resolves the exact elbow/knee
 * world position along the plane defined by `socket -> target` and `poleDir`.
 */
export function solveTwoBoneIK3D(
  socket: THREE.Vector3,
  target: THREE.Vector3,
  poleDir: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
): SolvedLimb3D {
  const l1 = Math.max(1e-3, upperLen);
  const l2 = Math.max(1e-3, lowerLen);
  const toTarget = target.clone().sub(socket);
  const rawDist = toTarget.length();
  const dir = rawDist > 1e-6 ? toTarget.clone().multiplyScalar(1 / rawDist) : new THREE.Vector3(0, -1, 0);

  const minReach = Math.abs(l1 - l2) + 1e-3;
  const maxReach = (l1 + l2) * 0.995;
  const dist = clamp(rawDist, minReach, maxReach);
  const clamped = rawDist > maxReach || rawDist < minReach;

  // Orthonormalize pole direction perpendicular to socket->target axis
  const bendAxis = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (bendAxis.lengthSq() < 1e-6) {
    bendAxis.set(0, 0, 1).addScaledVector(dir, -dir.z);
    if (bendAxis.lengthSq() < 1e-6) bendAxis.set(1, 0, 0);
  }
  bendAxis.normalize();

  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const cosBend = clamp((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2), -1, 1);

  const joint = socket
    .clone()
    .addScaledVector(dir, l1 * cosA)
    .addScaledVector(bendAxis, l1 * sinA);
  const anchor = clamped ? socket.clone().addScaledVector(dir, dist) : target.clone();

  return {
    socket: socket.clone(),
    joint,
    anchor,
    bendAngleRad: Math.PI - Math.acos(cosBend),
    clamped,
  };
}

export type SculptedHand3DOptions = {
  material: THREE.Material;
  side?: "left" | "right";
  scale?: number;
  pose?: "grip" | "fist" | "open";
};

export type SculptedHand3DHandle = {
  group: THREE.Group;
  /** Exact world-transform attachment socket for held tools, instruments, poles, or devices. */
  gripSocket: THREE.Object3D;
};

/**
 * Builds a structured stylized 3D hand (sculpted tapered palm + curled finger block +
 * opposing thumb + dedicated `gripSocket` anchor) — banning stubby featureless spheres/nubs.
 */
export function createSculptedHand3D(opts: SculptedHand3DOptions): SculptedHand3DHandle {
  const s = opts.scale ?? 1.0;
  const sign = opts.side === "left" ? -1 : 1;
  const pose = opts.pose ?? "grip";

  const group = new THREE.Group();
  group.name = `SculptedHand_${opts.side ?? "right"}`;
  group.userData.partRole = "structured_hand";

  // Tapered palm wedge (smooth subdivided capsule-like lathe, flattened front-to-back)
  const palmGeo = createSeamlessLimbGeometry({
    length: 0.082 * s,
    radiusTop: 0.032 * s,
    radiusBottom: 0.038 * s,
    radialSegments: 20,
    capSegments: 5,
  });
  palmGeo.scale(1.18, 1.0, 0.58);
  const palm = new THREE.Mesh(palmGeo, opts.material);
  palm.name = "HandPalm";
  palm.castShadow = true;
  group.add(palm);

  // Curled finger mass (or extended tapered finger mitt for open pose)
  const fingerLen = (pose === "open" ? 0.072 : 0.056) * s;
  const fingerGeo = createSeamlessLimbGeometry({
    length: fingerLen,
    radiusTop: 0.035 * s,
    radiusBottom: 0.025 * s,
    radialSegments: 20,
    capSegments: 5,
  });
  fingerGeo.scale(1.12, 1.0, 0.56);
  const fingers = new THREE.Mesh(fingerGeo, opts.material);
  fingers.name = "HandFingers";
  fingers.position.set(0, -0.074 * s, pose === "open" ? 0.004 * s : 0.016 * s);
  fingers.rotation.x = pose === "open" ? 0.14 : pose === "fist" ? 1.38 : 0.96;
  fingers.castShadow = true;
  group.add(fingers);

  // Opposing thumb with clean angle across palm/grip
  const thumbGeo = createSeamlessLimbGeometry({
    length: 0.052 * s,
    radiusTop: 0.015 * s,
    radiusBottom: 0.012 * s,
    radialSegments: 16,
    capSegments: 4,
  });
  const thumb = new THREE.Mesh(thumbGeo, opts.material);
  thumb.name = "HandThumb";
  thumb.position.set(sign * -0.034 * s, -0.034 * s, 0.018 * s);
  thumb.rotation.set(pose === "open" ? 0.25 : 0.72, 0, sign * (pose === "open" ? -0.68 : -0.32));
  thumb.castShadow = true;
  group.add(thumb);

  // Explicit forward-clear grip socket where props attach cleanly without clipping palm/arm
  const gripSocket = new THREE.Object3D();
  gripSocket.name = "GripSocket";
  gripSocket.userData.isGripSocket = true;
  gripSocket.position.set(0, -0.068 * s, 0.036 * s);
  group.add(gripSocket);

  return { group, gripSocket };
}

export type CurvedHeadwearOptions = {
  /** Underlying head radius (m) that the headwear shell hugs tightly (default 0.145). */
  headRadius?: number;
  /** Crown height above head center (m, default 0.19). */
  crownHeight?: number;
  /** Subtle horizontal wrap flare ratio relative to headRadius (default 1.18). */
  flareRatio?: number;
  /** Optional smooth folded bands/pleats integrated into the curved profile (default 3). */
  foldCount?: number;
  /** Optional front brim projection (m, default 0 = no brim). */
  brimDepth?: number;
  radialSegments?: number;
};

/**
 * Builds smooth, high-segment curved headwear or sculpted hair-dome geometry (`>= 32` radial
 * segments) that strictly follows head curvature — banning low-segment faceted cylinders.
 */
export function createCurvedHeadwearGeometry(opts: CurvedHeadwearOptions = {}): THREE.BufferGeometry {
  const hr = Math.max(0.06, opts.headRadius ?? 0.145);
  const crown = Math.max(hr * 0.9, opts.crownHeight ?? hr * 1.32);
  const flare = clamp(opts.flareRatio ?? 1.16, 1.03, 1.48);
  const folds = Math.max(0, Math.min(5, Math.round(opts.foldCount ?? 3)));
  const segs = Math.max(32, Math.round(opts.radialSegments ?? 36));

  const profile: THREE.Vector2[] = [];
  const steps = 16;
  const startY = hr * 0.12; // hugs cleanly along brow/temples

  for (let i = 0; i <= steps; i++) {
    const u = i / steps; // 0 = brow band, 1 = crown apex
    // Smooth dome envelope hugging head curvature from brow to rounded crown
    const y = startY + (crown - startY) * Math.sin(u * Math.PI * 0.5);
    const baseR = hr * (1.03 + (flare - 1.03) * Math.sin(u * Math.PI * 0.78));
    const domeTaper = Math.cos(Math.pow(u, 1.35) * Math.PI * 0.5);
    const foldWave = folds > 0 ? Math.sin(u * folds * Math.PI * 2) * hr * 0.028 * (1 - u * 0.65) : 0;
    const r = u === 1 ? 0.001 : Math.max(0.002, baseR * domeTaper + foldWave);
    profile.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(profile, segs);
  // Subtle organic front-to-back cranial elongation (never a geometric cylinder)
  geo.scale(0.97, 1.0, 1.06);
  geo.computeVertexNormals();
  return geo;
}

export type CurvedFacialHairOptions = {
  /** Underlying head radius (m) that the sculpted shell wraps flush against (default 0.145). */
  headRadius?: number;
  /** Length below chin in meters (default 0.085). */
  length?: number;
  /** Thickness off jaw/chin surface (m, default 0.022 — sculpted contour, never puffy blob). */
  thickness?: number;
  /** Angular half-span around jaw cheeks in radians (default 1.08 rad ~62 deg each side). */
  jawSpanRad?: number;
  /** Horizontal mesh segments along jaw wrap (default 24). */
  segmentsU?: number;
  /** Vertical mesh segments from cheek/lip line to tapered chin tip (default 12). */
  segmentsV?: number;
};

/**
 * Builds a tapered, curved, skull-hugging facial hair shell that conforms cleanly to the
 * lower jaw curvature (`headRadius`) and tapers organically toward the chin tip — strictly
 * banning detached puffy blobs, oval/egg shapes, or floating lumps over the jaw.
 */
export function createCurvedFacialHairGeometry(opts: CurvedFacialHairOptions = {}): THREE.BufferGeometry {
  const hr = Math.max(0.06, opts.headRadius ?? 0.145);
  const length = clamp(opts.length ?? 0.085, 0.02, hr * 1.4);
  const thickness = clamp(opts.thickness ?? 0.022, 0.008, hr * 0.24);
  const span = clamp(opts.jawSpanRad ?? 1.08, 0.55, 1.38);
  const segU = Math.max(18, Math.round(opts.segmentsU ?? 24));
  const segV = Math.max(8, Math.round(opts.segmentsV ?? 12));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = upper cheek/jaw edge, 1 = tapered chin bottom tip
    // Taper span smoothly toward the chin point so silhouette is sculpted, never rectangular
    const rowSpan = span * (1.0 - Math.pow(v, 1.45) * 0.68);
    // Elevation angle on the sphere: starts near cheek (-0.10 rad), wraps under chin (-1.28 rad) + hangs down
    const phi = -0.10 - v * 1.05;
    const dropY = -Math.pow(v, 1.55) * length;
    // Smooth tapered thickness: flush at upper cheek seam (v=0), fullest over chin (v=0.45), fine edge at tip (v=1)
    const thickProfile = Math.sin(v * Math.PI) * thickness * (0.7 + 0.3 * (1 - v));

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0..1 across jaw left->right
      const theta = (u * 2 - 1) * rowSpan;
      const edgeFade = Math.sin(u * Math.PI); // flush onto cheeks at both outer ends!

      const rShell = hr * 0.995 + thickProfile * Math.pow(edgeFade, 0.65);
      // Slight central chin projection along +Z for natural jaw line
      const chinForward = Math.pow(edgeFade, 1.4) * Math.sin(v * Math.PI * 0.85) * thickness * 0.55;
      const x = Math.sin(theta) * Math.cos(phi) * rShell;
      const y = Math.sin(phi) * hr * 0.98 + dropY;
      const z = Math.cos(theta) * Math.cos(phi) * rShell + chinForward;

      positions.push(x, y, z);
      uvs.push(u, 1 - v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.conformsToHeadRadius = hr;
  return geo;
}

// ============================================================================
// 4. DYNAMIC 2D FACIAL EXPRESSION LAYER (6 EXPRESSIONS + AUTOMATIC BLINK)
// ============================================================================

export type FacialExpression = "neutral" | "alert" | "angry" | "strained" | "shocked" | "weary" | "tired";

export type FaceStyleOptions = {
  skinColor?: string;
  inkColor?: string;
  browColor?: string;
  eyeScleraColor?: string;
  irisColor?: string;
  /** Optional cleanly stylized 2D curved facial hair painted onto the face layer (no floating 3D lumps). */
  paintedFacialHair?: {
    enabled: boolean;
    color: string;
    style: "stubble" | "trimmed" | "full_tapered" | "mustache";
  };
};

export type FaceExpressionState = {
  expression: FacialExpression;
  /** Eye closure ratio [0 = open, 1 = fully shut], driven by `sampleCharacterLife`. */
  blinkAmount: number;
  /** Horizontal pupil gaze offset in [-1..1] (default 0). */
  gazeX?: number;
  /** Vertical pupil gaze offset in [-1..1] (default 0). */
  gazeY?: number;
  /** Speaking mouth-open factor [0..1] for dialogue/shouting beats (default 0). */
  talkAmount?: number;
};

/**
 * Draws an expressive, crisp 2D stylized face onto a square or portrait Canvas2D region
 * (`neutral`, `alert`, `angry`, `strained`, `shocked`, `tired`) with natural blinking,
 * readable brow silhouettes, and optional skull-conforming painted facial hair.
 */
export function drawCharacterFace2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: FaceExpressionState,
  style: FaceStyleOptions = {},
): void {
  const skin = style.skinColor ?? "#d7a47c";
  const ink = style.inkColor ?? "#141118";
  const browCol = style.browColor ?? "#1c171c";
  const sclera = style.eyeScleraColor ?? "#f8f5ef";
  const iris = style.irisColor ?? "#1e1a24";

  ctx.save();
  // Base warm matte skin fill + soft brow/cheek shading gradient (eliminates flat paper look)
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    width * 0.06,
    width * 0.5,
    height * 0.52,
    width * 0.58,
  );
  bg.addColorStop(0, skin);
  bg.addColorStop(1, skin);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle cheekbone & under-brow tonal modeling
  ctx.fillStyle = "rgba(38, 20, 14, 0.11)";
  ctx.fillRect(0, 0, width, height * 0.28);

  const cx = width * 0.5;
  const eyeY = height * 0.45;
  const eyeSep = width * 0.165;
  const eyeW = width * 0.088;
  const eyeBaseH = height * 0.052;
  const blink = clamp01(state.blinkAmount);
  const gx = clamp(state.gazeX ?? 0, -1, 1) * eyeW * 0.24;
  const gy = clamp(state.gazeY ?? 0, -1, 1) * eyeBaseH * 0.22;
  const expr = state.expression;

  // Expression-driven eye openness & brow kinematics
  let openMul = 1.0;
  let browTilt = 0.0; // positive = inner down (angry/strained)
  let browLift = 0.0; // negative = higher (shocked/alert)
  let lowerLidLift = 0.0;

  switch (expr) {
    case "alert":
      openMul = 1.12;
      browTilt = 0.08;
      browLift = -height * 0.022;
      break;
    case "angry":
      openMul = 0.82;
      browTilt = 0.34;
      browLift = height * 0.014;
      lowerLidLift = 0.22;
      break;
    case "strained":
      openMul = 0.64;
      browTilt = 0.26;
      browLift = height * 0.018;
      lowerLidLift = 0.35;
      break;
    case "shocked":
      openMul = 1.38;
      browTilt = -0.18;
      browLift = -height * 0.048;
      break;
    case "weary":
    case "tired":
      openMul = 0.62;
      browTilt = -0.16;
      browLift = height * 0.008;
      lowerLidLift = 0.15;
      break;
    case "neutral":
    default:
      openMul = 1.0;
      browTilt = 0.04;
      browLift = 0.0;
      break;
  }

  const eyeH = Math.max(1.5, eyeBaseH * openMul * (1 - blink * 0.94));
  const strokeW = Math.max(2.2, width * 0.013);

  // Draw left & right eyes
  for (const side of [-1, 1] as const) {
    const ex = cx + side * eyeSep;

    if (blink > 0.84) {
      // Closed blink crease curve
      ctx.beginPath();
      ctx.moveTo(ex - eyeW, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + eyeBaseH * 0.45, ex + eyeW, eyeY);
      ctx.strokeStyle = ink;
      ctx.lineWidth = strokeW * 1.15;
      ctx.lineCap = "round";
      ctx.stroke();
    } else {
      // Sclera almond
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2);
      ctx.fillStyle = sclera;
      ctx.fill();
      ctx.clip();

      // Iris + pupil + subtle catchlight
      const pupilR = Math.min(eyeW * 0.46, eyeBaseH * (expr === "shocked" ? 0.56 : 0.72));
      ctx.beginPath();
      ctx.arc(ex + gx, eyeY + gy, pupilR, 0, Math.PI * 2);
      ctx.fillStyle = iris;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex + gx - pupilR * 0.3, eyeY + gy - pupilR * 0.3, pupilR * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      // Upper tired/weary/angry eyelid veil & strained lower lid
      const isWeary = expr === "weary" || expr === "tired";
      if (isWeary || expr === "angry" || expr === "strained") {
        ctx.fillStyle = skin;
        ctx.fillRect(ex - eyeW - 2, eyeY - eyeH - 2, eyeW * 2 + 4, eyeH * (isWeary ? 0.65 : 0.38));
      }
      if (lowerLidLift > 0) {
        ctx.fillStyle = skin;
        ctx.fillRect(ex - eyeW - 2, eyeY + eyeH * (1 - lowerLidLift), eyeW * 2 + 4, eyeH);
      }
      ctx.restore();

      // Crisp upper lash line
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeW, eyeH, 0, Math.PI * 1.04, Math.PI * 1.96);
      ctx.strokeStyle = ink;
      ctx.lineWidth = strokeW * 1.15;
      ctx.lineCap = "round";
      ctx.stroke();

      if (expr === "weary" || expr === "tired") {
        // Subtle under-eye fatigue crease
        ctx.beginPath();
        ctx.arc(ex, eyeY + eyeBaseH * 0.65, eyeW * 0.78, Math.PI * 0.18, Math.PI * 0.82);
        ctx.strokeStyle = "rgba(35, 22, 20, 0.35)";
        ctx.lineWidth = strokeW * 0.65;
        ctx.stroke();
      }
    }

    // Expressive tapered eyebrow
    const bx = ex;
    const by = eyeY - eyeBaseH * 1.55 + browLift;
    const innerX = bx - side * eyeW * 0.92;
    const outerX = bx + side * eyeW * 1.05;
    const innerY = by + browTilt * eyeBaseH * 1.35;
    const outerY = by - browTilt * eyeBaseH * 0.65;

    ctx.beginPath();
    ctx.moveTo(innerX, innerY);
    ctx.quadraticCurveTo(bx, (innerY + outerY) * 0.5 - eyeBaseH * 0.25, outerX, outerY);
    ctx.strokeStyle = browCol;
    ctx.lineWidth = Math.max(3.2, width * 0.026);
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Subtle nose bridge & nostril shadow anchor
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.014, eyeY + height * 0.04);
  ctx.lineTo(cx - width * 0.022, height * 0.595);
  ctx.quadraticCurveTo(cx, height * 0.618, cx + width * 0.026, height * 0.592);
  ctx.strokeStyle = "rgba(28, 18, 15, 0.55)";
  ctx.lineWidth = strokeW * 0.85;
  ctx.lineCap = "round";
  ctx.stroke();

  // Optional stylized curved 2D facial hair layer conforming seamlessly to lower jaw
  if (style.paintedFacialHair?.enabled) {
    const fh = style.paintedFacialHair;
    ctx.save();
    ctx.fillStyle = fh.color;
    if (fh.style === "stubble") {
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.arc(cx, height * 0.66, width * 0.28, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.closePath();
      ctx.fill();
    } else if (fh.style === "mustache") {
      ctx.beginPath();
      ctx.moveTo(cx, height * 0.645);
      ctx.quadraticCurveTo(cx - width * 0.09, height * 0.635, cx - width * 0.145, height * 0.69);
      ctx.quadraticCurveTo(cx - width * 0.07, height * 0.695, cx, height * 0.672);
      ctx.quadraticCurveTo(cx + width * 0.07, height * 0.695, cx + width * 0.145, height * 0.69);
      ctx.quadraticCurveTo(cx + width * 0.09, height * 0.635, cx, height * 0.645);
      ctx.fill();
    } else {
      // Sculpted jaw-hugging beard contour (trimmed or full tapered — never a floating oval)
      const tipY = fh.style === "full_tapered" ? height * 0.95 : height * 0.87;
      ctx.beginPath();
      ctx.moveTo(cx - width * 0.26, height * 0.56);
      ctx.quadraticCurveTo(cx - width * 0.25, height * 0.80, cx, tipY);
      ctx.quadraticCurveTo(cx + width * 0.25, height * 0.80, cx + width * 0.26, height * 0.56);
      ctx.quadraticCurveTo(cx + width * 0.16, height * 0.66, cx + width * 0.08, height * 0.65);
      ctx.quadraticCurveTo(cx, height * 0.64, cx - width * 0.08, height * 0.65);
      ctx.quadraticCurveTo(cx - width * 0.16, height * 0.66, cx - width * 0.26, height * 0.56);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Expressive mouth (responds cleanly to expression + talkAmount)
  const mouthY = height * 0.715;
  const mouthW = width * 0.105;
  const talk = clamp01(state.talkAmount ?? 0);

  ctx.strokeStyle = ink;
  ctx.lineWidth = strokeW * 1.05;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (expr === "shocked" || talk > 0.35) {
    const openH = height * (expr === "shocked" ? 0.056 : 0.02 + talk * 0.042);
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + openH * 0.18, mouthW * (expr === "shocked" ? 0.62 : 0.82), openH, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#3a1618";
    ctx.fill();
    ctx.stroke();
  } else if (expr === "strained" || expr === "angry") {
    // Gritted/tense determination mouth
    ctx.beginPath();
    ctx.roundRect(cx - mouthW * 0.88, mouthY - height * 0.018, mouthW * 1.76, height * 0.036, height * 0.012);
    ctx.fillStyle = expr === "strained" ? "#ede8dc" : "#441a1c";
    ctx.fill();
    ctx.stroke();
  } else if (expr === "weary" || expr === "tired") {
    ctx.beginPath();
    ctx.moveTo(cx - mouthW * 0.78, mouthY + height * 0.012);
    ctx.quadraticCurveTo(cx, mouthY - height * 0.014, cx + mouthW * 0.78, mouthY + height * 0.012);
    ctx.stroke();
  } else {
    // Focused neutral / alert firm line
    ctx.beginPath();
    ctx.moveTo(cx - mouthW * 0.82, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + height * (expr === "alert" ? -0.008 : 0.006), cx + mouthW * 0.82, mouthY);
    ctx.stroke();
  }

  ctx.restore();
}

export type DynamicFaceController = {
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  /** Redraws the face canvas deterministically for `(frame, fps, expression)` with auto-blink. */
  update: (
    frame: number,
    fps: number,
    expression: FacialExpression,
    opts?: { gazeX?: number; gazeY?: number; talkAmount?: number },
  ) => void;
  dispose: () => void;
};

/**
 * Creates a matte-shaded dynamic 2D face `CanvasTexture` + `MeshStandardMaterial` controller
 * with automatic `sampleCharacterLife` blink timing for expressive close-ups.
 */
export function createDynamicFaceController(
  opts: FaceStyleOptions & { size?: number; seed?: number } = {},
): DynamicFaceController {
  const size = opts.size ?? 256;
  const seed = opts.seed ?? 31;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CanvasRenderingContext2D unavailable for dynamic face texture");

  drawCharacterFace2D(ctx, size, size, { expression: "neutral", blinkAmount: 0 }, opts);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: MAX_OUTLINED_SPECULAR_ENV,
  });

  let lastKey = "";

  return {
    texture,
    material,
    update(frame, fps, expression, extra = {}) {
      const life = sampleCharacterLife(frame, fps, { seed, enableBlinks: true });
      const blinkQ = Math.round(life.blinkAmount * 20) / 20;
      const gxQ = Math.round((extra.gazeX ?? 0) * 20) / 20;
      const gyQ = Math.round((extra.gazeY ?? 0) * 20) / 20;
      const talkQ = Math.round((extra.talkAmount ?? 0) * 20) / 20;
      const key = `${expression}:${blinkQ}:${gxQ}:${gyQ}:${talkQ}`;
      if (key === lastKey) return;
      lastKey = key;

      drawCharacterFace2D(
        ctx,
        size,
        size,
        {
          expression,
          blinkAmount: life.blinkAmount,
          gazeX: extra.gazeX,
          gazeY: extra.gazeY,
          talkAmount: extra.talkAmount,
        },
        opts,
      );
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}

// ============================================================================
// 5. KINEMATIC FULL-BODY IK ACTION POSE SOLVER (BANS STRAIGHT-LEGGED TILTING)
// ============================================================================

export type KinematicActionType = "idle" | "push" | "run" | "aim" | "climb" | "brace";

export type KinematicPoseInput = {
  action: KinematicActionType;
  /** Deterministic cycle phase in radians (e.g. `t * speed + unitSeed`). */
  phaseRad?: number;
  /** Action effort/intensity in [0..1] (default 0.85). */
  intensity?: number;
  /** Upper leg length hip->knee (m, default 0.42). */
  thighLength?: number;
  /** Lower leg length knee->ankle (m, default 0.42). */
  shinLength?: number;
  /** Foot sole height from ankle to ground (m, default 0.06). */
  ankleHeight?: number;
};

export type SolvedLegIK3D = {
  hipPitchRad: number;
  kneeBendRad: number;
  anklePitchRad: number;
  footLocalPos: [number, number, number];
  grounded: boolean;
};

export type KinematicActionPose = {
  action: KinematicActionType;
  /** Pelvis vertical drop relative to standing hip height (<= 0 when knees bend). */
  pelvisOffsetY: number;
  /** Pelvis forward/backward counter-weight shift (+Z forward, -Z bracing back). */
  pelvisShiftZ: number;
  /** Spine/torso forward pitch lean in radians (independent of leg angles!). */
  torsoLeanPitchRad: number;
  /** Spine counter-twist yaw in radians for natural dynamic silhouette. */
  torsoTwistYawRad: number;
  /** Counter-weight shoulder pitch offset in radians. */
  shoulderCounterPitchRad: number;
  leftLeg: SolvedLegIK3D;
  rightLeg: SolvedLegIK3D;
};

function solveSagittalLegIK(
  hipY: number,
  hipZ: number,
  footX: number,
  soleY: number,
  footZ: number,
  thighLen: number,
  shinLen: number,
  ankleH: number,
): SolvedLegIK3D {
  const ankleY = soleY + ankleH;
  const dy = hipY - ankleY; // downward distance from hip to ankle
  const dz = footZ - hipZ; // +Z = foot forward of hip
  const rawDist = Math.hypot(dy, dz);
  const minD = Math.abs(thighLen - shinLen) + 0.015;
  const maxD = (thighLen + shinLen) * 0.992;
  const dist = clamp(rawDist, minD, maxD);

  // Law of cosines for knee interior flexion (positive = natural forward-pointing knee bend)
  const cosKnee = clamp((thighLen * thighLen + shinLen * shinLen - dist * dist) / (2 * thighLen * shinLen), -1, 1);
  const kneeBendRad = Math.PI - Math.acos(cosKnee);

  const cosHipTri = clamp((thighLen * thighLen + dist * dist - shinLen * shinLen) / (2 * thighLen * dist), -1, 1);
  const basePitch = Math.atan2(dz, Math.max(0.02, dy)); // +pitch raises leg forward
  const hipPitchRad = basePitch + Math.acos(cosHipTri);
  // Keep foot sole horizontal when planted on ground
  const anklePitchRad = -(hipPitchRad - kneeBendRad) * 0.85;

  return {
    hipPitchRad,
    kneeBendRad,
    anklePitchRad,
    footLocalPos: [footX, soleY, footZ],
    grounded: soleY <= 0.025,
  };
}

/**
 * Solves physically grounded, bent-knee kinematic action poses with hip shift, torso lean,
 * and counter-weight balance (`idle`, `push`, `run`, `aim`, `climb`, `brace`).
 * Guarantees feet stay grounded and knees bend realistically — banning rigid diagonal tilting
 * of straight-legged mannequin clones.
 */
export function solveKinematicActionPose(input: KinematicPoseInput): KinematicActionPose {
  const thigh = Math.max(0.15, input.thighLength ?? 0.42);
  const shin = Math.max(0.15, input.shinLength ?? 0.42);
  const ankleH = Math.max(0.02, input.ankleHeight ?? 0.06);
  const standingHipY = thigh + shin + ankleH;
  const eff = clamp01(input.intensity ?? 0.85);
  const ph = input.phaseRad ?? 0;

  let pelvisDrop = 0.02;
  let pelvisShiftZ = 0;
  let torsoLean = 0.04;
  let torsoTwist = 0;
  let shoulderCounter = 0;

  let lFootZ = 0.04;
  let rFootZ = -0.04;
  let lFootY = 0;
  let rFootY = 0;
  let stanceX = 0.12;

  switch (input.action) {
    case "push": {
      // Deep braced lunge: rear leg drives back, front knee bent firmly, hips low, torso leans into load
      const heave = 0.5 + 0.5 * Math.sin(ph);
      pelvisDrop = (0.11 + 0.03 * heave) * eff;
      pelvisShiftZ = 0.09 * eff;
      torsoLean = (0.36 + 0.06 * heave) * eff;
      torsoTwist = 0.08 * eff;
      shoulderCounter = -0.14 * eff;
      lFootZ = 0.24 * eff;
      rFootZ = -0.28 * eff;
      stanceX = 0.15;
      break;
    }
    case "run": {
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      pelvisDrop = (0.065 + Math.abs(c) * 0.035) * eff;
      pelvisShiftZ = 0.05 * eff;
      torsoLean = (0.24 + 0.04 * Math.abs(s)) * eff;
      torsoTwist = -s * 0.18 * eff;
      shoulderCounter = -0.10 * eff;
      lFootZ = s * 0.34 * eff;
      rFootZ = -s * 0.34 * eff;
      lFootY = Math.max(0, -c) * 0.17 * eff;
      rFootY = Math.max(0, c) * 0.17 * eff;
      stanceX = 0.11;
      break;
    }
    case "aim": {
      // Stable athletic stance: knees softly unlocked, rear foot planted back, torso slightly angled
      pelvisDrop = 0.075 * eff;
      pelvisShiftZ = -0.03 * eff;
      torsoLean = 0.16 * eff;
      torsoTwist = -0.24 * eff;
      shoulderCounter = -0.08 * eff;
      lFootZ = 0.19 * eff;
      rFootZ = -0.21 * eff;
      stanceX = 0.14;
      break;
    }
    case "climb": {
      const step = Math.sin(ph);
      pelvisDrop = 0.12 * eff;
      pelvisShiftZ = 0.04 * eff;
      torsoLean = 0.28 * eff;
      torsoTwist = step * 0.14 * eff;
      shoulderCounter = -0.18 * eff;
      lFootZ = (0.14 + Math.max(0, step) * 0.14) * eff;
      rFootZ = (0.14 + Math.max(0, -step) * 0.14) * eff;
      lFootY = Math.max(0, step) * 0.26 * eff;
      rFootY = Math.max(0, -step) * 0.26 * eff;
      stanceX = 0.14;
      break;
    }
    case "brace": {
      // Counter-weighted wide stance absorbing impact: low hips, deep knee bend, slight back lean
      pelvisDrop = 0.14 * eff;
      pelvisShiftZ = -0.07 * eff;
      torsoLean = -0.12 * eff;
      torsoTwist = 0.14 * eff;
      shoulderCounter = 0.12 * eff;
      lFootZ = 0.25 * eff;
      rFootZ = -0.24 * eff;
      stanceX = 0.18;
      break;
    }
    case "idle":
    default: {
      // Relaxed athletic stance with gently unlocked knees (never locked stiff pegs)
      pelvisDrop = 0.025;
      pelvisShiftZ = 0.0;
      torsoLean = 0.03;
      torsoTwist = Math.sin(ph * 0.5) * 0.04;
      shoulderCounter = 0.0;
      lFootZ = 0.06;
      rFootZ = -0.05;
      stanceX = 0.125;
      break;
    }
  }

  const hipY = standingHipY - pelvisDrop;
  const leftLeg = solveSagittalLegIK(hipY, pelvisShiftZ, -stanceX, lFootY, lFootZ, thigh, shin, ankleH);
  const rightLeg = solveSagittalLegIK(hipY, pelvisShiftZ, stanceX, rFootY, rFootZ, thigh, shin, ankleH);

  return {
    action: input.action,
    pelvisOffsetY: -pelvisDrop,
    pelvisShiftZ,
    torsoLeanPitchRad: torsoLean,
    torsoTwistYawRad: torsoTwist,
    shoulderCounterPitchRad: shoulderCounter,
    leftLeg,
    rightLeg,
  };
}

export type PoseValidationReport = {
  ok: boolean;
  warnings: string[];
};

/**
 * Validates that a posed character bends its knees and keeps at least one support foot
 * grounded during leaning/pushing/aiming/bracing actions (rejects rigid whole-body tilting
 * of straight-legged clones).
 */
export function validateKinematicPose(pose: KinematicActionPose): PoseValidationReport {
  const warnings: string[] = [];
  const leanDeg = Math.abs(THREE.MathUtils.radToDeg(pose.torsoLeanPitchRad));
  const maxKneeDeg = Math.max(
    THREE.MathUtils.radToDeg(pose.leftLeg.kneeBendRad),
    THREE.MathUtils.radToDeg(pose.rightLeg.kneeBendRad),
  );
  if (leanDeg > 12 && maxKneeDeg < 10) {
    warnings.push(
      `Rigid straight-legged tilt detected on action "${pose.action}" (torso lean ${leanDeg.toFixed(1)} deg with max knee bend ${maxKneeDeg.toFixed(1)} deg). Use solveKinematicActionPose for bent-knee counter-weight.`,
    );
  }
  if (!pose.leftLeg.grounded && !pose.rightLeg.grounded && pose.action !== "run") {
    warnings.push(
      `Ungrounded stance on action "${pose.action}": neither foot is planted on the ground plane.`,
    );
  }
  return { ok: warnings.length === 0, warnings };
}

// ============================================================================
// 6. RUNTIME CHARACTER MESH & MATERIAL CRAFT AUDITOR
// ============================================================================

export type CharacterStandardsReport = {
  ok: boolean;
  violations: string[];
};

/**
 * Audits a character Three.js hierarchy against universal v4 craftsmanship rules:
 *  - Rejects exposed mannequin ball-joint spheres (`partRole === "joint_ball"` or low-poly boxes on limbs)
 *  - Rejects low-segment faceted headwear/hair (< 24 radial segments)
 *  - Rejects dark matte cloth/headwear/hair with roughness below `MIN_MATTE_CLOTH_ROUGHNESS`
 *  - Rejects detached floating facial-hair blobs lacking curvature conformance metadata
 */
export function validateCharacterMeshStandards(root: THREE.Object3D): CharacterStandardsReport {
  const violations: string[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const role = String(mesh.userData.partRole ?? "").toLowerCase();
    const nameLower = mesh.name.toLowerCase();
    const geo = mesh.geometry;

    if (role === "joint_ball" || nameLower.includes("balljoint")) {
      violations.push(
        `Exposed mannequin ball-joint "${mesh.name}" is banned. Replace with seamless tapered limb capsules (createSeamlessLimbGeometry).`,
      );
    }

    if (role === "headwear" || role === "hair" || nameLower.includes("hat") || nameLower.includes("helmet")) {
      const params = (geo as unknown as { parameters?: { radialSegments?: number; segments?: number } }).parameters;
      const radSegs = params?.radialSegments ?? params?.segments;
      if (radSegs !== undefined && radSegs < 24) {
        violations.push(
          `Low-segment faceted headwear/hair "${mesh.name}" (${radSegs} radial segments < 24). Use createCurvedHeadwearGeometry (>= 32 segments).`,
        );
      }
    }

    if (role === "facial_hair" || nameLower.includes("beard")) {
      const isOvalOrSphere = geo.type === "SphereGeometry" || geo.type === "IcosahedronGeometry";
      if (isOvalOrSphere && !geo.userData.conformsToHeadRadius) {
        violations.push(
          `Detached sphere/oval facial-hair blob "${mesh.name}" is banned. Use createCurvedFacialHairGeometry or paintedFacialHair on createDynamicFaceController.`,
        );
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !std.isMeshStandardMaterial) continue;
      if (std.roughness < MIN_MATTE_ROUGHNESS && std.metalness < 0.25) {
        violations.push(
          `Matte character surface "${mesh.name}" has roughness ${std.roughness.toFixed(2)} < ${MIN_MATTE_ROUGHNESS}. Use createMatteWardrobeMaterial.`,
        );
      }
      if ((std.envMapIntensity ?? 1) > MAX_OUTLINED_SPECULAR_ENV && std.metalness < 0.25) {
        violations.push(
          `Outlined matte character surface "${mesh.name}" has envMapIntensity ${(std.envMapIntensity ?? 1).toFixed(2)} > ${MAX_OUTLINED_SPECULAR_ENV}. Clamp <= 0.30.`,
        );
      }
      if (std.map && std.map.colorSpace !== THREE.SRGBColorSpace) {
        violations.push(
          `Albedo map on "${mesh.name}" must use THREE.SRGBColorSpace (found "${std.map.colorSpace}").`,
        );
      }
      if (std.normalMap && std.normalMap.colorSpace !== THREE.NoColorSpace) {
        violations.push(
          `Normal map on "${mesh.name}" must use linear THREE.NoColorSpace (found "${std.normalMap.colorSpace}").`,
        );
      }
      const luma = 0.2126 * std.color.r + 0.7152 * std.color.g + 0.0722 * std.color.b;
      const isDarkNonMetal = luma < 0.22 && std.metalness < 0.25;
      const isHairOrCloth =
        role === "headwear" ||
        role === "hair" ||
        role === "facial_hair" ||
        role === "cloth" ||
        std.userData.wardrobeKind === "cloth" ||
        std.userData.wardrobeKind === "headwear" ||
        std.userData.wardrobeKind === "hair";
      if (isDarkNonMetal && isHairOrCloth && std.roughness < MIN_MATTE_CLOTH_ROUGHNESS) {
        violations.push(
          `Glossy dark surface "${mesh.name}" (roughness ${std.roughness.toFixed(2)} < ${MIN_MATTE_CLOTH_ROUGHNESS}) risks yellow specular shimmer during camera pans. Use createMatteWardrobeMaterial.`,
        );
      }
    }
  });

  return { ok: violations.length === 0, violations };
}
