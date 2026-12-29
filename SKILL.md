---
name: cartoon-3d-short
description: Build a vertical 9:16 animated story short ("expressive characters inside a bright, vivid multi-hue, anti-shimmer PBR 3D world" with a 5-slot color architecture, procedural sky-dome PMREM IBL, bright split-toned lighting & luminance-safe color grade, HDR-separated bloom, shadow-receiving Gerstner/ripple animated water, subdivided CapsuleGeometry/TubeGeometry analytical 2-bone IK character rigs with 256x256 dynamic expressions, wrist-socket prop clearance, gravity-grounded debris, mounted cloth retention, deterministic Catmull-Rom camera motion, domain-warped anti-repetition terrain, inner-70% hero safe-frame composition, visual explainer beats, native 1.0x voice-first pacing, 1-3 word bold centered captions, and automated pixel color-diversity QA), rendered offline with Three.js inside Remotion. Applies universally to any topic, era, setting, or time of day.
---

# Universal 2D-in-3D Animated Shorts Skill (Three.js + Remotion — v5)

Build broadcast-grade vertical (`9:16`) animated story shorts completely offline in Three.js + Remotion with zero AI video generators and zero external texture or HDR URLs. Every rule, module, and QA gate in this skill applies **universally to every future Short**, regardless of topic, setting, era, genre, or time of day.

## Architecture & Mandatory Shared Imports

Before writing **any** scene, world, water, camera, lighting, character, prop, FX, or caption code for a new Short:
1. Select one of the **4 multi-hue palette themes** (`crisp_daylight_vivid` is the **default** for all outdoor scenes; alternatives: `pastel_warm_cool`, `vibrant_coastal_tropical`, `electric_night_contrast`).
2. Copy the base composer/template wiring from `templates/bridge/` (`Bridge.tsx`, `ink.ts`, `lensblur.ts`, `grade.ts`).
3. Import `palettes`, `postAndMoods` (or `moods` + `pipeline`), `water` (whenever water exists in any shot), `characterRig` (+ `characterStandards`), and the shared universal modules from `templates/shared/` (or via the barrel `templates/shared/index.ts`):

| Module | Path | Mandatory Role |
|---|---|---|
| **Multi-Hue Palette Engine** | `templates/shared/lighting/palettes.ts` | 5-slot color architecture (`canvas`, `heroPrimary` HSV `S >= 0.50`, `heroSecondary`, `naturalLayer`, `valueAnchors`), 4 vivid themes (`crisp_daylight_vivid` default), `sanitizeAlbedoHex` anti-mud & anti-black-crevice guard, `validatePalette5Slot`, `validateBackgroundAccents` (2–3 accent categories per outdoor/architectural backdrop) |
| **Bright Moods, Sky IBL, Grade & HDR Bloom** | `templates/shared/lighting/postAndMoods.ts` (`moods.ts` + `post/pipeline.ts`) | Procedural sky-dome `PMREMGenerator` IBL (`createProceduralSkyEnvMap`), bright split-toned `MOOD_PRESETS` (`daylight` [default], `bright_coastal`, `golden_hour`, `sunset`, `overcast`, `night`, `dawn`), key `2.8–3.8` / `2.0–2.6`, vivid cool hemi `0.85–1.25` (`#6fb3ff` / `#3f73d9`), ambient `0.20–0.32`, exposure `1.15–1.30`, `makeHotEmitterMaterial`, `#ff5e00 -> #ffaa00 -> #fff0a8` fire VFX shader, `VividColorGradeEffect` (`+0.20..+0.28` sat/vibrance, `+0.08..+0.14` S-curve contrast), locked composer pass order |
| **Shadow-Receiving Animated Water** | `templates/shared/materials/water.ts` | Subdivided `MeshStandardMaterial` via `onBeforeCompile` with real `receiveShadow = true` shadows + `configureWaterShadowLight`, pure `uTime = frame / fps`, 4 non-collinear Gerstner waves (`calm`/`coastal`/`choppy`) + analytical normals, dual rotated distance-attenuated procedural micro-ripple normal layers, `getSurfaceY` seabed depth color gradient, Voronoi shallow caustics, backlit wave-crest SSS, Fresnel sky reflections, bloom-capped specular glints, noise-broken shoreline/obstacle foam + floating-object contact AO, `createWakeRibbon`, `createRippleRing` |
| **Tightened 3D Character Rig & Craft** | `templates/shared/characters/characterRig.ts` (`characterStandards.ts`) | Subdivided 4-arg `CapsuleGeometry` torso + `SphereGeometry` head + continuous `CatmullRomCurve3`/`TubeGeometry` limbs driven by pure analytical 2-bone IK (no ball joints, no straight-legged leans), contoured `LatheGeometry` headwear, jaw-hugging curved facial hair + mustache (no oval/egg jaw blobs), `256×256` 6-expression `CanvasTexture` (`neutral`, `alert`, `angry`, `strained`, `shocked`, `weary`) + deterministic blinks, `handSocketL`/`handSocketR`, `createAntiShimmerMatteMaterial` (`roughness >= 0.78`, `envMapIntensity <= 0.30`, `SRGBColorSpace` on `map`, `NoColorSpace` on `normalMap`), `getSurfaceY` feathered AO grounding |
| **Prop Collision & Debris Physics** | `templates/shared/physics/propPhysics.ts` | Wrist/hand socket prop attachment with verified forward offsets, torso/face/strap/neighbor exclusion capsule clearance, solid wall/ledge barrier collider separation, pure frame-addressed gravity/bounce/resting debris simulation (`surface.getY`) |
| **Deterministic Camera Rig** | `templates/shared/camera/cameraRig.ts` | Pure frame-addressed `(frame, fps)` evaluation ONLY; separate `CatmullRomCurve3` (`centripetal`/`chordal`) path & look-at splines with cubic/quintic easing, clamped `<= 0.4 Hz` handheld drift attenuated on wide shots, damped-spring impact shakes, CFR `ffmpeg` export guard |
| **Anti-Shimmer PBR & Terrain** | `templates/shared/materials/proceduralPBR.ts` | Offline deterministic seamless `CanvasTexture` PBR sets (`LinearMipmapLinearFilter` + max `anisotropy`, lifted cool-slate crevices + macro breakup), `clampDarkSurfaceSpecular`, domain-warped rotated dual-scale `createBlendedTerrainMaterial`, sunlit-lime/emerald layered foliage (`buildLayeredTree`), celestial/clouds |
| **Animated Cloth & Banner Retention** | `templates/shared/fx/cloth.ts` | Pure frame-addressed vertex-animated cloth/flag/banner/cape wind shader + `createMountedClothBanner` & `validateMountedBanners` (prevents bare poles/crossbars missing cloth across shots) |
| **Non-Clipart FX & Particles** | `templates/shared/fx/particles.ts` | Ambient-tinted asymmetric noise dust/smoke puffs, opacity-capped additive contact flashes, `createContrastSmokePalette` (dark cool smoke + crisp warm cores), fine debris streaks, smooth shockwaves, un-outlined motes |
| **Grounding, Contrast & Crowds** | `templates/shared/staging/grounding.ts` | Single `getSurfaceY(x, z)` height contract, slope-aligned feathered AO contact shadow decals, screen-space head anti-tangent checker, measurable `checkFigureGroundContrast`, deterministic HSL-diverse `generateCrowdLayout` |
| **Safe-Frame, Continuity & DOF** | `templates/shared/staging/camera.ts` | Inner 70% hero safe-frame validator (`checkHeroSafeFrame`, `enforceHeroSafeFrameLookTarget`), hard-cut editorial continuity validator, per-frame view-axis DOF focus pinning |
| **Visual Explainer Beats** | `templates/shared/staging/explainer.ts` | Explainer beat budget validator (1–2 cutaway/explainer shots per 45–90s narrative) & offline vector schematic/route-map/cross-section card renderer |
| **2D Character Rig & Acting** | `templates/shared/rig/characterRig.ts` | Connected 2-bone 2D limb IK, structured hand drawing, rig integrity validator, continuous breathing/wind sway/blinks/head tilts, 4-phase physical impact motion |
| **Voice-First 1.0x Pacing** | `templates/shared/audio/voicePacing.ts` | Locks composition length to native 1.0x narration (`validateNativeVoicePacing`), bans post-render `atempo`/`rubberband` speed-ramping (`assertNoAudioSpeedRamp`), checks mid-word cuts, builds 1–3 word caption chunks |
| **Captions & Title Overlay** | `templates/shared/ui/CaptionsOverlay.tsx` | Reusable Remotion `<CaptionsOverlay />` & Canvas2D renderer for bold 1–3 word centered lower-safe captions (white fill + crisp dark outline above mobile UI) + optional documentary chapter/location title cards |
| **Pixel Color-Diversity QA** | `templates/scripts/check_color.py` | Automated Pillow/NumPy HSV gate checking `mean_value`, `mean_saturation`, `distinct_hue_buckets` (12 30° bins), and `mud_ratio` on every rendered key-beat PNG BEFORE final MP4 export |

```ts
// Mandatory starter import block for every new Short scene module
import {
  DEFAULT_OUTDOOR_PALETTE,
  PALETTE_THEMES,
  getPaletteTheme,
  sanitizeAlbedoHex,
  sanitizeHex,
  validatePalette5Slot,
  validateBackgroundAccents,
} from "../shared/lighting/palettes";
import {
  DEFAULT_MOOD,
  MOOD_PRESETS,
  createMoodLightRig,
  createProceduralSkyEnvMap,
  applyHeightFogToMaterial,
  createFeatheredLightShafts,
  makeHotEmitterMaterial,
  createFireVFXShaderMaterial,
  applySafeEmissive,
  createPracticalLight,
  createCappedEventLight,
  ensureComplementaryShadowFill,
  createLockedPostStack,
  VividColorGradeEffect,
  markNoInk,
} from "../shared/lighting/postAndMoods";
import {
  createAnimatedWaterSurface,
  configureWaterShadowLight,
  createWakeRibbon,
  createRippleRing,
} from "../shared/materials/water";
import {
  createStandardCharacterRig3D,
  createAntiShimmerMatteMaterial,
  createCapsuleTorsoGeometry,
  createCurvedMustacheGeometry,
} from "../shared/characters/characterRig";
import {
  createMatteWardrobeMaterial,
  createCurvedHeadwearGeometry,
  createCurvedFacialHairGeometry,
  createDynamicFaceController,
  solveKinematicActionPose,
  validateKinematicPose,
  validateCharacterMeshStandards,
  attachPropToHandSocket,
  validatePropClearance,
  createBarrierCollider,
  resolveBarrierPropClearance,
  createGroundedDebrisField,
  validateDebrisGrounded,
  createCameraTrack,
  evaluateCameraTimeline,
  sampleHandheldDrift,
  sampleDampedSpringShake,
  buildCfrFfmpegArgs,
  assertCfrConsistency,
  configureProceduralAnisotropy,
  createPBRMaterial,
  clampDarkSurfaceSpecular,
  createBlendedTerrainMaterial,
  cloneForWorldSize,
  applyWorldScaleUVs,
  buildLayeredTree,
  createCelestialBody,
  createSoftCloudTexture,
  createAnimatedClothMesh,
  createMountedClothBanner,
  validateMountedBanners,
  ImpactBurstFX,
  AtmosphericMotesFX,
  ContinuousPlumeFX,
  createContrastSmokePalette,
  createSurfaceSampler,
  groundObject,
  groundMultiPoint,
  checkHeadTangents,
  checkFigureGroundContrast,
  generateCrowdLayout,
  computeSubjectFocusDistance,
  validateCutContinuity,
  checkHeroSafeFrame,
  enforceHeroSafeFrameLookTarget,
  applyCameraPose,
  validateExplainerBeatBudget,
  createSchematicExplainerCard,
  solveTwoBoneIK2D,
  drawConnectedLimb2D,
  drawStructuredHand2D,
  validateRigIntegrity,
  sampleCharacterLife,
  sampleImpactMotion,
  validateNativeVoicePacing,
  assertNoAudioSpeedRamp,
  computeVoiceLockedFrameCount,
  buildWordBoundaryCaptionChunks,
  CaptionsOverlay,
  drawSafeZoneCaption2D,
} from "../shared";
```

---

## Core Production Standards (Universal Across All Shorts)

### 1. Multi-Hue 5-Slot Color Architecture & Anti-Mud Engine (`lighting/palettes.ts`, `materials/proceduralPBR.ts`)
- **Ban monochromatic earth-tone palettes:** NEVER allow brown, tan, khaki, olive, or dark charcoal to dominate a frame — even for historical, architectural, outdoor, or serious documentary stories.
- **Select one of the 4 vivid palette themes (`getPaletteTheme`):**
  1. `crisp_daylight_vivid` (**NEW universal default** for outdoor scenes)
  2. `pastel_warm_cool`
  3. `vibrant_coastal_tropical`
  4. `electric_night_contrast`
- **Enforce the 5-slot color architecture on every scene (`validatePalette5Slot`):**
  - **(a) Clean High-Value Canvas (35–45%):** bright neutral stone, crisp off-white, light plaster, azure sky, aqua water, or cool blue-slate walls (HSV `V >= 0.62`, never mud).
  - **(b) Saturated Hero Primary (15–25%):** HSV saturation **`S >= 0.50`** (royal blue, crimson, emerald, cobalt, teal, etc.).
  - **(c) Contrasting Hero Secondary / Trim (8–15%):** complementary or triadic accent.
  - **(d) Luminous Natural Layer (15–25%):** multi-tone foliage (sunlit lime `#8fd944` tips over deep emerald `#2fa356` / `#145940` recesses — never flat olive cones), vivid sky gradients, or layered turquoise-to-sapphire water.
  - **(e) Crisp Value Anchors (5–10%):** clean whites/creams + gold/amber hardware pops.
- **Sanitize albedos & crevices:** pass base colors through `sanitizeAlbedoHex()` to flag and lift overly dark or muddy brown/khaki/olive defaults; use `sanitizeCreviceHex()` / `proceduralPBR.ts` cool-slate lifted crevices (never heavy pure-black `#000` mortar grime).
- **Mandatory background accents:** require **2–3 contrasting accent categories** on every architectural or outdoor background (`validateBackgroundAccents`): `painted_frames_doors_banners`, `metallic_trim_fixtures`, `multitone_foliage_flowers`, or `sky_water_reflections`.

### 2. Bright Punchy Lighting, Procedural Sky IBL, Color Grade & Capped HDR Bloom (`lighting/postAndMoods.ts`, `lighting/moods.ts`, `post/pipeline.ts`)
- **Procedural Sky-Dome IBL (`createProceduralSkyEnvMap`):** generate a lightweight `PMREMGenerator` environment map directly from each mood's bright zenith/horizon sky dome (zero external HDRs) and attach it to `scene.environment` while clamping matte character `envMapIntensity <= 0.30`.
- **Vivid split-toned `MOOD_PRESETS` (`daylight` [default], `bright_coastal`, `golden_hour`, `sunset`, `overcast`, `night`, `dawn`):**
  - Lighter `FogExp2` densities tinted to bright horizon air (never beige, taupe, mauve, or muddy brown fog):
    - `daylight`: cerulean zenith `#1456c4`, azure mid `#3a8ef0`, airy light-blue horizon `#bfe4ff` (`fogDensity: 0.0028`).
    - `bright_coastal`: vivid cyan/turquoise water-bounce sky + sunlit horizon (`fogDensity: 0.0026`).
    - `golden_hour`: luminous amber-gold sun `#ffbe55` vs royal-blue/cobalt zenith `#1d46a8` (`fogDensity: 0.0038`).
    - `sunset`: vivid coral-magenta/orange horizon `#ff6b4a` vs indigo-violet zenith `#271c6e` (`fogDensity: 0.0044`).
    - `overcast`: crisp powder-blue sky & cool slate shadows (`fogDensity: 0.0046`).
    - `night`: electric deep cobalt/indigo sky `#0d2163` vs vivid amber/gold practicals (`fogDensity: 0.0052`).
- **Calibrated lighting & exposure bands (supersedes older `<= 0.18` ambient caps):**
  - `keyIntensity`: **`2.8–3.8`** (`daylight`, `bright_coastal`, `golden_hour`, `sunset`, `dawn`), **`2.0–2.6`** (`night`, `overcast`).
  - `hemiIntensity`: **`0.85–1.25`** with vivid cool complementary bounce (**`#6fb3ff`** day/dusk/golden_hour, **`#3f73d9`** night) so shadow pockets stay luminous blue/violet.
  - `ambientIntensity`: **`0.20–0.32`** (prevents brown/black mud while keeping directional shadows and normal-map relief crisp).
  - `toneMappingExposure`: **`1.15–1.30`** paired with `THREE.AgXToneMapping` or `THREE.ACESFilmicToneMapping`.
- **Luminance-safe Color Grade (`VividColorGradeEffect`):**
  - Saturation / skin-protecting vibrance boost: **`+0.20` to `+0.28`**.
  - Non-crushing S-curve contrast lift: **`+0.08` to `+0.14`**.
- **HDR-separated selective bloom (strictly ban full-frame glow wash `> 20%` of frame):**
  - `@react-three/postprocessing` / `postprocessing` `BloomEffect`: `mipmapBlur: true`, `luminanceThreshold`: **`1.08–1.20`**, `luminanceSmoothing`: **`0.08`**, `intensity`: **`0.24–0.48`**, `radius`: **`0.45–0.60`**.
  - Vanilla Three.js `UnrealBloomPass` (`createVanillaUnrealBloomConfig` + `createHalfFloatComposerTarget`): `threshold: 1.05`, `strength: 0.25–0.40`, `radius: 0.35–0.48` on a `THREE.HalfFloatType` target.
  - **Hot-emitter isolation:** apply `toneMapped: false` **ONLY** via `makeHotEmitterMaterial(hex, hdrMultiplier)` / `applyHotEmitter` strictly for true hot cores (lamps, sparks, embers, flame heart). Cap transient event point lights via `createCappedEventLight` (`<= 6.5`) and additive glow opacity via `clampAdditiveGlowOpacity` (`<= 0.58`).
  - **Rich physical fire/flame shader (`createFireVFXShaderMaterial`):** **`#ff5e00`** outer -> **`#ffaa00`** mid -> **`#fff0a8`** tight inner core (strictly ban pale cream-peach flame columns).
- **Locked composer pass order (`createLockedPostStack`):**
  `3D Scene -> Selective Ink (InkPass) -> Thin-Lens DOF (LensBlur pre -> main) -> HDR Bloom (BloomEffect) -> ToneMapping (AgX / ACES_FILMIC) -> Color Grade (VividColorGradeEffect: Saturation/Vibrance + Contrast) -> Vignette & Anti-Banding Grain (VignetteEffect -> GrainEffect) -> [Optional SMAAEffect]`.
  Color Grade MUST run **after** `ToneMappingEffect` (in `postprocessing@6.37.4`, `HueSaturationEffect` clamps `<= 1.0`, so placing grade before tone mapping clips HDR bloom and flattens highlights). Pin `@react-three/postprocessing@3.0.4` on R3F v9 / React 19 (or `2.19.1` on R3F v8 / React 18).

### 3. Shadow-Receiving, Layered Animated Water (`materials/water.ts`)
Whenever any scene contains ocean, harbor, river, lake, pond, or canal water, build it via `createAnimatedWaterSurface` (NEVER flat unlit planes or painted blue strips):
- **Real cast shadows on water:** extends `MeshStandardMaterial` via `onBeforeCompile` preserving Three.js lighting, fog, and shadowmap chunks so `receiveShadow = true` genuinely darkens water beneath terrain, walls, piers, foliage, structures, and characters. Tune directional lights with `configureWaterShadowLight(keyLight)` (`bias = -0.00035`, `normalBias = 0.035`).
- **Pure frame-addressed determinism:** drive `water.update(frame, fps)` strictly via `uTime = frame / fps` (ban `clock.getDelta()`, `Date.now()`, and stateful drift).
- **Multi-layer wave + micro-ripple detail:** 4 overlapping non-collinear Gerstner waves (`calm` / `coastal` / `choppy` presets) with analytical recomputed normals + 2 rotated multi-scale scrolling procedural micro-ripple normal layers (`generateMipmaps`, `LinearMipmapLinearFilter`, max `anisotropy`, linear `NoColorSpace`) with camera-distance shimmer attenuation so far horizons never sparkle.
- **Depth-driven multi-hue optical shading:** samples seabed delta from the shared `getSurfaceY(x, z)` contract for shallow aqua/cyan -> mid teal/cerulean -> deep sapphire/cobalt synced with `MOOD_PRESETS` & `PALETTE_THEMES`, layered with animated Voronoi/cellular shallow caustics, backlit wave-crest subsurface scatter, Fresnel sky reflection, and specular sun/moon glints capped below bloom wash.
- **Contact foam, AO & dynamic wakes:** noise-broken pale-cyan/white shoreline & obstacle contact foam + subtle contact AO darkening beneath floating objects (`contactZones`), plus reusable `createWakeRibbon` and `createRippleRing` driven purely by `uTime`.

### 4. Tightened 3D Character Rig, Proportions, Accessories & Anti-Shimmer (`characters/characterRig.ts`, `characters/characterStandards.ts`, `rig/characterRig.ts`)
- **Smooth subdivided silhouettes & continuous IK limbs:** build characters via `createStandardCharacterRig3D` combining a smooth subdivided 4-arg `CapsuleGeometry(radius, length, capSegments, radialSegments)` torso (`createCapsuleTorsoGeometry`), `SphereGeometry` head, sculpted 3D hands (`createSculptedHand3D`), and continuous `CatmullRomCurve3`/`TubeGeometry` limbs driven by pure-function analytical 2-bone IK (`solveTwoBoneIK3D`, `solveKinematicActionPose` — zero stateful `lerp` or `clock.getDelta()`). Strictly ban exposed ball-joint spheres, boxy tubes, rigid straight-legged leaning clones, and low-segment faceted cylindrical headwear (`< 24` radial segments).
- **Contoured headwear & jaw-hugging facial hair:** use `createCurvedHeadwearGeometry` (`LatheGeometry`, `>= 32` radial segments) and jaw-hugging curved facial hair shells (`createCurvedFacialHairGeometry`) + curved 3D mustache (`createCurvedMustacheGeometry`) — strictly ban detached oval/egg blobs floating over the lower face.
- **Dynamic `256×256` 2D facial expressions:** drive close-up and medium faces via `createDynamicFaceController` supporting all 6 standard expressions (`neutral`, `alert`, `angry`, `strained`, `shocked`, `weary`) with deterministic seeded blinks (`sampleCharacterLife`).
- **Wrist/hand sockets & collision clearance:** attach held props exclusively to `rig.handSocketL` / `rig.handSocketR` via `attachPropToHandSocket` with verified forward offsets, audited by `validatePropClearance` and `resolveBarrierPropClearance` so props NEVER clip through torsos, straps, faces, neighboring characters, or walls.
- **Matte anti-shimmer floor & grounding:** create all character materials via `createAntiShimmerMatteMaterial` / `createMatteWardrobeMaterial` enforcing **`roughness >= 0.78`** (`>= 0.86` cloth, `>= 0.91` hair/headwear), **`envMapIntensity <= 0.30`**, `THREE.SRGBColorSpace` on `map`, and linear `THREE.NoColorSpace` on `normalMap`, verified by `validateCharacterMeshStandards`. Ground every character on the shared `getSurfaceY(x, z)` contract with a soft radial feathered AO contact shadow decal.

### 5. Terrain Anti-Repetition, Prop Physics, Cloth Retention & Diverse Crowds (`proceduralPBR.ts`, `propPhysics.ts`, `cloth.ts`, `grounding.ts`)
- **Zero external URLs & zero flat solid fills:** generate every texture offline via deterministic `CanvasTexture` PBR sets (`LinearMipmapLinearFilter`, max `anisotropy`, `SRGBColorSpace` ONLY on `map`, linear `NoColorSpace` on normal/roughness/metalness/alpha maps, lifted cool-slate crevices + macro breakup noise).
- **Domain-warped rotated dual-scale terrain:** build terrain via `createBlendedTerrainMaterial` (irrational `1.0 : 2.71` scale ratio + rotated sampling + slope/elevation geology) so wide landscapes never show uniform diagonal stripes or glossy plastic dunes.
- **Gravity-grounded debris & retained cloth:** spawn all rubble/debris via `createGroundedDebrisField` (`validateDebrisGrounded`) and build all mounted flags/banners atomically via `createMountedClothBanner` (`validateMountedBanners`) so cloth meshes never vanish across shots.
- **Diverse non-peg crowds & anti-tangent staging:** populate crowds via `generateCrowdLayout` (deterministic jittered placement, scale, yaw, pose variants, HSL hue/lightness diversity, phase offsets), audit head silhouettes with `checkHeadTangents`, and verify readability with `checkFigureGroundContrast`.

### 6. Deterministic Camera, 70% Hero Safe-Frame, Visual Explainers & Voice-First 1.0x Pipeline (`cameraRig.ts`, `camera.ts`, `explainer.ts`, `voicePacing.ts`, `CaptionsOverlay.tsx`)
- **Pure frame-addressed deterministic motion:** every camera position, target, FOV, roll, water wave, cloth wave, debris chunk, and IK pose MUST be a pure function of `(frame, fps)`. Ban `clock.getDelta()`, `Date.now()`, `performance.now()`, `Math.random()`, and stateful per-frame `lerp`. Use dual `CatmullRomCurve3` splines (`createCameraTrack`), `<= 0.4 Hz` handheld drift (`sampleHandheldDrift`), and closed-form damped-spring shakes (`sampleDampedSpringShake`).
- **Inner-70% hero safe-frame & editorial continuity:** validate every close-up and medium shot via `checkHeroSafeFrame` (active character head/face fully inside inner 70% safe zone `[-0.70, +0.70]` NDC), enforce `validateCutContinuity` (`>= 22°` angular and/or `>= 10°` focal shift), and pin thin-lens DOF dynamically to the active subject every frame (`fx.pinFocusToSubject`).
- **Visual explainer / cutaway beats:** validate shot plans with `validateExplainerBeatBudget` — include **1–2 dedicated visual explainer/cutaway shots per 45–90s narrative** whenever narration describes distance, layout, mechanics, or unseen action.
- **Voice-first 1.0x pacing, captions & CFR parity:** lock composition frames strictly to native **1.0x** narration (`computeVoiceLockedFrameCount`, `validateNativeVoicePacing`, zero `atempo`/`rubberband` via `assertNoAudioSpeedRamp`), render word-boundary **1–3 word bold centered captions** above mobile UI via `<CaptionsOverlay />`, and enforce identical constant frame rate (`-r <fps> -fps_mode cfr`) across Remotion and `ffmpeg`.

---

## Standard Production Pipeline

1. **Topic, Verified Facts & Palette Selection:** research verifiable facts, select one of the **4 multi-hue palettes** (`crisp_daylight_vivid` default for outdoor scenes) + matching `MOOD_PRESETS` mood, and validate the 5-slot palette (`validatePalette5Slot`) + 2–3 architectural/outdoor accent categories (`validateBackgroundAccents`).
2. **Voice-First 1.0x Recording & Word Timings:** generate native 1.0x narration (`voice.wav` with `50–120ms` head pad and `>= 150ms` tail) and word timestamps (`words.json`). Compute exact `TOTAL_FRAMES = computeVoiceLockedFrameCount(voiceDur, fps)` — never speed-ramp narration.
3. **Shot Plan, Explainer Budget & Continuity Audit:** align shots to word/clause boundaries (`validateNativeVoicePacing`), include `1–2` visual explainer/cutaway shots (`validateExplainerBeatBudget`), verify `validateCutContinuity`, and enforce inner-70% `checkHeroSafeFrame` on all close-ups and mediums.
4. **Universal Module Wiring:** wire `palettes`, `postAndMoods` (with `createProceduralSkyEnvMap` + `createLockedPostStack`), `water` (whenever water exists), `characterRig` (+ `characterStandards`), `propPhysics`, `cameraRig`, `proceduralPBR`, `cloth`, `particles`, `grounding`, and `CaptionsOverlay`.
5. **Mandatory Pre-Render Visual, Color & Motion QA Gates (DO NOT SKIP):** run `check_color.py` on all key-beat stills, inspect all key-beat stills at full size, AND inspect a 6-frame consecutive pan strip BEFORE exporting full video.
6. **Final CFR Export & Automated Audit:** mux native 1.0x audio with `-map 0:v:0 -map 1:a:0 -r <fps> -fps_mode cfr` and verify with `python3 templates/scripts/short_qa.py <final.mp4> <qa_out> [shots.json] --expected-fps <fps>`.

---

## Mandatory Pre-Render QA Checklist (Hard Reject Before Final MP4 Export)

Before exporting any full video MP4, run **all four gates** and reject & fix every failing check:

### Gate 1 — Automated Pixel Color-Diversity & Anti-Mud Check (`check_color.py`)
Render all key-beat PNGs and run the automated HSV pixel audit BEFORE full MP4 export:
```bash
python3 templates/scripts/check_color.py out/beat_*.png --mood daylight
# For explicit night/storm/noir beats only:
python3 templates/scripts/check_color.py out/night_beat_*.png --mood night
```
- [ ] **`check_color.py` passes on every key-beat still** (`distinct_hue_buckets >= 3`, `mud_ratio <= 0.45` on day/outdoor shots, `mean_value >= 0.34` on day/outdoor shots, `mean_saturation >= 0.22`; frames read bright, vivid, and multi-hue with luminous blue/violet tinted shadows rather than brown/tan/khaki mud)

### Gate 2 — Full-Resolution Key-Beat Visual Inspection
Inspect every key-beat still at full resolution (establishing vista, water beat if present, close-up, medium action, explainer/cutaway beat, peak lighting/fire/FX beat, crowd beat, ending):
- [ ] **Water (when present) visibly receives cast shadows, shows shallow-to-deep multi-hue gradient, shoreline/obstacle foam, and zero horizon shimmer** (verify `createAnimatedWaterSurface`, `receiveShadow = true`, `configureWaterShadowLight`, `getSurfaceY` depth colors, Voronoi caustics, and distance-attenuated micro-ripples)
- [ ] **Bloom/fog wash stays `<= ~20%` of frame; flames render rich orange-gold (`#ff5e00 -> #ffaa00 -> #fff0a8`), never pale cream-peach** (verify `keyIntensity` `2.8–3.8` / `2.0–2.6`, `hemiIntensity` `0.85–1.25`, `ambientIntensity` `0.20–0.32`, `toneMappingExposure` `1.15–1.30`, bloom `luminanceThreshold 1.08–1.20` / `luminanceSmoothing 0.08` / `intensity 0.24–0.48` / `radius 0.45–0.60`, `makeHotEmitterMaterial` strictly on tiny cores, and `createFireVFXShaderMaterial`)
- [ ] **No blob/oval placeholder beards, faceted cylinder headwear, exposed ball joints, floating debris, or clipping props** (verify `createStandardCharacterRig3D`, `CapsuleGeometry` torso, continuous `TubeGeometry` 2-bone IK limbs, `LatheGeometry` headwear, jaw-hugging beard + mustache, `handSocketL`/`handSocketR`, `validatePropClearance`, `resolveBarrierPropClearance`, `validateDebrisGrounded`, `validateMountedBanners`, and `validateCharacterMeshStandards`)
- [ ] **Active hero head stays in inner 70% safe zone on close-ups & mediums; clean 1.0x narration + word-boundary 1–3 word captions + verified CFR FPS match in Remotion & `ffmpeg`** (verify `checkHeroSafeFrame`, `256×256` dynamic expression + blink, `checkHeadTangents`, `validateExplainerBeatBudget`, `validateNativeVoicePacing`, `assertNoAudioSpeedRamp`, `<CaptionsOverlay />`, and `assertCfrConsistency`)

### Gate 3 — Consecutive 6-Frame Pan Strip (Anti-Jitter / Anti-Shimmer)
Render 6 back-to-back consecutive frames during the fastest camera pan:
```bash
node templates/scripts/bridge-stills.mjs out/qa_ --pan-strip <fastestPanStartFrame> 6 0.5
```
- [ ] **6-frame consecutive pan strip shows zero camera micro-jitter, brick/tile moiré, water sparkle, or dark-headwear outline sparkle** (verify pure `(frame, fps)` `CatmullRomCurve3` camera splines, `<= 0.4 Hz` handheld drift, `LinearMipmapLinearFilter` + max `anisotropy`, `createBlendedTerrainMaterial`, matte floor `roughness >= 0.78` / `envMapIntensity <= 0.30`, `darkEdgeSoften`, and optional `SMAAEffect`)

### Gate 4 — Post-Export CFR & Temporal Audit
```bash
python3 templates/scripts/short_qa.py <final.mp4> <qa_out> [shots.json] --expected-fps <fps>
```
- [ ] Confirm `CFR OK`, `0` `BLOWN_WASH` frames, `AUDIO_EDGES OK`, zero unplanned black/white/frozen/pop frames, and clean `PAN_JITTER_SHIMMER`.

---

## Operational Gotchas
- **Pass order & HDR clamping:** NEVER place Color Grade (`VividColorGradeEffect` or `HueSaturationEffect`) before `ToneMappingEffect` (`postprocessing@6.37.4` clamps `<= 1.0` inside `HueSaturationEffect`), and NEVER merge `InkPass` into the same `EffectPass` as `LensBlur` DOF.
- **Version pins:** pin `@react-three/postprocessing@3.0.4` on R3F v9 / React 19 (or `2.19.1` on R3F v8 / React 18) with `postprocessing@6.37.4` to prevent blank-frame regressions.
- **Resolution scaling:** R3F clamps `dpr >= 1`; scale pixel-sized post parameters by `outputHeight / 1920` so `0.5x` stills, `1080x1920`, and `1440x2560` exports match identically.
- **No scratch `.ts` files in `out/`:** keep scratch notes as `.txt` or `.md` so `tsc --noEmit` stays green.
- **Audio muxing & CFR:** Remotion outputs a silent audio track — always mux explicitly at native 1.0x audio speed with `-map 0:v:0 -map 1:a:0 -r <fps> -fps_mode cfr`.
