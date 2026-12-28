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

export * from "../camera/cameraRig";
