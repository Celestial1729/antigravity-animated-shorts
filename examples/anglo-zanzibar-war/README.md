# The 38-Minute War — Anglo-Zanzibar War (1896)

A **105-second (`2,520 frames @ 24 fps`, `1080×1920` 9:16 portrait)** animated history short built in the repository's 2D-in-3D ink-outline aesthetic (inspired by `templates/bridge/` & `SKILL.md`): stylized 3D painted environments with crisp `#030303` silhouette/crease world ink, 2D bean-head cast billboards (`#241726` plum ink outlines + `cardShade`), thin-lens DOF on close-ups, Khronos PBR-Neutral tone mapping, and 7-knot Fritsch-Carlson Hermite color grading.

## Deliverables

- **Final 1080p Master MP4 (with British narration, original naval score & SFX):** [`preview/anglo-zanzibar-war-105s-1080p.mp4`](./preview/anglo-zanzibar-war-105s-1080p.mp4) (`1080×1920`, `24 fps`, `2,520 frames`, `105.00 s`, H.264 + 48 kHz stereo AAC)
- **Animated Highlight Reel GIF:** [`preview/zanzibar-preview.gif`](./preview/zanzibar-preview.gif)
- **3×3 Key-Beats Contact Sheet:** [`preview/key_beats_sheet.png`](./preview/key_beats_sheet.png)
- **Full Shot-by-Shot Script:** [`SCRIPT.md`](./SCRIPT.md)
- **Frame-Locked Word Timings:** [`words.json`](./words.json)

## Architecture

| File | Role |
|---|---|
| `src/zanzibarBuild.ts` | Procedural 3D Stone Town waterfront quay, Beit al-Hukm palace (intact & charred balconies + dynamic crimson flag), bronze shore cannon & burlap sandbags, 5 Victorian Royal Navy warships, dynamic sinking *HHS Glasgow*, German Consulate + boat, coconut palms, and Shot 11 golden-sunset 5-steam-trains vs dugout canoe analogy set. |
| `src/zanzibarCast.ts` | 2D cartoon cast built on `toon.ts`'s `Pen` API (`khalid`, `sultan_hamud`, `consul_cave`, `admiral`, `rn_sailor`, `rn_wounded`, `rn_marine`, `defender`, `german_sailor`, `paddler`), props (`teacup`, `treaty_toss`, `note`, `rifle`, `slingshot`, `invoice`, `carry_up`), brass pocket watch insert, and cartoon fire/explosion/smoke VFX. |
| `src/story.ts` | 14-shot timeline locked to `words.json`, continuous dolly/push-in camera grammar, 7-frame flip-kick impact shakes, 4-frame hook white flash (`f=237`), and thin-lens DOF table. |
| `src/postEngine.ts` | Custom WebGL2 `FastPostPipeline` (world-only `NOINK=3` silhouette/crease ink mask, circular DOF bokeh + HDR bloom gather, Khronos PBR-Neutral tone map, exact 7-knot Hermite Grade) — runs ~20× faster than multi-pass MSAA4 `EffectComposer` on headless SwiftShader with zero framebuffer feedback loops. |
| `src/world.ts` | Complete `ZanzibarWorld` scene controller (5-stop elevation sky shader, tropical turquoise water shader, cast card pool + contact shadows, dynamic flags & sinking choreography). |
| `scripts/make_voice.py` | Offline British neural narration (`Piper en_GB-alan-medium`) generating exact `105.00 s` `voice.wav` + `words.json`. |
| `scripts/mix_audio.py` | Original 105s Victorian fife-and-brass naval march score, frame-accurate battle & comedy SFX (pocket watch ticks, 5-warship cannon salvoes, tiny *Glasgow* pop, *St George* kaboom + splash, steam train whistle, cease-fire bugle, cash-register *ka-ching!*), and voice-ducked stereo master (`mix_105s.wav`). |
| `scripts/render_engine.mjs` | `esbuild` + headless Chrome SwiftShader driver streaming frames directly to lossless PNG stills or `ffmpeg` H.264 chunks. |
| `scripts/qa_and_previews.py` | Automated 2,520-frame QA (frame count, luma bounds, black/white glitch check, motion check), 3×3 contact sheet builder, and highlight GIF generator. |

## Reproducing Locally

```bash
# 1. Generate narration & word timings (requires piper-tts + en_GB-alan-medium.onnx)
python3 scripts/make_voice.py

# 2. Synthesize 105s score + battle SFX + voice-ducked stereo mix
python3 scripts/mix_audio.py

# 3. Render key stills or video chunks via headless Chrome + Three.js
REBUILD=1 node scripts/render_engine.mjs stills 150,360,660,1085,1205,1580,1945,2195,2350
node scripts/render_engine.mjs video 0 2519 out/video_only.mp4

# 4. Master to 1080x1920 @ 24fps and mux audio
ffmpeg -y -i out/video_only.mp4 -i out/mix_105s.wav -vf "scale=1080:1920:flags=lanczos" \
  -c:v libx264 -crf 21 -preset medium -pix_fmt yuv420p -r 24 \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart out/anglo-zanzibar-war-105s-1080p.mp4
```
