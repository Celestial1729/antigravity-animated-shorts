/**
 * Universal Shared Modules Barrel (`templates/shared/`) — v5
 * ----------------------------------------------------------
 * Every new Short built from this skill MUST import these universal modules
 * before writing scene code:
 *  - `lighting/palettes`: 5-slot multi-hue color architecture, 4 vivid palette themes (`crisp_daylight_vivid` default, `pastel_warm_cool`, `vibrant_coastal_tropical`, `electric_night_contrast`), `sanitizeAlbedoHex` anti-mud guard, background accent category validator
 *  - `lighting/moods` & `lighting/postAndMoods`: Bright split-toned moods (`daylight` [default], `bright_coastal`, `golden_hour`, `sunset`, `overcast`, `night`, `dawn`), procedural sky-dome `PMREMGenerator` IBL (`createProceduralSkyEnvMap`), key `2.8–3.8` / `2.0–2.6`, cool hemi `0.85–1.25`, ambient `0.20–0.32`, exposure `1.15–1.30`, `makeHotEmitterMaterial`, `#ff5e00 -> #ffaa00 -> #fff0a8` fire shader, capped event lights & soft height fog
 *  - `materials/water`: Shadow-receiving (`receiveShadow = true`) `MeshStandardMaterial` animated water (`onBeforeCompile`), pure `uTime = frame / fps`, 4 non-collinear Gerstner waves + analytical normals, dual rotated distance-attenuated micro-ripple normals, `getSurfaceY` seabed depth multi-hue gradient, Voronoi shallow caustics, wave-crest SSS, Fresnel, bloom-capped speculars, contact foam & AO, `createWakeRibbon`, `createRippleRing`
 *  - `characters/characterRig` & `characters/characterStandards`: Subdivided `CapsuleGeometry` torso + `SphereGeometry` head + continuous `CatmullRomCurve3`/`TubeGeometry` limbs driven by pure analytical 2-bone IK, contoured `LatheGeometry` headwear, jaw-hugging curved facial hair + mustache, `256x256` 6-expression `CanvasTexture` + deterministic blinks, `handSocketL`/`handSocketR`, anti-shimmer matte floors (`roughness >= 0.78`, `envMapIntensity <= 0.30`), `getSurfaceY` AO grounding
 *  - `camera/cameraRig`: Pure frame-addressed `CatmullRomCurve3` path & separate look-at splines, clamped <= 0.4 Hz handheld drift, damped-spring impact shakes, CFR ffmpeg consistency guard
 *  - `materials/proceduralPBR`: Anti-shimmer offline seamless CanvasTexture PBR sets (mipmaps + anisotropy + lifted cool-slate crevices + macro breakup), dark-surface specular clamp, domain-warped rotated dual-scale terrain, sunlit-lime/emerald layered foliage, celestial/clouds
 *  - `fx/particles`: Non-clipart soft noise puffs, exposure-capped additive contact glow, contrast smoke palettes, fine debris streaks, smooth shockwaves, un-outlined motes
 *  - `fx/cloth`: Deterministic vertex-animated cloth/banner/flag/cape wind shader + atomic mounted banner retention guard (bans bare poles/crossbars)
 *  - `physics/propPhysics`: Wrist/hand socket prop attachment, torso/face/strap/neighbor exclusion clearance, solid barrier/ledge collider separation, gravity-grounded deterministic rubble/debris physics
 *  - `staging/grounding`: Single `getSurfaceY(x, z)` contract, slope-aligned feathered AO contact shadows, anti-tangent head checker, figure-ground contrast validator, deterministic HSL-diverse crowd placement
 *  - `staging/camera`: Editorial cut continuity validator, dynamic per-frame DOF focus pinning, inner 70% hero safe-frame composition validator, camera pose/shake application
 *  - `staging/explainer`: Visual explainer / cutaway beat budget validator (1–2 per 45–90s narrative) & offline vector schematic/route-map/cross-section card renderer
 *  - `rig/characterRig`: Connected 2-bone 2D limb IK, structured hand drawing, rig validation, continuous breathing/wind/blink/head-tilt, weightful impact choreography
 *  - `audio/voicePacing`: Native 1.0x voiceover lock (bans post-render tempo speed-ramping), mid-word cut audit, word-boundary 1–3 word caption chunker
 *  - `ui/CaptionsOverlay`: Reusable Remotion `<CaptionsOverlay />` & Canvas2D renderer for bold 1–3 word lower-safe captions + optional documentary title cards
 *  - `post/pipeline`: Locked composer pass order (`3D Scene -> Selective Ink -> Thin-Lens DOF -> HDR Bloom -> ToneMapping (AgX / ACES_FILMIC) -> VividColorGrade (+0.20..+0.28 saturation/vibrance, +0.08..+0.14 S-curve contrast) -> Vignette/Grain -> [Optional SMAA]`)
 */
export * from "./lighting/palettes";
export * from "./lighting/moods";
export * from "./materials/proceduralPBR";
export * from "./materials/water";
export * from "./characters/characterStandards";
export * from "./characters/characterRig";
export * from "./camera/cameraRig";
export * from "./fx/particles";
export * from "./fx/cloth";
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
