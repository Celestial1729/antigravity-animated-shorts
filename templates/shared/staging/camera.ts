/**
 * Universal Camera Continuity, Dynamic DOF Focus Pinning & Recoil Shake Module
 * ----------------------------------------------------------------------------
 * Standardizes three universal cinematographic rules across all Shorts:
 *  1. Deliberate angular and/or focal shift across every cut — detects abrupt same-axis
 *     teleport jumps (e.g. jump cuts < 22 deg) that make anchor landmarks abruptly vanish.
 *  2. Dynamic per-frame DOF focus distance pinned directly along the view axis to the
 *     active subject so foreground characters remain razor-sharp while backgrounds fall
 *     into thin-lens bokeh.
 *  3. Clean decaying impact camera shake application that never leaves residual drift.
 */
import * as THREE from "three";

export type CameraPose = {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  rollRad?: number;
};

export type CameraShakeOffset = {
  offsetX: number;
  offsetY: number;
  rollRad: number;
};

const _fwd = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * Computes the exact view-axis distance from `camera` to `subjectWorldPos` for
 * thin-lens depth-of-field focus pinning (`lens.focus`). Call every frame.
 */
export function computeSubjectFocusDistance(
  camera: THREE.Camera,
  subjectWorldPos: THREE.Vector3,
  minDistance = 0.3,
): number {
  camera.updateMatrixWorld();
  camera.getWorldDirection(_fwd);
  _delta.subVectors(subjectWorldPos, camera.position);
  return Math.max(minDistance, _delta.dot(_fwd));
}

/**
 * Applies a `CameraPose` (and optional decaying impact recoil shake in camera local axes)
 * to a `THREE.PerspectiveCamera`.
 */
export function applyCameraPose(
  camera: THREE.PerspectiveCamera,
  pose: CameraPose,
  shake?: CameraShakeOffset,
): void {
  camera.position.copy(pose.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(pose.look);
  camera.fov = pose.fov;

  if (shake && (shake.offsetX !== 0 || shake.offsetY !== 0)) {
    camera.updateMatrixWorld();
    _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    camera.position.addScaledVector(_right, shake.offsetX);
    camera.position.addScaledVector(_up, shake.offsetY);
  }

  const totalRoll = (pose.rollRad ?? 0) + (shake?.rollRad ?? 0);
  if (totalRoll !== 0) {
    camera.rotateZ(totalRoll);
  }

  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export type CutContinuityReport = {
  ok: boolean;
  /** Horizontal/3D angle change between incoming and outgoing camera sight lines (degrees). */
  sightAngleDeltaDeg: number;
  /** Absolute focal-length / FOV change across the cut (degrees). */
  fovDeltaDeg: number;
  /** Whether the shared spatial anchor landmark remains visible in the outgoing shot. */
  anchorVisibleInNext: boolean;
  /** Warnings for any same-axis jump cut or abrupt landmark disappearance. */
  warnings: string[];
};

function isPointInFrustum(
  pose: CameraPose,
  point: THREE.Vector3,
  aspect: number,
  near = 0.2,
  far = 1500,
): boolean {
  const cam = new THREE.PerspectiveCamera(pose.fov, aspect, near, far);
  applyCameraPose(cam, pose);
  const ndc = point.clone().project(cam);
  return ndc.z >= -1 && ndc.z <= 1 && Math.abs(ndc.x) <= 1.02 && Math.abs(ndc.y) <= 1.02;
}

/**
 * Validates editorial continuity across a hard cut between two shots:
 *  - Flags same-axis teleport cuts (30-degree rule: require >= `minAngleDeg` angular shift
 *    OR >= `minFovDeltaDeg` intentional focal jump, e.g., wide -> tight close-up).
 *  - Optionally verifies that a shared spatial anchor landmark does not abruptly vanish
 *    during a medium/wide cut when returning to the same spatial axis.
 */
export function validateCutContinuity(
  prevPose: CameraPose,
  nextPose: CameraPose,
  opts: {
    anchorLandmark?: THREE.Vector3;
    minAngleDeg?: number;
    minFovDeltaDeg?: number;
    aspect?: number;
    /** Set true when deliberately cutting to a tight close-up where the background anchor may fall out of frame. */
    isTightCloseUp?: boolean;
  } = {},
): CutContinuityReport {
  const minAngle = opts.minAngleDeg ?? 22;
  const minFovDelta = opts.minFovDeltaDeg ?? 10;
  const aspect = opts.aspect ?? 9 / 16;

  const dirPrev = prevPose.look.clone().sub(prevPose.pos).normalize();
  const dirNext = nextPose.look.clone().sub(nextPose.pos).normalize();
  const sightAngleDeltaDeg = THREE.MathUtils.radToDeg(
    Math.acos(THREE.MathUtils.clamp(dirPrev.dot(dirNext), -1, 1)),
  );
  const fovDeltaDeg = Math.abs(nextPose.fov - prevPose.fov);

  const posJump = prevPose.pos.distanceTo(nextPose.pos);
  const warnings: string[] = [];

  // Same-axis jump cut check (small angular change + small focal shift, yet camera teleports)
  if (posJump > 0.35 && sightAngleDeltaDeg < minAngle && fovDeltaDeg < minFovDelta) {
    warnings.push(
      `Abrupt same-axis cut detected: sight angle changed by only ${sightAngleDeltaDeg.toFixed(1)} deg (< ${minAngle} deg) and FOV by ${fovDeltaDeg.toFixed(1)} deg. Shift camera to a deliberate 3/4 angle or distinct focal length.`,
    );
  }

  let anchorVisibleInNext = true;
  if (opts.anchorLandmark) {
    const inPrev = isPointInFrustum(prevPose, opts.anchorLandmark, aspect);
    anchorVisibleInNext = isPointInFrustum(nextPose, opts.anchorLandmark, aspect);
    if (inPrev && !anchorVisibleInNext && !opts.isTightCloseUp) {
      warnings.push(
        `Spatial continuity drop: anchor landmark visible in previous shot vanished in next shot. Reframe with a 3/4 heroic/over-shoulder angle that keeps part of the anchor structure visible.`,
      );
    }
  }

  return {
    ok: warnings.length === 0,
    sightAngleDeltaDeg: Number(sightAngleDeltaDeg.toFixed(2)),
    fovDeltaDeg: Number(fovDeltaDeg.toFixed(2)),
    anchorVisibleInNext,
    warnings,
  };
}

// ============================================================================
// AUTOMATED HERO SAFE-FRAME COMPOSITION CHECK (INNER 70% SAFE ZONE)
// ============================================================================

export type ShotFramingKind = "close_up" | "medium" | "wide" | "establishing" | "explainer";

/**
 * Inner 70% safe zone half-extent in NDC coordinates (`[-0.70, +0.70]` corresponds to
 * `[15%, 85%]` horizontally and vertically). Close-ups and medium shots MUST keep the
 * active character's entire head & face inside this safe region.
 */
export const HERO_SAFE_ZONE_RATIO = 0.70;

export type HeroHeadBoundsSpec = {
  id?: string;
  /** World-space center of the active character's head/face. */
  headCenter: THREE.Vector3;
  /** World-space head radius including crown/headwear clearance (meters, default 0.22). */
  headRadius?: number;
  /** Optional extra vertical crown extension above headCenter (meters, default `headRadius * 1.15`). */
  crownExtent?: number;
  /** Optional vertical chin extension below headCenter (meters, default `headRadius * 0.95`). */
  chinExtent?: number;
};

export type HeroSafeFrameReport = {
  ok: boolean;
  shotFraming: ShotFramingKind;
  safeLimitNdc: number;
  /** Projected head bounding box in NDC (`[-1, 1]` = viewport edges). */
  ndcBounds: { minX: number; maxX: number; minY: number; maxY: number };
  /** True if the subject is behind the camera or clipped past near/far planes. */
  behindCamera: boolean;
  /** List of violated safe-zone boundaries (`"left"`, `"right"`, `"top"`, `"bottom"`, `"behind_camera"`). */
  violatedSides: string[];
  /** Suggested world-space look-at target centered on the hero's head/eyes to fix framing drift. */
  recommendedLookAt: THREE.Vector3;
  warnings: string[];
};

/**
 * Automated hero safe-frame composition validator:
 * For any shot labeled `"close_up"` or `"medium"`, projects the active character's full head
 * and face bounds into screen NDC and rejects half-cropped heads or off-center drifts onto
 * empty walls/arms outside the inner 70% safe zone (`[-0.70, +0.70]`).
 */
export function checkHeroSafeFrame(
  camera: THREE.PerspectiveCamera,
  subject: HeroHeadBoundsSpec,
  shotFraming: ShotFramingKind,
  opts: {
    /** Safe-zone ratio in `(0.3..0.95]` (default `HERO_SAFE_ZONE_RATIO = 0.70`). */
    safeZoneRatio?: number;
  } = {},
): HeroSafeFrameReport {
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const limit = THREE.MathUtils.clamp(opts.safeZoneRatio ?? HERO_SAFE_ZONE_RATIO, 0.3, 0.95);
  const r = Math.max(0.08, subject.headRadius ?? 0.22);
  const crown = Math.max(r, subject.crownExtent ?? r * 1.15);
  const chin = Math.max(r * 0.75, subject.chinExtent ?? r * 0.95);

  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const camFwd = new THREE.Vector3();
  camera.getWorldDirection(camFwd);

  const probeOffsets = [
    new THREE.Vector3(0, 0, 0),
    camRight.clone().multiplyScalar(r),
    camRight.clone().multiplyScalar(-r),
    camUp.clone().multiplyScalar(crown),
    camUp.clone().multiplyScalar(-chin),
    camFwd.clone().multiplyScalar(-r * 0.7),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let behindCamera = false;

  for (const off of probeOffsets) {
    const wp = subject.headCenter.clone().add(off);
    const toPt = wp.clone().sub(camera.position);
    if (toPt.dot(camFwd) <= camera.near) {
      behindCamera = true;
    }
    const ndc = wp.project(camera);
    if (ndc.z < -1 || ndc.z > 1) behindCamera = true;
    minX = Math.min(minX, ndc.x);
    maxX = Math.max(maxX, ndc.x);
    minY = Math.min(minY, ndc.y);
    maxY = Math.max(maxY, ndc.y);
  }

  const violatedSides: string[] = [];
  const warnings: string[] = [];
  const enforcesStrictSafeZone = shotFraming === "close_up" || shotFraming === "medium";
  const sid = subject.id ?? "ActiveHero";

  if (behindCamera) {
    violatedSides.push("behind_camera");
    warnings.push(`Subject "${sid}" head is behind camera or clipped by near plane during "${shotFraming}" shot.`);
  } else if (enforcesStrictSafeZone) {
    if (minX < -limit) violatedSides.push("left");
    if (maxX > limit) violatedSides.push("right");
    if (minY < -limit) violatedSides.push("bottom");
    if (maxY > limit) violatedSides.push("top");

    if (violatedSides.length > 0) {
      warnings.push(
        `Hero safe-frame violation in "${shotFraming}" shot for "${sid}": head/face breaches inner ${Math.round(limit * 100)}% safe zone on [${violatedSides.join(", ")}] (NDC X:[${minX.toFixed(2)}, ${maxX.toFixed(2)}], Y:[${minY.toFixed(2)}, ${maxY.toFixed(2)}]). Recenter camera look-at onto headCenter or step back FOV/distance.`,
      );
    }
  }

  const recommendedLookAt = subject.headCenter.clone().addScaledVector(camUp, (crown - chin) * 0.25);

  return {
    ok: warnings.length === 0,
    shotFraming,
    safeLimitNdc: limit,
    ndcBounds: {
      minX: Number(minX.toFixed(3)),
      maxX: Number(maxX.toFixed(3)),
      minY: Number(minY.toFixed(3)),
      maxY: Number(maxY.toFixed(3)),
    },
    behindCamera,
    violatedSides,
    recommendedLookAt,
    warnings,
  };
}

/**
 * Computes a safely corrected camera look-at target when a `"close_up"` or `"medium"` shot
 * drifts the active character's head outside the inner 70% safe zone.
 */
export function enforceHeroSafeFrameLookTarget(
  camera: THREE.PerspectiveCamera,
  currentLookAt: THREE.Vector3,
  subject: HeroHeadBoundsSpec,
  shotFraming: ShotFramingKind,
  safeZoneRatio = HERO_SAFE_ZONE_RATIO,
): THREE.Vector3 {
  const report = checkHeroSafeFrame(camera, subject, shotFraming, { safeZoneRatio });
  if (report.ok) return currentLookAt.clone();
  return report.recommendedLookAt;
}

export * from "../camera/cameraRig";
