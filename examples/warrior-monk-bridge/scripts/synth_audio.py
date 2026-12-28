#!/usr/bin/env python3
"""
Synthesize a 12.0-second 48 kHz stereo soundtrack (ambient night river/wind,
pentatonic temple bowl/koto atmosphere, camera-cut transitions, and exact
frame-locked wooden bridge staff slam + khakkhara metallic ring jingle at
frame 268 / t = 8.933 s). Pure Python stdlib (no numpy/scipy required).
"""
import math
import os
import random
import struct
import wave

SR = 48000
DUR = 12.0
N = int(round(SR * DUR))
TAU = 2.0 * math.pi


def clamp(v, lo=-1.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)


def add_mono(buf_l, buf_r, start_s, samples, pan=0.0, gain=1.0):
    i0 = int(round(start_s * SR))
    # Equal-power pan (-1 left .. +1 right)
    ang = (pan + 1.0) * math.pi * 0.25
    gl = math.cos(ang) * gain
    gr = math.sin(ang) * gain
    end = min(N, i0 + len(samples))
    for i in range(max(0, i0), end):
        v = samples[i - i0]
        buf_l[i] += v * gl
        buf_r[i] += v * gr


def biquad_filter(samples, kind, f0, q=0.707):
    w = TAU * f0 / SR
    cw, sw = math.cos(w), math.sin(w)
    al = sw / (2.0 * q)
    if kind == "lp":
        b0 = (1 - cw) * 0.5
        b1 = 1 - cw
        b2 = (1 - cw) * 0.5
        a0 = 1 + al
        a1 = -2 * cw
        a2 = 1 - al
    elif kind == "hp":
        b0 = (1 + cw) * 0.5
        b1 = -(1 + cw)
        b2 = (1 + cw) * 0.5
        a0 = 1 + al
        a1 = -2 * cw
        a2 = 1 - al
    elif kind == "bp":
        b0 = al
        b1 = 0.0
        b2 = -al
        a0 = 1 + al
        a1 = -2 * cw
        a2 = 1 - al
    else:
        raise ValueError(kind)
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
    out = [0.0] * len(samples)
    x1 = x2 = y1 = y2 = 0.0
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def make_noise(n, seed):
    rng = random.Random(seed)
    return [rng.uniform(-1.0, 1.0) for _ in range(n)]


def temple_bowl(dur, f0, decay=2.6):
    n = int(SR * dur)
    out = [0.0] * n
    partials = [(1.0, 1.0, 1.0), (2.756, 0.42, 1.45), (5.404, 0.16, 2.2), (0.5, 0.35, 0.85)]
    for i in range(n):
        t = i / SR
        att = min(1.0, t / 0.025)
        s = 0.0
        for mult, amp, d_scale in partials:
            s += amp * math.sin(TAU * f0 * mult * t + 0.3 * math.sin(3.2 * t)) * math.exp(-t * d_scale / decay)
        out[i] = s * att
    return out


def koto_pluck(dur, f0):
    n = int(SR * dur)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        att = min(1.0, t / 0.004)
        env = math.exp(-t * 2.8)
        pitch = f0 * (1.0 + 0.012 * math.exp(-t * 35.0))
        s = (
            1.00 * math.sin(TAU * pitch * t)
            + 0.48 * math.sin(TAU * pitch * 2.0 * t) * math.exp(-t * 2.0)
            + 0.24 * math.sin(TAU * pitch * 3.0 * t) * math.exp(-t * 4.5)
            + 0.12 * math.sin(TAU * pitch * 4.0 * t) * math.exp(-t * 7.5)
        )
        out[i] = s * att * env
    return out


def taiko_hit(dur, f_hi=135.0, f_lo=46.0, decay=0.45):
    n = int(SR * dur)
    noise = biquad_filter(make_noise(n, 77), "bp", 380.0, q=1.2)
    out = [0.0] * n
    ph = 0.0
    for i in range(n):
        t = i / SR
        f = f_lo + (f_hi - f_lo) * math.exp(-t * 26.0)
        ph += TAU * f / SR
        body = math.sin(ph) * math.exp(-t / decay)
        slap = noise[i] * math.exp(-t * 45.0) * 0.65
        att = min(1.0, t / 0.003)
        out[i] = (body + slap) * att
    return out


def wood_staff_slam(dur=1.4):
    """Heavy iron-shod hardwood staff slammed onto thick bridge planks."""
    n = int(SR * dur)
    raw = make_noise(n, 901)
    wood_knock = biquad_filter(raw, "bp", 420.0, q=2.6)
    plank_res = biquad_filter(raw, "bp", 175.0, q=3.8)
    crisp_hit = biquad_filter(raw, "hp", 1800.0, q=0.8)
    out = [0.0] * n
    ph = 0.0
    for i in range(n):
        t = i / SR
        f = 42.0 + 130.0 * math.exp(-t * 34.0)
        ph += TAU * f / SR
        sub = math.sin(ph) * math.exp(-t * 4.8) * 0.95
        knock = wood_knock[i] * math.exp(-t * 28.0) * 1.4
        res = plank_res[i] * math.exp(-t * 11.0) * 0.9
        snap = crisp_hit[i] * math.exp(-t * 75.0) * 0.45
        att = min(1.0, t / 0.0015)
        out[i] = math.tanh((sub + knock + res + snap) * 1.35) * att
    return out


def khakkhara_rings(dur=2.2):
    """Shimmering bronze rings of the warrior monk's khakkhara staff."""
    n = int(SR * dur)
    rng = random.Random(303)
    modes = [
        (2380.0, 0.35, 2.2), (2910.0, 0.45, 1.9), (3640.0, 0.50, 2.5),
        (4310.0, 0.42, 3.0), (5180.0, 0.30, 3.5), (6120.0, 0.22, 4.2),
    ]
    phases = [rng.uniform(0, TAU) for _ in modes]
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        # Rapid metallic jingle bursts at 0.0s, 0.065s, 0.14s, 0.23s then shimmering ring tail
        shimmer = (
            1.0 * math.exp(-t * 3.0)
            + 0.45 * math.exp(-abs(t - 0.07) * 35.0)
            + 0.32 * math.exp(-abs(t - 0.16) * 28.0)
            + 0.20 * math.exp(-abs(t - 0.26) * 22.0)
        )
        trem = 0.75 + 0.25 * math.sin(TAU * 18.5 * t)
        s = 0.0
        for idx, (f, amp, dec) in enumerate(modes):
            s += amp * math.sin(TAU * f * t + phases[idx]) * math.exp(-t * dec * 0.6)
        att = min(1.0, t / 0.004)
        out[i] = s * shimmer * trem * att * 0.36
    return out


def wind_whoosh(dur, f_center=420.0, peak_t=0.5):
    n = int(SR * dur)
    raw = biquad_filter(make_noise(n, 512), "bp", f_center, q=2.2)
    out = [0.0] * n
    for i in range(n):
        u = i / max(1, n - 1)
        env = math.exp(-((u - peak_t) / 0.24) ** 2)
        out[i] = raw[i] * env
    return out


def cricket_chirp(dur=0.22, freq=4250.0):
    n = int(SR * dur)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        pulse = 0.5 + 0.5 * math.sin(TAU * 36.0 * t)
        env = math.sin(math.pi * i / n) ** 1.4
        out[i] = math.sin(TAU * freq * t) * (pulse ** 2) * env
    return out


def main():
    out_wav = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "out", "monk_audio.wav"))
    os.makedirs(os.path.dirname(out_wav), exist_ok=True)

    L = [0.0] * N
    R = [0.0] * N

    # 1. Flowing moonlit river ambience (wide stereo)
    n_l = biquad_filter(biquad_filter(make_noise(N, 11), "lp", 920.0, 0.7), "hp", 110.0, 0.7)
    n_r = biquad_filter(biquad_filter(make_noise(N, 22), "lp", 960.0, 0.7), "hp", 115.0, 0.7)
    wind_l = biquad_filter(make_noise(N, 33), "bp", 310.0, 2.8)
    wind_r = biquad_filter(make_noise(N, 44), "bp", 355.0, 2.8)
    for i in range(N):
        t = i / SR
        fade = min(1.0, t / 0.5) * min(1.0, (DUR - t) / 0.6)
        riv_mod = 0.85 + 0.15 * math.sin(TAU * 0.22 * t)
        wnd_mod = 0.45 + 0.55 * (0.5 + 0.5 * math.sin(TAU * 0.16 * t - 0.7))
        # Subtle deep meditative D2/A2 drone underneath
        drone = (
            0.045 * math.sin(TAU * 73.42 * t)
            + 0.032 * math.sin(TAU * 110.0 * t + 0.4)
            + 0.015 * math.sin(TAU * 146.83 * t + 1.1)
        ) * (0.7 + 0.3 * math.sin(TAU * 0.12 * t))
        L[i] += (n_l[i] * 0.11 * riv_mod + wind_l[i] * 0.095 * wnd_mod + drone) * fade
        R[i] += (n_r[i] * 0.11 * riv_mod + wind_r[i] * 0.095 * wnd_mod + drone) * fade

    # 2. Delicate distant night crickets
    for t_c, pan, f_c in [(1.1, -0.75, 4220), (1.45, -0.75, 4220), (3.1, 0.7, 4390),
                          (6.4, -0.65, 4220), (6.75, -0.65, 4220), (10.7, 0.75, 4360)]:
        add_mono(L, R, t_c, cricket_chirp(0.20, f_c), pan=pan, gain=0.022)

    # 3. Shot 1 opening temple singing bowl & pentatonic koto motif
    add_mono(L, R, 0.18, temple_bowl(4.2, 293.66, decay=2.2), pan=-0.15, gain=0.14)  # D4
    add_mono(L, R, 1.85, koto_pluck(1.8, 311.13), pan=0.25, gain=0.12)               # Eb4
    add_mono(L, R, 2.75, koto_pluck(2.0, 220.00), pan=-0.20, gain=0.13)              # A3

    # 4. Shot 2 cut (t = 4.00 s): soft breeze whoosh + contemplative koto + heartbeat taiko
    add_mono(L, R, 3.82, wind_whoosh(0.55, 380.0, 0.45), pan=0.0, gain=0.20)
    add_mono(L, R, 4.08, koto_pluck(2.4, 293.66), pan=-0.12, gain=0.14)              # D4
    add_mono(L, R, 5.15, taiko_hit(0.9, 105.0, 44.0, decay=0.38), pan=0.0, gain=0.22)  # stern lock beat!
    add_mono(L, R, 6.20, koto_pluck(2.2, 196.00), pan=0.18, gain=0.12)               # G3

    # 5. Shot 3 cut (t = 8.00 s): taut breeze swell + staff lift whoosh -> EXACT IMPACT at f=268 (t = 8.933 s)!
    add_mono(L, R, 7.85, wind_whoosh(0.55, 460.0, 0.45), pan=0.0, gain=0.22)
    add_mono(L, R, 8.42, wind_whoosh(0.52, 580.0, 0.65), pan=0.15, gain=0.24)  # staff lift air cut

    t_impact = 268.0 / 30.0  # 8.9333 s — frame-accurate sync with camera flip-kick & burst!
    add_mono(L, R, t_impact, wood_staff_slam(1.5), pan=0.08, gain=0.72)
    add_mono(L, R, t_impact + 0.012, khakkhara_rings(2.5), pan=0.14, gain=0.52)
    add_mono(L, R, t_impact + 0.04, temple_bowl(3.0, 146.83, decay=2.4), pan=-0.08, gain=0.22)  # deep D3 resolve!

    # Soft master limiter & 16-bit stereo WAV export
    peak = max(max(abs(x) for x in L), max(abs(x) for x in R), 1e-6)
    norm = min(1.0, 0.88 / peak)
    with wave.open(out_wav, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        frames = bytearray(N * 4)
        for i in range(N):
            sl = int(round(clamp(math.tanh(L[i] * norm * 1.12)) * 32767))
            sr = int(round(clamp(math.tanh(R[i] * norm * 1.12)) * 32767))
            struct.pack_into("<hh", frames, i * 4, sl, sr)
        wf.writeframes(frames)
    print(f"Wrote {out_wav} ({DUR:.2f}s, {SR}Hz stereo, peak_pre={peak:.3f})")


if __name__ == "__main__":
    main()
