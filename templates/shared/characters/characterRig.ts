/**
 * Universal 3D Character Rig, Pure Analytical 2-Bone IK & Anti-Shimmer Craft Module
 * (`templates/shared/characters/characterRig.ts`)
 * ----------------------------------------------------------------------------------
 * Self-contained universal 3D character assembly strictly enforcing all craftsmanship,
 * anatomical connectivity, facial expression, prop-socket, grounding, and anti-shimmer
 * invariants across ALL animated Shorts (zero story-specific assets hardcoded):
 *
 *  1. Smooth Subdivided 3D Silhouette:
 *     - `CapsuleGeometry` torso (verified Three.js r170 4-arg signature:
 *       `new THREE.CapsuleGeometry(radius, midLength, capSegments, radialSegments)`).
 *     - Subdivided `SphereGeometry` head + `256x256` dynamic `CanvasTexture` expression
 *       layer (`neutral`, `alert`, `angry`, `strained`, `shocked`, `weary`) with
 *       deterministic seeded blinks.
 *     - Continuous `CatmullRomCurve3` / `TubeGeometry` limbs driven every frame by pure-function
 *       analytical 2-bone IK (`solveTwoBoneIK3D` + `solveKinematicActionPose`) — ZERO stateful
 *       `lerp`, ZERO `clock.getDelta()`, ZERO exposed mannequin ball-joints, ZERO rigid
 *       straight-legged leaning clones.
 *  2. Contoured Headwear & Skull-Hugging Facial Hair:
 *     - `LatheGeometry` headwear/wraps (`>= 32` radial segs, bans faceted low-seg cylinders).
 *     - Jaw-hugging curved facial hair shell (`createCurvedFacialHairGeometry`) + sculpted
 *       curved 3D mustache (`createCurvedMustacheGeometry`) — bans detached lower-face ovals/blobs.
 *  3. Wrist / Hand Sockets (`handSocketL`, `handSocketR`) with Clearance Verification:
 *     - Dedicated `handSocketL` and `handSocketR` Object3D anchors on structured 3D hands
 *       paired with `attachPropWithClearance` checking torso/head/strap/barrier collisions.
 *  4. Matte Anti-Shimmer Material Helper (`createAntiShimmerMatteMaterial`):
 *     - Enforces `roughness >= 0.78`, `envMapIntensity <= 0.30`, `THREE.SRGBColorSpace` on
 *       `map`, and linear `THREE.NoColorSpace` on `normalMap` (plus optional `sanitizeAlbedoHex`).
 *  5. Shared `getSurfaceY(x, z)` Grounding & Feathered Radial AO Contact Shadow Decals:
 *     - Grounds feet directly onto `surface.getY(x, z)` with slope-aligned feathered AO decals.
 */
import * as THREE from "three";
import {
  createCurvedFacialHairGeometry,
  createCurvedHeadwearGeometry,
  createDynamicFaceController,
  createMatteWardrobeMaterial,
  createSculptedHand3D,
  createTubeLimbGeometry,
  MAX_OUTLINED_SPECULAR_ENV,
  MIN_CAPSULE_RADIAL_SEGMENTS,
  MIN_MATTE_ROUGHNESS,
  solveKinematicActionPose,
  solveTwoBoneIK3D,
  validateCharacterMeshStandards,
  validateKinematicPose,
  type FacialExpression,
  type KinematicActionType,
  type MatteWardrobeOptions,
  type SolvedLimb3D,
} from "./characterStandards";
import {
  attachPropToHandSocket,
  resolveBarrierPropClearance,
  validatePropClearance,
  type BarrierCollider,
  type ExclusionCapsule,
  type PropAttachmentOptions,
} from "../physics/propPhysics";
import {
  groundMultiPoint,
  type GroundingSurface,
} from "../staging/grounding";
import { NOINK_LAYER } from "../materials/proceduralPBR";
import { sanitizeHex } from "../lighting/palettes";

// ============================================================================
// 1. MATTE ANTI-SHIMMER MATERIAL HELPER (`roughness >= 0.78`, `envMapIntensity <= 0.30`)
// ============================================================================

export type AntiShimmerMatteOptions = MatteWardrobeOptions & {
  /** Optional anti-mud albedo sanitizer pass via `palettes.ts` (default false to allow intentional dark navy headwear). */
  sanitizeMud?: boolean;
};

/**
 * Enforces universal anti-shimmer matte character material invariants:
 *  - `roughness >= 0.78` (`>= 0.86` cloth, `>= 0.91` hair/headwear)
 *  - `envMapIntensity <= 0.30`
 *  - `THREE.SRGBColorSpace` on albedo `map`
 *  - linear `THREE.NoColorSpace` on `normalMap` and `roughnessMap`
 */
export function createAntiShimmerMatteMaterial(opts: AntiShimmerMatteOptions): THREE.MeshStandardMaterial {
  const baseColor = opts.sanitizeMud
    ? sanitizeHex(opts.baseColor, { role: "hero_primary" })
    : opts.baseColor;
  const mat = createMatteWardrobeMaterial({
    ...opts,
    baseColor,
    roughness: Math.max(MIN_MATTE_ROUGHNESS, opts.roughness ?? MIN_MATTE_ROUGHNESS),
    envMapIntensity: Math.min(MAX_OUTLINED_SPECULAR_ENV, opts.envMapIntensity ?? 0.22),
  });
  if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
  if (mat.normalMap) mat.normalMap.colorSpace = THREE.NoColorSpace;
  if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;
  return mat;
}

// ============================================================================
// 2. SUBDIVIDED CAPSULE TORSO & CURVED 3D MUSTACHE BUILDERS
// ============================================================================

export type CapsuleTorsoOptions = {
  /** Capsule torso width radius in meters (default `0.185`). */
  radius?: number;
  /** Total torso height including rounded shoulder/pelvis caps (default `0.58`). */
  totalHeight?: number;
  /** Front-to-back depth ratio relative to X width (default `0.68`). */
  depthRatio?: number;
  capSegments?: number;
  radialSegments?: number;
};

/**
 * Builds a smooth subdivided `CapsuleGeometry` torso using Three.js r170's verified 4-argument
 * signature `CapsuleGeometry(radius, midLength, capSegments, radialSegments)`, translated so
 * local `y = 0` sits at the pelvis base and rotated so the UV seam hides cleanly on the back.
 */
export function createCapsuleTorsoGeometry(opts: CapsuleTorsoOptions = {}): THREE.BufferGeometry {
  const r = Math.max(0.08, opts.radius ?? 0.185);
  const totalH = Math.max(r * 2.2, opts.totalHeight ?? 0.58);
  const midLen = Math.max(0.04, totalH - r * 2);
  const capSegs = Math.max(8, Math.round(opts.capSegments ?? 10));
  const radSegs = Math.max(28, Math.round(opts.radialSegments ?? 32));

  const geo = new THREE.CapsuleGeometry(r, midLen, capSegs, radSegs);
  geo.rotateY(Math.PI); // Put UV seam cleanly on the back, never down the chest center!
  geo.scale(1.0, 1.0, THREE.MathUtils.clamp(opts.depthRatio ?? 0.68, 0.48, 0.92));
  geo.translate(0, totalH * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

export type CurvedMustacheOptions = {
  /** Underlying head sphere radius (m, default `0.145`) so mustache hugs upper lip curvature flush. */
  headRadius?: number;
  /** Half-width angular sweep around upper lip in radians (default `0.48`). */
  spanRad?: number;
  /** Mustache cross-section thickness (m, default `0.014`). */
  radius?: number;
  /** Tip droop (negative) or handlebar curl (positive) in meters (default `-0.014`). */
  tipOffsetY?: number;
};

/**
 * Builds a sculpted curved 3D mustache (`CatmullRomCurve3` + `TubeGeometry`) that hugs the
 * upper-lip curvature of a `SphereGeometry(headRadius)` head — zero detached floating ovals.
 */
export function createCurvedMustacheGeometry(opts: CurvedMustacheOptions = {}): THREE.BufferGeometry {
  const hr = Math.max(0.06, opts.headRadius ?? 0.145);
  const span = THREE.MathUtils.clamp(opts.spanRad ?? 0.48, 0.22, 0.72);
  const tubeR = THREE.MathUtils.clamp(opts.radius ?? 0.014, 0.006, 0.026);
  const tipY = opts.tipOffsetY ?? -0.014;

  const lipY = -hr * 0.30;
  const rSurf = hr * 0.985 + tubeR * 0.55;
  const pts: THREE.Vector3[] = [];
  const samples = 7;
  for (let i = 0; i < samples; i++) {
    const u = (i / (samples - 1)) * 2 - 1; // -1 .. +1
    const theta = u * span;
    const arch = Math.cos(u * Math.PI * 0.5) * 0.009 + Math.abs(u) * tipY;
    pts.push(
      new THREE.Vector3(
        Math.sin(theta) * rSurf,
        lipY + arch,
        Math.cos(theta) * rSurf,
      ),
    );
  }
  const geo = createTubeLimbGeometry({
    points: pts,
    radius: tubeR,
    tubularSegments: 22,
    radialSegments: 16,
  });
  geo.userData.conformsToHeadRadius = hr;
  return geo;
}

// ============================================================================
// 3. CONTINUOUS CATMULL-ROM / TUBEGEOMETRY IK LIMB UPDATER (ZERO BALL-JOINTS)
// ============================================================================

/**
 * Builds a smooth continuous `CatmullRomCurve3` + `TubeGeometry` limb sweeping seamlessly from
 * `socket -> joint -> anchor` (re-disposing the previous geometry cleanly when updated per frame).
 */
function buildContinuousIKLimbGeometry(
  ik: SolvedLimb3D,
  radius: number,
  tubularSegments = 20,
  radialSegments = MIN_CAPSULE_RADIAL_SEGMENTS,
): THREE.BufferGeometry {
  // Include slight midpoint control points on upper & lower bones so joint bend stays crisp & anatomical
  const upperMid = ik.socket.clone().lerp(ik.joint, 0.52);
  const lowerMid = ik.joint.clone().lerp(ik.anchor, 0.48);
  return createTubeLimbGeometry({
    points: [ik.socket, upperMid, ik.joint, lowerMid, ik.anchor],
    radius,
    tubularSegments,
    radialSegments,
  });
}

// ============================================================================
// 4. UNIVERSAL 3D CHARACTER RIG FACTORY (`createStandardCharacterRig3D`)
// ============================================================================

export type StandardCharacterRigOptions = {
  id?: string;
  /** Saturated primary garment color (e.g., from `PALETTE_THEMES[...].heroPrimary.main`). */
  primaryColor: THREE.ColorRepresentation;
  /** Contrasting secondary/trouser or trim color. */
  secondaryColor?: THREE.ColorRepresentation;
  /** Skin tone hex (default warm `#dba983`). */
  skinColor?: THREE.ColorRepresentation;
  /** Optional headwear dome (`LatheGeometry`, >= 32 segs). */
  headwear?: {
    enabled: boolean;
    color: THREE.ColorRepresentation;
    crownHeight?: number;
    flareRatio?: number;
    foldCount?: number;
  };
  /** Optional sculpted skull-hugging facial hair (+ curved mustache). */
  facialHair?: {
    enabled: boolean;
    color: THREE.ColorRepresentation;
    beardLength?: number;
    includeMustache?: boolean;
  };
  /** Deterministic RNG seed for blink cadence and procedural cloth weave. */
  seed?: number;
};

export type StandardCharacterPoseParams = {
  frame: number;
  fps: number;
  /** World X coordinate derived cleanly on shared `surface`. */
  worldX: number;
  /** World Z coordinate derived cleanly on shared `surface`. */
  worldZ: number;
  /** Character facing yaw in radians. */
  yawRad?: number;
  /** Kinematic IK action preset (`idle`, `push`, `run`, `aim`, `climb`, `brace`). */
  action?: KinematicActionType;
  actionIntensity?: number;
  actionPhaseRad?: number;
  /** Dynamic 256x256 facial expression (`neutral`, `alert`, `angry`, `strained`, `shocked`, `weary`). */
  expression?: FacialExpression;
  gazeX?: number;
  gazeY?: number;
  talkAmount?: number;
  headYawRad?: number;
  headPitchRad?: number;
  /** Optional local-space IK hand targets relative to character root. */
  handTargetL?: THREE.Vector3;
  handTargetR?: THREE.Vector3;
  /** Optional scene container hosting slope-aligned feathered AO contact shadow decals. */
  shadowParent?: THREE.Object3D;
};

export type StandardCharacterRig3D = {
  readonly root: THREE.Group;
  readonly pelvis: THREE.Group;
  readonly torsoPivot: THREE.Group;
  readonly headPivot: THREE.Group;
  /** Verified left wrist/hand attachment socket (`handSocketL`). */
  readonly handSocketL: THREE.Object3D;
  /** Verified right wrist/hand attachment socket (`handSocketR`). */
  readonly handSocketR: THREE.Object3D;
  readonly face: ReturnType<typeof createDynamicFaceController>;
  /** Exact world-space head center (for DOF focus pinning, inner-70% safe-frame & anti-tangent checks). */
  readonly headWorldPos: THREE.Vector3;
  /** Attaches a held prop strictly to `handSocketL` or `handSocketR` and validates zero torso/head/wall clipping. */
  attachPropWithClearance: <T extends THREE.Object3D>(
    prop: T,
    side: "left" | "right",
    opts?: PropAttachmentOptions & { barriers?: BarrierCollider[]; autoResolveBarrier?: boolean },
  ) => {
    prop: T;
    actorViolations: ReturnType<typeof validatePropClearance>;
    barrierResult: ReturnType<typeof resolveBarrierPropClearance>;
  };
  /** Pure deterministic `(frame, fps)` full-body IK + grounding + AO contact shadow + expression update. */
  update: (surface: GroundingSurface, params: StandardCharacterPoseParams) => {
    pose: ReturnType<typeof solveKinematicActionPose>;
    poseValidation: ReturnType<typeof validateKinematicPose>;
  };
  /** Returns world-space torso & head exclusion capsules for prop collision auditing. */
  getExclusionCapsules: () => ExclusionCapsule[];
  /** Audits all meshes and matte materials against v4/v5 character standards. */
  validateStandards: () => ReturnType<typeof validateCharacterMeshStandards>;
  dispose: () => void;
};

const _negY = new THREE.Vector3(0, -1, 0);
const _tmpV = new THREE.Vector3();

function orientSocketToForearm(handGroup: THREE.Object3D, elbow: THREE.Vector3, wrist: THREE.Vector3): void {
  handGroup.position.copy(wrist);
  _tmpV.subVectors(wrist, elbow);
  const len = _tmpV.length();
  if (len > 1e-4) {
    _tmpV.multiplyScalar(1 / len);
    handGroup.quaternion.setFromUnitVectors(_negY, _tmpV);
  }
}

/**
 * Constructs a production-ready, zero-ball-joint, matte anti-shimmer 3D character rig with:
 *  - Subdivided `CapsuleGeometry` torso + `SphereGeometry` head
 *  - Continuous `CatmullRomCurve3` / `TubeGeometry` arms & legs driven by pure analytical 2-bone IK
 *  - Contoured `LatheGeometry` headwear & jaw-hugging curved facial hair + mustache
 *  - `256x256` dynamic `CanvasTexture` expressions (`neutral`, `alert`, `angry`, `strained`, `shocked`, `weary`)
 *  - Explicit `handSocketL` & `handSocketR` attachment anchors with collision clearance auditing
 *  - Shared `getSurfaceY(x, z)` grounding + slope-aligned radial feathered AO contact shadows
 */
export function createStandardCharacterRig3D(opts: StandardCharacterRigOptions): StandardCharacterRig3D {
  const seed = opts.seed ?? 101;
  const root = new THREE.Group();
  root.name = opts.id ?? "StandardCharacterRig3D";

  const primaryMat = createAntiShimmerMatteMaterial({
    baseColor: opts.primaryColor,
    surfaceKind: "cloth",
    roughness: 0.87,
    envMapIntensity: 0.24,
    seed,
  });
  const secondaryMat = createAntiShimmerMatteMaterial({
    baseColor: opts.secondaryColor ?? "#2c3f5e",
    surfaceKind: "cloth",
    roughness: 0.90,
    envMapIntensity: 0.20,
    seed: seed + 13,
  });
  const bootMat = createAntiShimmerMatteMaterial({
    baseColor: "#332924",
    surfaceKind: "leather",
    roughness: 0.82,
    envMapIntensity: 0.24,
    seed: seed + 29,
  });
  const skinHex = typeof opts.skinColor === "string" ? opts.skinColor : "#dba983";
  const skinMat = createAntiShimmerMatteMaterial({
    baseColor: opts.skinColor ?? skinHex,
    surfaceKind: "skin",
    roughness: 0.85,
    envMapIntensity: 0.22,
    seed: seed + 41,
  });

  const pelvis = new THREE.Group();
  pelvis.name = "CharacterPelvis";
  root.add(pelvis);

  const torsoPivot = new THREE.Group();
  torsoPivot.name = "CharacterTorsoPivot";
  pelvis.add(torsoPivot);

  // 1. Subdivided CapsuleGeometry Torso (verified 4-arg Three.js r170 constructor)
  const torsoGeo = createCapsuleTorsoGeometry({
    radius: 0.185,
    totalHeight: 0.58,
    depthRatio: 0.68,
    capSegments: 10,
    radialSegments: 32,
  });
  const torsoMesh = new THREE.Mesh(torsoGeo, primaryMat);
  torsoMesh.name = "CapsuleTorso";
  torsoMesh.userData.partRole = "cloth";
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoPivot.add(torsoMesh);

  // 2. Head Pivot + SphereGeometry Head + Dynamic 256x256 Expression Patch
  const headPivot = new THREE.Group();
  headPivot.name = "CharacterHeadPivot";
  headPivot.position.set(0, 0.72, 0.01);
  torsoPivot.add(headPivot);

  const HEAD_R = 0.145;
  const headGeo = new THREE.SphereGeometry(HEAD_R, 32, 24);
  headGeo.scale(0.96, 1.04, 0.98);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.name = "SculptedHeadSphere";
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  const face = createDynamicFaceController({
    skinColor: skinHex,
    inkColor: "#141118",
    browColor: "#261f1c",
    eyeScleraColor: "#f8f5ef",
    irisColor: "#1e2736",
    size: 256,
    seed: seed + 53,
  });
  const facePatchGeo = new THREE.SphereGeometry(
    HEAD_R * 1.012,
    24,
    18,
    Math.PI * 0.5 - 0.64,
    1.28,
    Math.PI * 0.22,
    Math.PI * 0.56,
  );
  facePatchGeo.scale(0.96, 1.04, 0.98);
  const facePatch = new THREE.Mesh(facePatchGeo, face.material);
  facePatch.name = "DynamicFaceExpression256";
  facePatch.userData.noInk = true;
  facePatch.layers.set(NOINK_LAYER);
  headPivot.add(facePatch);

  const ownedGeos: THREE.BufferGeometry[] = [torsoGeo, headGeo, facePatchGeo];
  const ownedMats: THREE.Material[] = [primaryMat, secondaryMat, bootMat, skinMat];

  // 3. Optional Contoured LatheGeometry Headwear (>= 32 radial segments)
  if (opts.headwear?.enabled) {
    const hwMat = createAntiShimmerMatteMaterial({
      baseColor: opts.headwear.color,
      surfaceKind: "headwear",
      roughness: 0.94,
      envMapIntensity: 0.18,
      seed: seed + 71,
    });
    const hwGeo = createCurvedHeadwearGeometry({
      headRadius: HEAD_R,
      crownHeight: opts.headwear.crownHeight ?? 0.21,
      flareRatio: opts.headwear.flareRatio ?? 1.15,
      foldCount: opts.headwear.foldCount ?? 3,
      radialSegments: 36,
    });
    const hwMesh = new THREE.Mesh(hwGeo, hwMat);
    hwMesh.name = "ContouredHeadwear";
    hwMesh.userData.partRole = "headwear";
    hwMesh.position.set(0, 0.016, -0.004);
    hwMesh.castShadow = true;
    hwMesh.receiveShadow = true;
    headPivot.add(hwMesh);
    ownedGeos.push(hwGeo);
    ownedMats.push(hwMat);
  }

  // 4. Optional Jaw-Hugging Curved Facial Hair Shell + Sculpted Curved Mustache
  if (opts.facialHair?.enabled) {
    const fhMat = createAntiShimmerMatteMaterial({
      baseColor: opts.facialHair.color,
      surfaceKind: "hair",
      roughness: 0.94,
      envMapIntensity: 0.18,
      seed: seed + 89,
    });
    const beardGeo = createCurvedFacialHairGeometry({
      headRadius: HEAD_R,
      length: opts.facialHair.beardLength ?? 0.070,
      thickness: 0.020,
      jawSpanRad: 0.96,
      segmentsU: 24,
      segmentsV: 12,
    });
    const beardMesh = new THREE.Mesh(beardGeo, fhMat);
    beardMesh.name = "JawHuggingBeard";
    beardMesh.userData.partRole = "facial_hair";
    beardMesh.position.set(0, -0.048, 0.004);
    beardMesh.castShadow = true;
    headPivot.add(beardMesh);
    ownedGeos.push(beardGeo);
    ownedMats.push(fhMat);

    if (opts.facialHair.includeMustache !== false) {
      const mGeo = createCurvedMustacheGeometry({ headRadius: HEAD_R });
      const mMesh = new THREE.Mesh(mGeo, fhMat);
      mMesh.name = "CurvedMustache";
      mMesh.userData.partRole = "facial_hair";
      headPivot.add(mMesh);
      ownedGeos.push(mGeo);
    }
  }

  // 5. Continuous CatmullRomCurve3 / TubeGeometry IK Limbs (ZERO ball-joints!)
  const THIGH_LEN = 0.42;
  const SHIN_LEN = 0.42;
  const ANKLE_H = 0.06;
  const UPPER_ARM = 0.31;
  const FORE_ARM = 0.27;
  const STANDING_HIP_Y = THIGH_LEN + SHIN_LEN + ANKLE_H;

  const placeholderGeo = new THREE.BufferGeometry();
  const legLMesh = new THREE.Mesh(placeholderGeo, secondaryMat);
  const legRMesh = new THREE.Mesh(placeholderGeo, secondaryMat);
  const armLMesh = new THREE.Mesh(placeholderGeo, primaryMat);
  const armRMesh = new THREE.Mesh(placeholderGeo, primaryMat);
  legLMesh.name = "TubeLeg_L";
  legRMesh.name = "TubeLeg_R";
  armLMesh.name = "TubeArm_L";
  armRMesh.name = "TubeArm_R";
  for (const m of [legLMesh, legRMesh, armLMesh, armRMesh]) {
    m.userData.partRole = "cloth";
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // Sculpted CapsuleGeometry footwear
  const bootGeo = new THREE.CapsuleGeometry(0.056, 0.11, 8, 20);
  bootGeo.rotateX(Math.PI * 0.5);
  bootGeo.scale(1.04, 0.84, 1.0);
  bootGeo.translate(0, ANKLE_H * 0.72, 0.045);
  ownedGeos.push(bootGeo);
  const bootL = new THREE.Mesh(bootGeo, bootMat);
  const bootR = new THREE.Mesh(bootGeo, bootMat);
  bootL.name = "Footwear_L";
  bootR.name = "Footwear_R";
  bootL.castShadow = bootR.castShadow = true;
  bootL.receiveShadow = bootR.receiveShadow = true;
  root.add(bootL, bootR);

  // Structured 3D hands with explicit `handSocketL` & `handSocketR`
  const handL = createSculptedHand3D({ material: skinMat, side: "left", scale: 1.0, pose: "grip" });
  const handR = createSculptedHand3D({ material: skinMat, side: "right", scale: 1.0, pose: "grip" });
  handL.gripSocket.name = "handSocketL";
  handR.gripSocket.name = "handSocketR";
  root.add(handL.group, handR.group);

  const headWorldPos = new THREE.Vector3();

  const replaceLimbGeo = (mesh: THREE.Mesh, nextGeo: THREE.BufferGeometry) => {
    const prev = mesh.geometry;
    mesh.geometry = nextGeo;
    if (prev && prev !== placeholderGeo) prev.dispose();
  };

  const getExclusionCapsules = (): ExclusionCapsule[] => {
    root.updateMatrixWorld(true);
    const hipW = new THREE.Vector3(0, 0.06, 0).applyMatrix4(torsoPivot.matrixWorld);
    const shW = new THREE.Vector3(0, 0.54, 0).applyMatrix4(torsoPivot.matrixWorld);
    const headBaseW = new THREE.Vector3(0, -0.10, 0).applyMatrix4(headPivot.matrixWorld);
    const headTopW = new THREE.Vector3(0, 0.14, 0).applyMatrix4(headPivot.matrixWorld);
    return [
      { id: `${root.name}_Torso`, start: hipW, end: shW, radius: 0.18, kind: "torso" },
      { id: `${root.name}_Head`, start: headBaseW, end: headTopW, radius: 0.14, kind: "head" },
    ];
  };

  return {
    root,
    pelvis,
    torsoPivot,
    headPivot,
    handSocketL: handL.gripSocket,
    handSocketR: handR.gripSocket,
    face,
    headWorldPos,

    attachPropWithClearance(prop, side, attachOpts = {}) {
      const socket = side === "left" ? handL.gripSocket : handR.gripSocket;
      attachPropToHandSocket(prop, socket, {
        forwardOffset: attachOpts.forwardOffset ?? 0.055,
        lateralOffset: attachOpts.lateralOffset ?? (side === "left" ? -0.01 : 0.01),
        upOffset: attachOpts.upOffset ?? 0.01,
        rotationEuler: attachOpts.rotationEuler,
        scale: attachOpts.scale,
        propId: attachOpts.propId,
      });
      const actorViolations = validatePropClearance(prop, getExclusionCapsules());
      const barrierResult = resolveBarrierPropClearance(prop, attachOpts.barriers ?? [], {
        applyCorrection: attachOpts.autoResolveBarrier ?? true,
      });
      return { prop, actorViolations, barrierResult };
    },

    update(surface, params) {
      const { frame, fps } = params;
      const t = frame / Math.max(1, fps);
      const breath = Math.sin(t * 2.15 + seed) * 0.008;

      // 1. Pure analytical bent-knee kinematic pose
      const pose = solveKinematicActionPose({
        action: params.action ?? "idle",
        intensity: params.actionIntensity ?? 0.85,
        phaseRad: params.actionPhaseRad ?? t * 1.1,
        thighLength: THIGH_LEN,
        shinLength: SHIN_LEN,
        ankleHeight: ANKLE_H,
      });
      const poseValidation = validateKinematicPose(pose);

      // 2. Shared `getSurfaceY(x, z)` grounding + slope-aligned feathered AO contact shadow decals
      groundMultiPoint(
        root,
        surface,
        params.worldX,
        params.worldZ,
        [
          {
            localOffsetX: pose.leftLeg.footLocalPos[0],
            localOffsetZ: pose.leftLeg.footLocalPos[2],
            radiusX: 0.24,
            radiusZ: 0.20,
            opacity: 0.62,
          },
          {
            localOffsetX: pose.rightLeg.footLocalPos[0],
            localOffsetZ: pose.rightLeg.footLocalPos[2],
            radiusX: 0.24,
            radiusZ: 0.20,
            opacity: 0.62,
          },
        ],
        { yawRad: params.yawRad ?? root.rotation.y, shadowParent: params.shadowParent ?? root.parent ?? undefined },
      );

      const hipY = STANDING_HIP_Y + pose.pelvisOffsetY + breath * 0.25;
      pelvis.position.set(0, hipY, pose.pelvisShiftZ);
      torsoPivot.rotation.set(pose.torsoLeanPitchRad, pose.torsoTwistYawRad, 0);
      torsoPivot.scale.set(1 + breath * 0.45, 1 + breath * 0.55, 1 + breath * 0.45);
      headPivot.rotation.set(
        (params.headPitchRad ?? 0) - pose.torsoLeanPitchRad * 0.45,
        params.headYawRad ?? 0,
        Math.sin(t * 0.85 + seed) * 0.022,
      );

      // 3. Analytical 2-bone 3D IK legs swept into continuous TubeGeometry
      const poleKnee = new THREE.Vector3(0, 0.15, 1).normalize();
      const hipL = new THREE.Vector3(-0.11, hipY, pose.pelvisShiftZ);
      const hipR = new THREE.Vector3(0.11, hipY, pose.pelvisShiftZ);
      const ankleL = new THREE.Vector3(
        pose.leftLeg.footLocalPos[0],
        pose.leftLeg.footLocalPos[1] + ANKLE_H,
        pose.leftLeg.footLocalPos[2],
      );
      const ankleR = new THREE.Vector3(
        pose.rightLeg.footLocalPos[0],
        pose.rightLeg.footLocalPos[1] + ANKLE_H,
        pose.rightLeg.footLocalPos[2],
      );

      const ikLegL = solveTwoBoneIK3D(hipL, ankleL, poleKnee, THIGH_LEN, SHIN_LEN);
      const ikLegR = solveTwoBoneIK3D(hipR, ankleR, poleKnee, THIGH_LEN, SHIN_LEN);
      replaceLimbGeo(legLMesh, buildContinuousIKLimbGeometry(ikLegL, 0.064, 20, 20));
      replaceLimbGeo(legRMesh, buildContinuousIKLimbGeometry(ikLegR, 0.064, 20, 20));

      bootL.position.set(pose.leftLeg.footLocalPos[0], pose.leftLeg.footLocalPos[1], pose.leftLeg.footLocalPos[2]);
      bootR.position.set(pose.rightLeg.footLocalPos[0], pose.rightLeg.footLocalPos[1], pose.rightLeg.footLocalPos[2]);

      // 4. Analytical 2-bone 3D IK arms from tucked shoulder sockets swept into continuous TubeGeometry
      torsoPivot.updateMatrix();
      pelvis.updateMatrix();
      const torsoToRoot = new THREE.Matrix4().multiplyMatrices(pelvis.matrix, torsoPivot.matrix);
      const shL = new THREE.Vector3(-0.17, 0.49, 0).applyMatrix4(torsoToRoot);
      const shR = new THREE.Vector3(0.17, 0.49, 0).applyMatrix4(torsoToRoot);

      const tgtL = params.handTargetL ?? new THREE.Vector3(-0.23, hipY + 0.08, 0.14);
      const tgtR = params.handTargetR ?? new THREE.Vector3(0.23, hipY + 0.10, 0.16);
      const ikArmL = solveTwoBoneIK3D(shL, tgtL, new THREE.Vector3(-0.55, -0.25, -0.80), UPPER_ARM, FORE_ARM);
      const ikArmR = solveTwoBoneIK3D(shR, tgtR, new THREE.Vector3(0.55, -0.25, -0.80), UPPER_ARM, FORE_ARM);

      replaceLimbGeo(armLMesh, buildContinuousIKLimbGeometry(ikArmL, 0.054, 20, 20));
      replaceLimbGeo(armRMesh, buildContinuousIKLimbGeometry(ikArmR, 0.054, 20, 20));

      orientSocketToForearm(handL.group, ikArmL.joint, ikArmL.anchor);
      orientSocketToForearm(handR.group, ikArmR.joint, ikArmR.anchor);

      // 5. Dynamic 256x256 facial expression + deterministic seeded blink
      face.update(frame, fps, params.expression ?? "neutral", {
        gazeX: params.gazeX,
        gazeY: params.gazeY,
        talkAmount: params.talkAmount,
      });

      root.updateMatrixWorld(true);
      headMesh.getWorldPosition(headWorldPos);

      return { pose, poseValidation };
    },

    getExclusionCapsules,
    validateStandards: () => validateCharacterMeshStandards(root),

    dispose() {
      for (const m of [legLMesh, legRMesh, armLMesh, armRMesh]) {
        if (m.geometry && m.geometry !== placeholderGeo) m.geometry.dispose();
      }
      placeholderGeo.dispose();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      face.dispose();
    },
  };
}
