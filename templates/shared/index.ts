/**
 * Universal Shared Modules Barrel (`templates/shared/`) — v4
 * ----------------------------------------------------------
 * Every new Short built from this skill MUST import these universal modules
 * before writing scene code:
 *  - `camera/cameraRig`: Pure frame-addressed `CatmullRomCurve3` path & separate look-at splines, clamped <= 0.4 Hz handheld drift, damped-spring impact shakes, CFR ffmpeg consistency guard
 *  - `materials/proceduralPBR`: Anti-shimmer offline seamless CanvasTexture PBR sets (mipmaps + anisotropy + softened mortar + macro breakup), dark-surface specular clamp, domain-warped rotated dual-scale terrain, water, layered foliage, celestial/clouds
 *  - `lighting/moods`: 6 split-toned warm-vs-cool moods (`dawn`, `daylight`, `golden_hour`, `sunset`, `overcast`, `night`), strict HDR bloom/event-light/glow ceilings, complementary shadow-fill guard, soft height-attenuated fog, Gaussian-feathered light shafts
 *  - `fx/particles`: Non-clipart soft noise puffs, exposure-capped additive contact glow, contrast smoke palettes, fine debris streaks, smooth shockwaves, un-outlined motes
 *  - `fx/cloth`: Deterministic vertex-animated cloth/banner/flag/cape wind shader + atomic mounted banner retention guard (bans bare poles/crossbars)
 *  - `characters/characterStandards`: Subdivided capsule/lathe silhouettes, matte anti-shimmer wardrobe shaders, skull-conforming headwear & facial hair, 6 dynamic 2D expressions + auto-blink, bent-knee kinematic full-body IK poses, runtime mesh craft auditor
 *  - `physics/propPhysics`: Wrist/hand socket prop attachment, torso/face/strap/neighbor exclusion clearance, solid barrier/ledge collider separation, gravity-grounded deterministic rubble/debris physics
 *  - `staging/grounding`: Single `getSurfaceY(x, z)` contract, slope-aligned feathered AO contact shadows, anti-tangent head checker, figure-ground contrast validator, deterministic HSL-diverse crowd placement
 *  - `staging/camera`: Editorial cut continuity validator, dynamic per-frame DOF focus pinning, inner 70% hero safe-frame composition validator, camera pose/shake application
 *  - `staging/explainer`: Visual explainer / cutaway beat budget validator (1–2 per 45–90s narrative) & offline vector schematic/route-map/cross-section card renderer
 *  - `rig/characterRig`: Connected 2-bone limb IK, structured hand drawing, rig validation, continuous breathing/wind/blink/head-tilt, weightful impact choreography
 *  - `audio/voicePacing`: Native 1.0x voiceover lock (bans post-render tempo speed-ramping), mid-word cut audit, word-boundary 1–3 word caption chunker
 *  - `ui/CaptionsOverlay`: Reusable Remotion `<CaptionsOverlay />` & Canvas2D renderer for bold 1–3 word lower-safe captions + optional documentary title cards
 *  - `post/pipeline`: Locked composer pass order (`3D Scene -> Distance-Attenuated Dark-Guarded Selective Ink -> Thin-Lens DOF -> Exposure-Capped Selective HDR Bloom -> AgX/ACESFilmic Tone Map -> Split-Toned Grade/Vignette -> [Optional SMAA] -> Subtle Anti-Banding Grain`)
 */
export * from "./camera/cameraRig";
export * from "./materials/proceduralPBR";
export * from "./lighting/moods";
export * from "./fx/particles";
export * from "./fx/cloth";
export * from "./characters/characterStandards";
export * from "./physics/propPhysics";
export * from "./staging/grounding";
export {
  type CameraPose,
  type CameraShakeOffset,
  type CutContinuityReport,
  type ShotFramingKind,
  type HeroHeadBoundsSpec,
  type HeroSafeFrameReport,
  HERO_SAFE_ZONE_RATIO,
  computeSubjectFocusDistance,
  applyCameraPose,
  validateCutContinuity,
  checkHeroSafeFrame,
  enforceHeroSafeFrameLookTarget,
} from "./staging/camera";
export * from "./staging/explainer";
export * from "./rig/characterRig";
export * from "./audio/voicePacing";
export * from "./ui/CaptionsOverlay";
export * from "./post/pipeline";
