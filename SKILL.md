---
name: cartoon-3d-short
description: Build a vertical 9:16 animated story short ("2D expressive characters inside a richly textured, anti-shimmer PBR 3D world" with deterministic Catmull-Rom camera motion, distance-attenuated selective ink separation, high-contrast split-toned lighting moods, soft height/horizon fog, feathered light shafts, thin-lens depth of field, AgX/ACESFilmic tone mapping, vertex-animated cloth, non-clipart procedural FX, grounded contact shadows, continuous character acting, voice narration, synthesized SFX, and original music), rendered offline with Three.js inside Remotion. Applies universally to any topic, era, setting, or time of day.
---

# Universal 2D-in-3D Animated Shorts Skill (Three.js + Remotion — v3)

Build broadcast-grade vertical (`9:16`) animated story shorts completely offline in Three.js + Remotion with zero AI video generators and zero external texture URLs. Every rule, module, and QA gate in this skill applies **universally to every future Short**, regardless of topic, setting, era, genre, or time of day.

## Architecture & Mandatory Shared Imports

Before writing **any** scene, world, camera, lighting, character, or FX code for a new Short, copy the base composer/template wiring from `templates/bridge/` (`Bridge.tsx`, `ink.ts`, `lensblur.ts`, `grade.ts`) and import the universal shared modules from `templates/shared/` (or directly via `templates/shared/index.ts`):

| Module | Path | Mandatory Role |
|---|---|---|
| **Deterministic Camera Rig** | `templates/shared/camera/cameraRig.ts` | Pure frame-addressed `(frame, fps)` evaluation ONLY; separate `CatmullRomCurve3` (`centripetal`/`chordal`) path & look-at splines with cubic/quintic easing, clamped `<= 0.4 Hz` handheld drift attenuated on wide shots, exponentially decaying damped-spring impact shakes, CFR `ffmpeg` export guard |
| **Anti-Shimmer PBR & Terrain** | `templates/shared/materials/proceduralPBR.ts` | Offline deterministic seamless `CanvasTexture` PBR sets (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `alphaMap`) with `LinearMipmapLinearFilter` + max `anisotropy`, softened non-black mortar/seams + macro breakup noise, macro-to-micro slope/elevation `createBlendedTerrainMaterial`, scrolling ripple water, layered foliage, shaded celestial bodies, soft noise clouds |
| **Split-Toned Moods & Atmosphere** | `templates/shared/lighting/moods.ts` | 6 high-contrast warm-vs-cool split-toned moods (`dawn`, `daylight`, `golden_hour`, `sunset`, `overcast`, `night`), multi-stop sky dome with horizon scatter, soft `FogExp2` + `applyHeightFogToMaterial`, Gaussian-feathered `createFeatheredLightShafts`, HDR-safe practical lights |
| **Animated Cloth & Banners** | `templates/shared/fx/cloth.ts` | Pure frame-addressed vertex-animated cloth/flag/banner/cape wind shader with analytical lit normals and waving cast shadows (bans flat rigid rectangles) |
| **Non-Clipart FX & Particles** | `templates/shared/fx/particles.ts` | Ambient-tinted asymmetric noise dust/smoke puffs, HDR-safe additive contact flashes, fine debris/spark streaks, smooth ground shockwaves, un-outlined glowing atmospheric motes |
| **Grounding, Contrast & Crowds** | `templates/shared/staging/grounding.ts` | Single shared `getSurfaceY(x, z)` height contract, slope-aligned feathered AO contact shadow decals, screen-space head silhouette anti-tangent checker, measurable `checkFigureGroundContrast` validator, deterministic jittered `generateCrowdLayout` scatter |
| **Camera Continuity & DOF** | `templates/shared/staging/camera.ts` | Hard-cut editorial continuity validator, per-frame view-axis DOF focus pinning, camera pose/shake application (re-exports `cameraRig.ts`) |
| **Character Rig & Acting** | `templates/shared/rig/characterRig.ts` | Connected 2-bone limb IK, structured hand/grip drawing, rig integrity validator, continuous breathing/wind sway/blinks/head tilts, 4-phase physical impact motion |
| **Locked Post-Processing** | `templates/shared/post/pipeline.ts` | Enforces exact composer pass order: depth-attenuated `InkPass` (rapid interior-crease fade), `LensBlur` DOF, selective HDR `BloomEffect`, `AgX` / `ACESFilmic` tone mapping, split-toned `GradeEffect`, optional `SMAAEffect`, subtle anti-banding `GrainEffect` |

```ts
// Mandatory starter import block for every new Short scene module
import {
  createCameraTrack,
  evaluateCameraTimeline,
  sampleHandheldDrift,
  sampleDampedSpringShake,
  buildCfrFfmpegArgs,
  assertCfrConsistency,
  configureProceduralAnisotropy,
  createPBRMaterial,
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
  createAnimatedClothMesh,
  ImpactBurstFX,
  AtmosphericMotesFX,
  ContinuousPlumeFX,
  createSurfaceSampler,
  groundObject,
  groundMultiPoint,
  checkHeadTangents,
  checkFigureGroundContrast,
  generateCrowdLayout,
  computeSubjectFocusDistance,
  validateCutContinuity,
  applyCameraPose,
  solveTwoBoneIK2D,
  drawConnectedLimb2D,
  drawStructuredHand2D,
  validateRigIntegrity,
  sampleCharacterLife,
  sampleImpactMotion,
  createLockedPostStack,
  markNoInk,
} from "../shared";
```

---

## Core Production Standards (Universal Across All Shorts)

### 1. Deterministic, Silky-Smooth Camera Rig (`cameraRig.ts`, `camera.ts`)
- **Pure frame-addressed evaluation ONLY:** every camera position, look-at target, FOV, roll, cloth wave, particle, and rig animation MUST be a pure mathematical function of `(frame, fps)`.
- **Strictly banned sources of jitter:** NEVER call `clock.getDelta()`, `Date.now()`, `performance.now()`, `Math.random()`, or stateful per-frame `lerp`/damping accumulation inside scene updates — they break Remotion parallel frame rendering and introduce micro-jitter and frame pops.
- **Dual-spline multi-point moves:** construct every multi-point camera move with `createCameraTrack` using a `THREE.CatmullRomCurve3` (`centripetal` default or `chordal`) for camera position AND a **separate** smoothed `CatmullRomCurve3` for the look-at target, evaluated through `easeInOutCubic` or `easeInOutQuint` so velocity and rotation NEVER snap at midpoints or cuts.
- **Clamped low-frequency handheld drift:** when adding organic handheld motion, use `sampleHandheldDrift(frame, fps, opts)` — frequencies are strictly capped at `<= 0.4 Hz` (`MAX_HANDHELD_FREQ_HZ`) with tiny amplitude and automatic smooth attenuation on wide establishing shots.
- **Damped-spring impact shakes:** drive physical jolts exclusively with `sampleDampedSpringShake` / `sumDampedSpringShakes` (closed-form exponentially decaying underdamped spring response) — NEVER high-frequency random jitter spikes.
- **Editorial cut continuity & dynamic DOF:** every hard cut must introduce a deliberate angular shift (`>= 22°` sight-line delta) and/or focal-length shift (`validateCutContinuity`). Every frame, pin thin-lens focus dynamically along the view axis via `fx.pinFocusToSubject(camera, activeSubjectPos, cInf)`.
- **Exact Constant-Frame-Rate (CFR) parity:** lock identical FPS across Remotion composition config, scene animation math, and final `ffmpeg` export (`-r <fps> -fps_mode cfr`, generated via `buildCfrFfmpegArgs` and verified via `assertCfrConsistency` + `short_qa.py`).

### 2. Anti-Shimmer Procedural PBR Surfaces & Terrain (`proceduralPBR.ts`)
- **Zero external URLs or downloaded assets:** every texture generates deterministically offline via seeded fBM/value/Worley noise on HTML Canvas (`CanvasTexture`).
- **Strictly ban flat untextured fills:** NEVER use unlit `MeshBasicMaterial` or flat solid `color: 0x...` fills on any visible foreground, midground, or background architecture, prop, or terrain mesh.
- **Mandatory anti-shimmer & Three.js PBR invariants** (enforced automatically by `createPBRMaterial`, `createPBRTextureSet`, and `cloneForWorldSize`):
  - Call `configureProceduralAnisotropy(gl)` on renderer init and keep `generateMipmaps = true`, `THREE.LinearMipmapLinearFilter`, `THREE.LinearFilter`, and max `anisotropy` on EVERY `map`, `normalMap`, `roughnessMap`, `metalnessMap`, and `alphaMap` (including world-scaled clones).
  - Set `THREE.SRGBColorSpace` **ONLY** on albedo `map`; keep `normalMap`, `roughnessMap`, `metalnessMap`, and `alphaMap` strictly in linear `THREE.NoColorSpace`.
  - **Ban razor-thin `#000` grid lines/mortar:** soften mortar width/contrast floors and layer low-frequency macro breakup noise across large masonry walls, tiled roofs, planks, plaster, and lattices so moving camera pans never strobe or moiré.
  - Calibrate UV repeats to world dimensions via `worldSize` / `cloneForWorldSize` / `applyWorldScaleUVs` (zero stretched smears; use `size: 1024` for hero foreground surfaces).
- **Macro-to-micro blended landscapes:** use `createBlendedTerrainMaterial` for wide landscapes and hills so world-space macro/mid fBM breakup, slope-driven cliff rock exposure, elevation-driven ridge/valley tones, and micro `rockStrata` normal/roughness relief blend organically — NEVER smooth plastic dunes or visibly tiled cobble grids.
- **Universal surface presets:** `timberDeck`, `paintedWood`, `masonryStone`, `agedPlaster`, `roofTiles`, `rockStrata`, `treeBark` + `dappledFoliage` (`buildLayeredTree` — ban bare smooth cones/spheres), `tarnishedMetal`, `translucentPaper`, `createWaterMaterial` (dual-frequency scrolling ripple normals — ban flat drawn squiggles), `createCelestialBody`, and `createSoftCloudTexture` (zero thick black outlines, mounted on `NOINK_LAYER`).

### 3. High-Contrast Split-Toned Lighting, Soft Atmosphere & Feathered Shafts (`moods.ts`, `grade.ts`)
- **Ban monochromatic muddy/sepia washes:** NEVER wash sky, fog, key light, shadows, and ground into one flat desaturated brown or grey hue.
- **6 universal split-toned moods** (`createMoodLightRig(scene, mood)`): every preset enforces warm-vs-cool complementary separation (warm directional key/highlights vs cool slate/cobalt hemisphere fill & grounded shadow pockets, plus a crisp visible multi-stop zenith-to-horizon sky gradient above midground silhouettes):
  - `dawn` — rose-gold low sun key vs steel-blue shadow fill, twilight-indigo zenith to peach-gold horizon
  - `daylight` (`day`) — warm crisp sun key vs cool cerulean fill & slate shadows, deep cobalt zenith to clean pale horizon
  - `golden_hour` (`golden`) — rich amber key vs cool slate-indigo fill & deep shadows, apricot horizon rising cleanly into cobalt-violet sky
  - `sunset` — fiery vermilion-amber key vs cool twilight-cobalt fill, crimson-amber horizon to midnight-blue zenith
  - `overcast` (`overcast_coastal`) — cool directional sky-break key vs slate-blue zenith and subtle warm bounce (warm practical lamps pop cleanly; never a dull flat grey curtain)
  - `night` — crisp silver-blue moonlight key & strong rim vs ultra-low deep indigo ambient (`~0.24`), paired with warm amber-orange practical light pools
- **Soft height & distance atmospheric perspective:** keep `FogExp2` densities restrained so far ridges dissolve smoothly into the horizon color without creating an opaque brown/grey fog curtain over the upper frame edge or hard diagonal cutoff bands. Patch expansive terrain/midground materials with `applyHeightFogToMaterial` so valley mist clears naturally over upper ridges.
- **Feathered volumetric light shafts ONLY:** strictly ban sharp hard-edged cone or flat-plane god-rays. Build light shafts exclusively via `createFeatheredLightShafts` (smooth Gaussian radial/longitudinal falloff + view-angle grazing fade, additive low opacity `0.05–0.14`, mounted on `NOINK_LAYER`).
- **HDR-safe emissive highlights:** clamp emissive surfaces via `applySafeEmissive` (`<= MAX_EMISSIVE_INTENSITY = 1.85`) and pair with `createPracticalLight` so lamps, embers, and rim highlights glow rich and colored instead of clipping flat white.

### 4. Locked Post-Processing, Distance-Attenuated Outlines & Anti-Aliasing (`pipeline.ts`, `ink.ts`, `Bridge.tsx`)
- **Locked composer pass order** (enforced by `createLockedPostStack` inside `<EffectComposer multisampling={4}>`):
  1. `3D Scene`
  2. `Selective Ink Outlines` (`InkPass` — own pass BEFORE DOF so outlines blur naturally with their surfaces)
  3. `Thin-Lens Depth of Field` (`LensBlur.pre` -> `LensBlur.main`)
  4. `Selective HDR Bloom` (`BloomEffect`, threshold `>= 1.12–1.20`, `BlendFunction.ADD`, resolution-independent MIP chain)
  5. `Cinematic Tone Mapping` (`ToneMappingEffect`, `ToneMappingMode.AGX` default or `ACES_FILMIC`)
  6. `Split-Toned Color Grade / Contrast / Vignette` (`GradeEffect` synced to active mood: S-curve contrast, grounded shadow pockets, subtle vibrance lift)
  7. `Optional Morphological Anti-Aliasing` (`SMAAEffect` via `enableSMAA: true` for scenes with fine architectural grids/railings)
  8. `Subtle Anti-Banding Film Grain` (`GrainEffect`, `~0.006–0.0085` amplitude)
- **Distance-attenuated ink separation (anti-crawl):**
  - Keep crisp black outlines strictly on hero foreground characters and interactive foreground props.
  - `InkPass` smoothly tapers outline thickness (`widthNear -> widthFar`), relaxes depth/normal thresholds (`depthLo -> depthLoFar`, `angleLo -> angleLoFar`), and fades fine interior architectural creases rapidly (`creaseFadeNear` ~10m -> `creaseFadeFar` ~38m) while suppressing distant backgrounds via `markNoInk` + `FogExp2` attenuation — eliminating crawling or flickering edges during camera pans.
- **Supersampled capture option:** for dense architectural grids or fine rigging, enable `enableSMAA: true` and/or capture at supersampled scale (`--scale 1.3333` or `1.5`) and downscale via Lanczos (`buildCfrFfmpegArgs({ ..., scaleTo: [1080, 1920] })`).

### 5. Universal Figure-Ground Separation, Animated Cloth & Crowd Diversity (`grounding.ts`, `cloth.ts`)
- **Measurable figure-ground separation:** run `checkFigureGroundContrast(subjectColor, backdropColor, { rimLightStrength })` on hero and focal setups to guarantee clear value and/or hue contrast between characters and the wall/terrain directly behind them — NEVER tan-on-tan, olive-on-olive, or dark-on-dark camouflage. Resolve low contrast via rim lighting, wardrobe contrast, or decisive outline weight.
- **Vertex-animated cloth & banners:** build ALL flags, banners, pennants, drapes, and capes with `createAnimatedClothMesh` (`cloth.ts`) and drive them deterministically with `cloth.update(frame, fps)`. Multi-harmonic travelling wind waves, analytical lit normals, and synchronized waving shadows replace stiff rigid rectangles.
- **Organic non-peg crowds & background extras:** NEVER place crowds on uniform grids with identical scale, pose, or timing. Generate every crowd or background group via `generateCrowdLayout(surface, opts)` for deterministic jittered `(x, z)` placement grounded on `getSurfaceY`, varied `heightScale`/`widthScale`, yaw jitter, subtle lean, subtle `colorTint` variation, and individual `animPhase`/`animSpeedMul` offsets.
- **Single shared `getSurfaceY(x, z)` grounding & anti-tangent framing:** wrap every scene's single authoritative terrain/floor height function with `createSurfaceSampler`, attach feathered slope-aligned AO contact shadows via `groundObject` / `groundMultiPoint`, and run `checkHeadTangents` so no bright fixture or vertical pole intersects behind a character's head silhouette.

### 6. Character Rig Integrity, Continuous Acting & Non-Clipart FX (`characterRig.ts`, `particles.ts`)
- **Cohesive stylized rigs — ban primitive placeholders:** strictly ban bare ovals, floating circles, or unstyled primitive blobs substituting for anatomy, facial features, facial hair, hands, or held props.
- **Unbroken limb connectivity:** drive arms and legs via `solveTwoBoneIK2D` + `drawConnectedLimb2D` (or continuous 3D/2.5D joint hierarchies) ending in structured hands (`drawStructuredHand2D`) or grounded footwear soles, verified by `validateRigIntegrity`.
- **Reusable life & weightful impacts:** layer `sampleCharacterLife(frame, fps)` (breathing, wind-driven cloth/hair sway, natural blinks, attentive head tilts) on every visible character, and drive heavy strikes/landings through `sampleImpactMotion` (anticipation crouch -> contact -> recoil -> decaying spring shake).
- **Non-clipart procedural FX:** strictly ban emoji-like sprites, thick-outlined stickers, symmetrical cartoon bean-puffs, or flat geometric diamond shards. Use `ImpactBurstFX`, `AtmosphericMotesFX`, and `ContinuousPlumeFX` (`particles.ts`) on `NOINK_LAYER`.

---

## Standard Production Pipeline

1. **Topic, Verified Facts & Script:** research verifiable facts, write a tight visual script (~3.5–3.8 words/s) showing action rather than redundantly narrating what is already visible.
2. **Voice & Word Timings:** generate narration (`voice.wav`) and exact word timestamps (`words.json`), anchoring cuts and action beats `0–3` frames ahead of spoken words.
3. **Universal Module Wiring:** initialize `cameraRig`, `proceduralPBR` (+ `createBlendedTerrainMaterial`), `moods` (+ `applyHeightFogToMaterial` / `createFeatheredLightShafts`), `cloth`, `particles`, `grounding` (`getSurfaceY`, `checkHeadTangents`, `checkFigureGroundContrast`, `generateCrowdLayout`), `characterRig`, and `createLockedPostStack`.
4. **Shot Plan & Continuity Validation:** author smooth dual-spline `createCameraTrack` moves with deliberate angular/focal progression (`validateCutContinuity`) and clean figure-ground & anti-tangent staging.
5. **Audio & Broadcast Mix:** lock picture timing before synthesizing SFX and music. Mux final audio explicitly with `-map 0:v:0 -map 1:a:0` and CFR flags (`buildCfrFfmpegArgs`).
6. **Mandatory Pre-Render Motion & Look QA Gate (DO NOT SKIP):** inspect BOTH a **5–6 consecutive-frame pan strip** AND **key-beat stills** before full export (details below).
7. **Final CFR Render & Automated Audit:** export with exact CFR FPS parity (`-r <fps> -fps_mode cfr`), run `python3 templates/scripts/short_qa.py <video.mp4> <qa_dir> [shots.json] --expected-fps <fps>`, confirm `CFR OK`, zero unplanned black/white/frozen/pop/jitter spikes, and deliver.

---

## Mandatory Motion & Look QA Gates (Hard Reject Before Final MP4 Export)

Before exporting any full video MP4, complete **all three** mandatory gates and fix any defect before re-verifying:

### Gate A — Consecutive-Frame Pan Strip (Anti-Jitter / Anti-Shimmer)
Render **5–6 back-to-back consecutive frames** during the fastest camera pan/dolly move using:
```bash
node templates/scripts/bridge-stills.mjs out/qa_ --pan-strip <fastestPanStartFrame> 6 0.5
```
Inspect the assembled consecutive strip at full size and **reject & fix** if ANY of these appear:
- [ ] **Micro-jitter, velocity snaps, or erratic camera wobble** between adjacent frames (verify pure `(frame, fps)` dual `CatmullRomCurve3` evaluation, `<= 0.4 Hz` handheld clamp, zero stateful `lerp` / `Math.random()`)
- [ ] **Ink crawl or flickering interior architectural edges** moving across consecutive frames (tighten `creaseFadeNear`/`creaseFadeFar`, relax `depthLoFar`/`angleLoFar`, or tag distant geometry `markNoInk`)
- [ ] **Texture moiré or mortar/roof-tile strobing** across walls, roofs, stonework, or lattices (verify mipmaps + `LinearMipmapLinearFilter` + max `anisotropy`, softened non-black crevices, macro breakup noise, and enable `SMAAEffect` or supersampled capture if dense grids remain)

### Gate B — Key-Beat Full-Resolution Visual Inspection
Render key-beat stills covering establishing vistas, close-up DOF beats, peak action/impact frames, crowd/secondary-motion beats, and final reveal (`node templates/scripts/bridge-stills.mjs out/beat_ <f1,f2,...> 0.5`), inspect at full size, and **reject & fix** if ANY defect below is present:
- [ ] **Monochromatic muddy/sepia wash or murky fog lid** — verify clear warm-vs-cool complementary color separation, darker grounded shadow pockets, vibrant S-curve contrast (`AgX`/`ACESFilmic`), and a clean multi-stop sky gradient clearly visible above midground silhouettes (no flat brown/grey fog curtain or hard diagonal bands)
- [ ] **Hard-edged cone/plane god-rays** — verify any light shafts use soft Gaussian-feathered radial/grazing shaders (`createFeatheredLightShafts`) at low additive opacity
- [ ] **Flat untextured solid-color surfaces, smooth plastic dunes, or stretched/blurry UVs** — verify layered procedural PBR albedo/normal/roughness detail on all architecture/props and macro-to-micro blended slope/elevation terrain (`createBlendedTerrainMaterial`)
- [ ] **Weak figure-ground separation at phone scale** — verify instant character readability against the wall/terrain directly behind them via rim light, wardrobe contrast, or crisp outline weight (`checkFigureGroundContrast`; zero tan-on-tan or dark-on-dark camouflage)
- [ ] **Rigid flat rectangles for flags/banners/capes or uniform peg crowds** — verify waving vertex-animated cloth (`createAnimatedClothMesh`) and organically jittered, phase-offset grounded crowds (`generateCrowdLayout`)
- [ ] **Clipped pure-white lights or heavy black ink cluttering distant scenery/water/clouds/sky** — verify HDR-safe emissives (`<= 1.85`), glowing rim/lamp bloom pops, and clean background separation via `markNoInk` + `FogExp2`
- [ ] **Floating/sinking feet/props, missing/hard contact shadows, or background tangents behind a character's head** — verify shared `getSurfaceY(x, z)`, soft slope-aligned AO contact shadows, and clean `checkHeadTangents`
- [ ] **Detached limbs, primitive/oval placeholder anatomy, or clipart/emoji/outlined FX** — verify connected IK rigs (`validateRigIntegrity`) and soft ambient-tinted procedural FX (`particles.ts`)
- [ ] **Abrupt same-axis camera cuts dropping anchor landmarks or misfocused DOF** — verify `validateCutContinuity` and per-frame `pinFocusToSubject`

### Gate C — Verified CFR FPS Consistency & Post-Export Audit
- [ ] Verify exact constant FPS parity across Remotion composition settings, animation `(frame, fps)` timing, and `ffmpeg` export flags (`-r <fps> -fps_mode cfr`) via `assertCfrConsistency` / `buildCfrFfmpegArgs`.
- [ ] Run `templates/scripts/short_qa.py <final.mp4> <qa_out> [shots.json] --expected-fps <fps>` and confirm `CFR OK` (`r_fps == avg_fps == expected_fps`), zero unplanned black/white/frozen frames, and clean `PAN_JITTER_SHIMMER` report.

---

## Operational Gotchas
- **Ink pass order:** NEVER merge `InkPass` into the same `EffectPass` as DOF — it must run as its own pass before `LensBlur` so outlines blur naturally with their objects.
- **Resolution scaling:** R3F clamps `dpr >= 1`; keep pixel-sized parameters scaled by `outputHeight / 1920` so `0.5x` stills, `1080x1920` exports, and `1440x2560` (`--scale 1.3333`) supersampled finals match identically.
- **Temp disk management:** Remotion bundles `public/` into temp directories (`remotion-webpack-bundle-*`). Set `TEMP` / `TMP` / `REMOTION_TMP` to a high-capacity volume and clean stale bundle folders after finishing renders.
- **No scratch `.ts` files in `out/`:** keep scratch notes as `.txt` or `.md` so `tsc --noEmit` stays green.
- **Audio muxing & CFR:** Remotion outputs a silent audio track — always mux explicitly with `-map 0:v:0 -map 1:a:0 -r <fps> -fps_mode cfr`.
