#!/usr/bin/env python3
"""
Automated Pixel Color-Diversity & Anti-Mud QA Gate (`templates/scripts/check_color.py`)
======================================================================================
Inspects every rendered key-beat PNG BEFORE final MP4 export using Pillow + NumPy
to enforce bright, vivid, multi-hue frames and reject muddy monochromatic washes.

Metrics computed per image (in standard 0..1 HSV space, H in [0, 360) deg):
  - mean_value            : mean HSV V across all pixels (0..1)
  - mean_saturation       : mean HSV S across all pixels (0..1)
  - distinct_hue_buckets  : count of 12 30-degree hue bins ([0,30), [30,60), ...,
                            [330,360)) each holding >= 2.5% of saturated pixels
                            (pixels with S >= 0.25)
  - mud_ratio             : fraction of all pixels with:
                              (S < 0.22 and V < 0.45)
                              OR (15 <= H <= 55 and S < 0.45 and V < 0.55)

Hard FAIL thresholds:
  - distinct_hue_buckets < 3
  - mud_ratio > 0.45          (waived ONLY on explicit night/storm/noir shots)
  - mean_value < 0.34         (on day/outdoor moods; waived ONLY on night/storm/noir)
  - mean_saturation < 0.22

Usage:
  python3 templates/scripts/check_color.py out/beat_*.png
  python3 templates/scripts/check_color.py out/stills/ --mood daylight
  python3 templates/scripts/check_color.py out/night_beat.png --mood night
  python3 templates/scripts/check_color.py out/beat_01.png --json
"""

from __future__ import annotations

import argparse
import glob
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from PIL import Image

# Mandatory universal QA thresholds
SATURATED_PIXEL_MIN_S = 0.25
HUE_BUCKET_COUNT = 12
HUE_BUCKET_DEGREES = 30.0
HUE_BUCKET_MIN_FRACTION = 0.025  # >= 2.5% of saturated pixels

MIN_DISTINCT_HUE_BUCKETS = 3
MAX_MUD_RATIO_DAY = 0.45
MIN_MEAN_VALUE_DAY = 0.34
MIN_MEAN_SATURATION = 0.22

MUD_LOW_SAT_S = 0.22
MUD_LOW_SAT_V = 0.45
MUD_BROWN_HUE_MIN = 15.0
MUD_BROWN_HUE_MAX = 55.0
MUD_BROWN_MAX_S = 0.45
MUD_BROWN_MAX_V = 0.55

DARK_SHOT_MOODS = frozenset({"night", "storm", "noir", "electric_night_contrast"})

HUE_BIN_LABELS = (
    "0-30° (red-vermilion)",
    "30-60° (orange-gold)",
    "60-90° (yellow-lime)",
    "90-120° (chartreuse-green)",
    "120-150° (emerald)",
    "150-180° (spring-teal)",
    "180-210° (cyan-aqua)",
    "210-240° (azure-cobalt)",
    "240-270° (indigo-royal)",
    "270-300° (violet-purple)",
    "300-330° (magenta-rose)",
    "330-360° (crimson-red)",
)


def rgb_to_hsv_np(rgb_01: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized RGB [0..1] -> (H_deg [0..360), S [0..1], V [0..1])."""
    r = rgb_01[..., 0]
    g = rgb_01[..., 1]
    b = rgb_01[..., 2]

    cmax = np.maximum(np.maximum(r, g), b)
    cmin = np.minimum(np.minimum(r, g), b)
    delta = cmax - cmin

    v = cmax
    s = np.where(cmax > 1e-6, delta / np.maximum(cmax, 1e-6), 0.0)

    h = np.zeros_like(cmax, dtype=np.float32)
    nonzero = delta > 1e-6
    safe_delta = np.where(nonzero, delta, 1.0)

    r_max = nonzero & (cmax == r)
    g_max = nonzero & (cmax == g) & (~r_max)
    b_max = nonzero & (~r_max) & (~g_max)

    h[r_max] = 60.0 * (((g[r_max] - b[r_max]) / safe_delta[r_max]) % 6.0)
    h[g_max] = 60.0 * (((b[g_max] - r[g_max]) / safe_delta[g_max]) + 2.0)
    h[b_max] = 60.0 * (((r[b_max] - g[b_max]) / safe_delta[b_max]) + 4.0)
    h = np.mod(h, 360.0)
    return h, s, v


def analyze_image(path: Path, allow_dark: bool = False) -> Dict[str, Any]:
    """Compute HSV color-diversity metrics and evaluate PASS/FAIL gates for one image."""
    with Image.open(path) as img:
        rgb_img = img.convert("RGB")
        width, height = rgb_img.size
        arr = np.asarray(rgb_img, dtype=np.float32) / 255.0

    h_deg, sat, val = rgb_to_hsv_np(arr)

    mean_value = float(np.mean(val))
    mean_saturation = float(np.mean(sat))

    sat_mask = sat >= SATURATED_PIXEL_MIN_S
    sat_pixel_count = int(np.sum(sat_mask))
    total_pixels = int(sat.size)

    if sat_pixel_count > 0:
        bin_indices = np.floor(h_deg[sat_mask] / HUE_BUCKET_DEGREES).astype(np.int32)
        bin_indices = np.clip(bin_indices, 0, HUE_BUCKET_COUNT - 1)
        counts = np.bincount(bin_indices, minlength=HUE_BUCKET_COUNT)
        fractions = counts.astype(np.float64) / float(sat_pixel_count)
    else:
        fractions = np.zeros(HUE_BUCKET_COUNT, dtype=np.float64)

    active_buckets = [
        {
            "bin": i,
            "label": HUE_BIN_LABELS[i],
            "fraction": round(float(fractions[i]), 4),
        }
        for i in range(HUE_BUCKET_COUNT)
        if fractions[i] >= HUE_BUCKET_MIN_FRACTION
    ]
    distinct_hue_buckets = len(active_buckets)

    low_sat_dark_mud = (sat < MUD_LOW_SAT_S) & (val < MUD_LOW_SAT_V)
    brown_khaki_mud = (
        (h_deg >= MUD_BROWN_HUE_MIN)
        & (h_deg <= MUD_BROWN_HUE_MAX)
        & (sat < MUD_BROWN_MAX_S)
        & (val < MUD_BROWN_MAX_V)
    )
    mud_mask = low_sat_dark_mud | brown_khaki_mud
    mud_ratio = float(np.mean(mud_mask))

    failures: List[str] = []
    if distinct_hue_buckets < MIN_DISTINCT_HUE_BUCKETS:
        failures.append(
            f"distinct_hue_buckets={distinct_hue_buckets} < {MIN_DISTINCT_HUE_BUCKETS} "
            f"(monochromatic palette — add distinct hue slots)"
        )
    if not allow_dark and mud_ratio > MAX_MUD_RATIO_DAY:
        failures.append(
            f"mud_ratio={mud_ratio:.3f} > {MAX_MUD_RATIO_DAY:.2f} "
            f"(excessive dark gray/brown/khaki mud — lift canvas value & cool shadow bounce)"
        )
    if not allow_dark and mean_value < MIN_MEAN_VALUE_DAY:
        failures.append(
            f"mean_value={mean_value:.3f} < {MIN_MEAN_VALUE_DAY:.2f} "
            f"(too dark for day/outdoor mood — raise key/hemi/exposure)"
        )
    if mean_saturation < MIN_MEAN_SATURATION:
        failures.append(
            f"mean_saturation={mean_saturation:.3f} < {MIN_MEAN_SATURATION:.2f} "
            f"(washed-out/desaturated frame — boost hero saturation & VividColorGrade)"
        )

    return {
        "file": str(path),
        "width": width,
        "height": height,
        "allow_dark": allow_dark,
        "passed": len(failures) == 0,
        "mean_value": round(mean_value, 4),
        "mean_saturation": round(mean_saturation, 4),
        "saturated_pixel_ratio": round(sat_pixel_count / max(1, total_pixels), 4),
        "distinct_hue_buckets": distinct_hue_buckets,
        "mud_ratio": round(mud_ratio, 4),
        "active_hue_bins": active_buckets,
        "failures": failures,
    }


def collect_input_images(inputs: List[str]) -> List[Path]:
    """Expand file paths, globs, and directories into a sorted list of PNG/image paths."""
    resolved: List[Path] = []
    seen: set[Path] = set()
    for raw in inputs:
        p = Path(raw)
        if p.is_dir():
            candidates = sorted(
                child
                for child in p.iterdir()
                if child.is_file() and child.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
            )
        elif p.exists():
            candidates = [p]
        else:
            candidates = sorted(Path(m) for m in glob.glob(raw))
        for cand in candidates:
            real = cand.resolve()
            if real not in seen and cand.is_file():
                seen.add(real)
                resolved.append(cand)
    return resolved


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Automated pixel color-diversity & anti-mud QA for rendered key-beat PNGs."
    )
    parser.add_argument(
        "images",
        nargs="+",
        help="PNG file paths, globs, or directories containing rendered key-beat stills.",
    )
    parser.add_argument(
        "--mood",
        default="daylight",
        help="Shot mood (daylight, bright_coastal, golden_hour, sunset, overcast, night, storm, noir).",
    )
    parser.add_argument(
        "--allow-dark",
        action="store_true",
        help="Explicitly mark shots as night/storm/noir (waives mud_ratio > 0.45 and mean_value < 0.34 only; still enforces distinct_hue_buckets >= 3 and mean_saturation >= 0.22).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON summary.",
    )

    args = parser.parse_args(argv)
    allow_dark = bool(args.allow_dark or args.mood.strip().lower() in DARK_SHOT_MOODS)
    image_paths = collect_input_images(args.images)

    if not image_paths:
        print("ERROR: No image files found matching inputs.", file=sys.stderr)
        return 2

    results: List[Dict[str, Any]] = []
    failed_count = 0

    for img_path in image_paths:
        report = analyze_image(img_path, allow_dark=allow_dark)
        results.append(report)
        if not report["passed"]:
            failed_count += 1

    if args.json:
        print(
            json.dumps(
                {
                    "mood": args.mood,
                    "allow_dark": allow_dark,
                    "total": len(results),
                    "passed": len(results) - failed_count,
                    "failed": failed_count,
                    "results": results,
                },
                indent=2,
            )
        )
    else:
        mode_tag = "DARK-ALLOWED (night/storm/noir)" if allow_dark else f"DAY/OUTDOOR ({args.mood})"
        print(f"=== Color-Diversity QA [{mode_tag}] ({len(results)} image(s)) ===")
        for r in results:
            status = "PASS" if r["passed"] else "FAIL"
            bins_str = ", ".join(
                f"{b['label']}={b['fraction']*100:.1f}%" for b in r["active_hue_bins"]
            ) or "none"
            print(
                f"[{status}] {r['file']} ({r['width']}x{r['height']}) | "
                f"mean_value={r['mean_value']:.3f} | "
                f"mean_saturation={r['mean_saturation']:.3f} | "
                f"distinct_hue_buckets={r['distinct_hue_buckets']} | "
                f"mud_ratio={r['mud_ratio']:.3f}"
            )
            print(f"       active_hue_bins: {bins_str}")
            for reason in r["failures"]:
                print(f"       -> REJECT: {reason}")
        print(
            f"Summary: {len(results) - failed_count}/{len(results)} passed, {failed_count} failed."
        )

    return 0 if failed_count == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
