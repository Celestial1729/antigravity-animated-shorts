---
name: cartoon-3d-short
description: Build a vertical 9:16 animated story short ("2D expressive characters inside a richly textured PBR 3D world" with selective ink separation, calibrated lighting moods, exponential atmospheric fog, thin-lens depth of field, non-clipart procedural FX, grounded contact shadows, continuous character acting, gliding cameras, voice narration, synthesized SFX, and original music), rendered offline with Three.js inside Remotion. Applies universally to any topic, era, setting, or time of day.
---

# Universal 2D-in-3D Animated Shorts Skill (Three.js + Remotion)

Build broadcast-grade vertical (`9:16`) animated story shorts completely offline in Three.js + Remotion with zero AI video generators and zero external texture URLs. Every rule and shared module in this skill applies **universally to every future Short**, regardless of topic, setting, era, genre, or time of day.

## Architecture & Mandatory Shared Imports

Before writing **any** scene, world, lighting, character, or FX code for a new Short, copy the base composer/template wiring from `templates/bridge/` (`Bridge.tsx`, `ink.ts`, `lensblur.ts`, `grade.ts`) and import the universal shared modules from `templates/shared/` (or directly via `templates/shared/index.ts`):

| Module | Path | Mandatory Role |
|---|---|---|
| **Procedural PBR Surfaces** | `templates/shared/materials/proceduralPBR.ts` | Offline deterministic seamless `CanvasTexture` PBR sets (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `alphaMap`), world-scale UV helpers, scrolling ripple water, layered foliage, shaded celestial bodies, soft noise clouds |
| **Lighting Moods & Fog** | `templates/shared/lighting/moods.ts` | 5 calibrated universal moods (`daylight`, `overcast_coastal`, `golden_hour`, `sunset`, `night`), directional key + soft shadows, low ambient fill, opposing rim light, `THREE.FogExp2`, sky dome, HDR-safe practical lights |
| **Non-Clipart FX & Particles** | `templates/shared/fx/particles.ts` | Ambient-tinted asymmetric noise dust/smoke puffs, HDR-safe additive contact flashes, fine debris/spark streaks, smooth ground shockwaves, un-outlined glowing atmospheric motes |
| **Grounding & Anti-Tangent** | `templates/shared/staging/grounding.ts` | Single shared `getSurfaceY(x, z)` height contract, slope-aligned feathered AO contact shadow decals, screen-space head silhouette anti-tangent checker |
| **Camera Continuity & DOF** | `templates/shared/staging/camera.ts` | Hard-cut editorial continuity validator, per-frame view-axis DOF focus pinning, decaying camera recoil shake |
| **Character Rig & Acting** | `templates/shared/rig/characterRig.ts` | Connected 2-bone limb IK, structured hand/grip drawing, rig integrity validator, continuous breathing/wind sway/blinks/head tilts, 4-phase physical impact motion |
| **Locked Post-Processing** | `templates/shared/post/pipeline.ts` | Enforces exact composer pass order, selective ink separation with `FogExp2` attenuation, resolution-independent selective bloom, neutral tone mapping, mood grade, subtle anti-banding grain |

```ts
// Mandatory starter import block for every new Short scene module
import {
  configureProceduralAnisotropy,
  createPBRMaterial,
  cloneForWorldSize,
  applyWorldScaleUVs,
  createWaterMaterial,
  buildLayeredTree,
  createCelestialBody,
  createSoftCloudTexture,
  createMoodLightRig,
  applySafeEmissive,
  createPracticalLight,
  ImpactBurstFX,
  AtmosphericMotesFX,
  ContinuousPlumeFX,
  createSurfaceSampler,
  groundObject,
  groundMultiPoint,
  checkHeadTangents,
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

### 1. Offline Procedural PBR Surfaces (`proceduralPBR.ts`)
- **Zero external URLs or downloaded image packs:** every surface texture must generate deterministically offline via seeded fBM/value/Worley noise on HTML Canvas (`CanvasTexture`).
- **Strictly ban flat untextured fills:** NEVER use unlit `MeshBasicMaterial` or flat untextured `color: 0x...` fills on any visible foreground, midground, or background architectural, prop, or terrain mesh. Every surface must use a lit `MeshStandardMaterial` (or custom lit shader preserving normal + roughness response).
- **Mandatory Three.js PBR invariants** (enforced automatically by `createPBRMaterial` / `createPBRTextureSet`):
  - Call `configureProceduralAnisotropy(gl)` on renderer initialization so grazing floors, paths, and walls stay crisp at oblique angles.
  - Set `wrapS = wrapT = THREE.RepeatWrapping` and calibrate UV repeats to real-world dimensions using `worldSize` / `cloneForWorldSize` / `applyWorldScaleUVs` (zero giant stretched or blurry texture smears).
  - Set `THREE.SRGBColorSpace` **ONLY** on albedo `map`; keep `normalMap`, `roughnessMap`, `metalnessMap`, and `alphaMap` strictly in linear `THREE.NoColorSpace`.
  - Default resolution `512x512` seamless tiles; use `1024x1024` (`size: 1024`) for hero foreground flooring, paths, walls, and close-up props.
- **Universal surface preset coverage:**
  - `timberDeck` — raw/weathered plank decking with wood fibers, knots, joints, and damp roughness sheen variation
  - `paintedWood` — worn painted or lacquered timber with edge wear, grain relief, and under-joint grime
  - `masonryStone` — speckled stone blocks, brickwork, or cobblestones with recessed mortar normal depth and weathering
  - `agedPlaster` — stucco/plaster walls with subtle trowel relief, vertical rain streaking, and base/eave grime gradients
  - `roofTiles` — overlapping roof tile/shingle courses with ridge/groove normal depth and moss/weathering variation
  - `rockStrata` — layered cliff/terrain strata and natural ridge shading (never flat solid-color triangles)
  - `treeBark` + `dappledFoliage` (via `buildLayeredTree`) — fissured bark and layered alpha-tested foliage clusters (strictly ban bare smooth cones or spheres for trees/bushes)
  - `tarnishedMetal` — brushed weathered metal with patina and linear `metalnessMap`
  - `translucentPaper` — textured translucent screen/cloth/window glazing with optional structural lattice bars (never blank flat yellow squares)
  - `createWaterMaterial` — dual-frequency scrolling ripple-normal lit water with absorption tint, roughness variation, and real specular reflections (ban drawn flat squiggle lines)
  - `createCelestialBody` & `createSoftCloudTexture` — subtly shaded/cratered celestial discs with soft halos and wispy multi-octave noise clouds with **zero** black outlines (always mounted on `NOINK_LAYER`).

### 2. Lighting Moods, Contrast & Exponential Atmosphere (`moods.ts`)
- Always initialize scene lighting through `createMoodLightRig(scene, mood)` using one of the five universal presets:
  - `daylight` — crisp directional sun with grounded shadows and restrained sky fill
  - `overcast_coastal` — diffused cool key, denser atmospheric coastal mist, muted palette
  - `golden_hour` — warm low-angle key, cool violet-tinted shadows, glowing horizon haze
  - `sunset` — dramatic low amber-rose key, deep twilight shadows, strong rim separation
  - `night` — deep moody indigo/navy palette, sharply lowered ambient fill (`intensity ~0.28`), crisp cool moonlight key + opposing rim light, and warm localized practical point light pools
- **Key-to-fill contrast:** keep hemisphere/ambient fill intentionally restrained so raking directional light and PBR `normalMap`/`roughnessMap` carve visible 3D relief and crisp cast shadows.
- **Exponential distance fog:** use `THREE.FogExp2` matched to the lower sky horizon stop so distant terrain, structures, and foliage fade organically into atmospheric depth.
- **HDR-safe emissive ceilings:** clamp all emissive surfaces via `applySafeEmissive` (`<= MAX_EMISSIVE_INTENSITY = 1.65`) and use `createPracticalLight` for local light pools so glowing windows, lamps, and fixtures stay rich and colored instead of clipping to flat pure white.

### 3. Locked Ink Separation & Post-Processing Order (`pipeline.ts`, `ink.ts`, `Bridge.tsx`)
- **Locked composer pass order** (enforced by `createLockedPostStack` inside `<EffectComposer multisampling={4}>`):
  1. `3D Scene`
  2. `Selective Ink Outlines` (`InkPass` — MUST be its own pass before DOF so lines blur naturally with their surfaces)
  3. `Thin-Lens Depth of Field` (`LensBlur.pre` -> `LensBlur.main`)
  4. `Selective HDR Bloom` (`BloomEffect`, emissive threshold `~1.0`, `BlendFunction.ADD`, resolution-independent MIP chain)
  5. `Neutral Tone Mapping` (`ToneMappingEffect`, `ToneMappingMode.NEUTRAL`)
  6. `Color Grade / Contrast / Vignette` (`GradeEffect` synced to active mood)
  7. `Subtle Anti-Banding Film Grain` (`GrainEffect`, low ~`0.006–0.0085` amplitude to prevent 8-bit sky/fog gradient banding without bloating file size)
- **Ink separation rule:**
  - Keep crisp, expressive black/near-black outlines strictly on 2D hero characters (drawn in their own character canvas pass on `NOINK_LAYER`) and interactive/hero foreground 3D props.
  - Suppress or heavily attenuate outlines on distant terrain, mountains, distant architecture, foliage canopies, water surfaces, sky domes, celestial bodies, clouds, contact shadows, and particle FX by combining `markNoInk(obj)` (sets `NOINK_LAYER` + `userData.noInk = true`) with `InkPass`'s `FogExp2` distance-fog opacity suppression (`fogSuppress` + `fadeNear`/`fadeFar`).
  - Call `fx.prepareFrame(frame, root)` every frame so `noInkFallback` guarantees no sprite, sky dome, cloud, contact shadow, or `userData.noInk` mesh ever receives rectangular border outlines.
- **Resolution invariance:** every pixel-sized post parameter scales by `outputHeight / 1920`, ensuring `0.5x` QA stills, `1080x1920` previews, and `1440x2560` (`--scale 1.3333`) 2K exports match identically.

### 4. Grounding Contract & Anti-Tangent Staging (`grounding.ts`)
- **Single shared `getSurfaceY(x, z)` contract:** every scene MUST define exactly one authoritative surface-height function and wrap it with `createSurfaceSampler(getSurfaceY)`. Every character foot pivot, grounded prop base, impact FX origin, and ground decal MUST derive its Y coordinate from `surface.getY(x, z)` — NEVER hardcode independent magic Y constants across characters, props, and floor geometry.
- **Automatic feathered AO contact shadows:** ground every character and heavy prop via `groundObject(...)` or `groundMultiPoint(...)` (e.g., separate decals beneath left foot, right foot, and any planted prop/tool base). Contact shadows automatically align to the local surface slope normal (`surface.getNormal(x, z)`) with a soft feathered radial penumbra (never missing, never hard black stickers, never z-fighting).
- **Anti-tangent framing rule:** run `checkHeadTangents(camera, subjects, backgroundFixtures)` on every hero shot keyframe. Bright lights, illuminated fixtures, or vertical background poles/columns/masts MUST NEVER intersect directly behind a character's head silhouette. If a violation is reported, shift the fixture or nudge the camera laterally until `checkHeadTangents` returns an empty list.

### 5. Character Rig Integrity & Continuous Acting (`characterRig.ts`)
- **Cohesive stylized rigs — ban primitive placeholders:** design modular, reusable character rigs whose visual craft matches the narration's tone. Strictly ban crude placeholder geometry — bare ovals, floating circles, or unstyled primitives substituting for anatomy, facial features, facial hair, hands, or held props.
- **Unbroken limb connectivity:** drive every arm and leg through `solveTwoBoneIK2D` and `drawConnectedLimb2D` (or equivalent continuous 3D/2.5D joint hierarchy) so every limb connects cleanly from its shoulder/hip socket through elbow/knee to wrist/ankle, ending in a structured hand/grip (`drawStructuredHand2D`) or grounded footwear sole. Verify rigs with `validateRigIntegrity` — zero detached stubs, noodle gaps, or floating hand/foot dots.
- **Reusable continuous life layers:** feed `sampleCharacterLife(frame, fps, opts)` into every visible character so holds and close-ups stay alive:
  - Continuous subtle chest breathing & micro shoulder rise
  - Wind-driven cloth, garment, ribbon, or hair sway with root-to-tip phase lag
  - Natural non-robotic periodic eye blinks
  - Subtle attentive head tilts / micro-nods during close-ups and dramatic holds
- **Weightful physical impacts:** drive every strike, foot stomp, landing, or heavy prop contact through `sampleImpactMotion(frame, impactFrame, fps, opts)` so physical beats carry real mass:
  - Anticipation knee crouch & shoulder wind-up before contact
  - Sharp contact compression & strike impulse
  - Damped torso bounce & recoil settle
  - Subtle decaying camera shake (`~0.35s`) passed cleanly to `applyCameraPose`

### 6. Non-Clipart FX & Procedural Particles (`particles.ts`)
- **Strict ban on clipart FX:** NEVER use emoji-like sprites, thick black-outlined cartoon stickers, symmetrical gray bean-clouds, or flat geometric diamond/polygon shards for fire, smoke, dust, explosions, water splashes, or sparks.
- **Use soft, ambient-integrated procedural FX:**
  - `ImpactBurstFX`: asymmetric fBM noise-driven translucent dust puffs tinted by `mood.fxAmbientTint`, brief HDR-safe additive contact glow flash, fine ballistic debris/spark streaks, and a single smooth fading surface-aligned shockwave ring grounded on `getSurfaceY`.
  - `AtmosphericMotesFX`: un-outlined softly glowing drifting motes (`motes`, `embers`, `pollen`, `petals`, `mist_flecks`) with smooth volume boundary fades.
  - `ContinuousPlumeFX`: rising asymmetric ambient-tinted soft smoke, steam, or mist plumes driven deterministically by `(frame, fps)`.

### 7. Camera Continuity & Dynamic Per-Frame DOF (`camera.ts`)
- **Editorial cut continuity:** every hard cut must introduce a deliberate angular change (`>= 22°` sight-line delta) and/or distinct focal shift (e.g., wide establishing -> tight close-up -> lower 3/4 heroic angle). Validate every cut with `validateCutContinuity(prevPose, nextPose, { anchorLandmark })` to prevent abrupt same-axis teleport jumps where anchor structures suddenly vanish.
- **Dynamic per-frame DOF focus pinning:** never freeze a stale guess for `lens.focus`. Every frame, call `fx.pinFocusToSubject(camera, activeSubjectPos, cInf)` (backed by `computeSubjectFocusDistance`) so the active character stays razor-sharp while foreground/background planes fall off organically.
- **Living holds:** never leave a completely static camera hold (`>= 12` frozen frames triggers QA freeze warnings); apply a gentle creeping push-in or subtle parallax drift on every hold.

---

## Standard Production Pipeline

1. **Topic, Verified Facts & Script:** research verifiable facts, write a tight visual script (~3.5–3.8 words/s) where visuals show action instead of redundantly narrating what is already visible. No on-screen captions/labels unless explicitly requested.
2. **Voice & Word Timings:** generate narration (`voice.wav`) and extract exact word timestamps (`words.json`). Time every visual beat, cut, and reaction `0–3` frames ahead of its spoken anchor word.
3. **Scene & Module Setup:** initialize `proceduralPBR`, `moods`, `particles`, `grounding` (`getSurfaceY`), `camera`, `characterRig`, and `createLockedPostStack`.
4. **Shot Plan & Continuity Check:** lay out shots with deliberate angular/focal progression, validate every cut with `validateCutContinuity`, and verify framing with `checkHeadTangents`.
5. **Audio & Mix:** lock picture timing constants before synthesizing SFX and original score. Standard broadcast balance: clear voice lead, ducked score, punchy SFX. Mux final audio explicitly with `-map 0:v:0 -map 1:a:0` (Remotion outputs a silent video track).
6. **Mandatory Pre-Render Key-Beat Visual QA (DO NOT SKIP):** render key-beat stills (establishing shot, close-up DOF beat, peak action/impact frame, and final hold/reveal) BEFORE exporting the full video. Inspect every still at full resolution against the mandatory gate below.
7. **Final Render & Frame Audit:** export at target resolution (e.g., `1080x1920` or 2K `1440x2560` via `--scale 1.3333`, `--codec h264 --crf 16`), run automated frame/loudness QA (`templates/scripts/short_qa.py`) to confirm zero black/white/frozen/pop frames, and deliver.

---

## Mandatory Pre-Render Visual QA Checklist (Hard Reject Gate)

Before exporting any full video MP4, render key-beat stills and visually inspect every frame at full size. **Reject, fix, and re-verify the stills** if ANY item below is present:

- [ ] **Flat untextured solid-color background, architecture, or terrain surfaces** — every visible surface must show layered procedural PBR albedo, normal, and roughness texture detail (`proceduralPBR.ts`)
- [ ] **UV stretching, low-res smears, or missing normal/roughness relief** — check ground planes, paths, walls, and roofs for crisp world-scaled repeats (`applyWorldScaleUVs` / `cloneForWorldSize`), max `anisotropy`, linear `NoColorSpace` data maps, and raking directional light highlights
- [ ] **Clipped pure-white lights or washed-out flat ambient lighting** — verify distinct key-to-fill contrast, mood-accurate sky/fog/shadows (`moods.ts`), and HDR-safe colored emissives (`<= 1.65`)
- [ ] **Heavy black ink cluttering distant scenery, water, clouds, or sky** — verify crisp outlines sit strictly on hero characters and interactive foreground props while distant terrain, architecture, foliage, water, clouds, and sky stay clean via `markNoInk` + `FogExp2` ink suppression
- [ ] **Floating or sinking feet/props, or missing/hard-edged contact shadows** — verify every foot and prop base lands cleanly on shared `getSurfaceY(x, z)` with clearly visible, soft feathered slope-aligned AO contact shadows
- [ ] **Background fixtures creating tangents behind a character's head** — verify zero bright lamps, light orbs, or vertical poles intersect directly behind any character's head silhouette (`checkHeadTangents`)
- [ ] **Detached limbs, floating dots, or primitive/oval placeholder anatomy** — verify unbroken socket-to-anchor limb joints (`solveTwoBoneIK2D` / `drawConnectedLimb2D`), structured hands/grips, and cohesive character craftsmanship
- [ ] **Symmetrical, emoji-like, or thick-outlined clipart FX for fire, smoke, dust, or impacts** — verify all bursts, smoke, shockwaves, sparks, and motes use soft ambient-tinted procedural FX (`particles.ts`) on `NOINK_LAYER`
- [ ] **Abrupt same-axis camera cuts dropping anchor landmarks** — verify deliberate angular/focal shifts across every cut (`validateCutContinuity`), stable spatial anchor landmarks, and accurate per-frame DOF focus pinning on the active subject

---

## Operational Gotchas
- **Ink pass order:** NEVER merge `InkPass` into the same `EffectPass` as DOF — it must run as its own pass before `LensBlur` so outlines blur naturally with their objects.
- **Resolution scaling:** R3F clamps `dpr >= 1`; keep pixel-sized parameters scaled by `outputHeight / 1920` so `0.5x` stills and `1440x2560` finals match.
- **Temp disk management:** Remotion bundles `public/` into temp directories (`remotion-webpack-bundle-*`). Set `TEMP` / `TMP` / `REMOTION_TMP` to a high-capacity volume and clean stale bundle folders after finishing renders.
- **No scratch `.ts` files in `out/`:** keep scratch notes as `.txt` or `.md` so `tsc --noEmit` stays green.
- **Audio muxing:** Remotion writes a silent audio track — always mux with `-map 0:v:0 -map 1:a:0`.
