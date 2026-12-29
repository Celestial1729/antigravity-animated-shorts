---
name: cartoon-3d-short
description: Build a vertical 9:16 animated story short ("expressive characters inside a richly textured, anti-shimmer PBR 3D world" with deterministic Catmull-Rom camera motion, subdivided matte-shaded character silhouettes, dynamic 2D expressions, bent-knee kinematic IK, wrist-socket prop collision clearance, gravity-grounded debris, mounted cloth retention, exposure-capped selective bloom, dark-surface anti-shimmer, domain-warped anti-repetition terrain, inner-70% hero safe-frame composition, visual explainer beats, native 1.0x voice-first pacing, and 1-3 word bold centered captions), rendered offline with Three.js inside Remotion. Applies universally to any topic, era, setting, or time of day.
---

# Universal 2D-in-3D Animated Shorts Skill (Three.js + Remotion — v4)

Build broadcast-grade vertical (`9:16`) animated story shorts completely offline in Three.js + Remotion with zero AI video generators and zero external texture URLs. Every rule, module, and QA gate in this skill applies **universally to every future Short**, regardless of topic, setting, era, genre, or time of day.

## Architecture & Mandatory Shared Imports

Before writing **any** scene, world, camera, lighting, character, prop, FX, or caption code for a new Short, copy the base composer/template wiring from `templates/bridge/` (`Bridge.tsx`, `ink.ts`, `lensblur.ts`, `grade.ts`) and import the universal shared modules from `templates/shared/` (or directly via `templates/shared/index.ts`):

| Module | Path | Mandatory Role |
|---|---|---|
| **Character Craft & IK Poses** | `templates/shared/characters/characterStandards.ts` | Subdivided lathe/capsule torsos & seamless limbs (no exposed ball-joints/boxes), sculpted 3D hands with `gripSocket`, matte anti-shimmer wardrobe/hair shaders, skull-conforming curved headwear & facial hair (no floating jaw blobs), 6 dynamic 2D expressions + auto-blink, bent-knee full-body kinematic IK (`idle`, `push`, `run`, `aim`, `climb`, `brace`), mesh/material craft auditor |
| **Prop Collision & Debris Physics** | `templates/shared/physics/propPhysics.ts` | Wrist/hand socket prop attachment with forward offsets, torso/face/strap/neighbor exclusion capsule clearance, solid wall/ledge barrier collider separation, pure frame-addressed gravity/bounce/resting debris simulation (`surface.getY`) |
| **Deterministic Camera Rig** | `templates/shared/camera/cameraRig.ts` | Pure frame-addressed `(frame, fps)` evaluation ONLY; separate `CatmullRomCurve3` (`centripetal`/`chordal`) path & look-at splines with cubic/quintic easing, clamped `<= 0.4 Hz` handheld drift attenuated on wide shots, damped-spring impact shakes, CFR `ffmpeg` export guard |
| **Anti-Shimmer PBR & Terrain** | `templates/shared/materials/proceduralPBR.ts` | Offline deterministic seamless `CanvasTexture` PBR sets (`LinearMipmapLinearFilter` + max `anisotropy`, softened non-black crevices + macro breakup), `clampDarkSurfaceSpecular`, domain-warped rotated dual-scale `createBlendedTerrainMaterial` (bans diagonal stripes & glossy rock glare), water, layered foliage, celestial/clouds |
| **Split-Toned Moods & Exposure Caps** | `templates/shared/lighting/moods.ts` | 6 warm-vs-cool split-toned moods (`dawn`, `daylight`, `golden_hour`, `sunset`, `overcast`, `night`), hard bloom/event-light/glow ceilings, `createCappedEventLight`, `ensureComplementaryShadowFill`, height-attenuated fog, Gaussian-feathered light shafts |
| **Animated Cloth & Banner Retention** | `templates/shared/fx/cloth.ts` | Pure frame-addressed vertex-animated cloth/flag/banner/cape wind shader + `createMountedClothBanner` & `validateMountedBanners` (prevents bare poles/crossbars missing cloth across shots) |
| **Non-Clipart FX & Particles** | `templates/shared/fx/particles.ts` | Ambient-tinted asymmetric noise dust/smoke puffs, opacity-capped additive contact flashes, `createContrastSmokePalette` (dark cool smoke + crisp warm cores), fine debris streaks, smooth shockwaves, un-outlined motes |
| **Grounding, Contrast & Crowds** | `templates/shared/staging/grounding.ts` | Single `getSurfaceY(x, z)` height contract, slope-aligned feathered AO contact shadow decals, screen-space head anti-tangent checker, measurable `checkFigureGroundContrast`, deterministic HSL-diverse `generateCrowdLayout` (yaw, height, hue, pose variants, phase offsets) |
| **Safe-Frame, Continuity & DOF** | `templates/shared/staging/camera.ts` | Inner 70% hero safe-frame validator (`checkHeroSafeFrame`, `enforceHeroSafeFrameLookTarget`), hard-cut editorial continuity validator, per-frame view-axis DOF focus pinning |
| **Visual Explainer Beats** | `templates/shared/staging/explainer.ts` | Explainer beat budget validator (1–2 cutaway/explainer shots per 45–90s narrative) & offline vector schematic/route-map/cross-section card renderer |
| **Character Rig & Acting** | `templates/shared/rig/characterRig.ts` | Connected 2-bone 2D limb IK, structured hand drawing, rig integrity validator, continuous breathing/wind sway/blinks/head tilts, 4-phase physical impact motion |
| **Voice-First 1.0x Pacing** | `templates/shared/audio/voicePacing.ts` | Locks composition length to native 1.0x narration (`validateNativeVoicePacing`), bans post-render `atempo`/`rubberband` speed-ramping (`assertNoAudioSpeedRamp`), checks mid-word cuts, builds 1–3 word caption chunks |
| **Captions & Title Overlay** | `templates/shared/ui/CaptionsOverlay.tsx` | Reusable Remotion `<CaptionsOverlay />` & Canvas2D renderer for bold 1–3 word centered lower-safe captions (white fill + crisp dark outline above mobile UI) + optional documentary chapter/location title cards |
| **Locked Post-Processing** | `templates/shared/post/pipeline.ts` | Enforces exact composer pass order: depth-attenuated dark-guarded `InkPass`, `LensBlur` DOF, exposure-capped selective `BloomEffect` (`threshold >= 1.28`, `radius <= 0.52`, `intensity <= 0.55`), `AgX`/`ACESFilmic` tone mapping, split-toned `GradeEffect`, optional `SMAAEffect`, subtle anti-banding `GrainEffect` |

```ts
// Mandatory starter import block for every new Short scene module
import {
  createMatteWardrobeMaterial,
  createSculptedTorsoGeometry,
  createSeamlessLimbGeometry,
  createSculptedHand3D,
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
  createWaterMaterial,
  buildLayeredTree,
  createCelestialBody,
  createSoftCloudTexture,
  createMoodLightRig,
  applyHeightFogToMaterial,
  createFeatheredLightShafts,
  applySafeEmissive,
  createPracticalLight,
  createCappedEventLight,
  ensureComplementaryShadowFill,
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
  createLockedPostStack,
  markNoInk,
} from "../shared";
```

---

## Core Production Standards (Universal Across All Shorts)

### 1. Character Proportion, Accessories, Expressions & Kinematic IK (`characterStandards.ts`, `characterRig.ts`)
- **Smooth subdivided silhouettes ONLY:** strictly ban exposed mannequin ball-joint spheres, boxy rigid limb tubes, stubby featureless hand nubs/spheres, and low-segment faceted cylindrical headwear/hair (`< 24` radial segments). Build torsos via `createSculptedTorsoGeometry` (`LatheGeometry`, `>= 28` segments), limbs via `createCapsuleLimbGeometry` (4-arg Three.js `CapsuleGeometry(r, midLen, capSegs, radSegs)`), `createSeamlessLimbGeometry` (`LatheGeometry`, `>= 20` segments), or `createTubeLimbGeometry` (`CatmullRomCurve3` + `TubeGeometry`), and hands via `createSculptedHand3D` (palm + fingers + thumb + explicit `gripSocket`).
- **Curvature-conforming headwear & facial hair:** build headwear/hair domes with `createCurvedHeadwearGeometry` (`>= 32` radial segments) and sculpted facial hair with `createCurvedFacialHairGeometry` (or cleanly stylized `paintedFacialHair` on `createDynamicFaceController`). Strictly ban detached puffy blobs, egg/oval shapes, or solid lumps floating over the lower face or jaw.
- **Cohesive matte-textured wardrobe shaders:** build character surfaces via `createMatteWardrobeMaterial` enforcing `roughness >= 0.78` (`>= 0.86` cloth, `>= 0.91` hair/headwear), `envMapIntensity <= 0.30`, `THREE.SRGBColorSpace` on `map`, and linear `THREE.NoColorSpace` on `normalMap`, verified by `validateCharacterMeshStandards`.
- **Dynamic 2D facial expression layers:** drive every close-up and medium-shot character face through `createDynamicFaceController` / `drawCharacterFace2D` (`256×256` `CanvasTexture`) supporting all 6 standard expressions (`neutral`, `alert`, `angry`, `strained`, `shocked`, `tired`) with deterministic `sampleCharacterLife` blinks — close-ups MUST NEVER freeze on a blank stare.
- **Pure-function analytical 2-bone IK & bent-knee pose blending:** drive 2D/3D chains with pure-function analytical solvers (`solveTwoBoneIK2D`, `solveTwoBoneIK3D`, `solveKinematicActionPose` — zero stateful `lerp` or `clock.getDelta()`) verified by `validateKinematicPose` & `validateRigIntegrity`. Layer `sampleCharacterLife` and `sampleImpactMotion` on every visible actor — strictly ban rigid whole-body diagonal tilting of straight-legged clones.

### 2. Prop Attachment, Collision, Gravity Debris & Cloth Retention (`propPhysics.ts`, `cloth.ts`)
- **Wrist/hand socket attachment:** attach held tools, instruments, poles, and devices strictly via `attachPropToHandSocket(prop, hand.gripSocket, { forwardOffset, ... })` and audit with `validatePropClearance` against torso, head/face, strap, and neighboring actor exclusion capsules — zero clipping through bodies, faces, or straps.
- **Solid wall/barrier collider separation:** register walls, railings, ledges, and parapets with `createBarrierCollider` and run `resolveBarrierPropClearance` so held props rest cleanly ON ledges or stay CLEAR OF solid masonry instead of slicing inside walls.
- **Gravity-grounded deterministic debris:** spawn ALL rubble, debris, and destructible chunks through `createGroundedDebrisField(surface, opts)` (pure `(frame, fps)` gravity, surface-normal bounce damping, friction slide, and slope-aligned ground rest on `surface.getY(x, z)`). Verify with `validateDebrisGrounded` — strictly ban floating stationary geometry above ground level.
- **Mounted flag, banner & pennant cloth retention:** construct EVERY mounted flag/banner/pennant atomically via `createMountedClothBanner` (disables frustum culling and locks cloth visibility to its pole/crossbar) and audit every shot with `validateMountedBanners(scene)` — NEVER drop attached cloth meshes leaving bare poles or crossbars.

### 3. HDR Bloom, Fog, Exposure Ceilings & Dark-Surface Anti-Shimmer (`moods.ts`, `pipeline.ts`, `particles.ts`, `ink.ts`, `proceduralPBR.ts`)
- **Calibrated ambient/key lighting & HDR-separated bloom:**
  - Enforce **`ambient <= 0.18`** (`MAX_AMBIENT_INTENSITY = 0.18` on hemisphere/ambient fill) and **`key` in `2.0–3.1`** (`KEY_INTENSITY_MIN = 2.0`, `KEY_INTENSITY_MAX = 3.1`) across all moods so directional modeling and shadows stay high-contrast.
  - `@react-three/postprocessing` / `postprocessing` `BloomEffect` (`createSelectiveBloom`): `mipmapBlur: true`, `luminanceThreshold` in `1.08–1.20`, `luminanceSmoothing: 0.08`, `intensity` in `0.24–0.48`, `radius` in `0.45–0.60`.
  - Vanilla Three.js `UnrealBloomPass` (`createVanillaUnrealBloomConfig` + `createHalfFloatComposerTarget`): `threshold: 1.05`, `strength: 0.25–0.40`, `radius: 0.35–0.48` on a `THREE.HalfFloatType` target.
  - **Hot-emitter isolation:** apply `toneMapped: false` **ONLY** via `applyHotEmitter` / `createHotEmitterMaterial` for tiny genuine HDR cores; keep `toneMapped: true` on all lit fixtures (`applySafeEmissive` `<= 1.85`). Cap transient event point lights via `createCappedEventLight` (`<= 6.5`) and additive glow opacity via `clampAdditiveGlowOpacity` (`<= 0.58`) so bright events NEVER blow out `> 20%` of the frame.
- **Complementary split-toned shadow fill inside glowing/smoky beats:** call `ensureComplementaryShadowFill(hemiLight, mood, eventStrength)` (clamped `<= 0.18`) and `createContrastSmokePalette(mood)` so fiery, dusty, or smoky scenes preserve dark cool charcoal/indigo smoke and cool slate shadow pockets opposing warm glowing cores — NEVER mono-hue haze.
- **Dark-surface specular & ink-crawl anti-aliasing:**
  - Enforce matte floors (`roughness >= 0.78`, `>= 0.86–0.91` on dark cloth/hair/headwear, `envMapIntensity <= 0.30`, `SRGBColorSpace` on `map`, `NoColorSpace` on `normalMap`) via `createMatteWardrobeMaterial` / `clampDarkSurfaceSpecular`.
  - `InkPass` applies `darkEdgeSoften` (default `0.55`), distance-relaxed thresholds (`angleLo: 42`, `angleHi: 60`), and rapid interior crease attenuation (`creaseFadeNear: 9m`, `creaseFadeFar: 34m`) so dark curved headwear and mipmapped textures never crawl with speckled ink lines.
- **6 universal split-toned moods (`createMoodLightRig`):** `dawn`, `daylight`, `golden_hour`, `sunset`, `overcast`, `night` — each with visible 5-stop zenith-to-horizon sky gradients, soft `FogExp2` + `applyHeightFogToMaterial`, and Gaussian-feathered `createFeatheredLightShafts` (banning hard-edged cone/plane god-rays).

### 4. Anti-Repetition Terrain, Procedural PBR & Diverse Crowds (`proceduralPBR.ts`, `grounding.ts`)
- **Zero external URLs & zero flat solid fills:** generate every surface offline via seeded `CanvasTexture` PBR sets (`LinearMipmapLinearFilter`, max `anisotropy`, `SRGBColorSpace` ONLY on `map`, linear `NoColorSpace` on normal/roughness/metalness/alpha maps, softened non-black crevices + macro breakup noise).
- **Domain-warped rotated dual-scale terrain:** build landscapes and hills via `createBlendedTerrainMaterial` (default `dryMatte: true`, domain-warped world coordinates + two non-collinear rotated sampling matrices at irrational scale ratio `1.0 : 2.71` + slope/elevation geology) so distant hills NEVER display uniform diagonal ripple stripes, glossy low-sun rock glare, or scattered uniform blob rocks.
- **Diverse, grounded non-peg crowds:** place ALL crowds and background extras with `generateCrowdLayout(surface, { basePaletteColor, hueJitterDeg, lightnessJitter, poseVariantCount, ... })` — deterministic jittered `(x, z)` grounded on `getSurfaceY`, varied height/width scale, yaw jitter, subtle lean, HSL hue/lightness tint diversity, discrete pose variants, and unsynchronized animation phase/speed offsets so distant groups NEVER read as identical dark pegs.
- **Grounding, contact shadows & figure-ground contrast:** share one `getSurfaceY(x, z)` per scene via `createSurfaceSampler`, attach feathered slope-aligned AO contact shadows via `groundObject`/`groundMultiPoint`, run `checkHeadTangents` (no fixtures/poles behind hero heads), and verify instant readability via `checkFigureGroundContrast`.

### 5. Deterministic Camera, 70% Hero Safe-Frame & Visual Explainer Beats (`cameraRig.ts`, `camera.ts`, `explainer.ts`)
- **Pure frame-addressed deterministic motion:** every camera position, target, FOV, roll, cloth wave, debris chunk, and rig pose MUST be a pure function of `(frame, fps)`. Strictly ban `clock.getDelta()`, `Date.now()`, `performance.now()`, `Math.random()`, and stateful per-frame `lerp` accumulation. Build multi-point moves with dual `CatmullRomCurve3` splines (`createCameraTrack`), `<= 0.4 Hz` handheld drift (`sampleHandheldDrift`), and closed-form damped-spring shakes (`sampleDampedSpringShake`).
- **Automated inner-70% hero safe-frame composition:** every shot labeled `"close_up"` or `"medium"` MUST pass `checkHeroSafeFrame(camera, subject, shotFraming)` keeping the active character's entire head and face inside the inner 70% safe zone horizontally and vertically (`[-0.70, +0.70]` NDC). Use `enforceHeroSafeFrameLookTarget` if camera motion drifts — strictly ban half-cropped heads or off-center drifts onto empty walls/arms.
- **Editorial continuity & dynamic DOF:** enforce `validateCutContinuity` (`>= 22°` angular shift and/or `>= 10°` focal shift across cuts) and pin thin-lens DOF dynamically to the active subject every frame (`fx.pinFocusToSubject`).
- **Visual explainer / cutaway beat rule:** validate every shot plan with `validateExplainerBeatBudget(shots, durationSec)` — require **at least 1 dedicated visual explainer / cutaway shot for `45–74s` narratives and at least 2 for `>= 75s` narratives** whenever narration explains distance, spatial layout, mechanics, or unseen action (e.g., top-down route/layout map, cross-section diagram, or mechanical close-up built with `createSchematicExplainerCard` or bespoke 3D cutaway staging).

### 6. Voice-First 1.0x Pacing, Captions & Locked Composer (`voicePacing.ts`, `CaptionsOverlay.tsx`, `pipeline.ts`)
- **Voice-first native `1.0x` pacing:** lock composition length (`computeVoiceLockedFrameCount`) and every cut frame strictly to native **1.0x** narration duration (`validateNativeVoicePacing`). Strictly ban post-render `atempo`, `rubberband`, or `asetrate` speed-ramping (`assertNoAudioSpeedRamp`), include a clean `50–120 ms` leading pad and `>= 120 ms` trailing breath, and anchor cuts to word/clause boundaries (never slicing mid-word or mid-sentence).
- **Word-boundary 1–3 word bold centered captions + optional title cards:** wire `<CaptionsOverlay words={words} fps={fps} titleCards={titleCards} />` (or `drawSafeZoneCaption2D` for direct Canvas2D pipelines) to display punchy **1–3 word** chunks (`buildWordBoundaryCaptionChunks`) with crisp white fill and thick dark outline in the **lower safe area above mobile UI (`bottom: 19%`, inner 80% width)**, paired cleanly with optional documentary chapter/location title cards.
- **Locked composer pass order** (`createLockedPostStack` inside `<EffectComposer multisampling={4}>`):
  `Scene -> Selective Ink (InkPass) -> Thin-Lens DOF (LensBlur pre -> main) -> HDR Bloom (BloomEffect) -> Vignette/Grain (VignetteEffect -> GrainEffect) -> ToneMapping (AgX / ACES_FILMIC) -> [Optional Grade / SMAA]`.
  Pin `@react-three/postprocessing@3.0.4` on R3F v9 / React 19 (or `2.19.1` on R3F v8 / React 18) to avoid blank-frame regressions.
- **Exact Constant-Frame-Rate (CFR) parity:** match identical FPS across Remotion config, animation math, and `ffmpeg` export (`-r <fps> -fps_mode cfr`, verified via `assertCfrConsistency` + `short_qa.py --expected-fps <fps>`).

---

## Standard Production Pipeline

1. **Topic, Verified Facts & Script:** research verifiable facts and write a tight visual script (~3.5–3.8 words/s) leaving room for visual storytelling and explainer beats.
2. **Voice-First 1.0x Recording & Word Timings:** generate native 1.0x narration (`voice.wav` with clean `50–120ms` head pad and `>= 150ms` tail) and word timestamps (`words.json`). Compute exact `TOTAL_FRAMES = computeVoiceLockedFrameCount(voiceDur, fps)` — never time-stretch voiceover.
3. **Shot Plan, Explainer Budget & Continuity Audit:** plan shots aligned to word/clause boundaries (`validateNativeVoicePacing`), include `1–2` visual explainer/cutaway shots (`validateExplainerBeatBudget`), verify `validateCutContinuity`, and enforce inner-70% `checkHeroSafeFrame` on all close-ups and mediums.
4. **Universal Module Wiring:** wire `characterStandards`, `propPhysics`, `cameraRig`, `proceduralPBR` (+ domain-warped terrain & dark specular clamp), `moods` (+ capped event lights & complementary shadow fill), `cloth` (+ `createMountedClothBanner`), `particles` (+ `createContrastSmokePalette`), `grounding` (+ HSL-diverse crowds), `CaptionsOverlay`, and `createLockedPostStack`.
5. **Audio & Broadcast Mix:** lock picture timing first, then synthesize SFX and score. Mux explicitly with `-map 0:v:0 -map 1:a:0 -r <fps> -fps_mode cfr` (zero `atempo` filters).
6. **Mandatory Pre-Render QA Gate (DO NOT SKIP):** inspect BOTH a **5–6 consecutive-frame pan strip** AND **full-resolution key-beat stills** against EVERY gate below before exporting full video.
7. **Final CFR Export & Automated Audit:** export with CFR flags and run `python3 templates/scripts/short_qa.py <video.mp4> <qa_dir> [shots.json] --expected-fps <fps>` confirming `CFR OK`, zero `BLOWN_WASH` frames, clean `AUDIO_EDGES`, and zero unplanned black/white/frozen/pop/jitter spikes.

---

## Mandatory Pre-Render QA Checklist (Hard Reject Before Final MP4 Export)

Before exporting any full video MP4, run **all three gates** and reject & fix every failing check:

### Gate A — Consecutive-Frame Pan Strip (Anti-Jitter / Anti-Shimmer)
Render **5–6 back-to-back consecutive frames** during the fastest camera move:
```bash
node templates/scripts/bridge-stills.mjs out/qa_ --pan-strip <fastestPanStartFrame> 6 0.5
```
Reject & fix if ANY of these appear across consecutive frames:
- [ ] **No shimmering specular dots or crawling ink lines across dark headwear, hair, or cloth in pan strips** (verify `createMatteWardrobeMaterial` / `clampDarkSurfaceSpecular` roughness `>= 0.78` universal / `>= 0.86–0.91` dark cloth & hair, `envMapIntensity <= 0.30`, `darkEdgeSoften`, relaxed far ink thresholds, and rapid `creaseFadeNear/Far`)
- [ ] **No micro-jitter, velocity snaps, or erratic camera wobble** (verify pure `(frame, fps)` dual `CatmullRomCurve3` splines, `<= 0.4 Hz` handheld clamp, zero stateful `lerp` / `Math.random()`)
- [ ] **No texture moiré, diagonal slope stripes, or mortar/tile strobing** (verify trilinear mipmaps + max `anisotropy`, softened crevices, domain-warped rotated terrain `createBlendedTerrainMaterial`, and `SMAAEffect` / supersampling on fine architectural grids)

### Gate B — Full-Resolution Key-Beat Stills Inspection
Render key-beat stills covering establishing vistas, close-ups, medium action, explainer/cutaway beat, peak lighting/FX event, crowd beat, and ending (`node templates/scripts/bridge-stills.mjs out/beat_ <f1,f2,...> 0.5`). Inspect every still at full size and reject & fix if ANY gate fails:
- [ ] **No floating debris/props disconnected from gravity/surfaces** (verify shared `getSurfaceY`, slope-aligned AO contact shadows, and `createGroundedDebrisField` / `validateDebrisGrounded`)
- [ ] **No props/straps clipping through walls, torsos, faces, or neighboring characters** (verify `attachPropToHandSocket`, `validatePropClearance`, and `resolveBarrierPropClearance`)
- [ ] **No bloom/fog blowing out more than ~20% of the frame into mono-hue wash** (verify `ambient <= 0.18`, `key` `2.0–3.1`, bloom `threshold 1.08–1.20` / `smoothing 0.08` / `intensity 0.24–0.48` / `radius 0.45–0.60`, `toneMapped: false` ONLY via `applyHotEmitter`, `createCappedEventLight`, and `createContrastSmokePalette`)
- [ ] **No blob/oval placeholder beards, faceted cylinder headwear, or ball-joint limbs** (verify `createSculptedTorsoGeometry`, `createCapsuleLimbGeometry`, `createTubeLimbGeometry`, `createSculptedHand3D`, `createCurvedHeadwearGeometry`, `createCurvedFacialHairGeometry`, `validateCharacterMeshStandards`, and bent-knee `solveKinematicActionPose`)
- [ ] **Active character head/face remains fully inside the frame safe zone throughout close-ups and medium shots** (verify inner-70% `checkHeroSafeFrame`, `256×256` dynamic 2D expression + blink, and clean `checkHeadTangents`)
- [ ] **No bare flagpoles/crossbars missing cloth, no uniform dark peg crowds, and no untextured/washed-out backgrounds** (verify `validateMountedBanners`, HSL-diverse `generateCrowdLayout`, `checkFigureGroundContrast`, and clean multi-stop sky gradient + feathered light shafts)
- [ ] **Visual explainer/cutaway beats & readable lower-safe captions verified** (verify `validateExplainerBeatBudget`, crisp 1–3 word bold white/dark-outlined captions above mobile UI, and deliberate `validateCutContinuity` + per-frame `pinFocusToSubject`)

### Gate C — Voice-First 1.0x Pacing, CFR Consistency & Post-Export Audit
- [ ] **No abrupt mid-sentence audio cuts or sped-up speech artifacts** (verify native 1.0x duration lock via `validateNativeVoicePacing`, zero `atempo`/`rubberband` via `assertNoAudioSpeedRamp`, clean leading/trailing pads, and `AUDIO_EDGES OK` in `short_qa.py`)
- [ ] **Verified CFR FPS parity & zero frame blowouts** (run `python3 templates/scripts/short_qa.py <final.mp4> <qa_out> [shots.json] --expected-fps <fps>` and confirm `CFR OK`, `0` `BLOWN_WASH` frames, zero unplanned black/white/frozen frames, and clean `PAN_JITTER_SHIMMER`)

---

## Operational Gotchas
- **Ink pass order:** NEVER merge `InkPass` into the same `EffectPass` as DOF — it must run as its own pass before `LensBlur` so outlines blur naturally with their objects.
- **Resolution scaling:** R3F clamps `dpr >= 1`; keep pixel-sized parameters scaled by `outputHeight / 1920` so `0.5x` stills, `1080x1920` exports, and `1440x2560` supersampled finals match identically.
- **Temp disk management:** Remotion bundles `public/` into temp directories (`remotion-webpack-bundle-*`). Set `TEMP` / `TMP` / `REMOTION_TMP` to a high-capacity volume and clean stale bundle folders after renders.
- **No scratch `.ts` files in `out/`:** keep scratch notes as `.txt` or `.md` so `tsc --noEmit` stays green.
- **Audio muxing & CFR:** Remotion outputs a silent audio track — always mux explicitly at native 1.0x audio speed with `-map 0:v:0 -map 1:a:0 -r <fps> -fps_mode cfr`.
