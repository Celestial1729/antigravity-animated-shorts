# Frame-by-frame Motion, CFR & Look QA of a rendered vertical short:
#  - Exact Constant-Frame-Rate (CFR) parity check (`r_frame_rate` vs `avg_frame_rate` vs expected FPS)
#  - Loudness & silence audit
#  - Per-frame luma / saturation / motion diff, black / white / frozen-span / pop detection
#  - Continuous-pan micro-jitter & temporal shimmer detection (2nd-order diff spikes during motion)
#  - Per-shot color stats and 2 s contact sheets (60 frames each, frame numbers burned in)
#
# Usage: python scripts/short_qa.py <video.mp4> <outdir> [shots.json] [--expected-fps 30]
#   shots.json: {"fps": 30, "shots": [{"id":1,"a":0,"b":130}, ...], "flash":[130,134], "xfade":[[1131,1137], ...]}
import json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw


def parse_rate(rate_str):
    if not rate_str or rate_str == "0/0":
        return 0.0
    if "/" in rate_str:
        num, den = rate_str.split("/", 1)
        d = float(den)
        return float(num) / d if d > 0 else 0.0
    return float(rate_str)


args = sys.argv[1:]
expected_fps = None
pos_args = []
i = 0
while i < len(args):
    if args[i] == "--expected-fps" and i + 1 < len(args):
        expected_fps = float(args[i + 1])
        i += 2
    else:
        pos_args.append(args[i])
        i += 1

vid, out = pos_args[0], pos_args[1]
meta = json.load(open(pos_args[2])) if len(pos_args) > 2 else {}
if expected_fps is None and "fps" in meta:
    expected_fps = float(meta["fps"])

shots = meta.get("shots", [])
planned = set()
for a, b in meta.get("xfade", []) + meta.get("planned", []) + ([meta["flash"]] if "flash" in meta else []):
    planned.update(range(a - 1, b + 1))
for s in shots:
    planned.update((s["a"] - 1, s["a"]))
os.makedirs(out, exist_ok=True)
run = lambda *a: subprocess.run(a, capture_output=True, text=True)
R = []

pr = json.loads(
    run(
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames,sample_rate,channels:format=duration",
        "-of",
        "json",
        vid,
    ).stdout
)
v = next(s for s in pr["streams"] if s["codec_type"] == "video")
au = [s for s in pr["streams"] if s["codec_type"] == "audio"]
r_fps = parse_rate(v.get("r_frame_rate", "0/0"))
avg_fps = parse_rate(v.get("avg_frame_rate", "0/0"))
cfr_delta = abs(r_fps - avg_fps)
cfr_ok = cfr_delta < 0.05 and (expected_fps is None or abs(avg_fps - expected_fps) < 0.05)
cfr_status = "CFR OK" if cfr_ok else f"CFR WARNING (r={r_fps:.3f} vs avg={avg_fps:.3f}, expected={expected_fps})"

R.append(
    f"SPECS {v['width']}x{v['height']} r_fps={v['r_frame_rate']} ({r_fps:.3f}) avg_fps={v.get('avg_frame_rate')} ({avg_fps:.3f}) [{cfr_status}], "
    f"{v.get('nb_frames')} frames, {float(pr['format']['duration']):.3f} s; audio: "
    + (", ".join(f"{s['codec_name']} {s['sample_rate']} Hz {s['channels']}ch" for s in au) if au else "NONE")
)
if au:
    e = run("ffmpeg", "-i", vid, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-").stderr
    tail = e[e.rfind("Summary:"):]
    I = [l.strip() for l in tail.splitlines() if l.strip().startswith(("I:", "LRA:", "Peak:"))]
    R.append("LOUDNESS " + " | ".join(I))
    e = run("ffmpeg", "-i", vid, "-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-").stderr
    R.append("SILENCES " + ("; ".join(l.split("] ")[-1] for l in e.splitlines() if "silence_" in l) or "none"))

W, H = 180, 320
raw = subprocess.run(
    ["ffmpeg", "-v", "error", "-i", vid, "-vf", f"scale={W}:{H}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
    capture_output=True,
).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
n = len(F)
f32 = F.astype(np.float32) / 255
luma = f32 @ np.array([0.2126, 0.7152, 0.0722], np.float32)
mx, mn = f32.max(-1), f32.min(-1)
sat = np.where(mx > 0.06, (mx - mn) / np.maximum(mx, 1e-6), 0)
L = luma.reshape(n, -1)
stats = {
    "mean": L.mean(1),
    "std": L.std(1),
    "p2": np.percentile(L, 2, 1),
    "p98": np.percentile(L, 98, 1),
    "sat": sat.reshape(n, -1).mean(1),
}
diff = np.abs(np.diff(F.astype(np.int16), axis=0)).mean(axis=(1, 2, 3))
med = np.array([np.median(diff[max(0, i - 8):i + 9]) for i in range(len(diff))])
pops = [i + 1 for i in range(len(diff)) if diff[i] > 3 * med[i] + 1.0 and (i + 1) not in planned]
# 2nd-order motion acceleration check detects camera micro-jitter / alternating-frame texture shimmer during pans
accel = np.abs(np.diff(diff)) if len(diff) > 1 else np.zeros(0, dtype=np.float32)
jitter_frames = [
    i + 2
    for i in range(len(accel))
    if diff[i] > 0.4 and diff[i + 1] > 0.4 and accel[i] > max(1.6, 0.65 * med[i + 1]) and (i + 2) not in planned and (i + 1) not in planned
]
black = [i for i in range(n) if stats["mean"][i] < 0.04]
white = [i for i in range(n) if stats["mean"][i] > 0.93 and i not in planned]
# Blowout / mono-hue wash gate: reject frames where >20% of pixels blow out above 0.90 luma
# or collapse into low-contrast bright mono-hue soup (std < 0.055 while bright)
blown_frac = (L > 0.90).mean(1)
blown_wash = [
    i for i in range(n)
    if i not in planned and (blown_frac[i] > 0.20 or (stats["mean"][i] > 0.35 and stats["std"][i] < 0.055))
]
frozen, run_start = [], None
for i in range(len(diff)):
    if diff[i] < 0.02:
        run_start = i if run_start is None else run_start
    else:
        if run_start is not None and i - run_start >= 12:
            frozen.append((run_start, i))
        run_start = None
if au:
    pcm = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", vid, "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
        capture_output=True,
    ).stdout
    if len(pcm) >= 4 * 1600:
        wav = np.frombuffer(pcm, dtype=np.float32)
        head_rms = float(np.sqrt(np.mean(wav[:480] ** 2)))  # first 30ms
        tail_rms = float(np.sqrt(np.mean(wav[-1920:] ** 2)))  # last 120ms
        head_db = 20 * np.log10(max(head_rms, 1e-6))
        tail_db = 20 * np.log10(max(tail_rms, 1e-6))
        edge_flags = []
        if head_db > -20.0:
            edge_flags.append(f"HOT_OPENING({head_db:.1f} dBFS in first 30ms — risk of garbled first syllable)")
        if tail_db > -22.0:
            edge_flags.append(f"ABRUPT_END_CUT({tail_db:.1f} dBFS in final 120ms — risk of clipped final word)")
        R.append("AUDIO_EDGES " + ("; ".join(edge_flags) if edge_flags else f"OK (open {head_db:.1f} dBFS, tail {tail_db:.1f} dBFS)"))
R.append(f"FRAMES {n}; black {black[:20]}; unplanned white {white[:20]}; frozen spans >=12f {frozen[:20]}")
R.append(f"BLOWN_WASH (>20% pixels >0.90 luma or mono-hue wash): {len(blown_wash)} frames {blown_wash[:30]}")
R.append(f"POPS (unplanned frame-diff spikes > 3x local median): {pops[:40]}")
R.append(f"PAN_JITTER_SHIMMER (unplanned 2nd-order motion spikes during pans): {len(jitter_frames)} frames {jitter_frames[:30]}")
R.append(f"MOTION mean diff {diff.mean():.2f}; frames with diff<0.3 (held): {int((diff < 0.3).sum())} ({(diff < 0.3).mean() * 100:.0f}%)")

R.append("\nPER SHOT  (luma mean / std / p2 / p98 / saturation mean, medians over the shot)")
for s in shots or [{"id": 0, "a": 0, "b": n}]:
    a, b = s["a"], min(s["b"], n)
    if a >= b:
        continue
    R.append(
        f"  shot {s['id']:>2} f{a}-{b - 1}: "
        + " / ".join(f"{np.median(stats[k][a:b]):.3f}" for k in ("mean", "std", "p2", "p98", "sat"))
    )
np.savez(os.path.join(out, "perframe.npz"), diff=diff, accel=accel, **stats)

# 2 s contact sheets, 10 x 6 frames of 108x192 each
cw, ch = 108, 192
for k in range(0, n, 60):
    S = Image.new("RGB", (cw * 10, ch * 6), "black")
    d = ImageDraw.Draw(S)
    for j in range(min(60, n - k)):
        x, y = (j % 10) * cw, (j // 10) * ch
        S.paste(Image.fromarray(F[k + j]).resize((cw, ch)), (x, y))
        d.rectangle([x, y, x + 34, y + 12], fill="black")
        d.text((x + 2, y + 1), str(k + j), fill="yellow")
    S.save(os.path.join(out, f"sheet_{k:04d}.jpg"), quality=85)
open(os.path.join(out, "report.md"), "w", encoding="utf-8").write("\n".join(R) + "\n")
print("\n".join(R))
