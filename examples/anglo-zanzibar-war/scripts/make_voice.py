#!/usr/bin/env python3
"""
Generate British neural narrator track (Piper en_GB-alan-medium) beat-by-beat,
calibrated naturally to 105.00 seconds (2,520 frames @ 24 fps), exporting 48 kHz
mono voice.wav and frame-locked words.json.
"""
import json, os, tempfile, wave, struct
from piper import PiperVoice, SynthesisConfig

FPS = 24
TARGET_DUR = 105.0
SR_OUT = 48000

# ~238 ultra-punchy words across 14 visual shots — natural crisp British cadence in exact 105.0s!
BEATS = [
    (1, "hook_a",     "In 1896, Britain fought a war, sank a navy, and toppled a government — before their morning tea went cold.", 0.25),
    (1, "hook_b",     "Thirty-eight minutes, start to finish.", 0.45),
    (2, "setting_a",  "August twenty-seventh, Zanzibar. Turquoise water, a timber-balconied waterfront palace, and ambitious prince Khalid bin Barghash.", 0.30),
    (3, "takeover",   "When the pro-British Sultan died, a treaty required London's approval. Khalid skipped the paperwork, seized the palace, and crowned himself Sultan.", 0.32),
    (4, "fleet",      "British consul Basil Cave wasn't amused. By dawn, Admiral Rawson parked five Royal Navy warships outside Khalid's windows: drop your flag by nine, or we fire.", 0.34),
    (5, "arsenal",    "Khalid checked his defenses — three thousand men, a wooden palace, a bronze cannon, and one yacht, the Glasgow, with Queen Victoria's gift Gatling gun —", 0.14),
    (6, "note",       "and replied: We do not believe you will shoot.", 0.42),
    (7, "snap_clock", "At nine, the flag stayed up. At nine-oh-two, all five warships fired at once.", 0.24),
    (7, "snap_fire",  "Within two minutes, the shore guns were dust and the wooden balconies were blazing.", 0.28),
    (8, "backdoor",   "Khalid bolted straight out the back door, leaving his defenders behind.", 0.32),
    (9, "glasgow_a",  "At nine-oh-five, little wooden Glasgow shot straight at towering cruiser Saint George.", 0.20),
    (9, "glasgow_b",  "Saint George fired once — sinking Glasgow so fast its masts stayed poking out of the harbor.", 0.36),
    (10, "luckily",   "Luckily for Britain, not one sailor died — just one wounded.", 0.26),
    (10, "unluckily", "Unluckily for Zanzibar, five hundred shells hammered the palace, leaving five hundred defenders dead or injured.", 0.32),
    (11, "analogy",   "Like paddling a wooden canoe with a slingshot into five freight trains.", 0.36),
    (12, "flagdown",  "At nine-forty, the red flag fell. Thirty-eight minutes flat.", 0.34),
    (13, "consulate", "Khalid sprinted into the German Consulate. With British marines guarding the gate, German sailors literally carried him off the beach in a boat.", 0.34),
    (14, "twist_a",   "That afternoon, Britain crowned a new Sultan — then billed Zanzibar for every cannon shell fired.", 0.30),
    (14, "twist_b",   "Shortest war in history, and the loser still paid for the ammo.", 0.50),
]

def read_wav_float(path):
    with wave.open(path, "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    n = len(raw) // 2
    return sr, [s / 32768.0 for s in struct.unpack(f"<{n}h", raw)]

def trim_silence(samples, sr, thr=0.006, pad_s=0.03):
    a = 0
    while a < len(samples) and abs(samples[a]) < thr: a += 1
    b = len(samples) - 1
    while b > a and abs(samples[b]) < thr: b -= 1
    pad = int(sr * pad_s)
    return samples[max(0, a - pad):min(len(samples), b + pad)]

def resample_linear(samples, sr_in, sr_out):
    if sr_in == sr_out: return samples
    ratio = sr_in / sr_out
    n_out = int(round(len(samples) / ratio))
    out = [0.0] * n_out
    last = len(samples) - 1
    for i in range(n_out):
        pos = i * ratio
        idx = int(pos)
        frac = pos - idx
        s0 = samples[idx]
        s1 = samples[idx + 1] if idx < last else s0
        out[i] = s0 + (s1 - s0) * frac
    return out

voice = PiperVoice.load("/home/antigravity/voices/en_GB-alan-medium.onnx")

def synth_all(length_scale):
    cfg = SynthesisConfig(length_scale=length_scale, noise_scale=0.52, noise_w_scale=0.72)
    segs = []
    with tempfile.TemporaryDirectory() as td:
        for idx, (shot, tag, text, gap) in enumerate(BEATS):
            p = os.path.join(td, f"{idx:02d}.wav")
            with wave.open(p, "wb") as wf:
                voice.synthesize_wav(text, wf, syn_config=cfg)
            sr, s = read_wav_float(p)
            s = trim_silence(s, sr)
            s48 = resample_linear(s, sr, SR_OUT)
            segs.append((shot, tag, text, gap, s48))
    total = 0.25 + 1.00 + sum(len(s)/SR_OUT for _, _, _, _, s in segs) + sum(gap for _, _, _, gap, _ in segs[:-1])
    return segs, total

segs, tot0 = synth_all(0.88)
print(f"Pass 1 (scale=0.88): {tot0:.2f}s")
scale = max(0.75, min(1.08, 0.88 * (TARGET_DUR - 0.5) / tot0))
if abs(tot0 - TARGET_DUR) > 1.0:
    segs, tot1 = synth_all(scale)
    print(f"Pass 2 (scale={scale:.3f}): {tot1:.2f}s")
else:
    tot1 = tot0

speech_s = sum(len(s)/SR_OUT for _, _, _, _, s in segs)
lead_s = 0.25
tail_s = 1.05
avail_gaps = TARGET_DUR - lead_s - tail_s - speech_s
raw_gaps = sum(gap for _, _, _, gap, _ in segs[:-1])
gap_mul = max(0.35, min(2.5, avail_gaps / max(0.1, raw_gaps)))

N = int(round(TARGET_DUR * SR_OUT))
buf = [0.0] * N
timeline = []
words_out = []
cur = lead_s
for idx, (shot, tag, text, gap, s48) in enumerate(segs):
    dur = len(s48) / SR_OUT
    t0 = cur
    t1 = t0 + dur
    i0 = int(round(t0 * SR_OUT))
    for j, v in enumerate(s48):
        if i0 + j < N: buf[i0 + j] += v
    timeline.append({
        "shot": shot, "tag": tag, "text": text,
        "t0": round(t0, 3), "t1": round(t1, 3),
        "f0": int(round(t0 * FPS)), "f1": int(round(t1 * FPS)),
    })
    ws = text.split()
    weights = [max(2, len(w.strip(".,!?;:—-\"'"))) for w in ws]
    wsum = sum(weights) or 1
    wt = t0
    for w, wt_k in zip(ws, weights):
        wd = dur * (wt_k / wsum)
        words_out.append({"word": w, "t0": round(wt, 3), "t1": round(wt + wd, 3), "f": int(round(wt * FPS)), "shot": shot, "tag": tag})
        wt += wd
    cur = t1 + (gap * gap_mul if idx < len(segs) - 1 else 0.0)

assert cur <= TARGET_DUR - 0.3, f"Narration overflowed: {cur:.2f}s > {TARGET_DUR:.2f}s"

peak = max(abs(x) for x in buf) or 1.0
g = 0.85 / peak
out_wav = "/home/antigravity/zanzibar-short/out/voice.wav"
with wave.open(out_wav, "wb") as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR_OUT)
    wf.writeframes(struct.pack(f"<{N}h", *[max(-32767, min(32767, int(round(x * g * 32767)))) for x in buf]))

shots = {}
for b in timeline:
    sid = b["shot"]
    if sid not in shots:
        shots[sid] = {"id": sid, "a": b["f0"], "b": b["f1"], "tags": [b["tag"]]}
    else:
        shots[sid]["b"] = b["f1"]
        shots[sid]["tags"].append(b["tag"])
shot_list = [shots[k] for k in sorted(shots)]
shot_list[0]["a"] = 0
for i in range(len(shot_list) - 1):
    mid = (shot_list[i]["b"] + shot_list[i + 1]["a"]) // 2
    shot_list[i]["b"] = mid
    shot_list[i + 1]["a"] = mid
shot_list[-1]["b"] = int(round(TARGET_DUR * FPS))

meta = {"fps": FPS, "duration": TARGET_DUR, "totalFrames": int(round(TARGET_DUR * FPS)), "speechSeconds": round(speech_s, 2), "wordCount": len(words_out), "finalEnd": round(cur, 2), "shots": shot_list, "beats": timeline, "words": words_out}
with open("/home/antigravity/zanzibar-short/out/words.json", "w") as f:
    json.dump(meta, f, indent=2)

print(f"OK! {out_wav}: dur={TARGET_DUR:.2f}s, speech={speech_s:.2f}s, words={len(words_out)}, final_end={cur:.2f}s, gap_mul={gap_mul:.2f}")
for s in shot_list:
    print(f"  Shot {s['id']:2d}: f {s['a']:4d}..{s['b']:4d} ({s['a']/FPS:6.2f}s..{s['b']/FPS:6.2f}s) {s['tags']}")
for b in timeline:
    print(f"    beat {b['tag']:11s}: f {b['f0']:4d}..{b['f1']:4d} ({b['t0']:6.2f}s..{b['t1']:6.2f}s)")
