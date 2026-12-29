# 2D-in-3D Animated Shorts — Antigravity Free Skill

The free Antigravity skill from the video **"How to Make Viral Animated Shorts Using Antigravity (Full Workflow)"**.

It makes 55-70 s vertical animated story shorts: 2D characters in a colourful 3D world, with ink outlines, a painted town, lens blur, gliding cameras, a march score and sound effects. Everything is rendered with three.js inside Remotion on your own PC, with no AI video generator.

Proven on **The Bridge That Fell for a Song**, a 60 s vertical short about the 1831 Broughton bridge.

## 🎬 60-Second Demo Short ("The Bridge That Fell for a Song")

Watch the full **60-second vertical 2D-in-3D animated short**, rendered in Three.js + Remotion with ink outlines, depth of field, narration, synthesized march score, and sound effects:

<p align="center">
  <a href="docs/demo/bridge-60s.mp4"><img src="docs/demo/bridge-preview.gif" alt="Preview of The Bridge That Fell for a Song 60s short (click to watch with sound)" width="300"></a>
</p>

**[▶ Watch the full 60s Short with sound (bridge-60s.mp4)](docs/demo/bridge-60s.mp4)**

## What's inside
| Path | What it is |
|---|---|
| `SKILL.md` | The universal v5 skill: 5-slot multi-hue palette engine (`crisp_daylight_vivid` default), bright split-toned lighting + procedural sky PMREM IBL + luminance-safe VividColorGrade + HDR-separated bloom, shadow-receiving Gerstner/ripple animated water, subdivided `CapsuleGeometry`/`TubeGeometry` 2-bone IK character rig, prop collision & gravity debris, mounted cloth retention, deterministic Catmull-Rom camera, inner-70% hero safe-frame, visual explainer beats, native 1.0x voice pacing, 1–3 word bold captions, and automated `check_color.py` + 6-frame pan-strip QA gates |
| `templates/shared/` | Reusable universal modules for all future Shorts: 5-slot multi-hue palette engine & `sanitizeAlbedoHex` (`lighting/palettes.ts`), bright moods + procedural sky PMREM IBL + `makeHotEmitterMaterial` + fire shader + locked post facade (`lighting/postAndMoods.ts`, `lighting/moods.ts`, `post/pipeline.ts`), shadow-receiving Gerstner/ripple/caustic/foam animated water + wakes/ripples (`materials/water.ts`), tightened 3D `CapsuleGeometry`/`TubeGeometry` IK rig & matte anti-shimmer helper (`characters/characterRig.ts`, `characters/characterStandards.ts`), prop socket clearance, barrier separation & gravity debris (`physics/propPhysics.ts`), deterministic `CatmullRomCurve3` camera rig & CFR guard (`camera/cameraRig.ts`), anti-shimmer PBR, lifted crevices & domain-warped rotated terrain (`materials/proceduralPBR.ts`), vertex-animated wind cloth + mounted banner retention (`fx/cloth.ts`), exposure-capped procedural FX & contrast smoke (`fx/particles.ts`), `getSurfaceY` grounding, anti-tangent, contrast & HSL-diverse crowds (`staging/grounding.ts`), 70% hero safe-frame & DOF pinning (`staging/camera.ts`), visual explainer budget & vector schematics (`staging/explainer.ts`), connected 2D rig/acting (`rig/characterRig.ts`), native 1.0x voice pacing & caption chunker (`audio/voicePacing.ts`), and `<CaptionsOverlay />` (`ui/CaptionsOverlay.tsx`) |
| `templates/bridge/` | Base Remotion + Three.js template wired to the locked v5 post-processing pipeline (`Bridge.tsx` with exposure `1.22`, `<CaptionsOverlay />`, dark-guarded distance-attenuated `ink.ts`, `lensblur.ts`, vivid cool-shadow `grade.ts`) plus full reference composition |
| `templates/audio/` | Synthesized sound pipeline: SFX, procedural music, broadcast mix with ducking and loudness |
| `templates/scripts/` | Automated HSV pixel color-diversity & anti-mud QA (`check_color.py`), cross-platform stills + `--pan-strip` consecutive-frame QA (`bridge-stills.mjs`), side-by-side sheets, shot merge, and CFR + pan-jitter + `>20%` blowout + audio-edge audit (`short_qa.py`) |
| `references/STYLE_BIBLE.md` | The script and visual formula measured from 20 reference shorts |
| `references/reports/` | Seven measured reports: motion, depth, textures, characters, lighting, outlines, grade |
| `references/frames/` | 38 full-size reference frames (540x960) to compare your frames against |
| `references/sheets/` | 20 contact sheets, one per reference short, 60 frames each (1,200 frames) |

## Install
1. Copy this folder to `~/.gemini/config/skills/cartoon-3d-short/` (clone it there, or download the ZIP).
2. You need [Remotion](https://www.remotion.dev/) with `@remotion/three`, plus Node, Python 3 and ffmpeg.
3. In Google Antigravity, say: *"Use the cartoon short skill and make a short about …"*.

Antigravity then follows `SKILL.md`: topic and facts, then script, then voice, then the shot plan in `story.ts`, then stills, then renders. Agents check your frames against the reports and the frames, and you get the final 2K render and sound mix.

## Notes
- Set `REMOTION_TMP` to a folder on a big drive. Every Remotion bundle copies `public/` (~1.3 GB) into the temp folder.
- Story, characters and voice should always be your own. Use the references for the look, not the content.

## License
The code and docs are MIT (see `LICENSE`). The reference frames are included for style study only.

## Credits
Adapted and converted for **Google Antigravity** from the original repository: [https://github.com/mromidev/claude-animated-shorts](https://github.com/mromidev/claude-animated-shorts).
