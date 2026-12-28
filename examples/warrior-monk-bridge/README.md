# Warrior Monk on a Moonlit Wooden Bridge (12s 9:16 Test Short)

A 12-second (360-frame, 30 fps, 9:16 vertical) animated test short built in this repository's exact **2D-in-3D ink-outline** pipeline ([`SKILL.md`](../../SKILL.md) + `templates/bridge/`), reusing `InkPass`, `LensBlur`, `BloomEffect`, `ToneMappingMode.NEUTRAL`, `GradeEffect`, `twoTone`, `cardShade`, `paint.ts` HD painted textures, and the `toon.ts` `Pen` API.

## Animated Preview & Full 12s MP4

<p align="center">
  <a href="preview/warrior-monk-moonlit-bridge-12s.mp4">
    <img src="preview/warrior-monk-preview.gif" alt="Warrior Monk on a Moonlit Wooden Bridge 12s preview" width="270">
  </a>
</p>

- **[Download / Play 12s MP4 with synthesized audio (`warrior-monk-moonlit-bridge-12s.mp4`)](preview/warrior-monk-moonlit-bridge-12s.mp4)** (`540×960`, 30 fps, 360 frames, 5.2 MB, H.264 `yuv420p` + 48 kHz stereo AAC)

## Inspected Key-Beat Stills (v2 — post visual QA)

![3 Key-Beat Contact Sheet](preview/key_beats_sheet.png)

| Beat | Frame | Time | Shot & Verified Fixes |
|---|---:|---:|---|
| Shot 1 — Establishing | `f45` | `1.50 s` | Arched timber bridge, shimmering river, glowing stone lanterns, unobstructed 3-tier pagoda, crisp full moon in upper-right sky ([PNG](preview/beat1_establishing_f45.png)) |
| Shot 2 — Watchful Close-Up | `f185` | `6.17 s` | Thin-lens DOF (`cInf: 12.5`) locked on monk's eyes, warm lantern/pagoda bokeh, 4-frame blink (`f155`) hiding `neutral` → `stern` swap, full unclipped Khakkhara staff spire ([PNG](preview/beat2_closeup_dof_f185.png)) |
| Shot 3 — Staff Impact & Reveal | `f272` | `9.07 s` | Staff slam at `f268` with 7-frame flip-kick camera shake, golden impact wedges, ground shockwave ring, translucent wisps, planted sandals + cast shadows, crane-back against full moon ([PNG](preview/beat3_staff_impact_f272.png)) |

## Synthesized Soundtrack (`scripts/synth_audio.py`)
- Flowing night river & mountain breeze ambience, distant night crickets, deep meditative D2/A2 drone.
- Pentatonic temple singing bowl & koto motifs synced to camera cuts (`4.00 s`, `8.00 s`) + taiko heartbeat on the stern lock (`5.15 s`).
- Frame-accurate wooden plank slam + metallic Khakkhara ring jingle at `t = 8.933 s` (`frame 268`).

## Reproduce Locally
```bash
npm install
python3 scripts/synth_audio.py
REMOTION_TMP=/tmp/remotion-tmp node scripts/render-stills.mjs out/beat_ 45,185,272 0.5
REMOTION_TMP=/tmp/remotion-tmp node scripts/render-chunk.mjs 0 119 out/shots/shot1.mp4 MonkBridgeDraft
```
