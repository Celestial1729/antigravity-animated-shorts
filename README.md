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
| `SKILL.md` | The universal v3 skill: deterministic dual-spline camera rig, anti-shimmer PBR & multi-scale terrain, 6 split-toned lighting moods, feathered light shafts, vertex-animated cloth, figure-ground separation, jittered crowds, AgX/ACESFilmic + optional SMAA post stack, and mandatory pan-strip, look, and CFR QA gates |
| `templates/shared/` | Reusable universal modules for all future Shorts: deterministic frame-addressed `CatmullRomCurve3` camera rig & CFR guard (`camera/cameraRig.ts`), anti-shimmer procedural PBR & slope/elevation blended terrain (`materials/proceduralPBR.ts`), 6 split-toned moods, height fog & feathered light shafts (`lighting/moods.ts`), vertex-animated wind cloth/banners (`fx/cloth.ts`), non-clipart procedural FX (`fx/particles.ts`), `getSurfaceY` grounding, anti-tangent, figure-ground contrast & jittered crowd layout (`staging/grounding.ts`), editorial continuity & DOF pinning (`staging/camera.ts`), connected character rig & acting layers (`rig/characterRig.ts`), and locked AgX/ACES + optional SMAA post stack (`post/pipeline.ts`) |
| `templates/bridge/` | Base Remotion + Three.js template wired to the locked v3 post-processing pipeline (`Bridge.tsx`, distance-attenuated `ink.ts`, `lensblur.ts`, split-toned `grade.ts`) plus full reference composition |
| `templates/audio/` | Synthesized sound pipeline: SFX, procedural music, broadcast mix with ducking and loudness |
| `templates/scripts/` | Cross-platform stills + `--pan-strip` consecutive-frame QA (`bridge-stills.mjs`), side-by-side sheets, shot merge, and CFR + pan-jitter audit (`short_qa.py`) |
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
