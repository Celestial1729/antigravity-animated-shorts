#!/usr/bin/env python3
"""Full 2,520-frame QA + final MP4 still extraction + 3x3 key-beats contact sheet
+ animated 9-second highlight reel GIF for 'The 38-Minute War' (Anglo-Zanzibar War)."""
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MP4 = ROOT / "out" / "anglo-zanzibar-war-105s-1080p.mp4"
OUT = ROOT / "out" / "final_stills"
OUT.mkdir(parents=True, exist_ok=True)


def run_frame_qa():
    W, H = 90, 160
    cmd = [
        "ffmpeg", "-v", "error", "-i", str(MP4),
        "-vf", f"scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "gray", "-",
    ]
    raw = subprocess.check_output(cmd)
    n = len(raw) // (W * H)
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(n, H, W)
    means = frames.mean(axis=(1, 2)) / 255.0
    diffs = np.abs(frames[1:].astype(np.int16) - frames[:-1].astype(np.int16)).mean(axis=(1, 2))

    blacks = np.where(means < 0.05)[0].tolist()
    whites = np.where(means > 0.94)[0].tolist()
    unexpected_whites = [f for f in whites if not (237 <= f <= 241)]
    # Check longest frozen run (diff < 0.15 gray level)
    max_run = cur_run = 0
    for d in diffs:
        if d < 0.15:
            cur_run += 1
            max_run = max(max_run, cur_run)
        else:
            cur_run = 0

    print(f"=== FULL 2,520-FRAME QA REPORT ===")
    print(f"Decoded frames:     {n} (expected 2520)")
    print(f"Luma min/med/max:   {means.min():.3f} / {np.median(means):.3f} / {means.max():.3f}")
    print(f"Black frames (<5%): {len(blacks)} {blacks[:10]}")
    print(f"White frames (>94%):{len(whites)} {whites[:10]} (unexpected outside f237..241: {unexpected_whites})")
    print(f"Max frozen span:    {max_run} consecutive frames")
    print(f"Mean frame motion:  {diffs.mean():.2f} gray levels/frame")
    assert n == 2520, f"Frame count mismatch: {n} != 2520"
    assert len(blacks) == 0, f"Found black frames: {blacks}"
    assert len(unexpected_whites) == 0, f"Found unexpected white frames: {unexpected_whites}"


def extract_stills_and_sheet():
    # 9 most iconic story beats across all 4 Acts (exact frame numbers from story.ts)
    beats = [
        (150,  "01_hook_admiral_tea"),
        (360,  "02_palace_khalid"),
        (660,  "03_consul_cave"),
        (1085, "04_refusal_note"),
        (1205, "05_902am_broadside"),
        (1580, "06_glasgow_sinking"),
        (1945, "07_trains_vs_canoe"),
        (2195, "08_consulate_boat"),
        (2350, "09_ammo_invoice_twist"),
    ]
    imgs = []
    for f, name in beats:
        ts = f / 24.0
        out_png = OUT / f"{name}_f{f}.png"
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-ss", f"{ts:.4f}", "-i", str(MP4),
            "-frames:v", "1", str(out_png),
        ], check=True)
        imgs.append(Image.open(out_png).convert("RGB"))
        print(f"Extracted {out_png.name} ({out_png.stat().st_size // 1024} KB)")

    # Build crisp 3x3 key-beats contact sheet (1080 x 1920)
    tw, th = 352, 626
    pad = 8
    sheet = Image.new("RGB", (tw * 3 + pad * 4, th * 3 + pad * 4), (18, 20, 28))
    for i, im in enumerate(imgs):
        r, c = divmod(i, 3)
        tile = im.resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(tile, (pad + c * (tw + pad), pad + r * (th + pad)))
    sheet_path = OUT / "key_beats_sheet.png"
    sheet.save(sheet_path, optimize=True)
    print(f"Saved 3x3 contact sheet: {sheet_path} ({sheet.size[0]}x{sheet.size[1]}, {sheet_path.stat().st_size // 1024} KB)")


def build_highlight_gif():
    # 9 crisp 0.9s clips spanning all 4 Acts -> 8.1s animated highlight GIF (270x480 @ 10fps, ~2.5-3.5 MB)
    clips = [
        (5.5, 6.4),   # Admiral sipping tea
        (19.6, 20.5), # Khalid tossing treaty on steps
        (31.0, 31.9), # 5 Royal Navy warships
        (44.5, 45.4), # Cocky wax-sealed refusal note
        (49.2, 50.2), # 9:02 AM broadside firing
        (64.8, 65.8), # HMS St George sinking Glasgow
        (80.2, 81.1), # Trains vs tiny canoe sunset analogy
        (90.5, 91.5), # German sailors carrying Khalid in boat
        (97.0, 98.1), # Golden sunset 500-shell ammo invoice twist
    ]
    f_parts = []
    v_labels = []
    for i, (a, b) in enumerate(clips):
        f_parts.append(f"[0:v]trim=start={a:.2f}:end={b:.2f},setpts=PTS-STARTPTS,fps=10,scale=270:480:flags=lanczos[v{i}]")
        v_labels.append(f"[v{i}]")
    concat = "".join(v_labels) + f"concat=n={len(clips)}:v=1:a=0,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3"
    flt = ";".join(f_parts) + ";" + concat
    gif_path = OUT / "zanzibar-preview.gif"
    subprocess.run([
        "ffmpeg", "-y", "-v", "warning", "-i", str(MP4),
        "-filter_complex", flt, "-loop", "0", str(gif_path),
    ], check=True)
    print(f"Saved animated highlight GIF: {gif_path} ({gif_path.stat().st_size / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    run_frame_qa()
    extract_stills_and_sheet()
    build_highlight_gif()
