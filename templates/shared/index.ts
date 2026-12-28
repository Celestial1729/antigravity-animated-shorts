/**
 * Universal Shared Modules Barrel (`templates/shared/`)
 * -----------------------------------------------------
 * Every new Short built from this skill MUST import these universal modules
 * before writing scene code:
 *  - `camera/cameraRig`: Pure frame-addressed `CatmullRomCurve3` path & separate look-at splines, clamped <= 0.4 Hz handheld drift, damped-spring impact shakes, CFR ffmpeg consistency guard
 *  - `materials/proceduralPBR`: Anti-shimmer offline seamless CanvasTexture PBR sets (mipmaps + anisotropy + softened mortar + macro breakup), macro-to-micro blended terrain, water, layered foliage, celestial/clouds
 *  - `lighting/moods`: 6 split-toned warm-vs-cool moods (`dawn`, `daylight`, `golden_hour`, `sunset`, `overcast`, `night`), soft height-attenuated fog, Gaussian-feathered volumetric light shafts, HDR-safe practical lights
 *  - `fx/particles`: Non-clipart soft noise puffs, additive contact glow, fine debris streaks, smooth shockwaves, un-outlined motes
 *  - `fx/cloth`: Deterministic vertex-animated cloth/banner/flag/cape wind shader with analytical lit normals & waving shadows
 *  - `staging/grounding`: Single `getSurfaceY(x, z)` contract, slope-aligned feathered AO contact shadows, anti-tangent head checker, figure-ground contrast validator, deterministic jittered crowd placement
 *  - `staging/camera`: Editorial cut continuity validator, dynamic per-frame DOF focus pinning, camera pose/shake application
 *  - `rig/characterRig`: Connected 2-bone limb IK, structured hand drawing, rig validation, continuous breathing/wind/blink/head-tilt, weightful impact choreography
 *  - `post/pipeline`: Locked composer pass order (`3D Scene -> Distance-Attenuated Selective Ink -> Thin-Lens DOF -> Selective HDR Bloom -> AgX/ACESFilmic Tone Map -> Split-Toned Grade/Vignette -> [Optional SMAA] -> Subtle Anti-Banding Grain`)
 */
export * from "./camera/cameraRig";
export * from "./materials/proceduralPBR";
export * from "./lighting/moods";
export * from "./fx/particles";
export * from "./fx/cloth";
export * from "./staging/grounding";
export {
  type CameraPose,
  type CameraShakeOffset,
  type CutContinuityReport,
  computeSubjectFocusDistance,
  applyCameraPose,
  validateCutContinuity,
} from "./staging/camera";
export * from "./rig/characterRig";
export * from "./post/pipeline";
