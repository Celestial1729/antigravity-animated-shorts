#!/usr/bin/env python3
"""Synthesize original 105-second Victorian Royal Navy fife-and-brass score,
frame-accurate battle/comedy SFX, harbour ambience, and voice-ducked stereo mix
for 'The 38-Minute War' (Anglo-Zanzibar War, 1896).

Reads:  out/voice.wav (48 kHz mono, 105.00 s), out/words.json
Writes: out/mix_105s.wav (48 kHz stereo 16-bit PCM, exact 105.000 s)
"""
import json
import math
import wave
from pathlib import Path
import numpy as np

SR = 48000
DUR = 105.0
N = int(SR * DUR)
FPS = 24.0
ROOT = Path(__file__).resolve().parent.parent


def f2s(frame: float) -> int:
    return max(0, min(N, int(round((frame / FPS) * SR))))


def load_voice(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        assert w.getframerate() == SR, f"Expected {SR} Hz, got {w.getframerate()}"
        raw = w.readframes(w.getnframes())
    data = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    if len(data) < N:
        data = np.pad(data, (0, N - len(data)))
    return data[:N]


def one_pole_lp(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    """Fast vectorized block-approximated / scipy-free low-pass via FFT for long signals."""
    freqs = np.fft.rfftfreq(len(x), d=1.0 / SR)
    H = 1.0 / np.sqrt(1.0 + (freqs / cutoff_hz) ** 4)
    return np.fft.irfft(np.fft.rfft(x) * H, n=len(x))


def bandpass(x: np.ndarray, lo_hz: float, hi_hz: float) -> np.ndarray:
    freqs = np.fft.rfftfreq(len(x), d=1.0 / SR)
    H = (1.0 / np.sqrt(1.0 + (lo_hz / np.maximum(freqs, 1.0)) ** 4)) * (
        1.0 / np.sqrt(1.0 + (freqs / hi_hz) ** 4)
    )
    H[0] = 0.0
    return np.fft.irfft(np.fft.rfft(x) * H, n=len(x))


def add_stereo(L: np.ndarray, R: np.ndarray, start: int, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0):
    """Mix mono signal into stereo buffers L/R at sample offset start with equal-power pan (-1..+1)."""
    if start >= N or len(sig) == 0:
        return
    if start < 0:
        sig = sig[-start:]
        start = 0
    end = min(N, start + len(sig))
    s = sig[: end - start] * gain
    theta = (pan + 1.0) * (math.pi / 4.0)
    L[start:end] += s * math.cos(theta)
    R[start:end] += s * math.sin(theta)


def midi_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def synth_fife(freq: float, dur: float) -> np.ndarray:
    """Airy wooden Victorian naval fife tone with soft breath chiff and gentle vibrato."""
    n = max(1, int(SR * dur))
    t = np.arange(n) / SR
    vib = 1.0 + 0.0045 * np.sin(2.0 * math.pi * 5.6 * t) * np.minimum(1.0, t / 0.12)
    ph = 2.0 * math.pi * np.cumsum(freq * vib) / SR
    sig = 0.72 * np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    rng = np.random.default_rng(int(freq * 100) & 0xFFFF)
    chiff = bandpass(rng.standard_normal(n), 1800, 4800) * np.exp(-t / 0.035) * 0.14
    env = np.minimum(1.0, t / 0.018) * np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.035)) * np.exp(-t * 1.1)
    return (sig + chiff) * env


def synth_brass(freq: float, dur: float) -> np.ndarray:
    """Warm Royal Navy brass horn / bugle note with soft harmonic bloom."""
    n = max(1, int(SR * dur))
    t = np.arange(n) / SR
    ph = 2.0 * math.pi * freq * t
    bright = np.minimum(1.0, t / 0.045)
    sig = (
        0.55 * np.sin(ph)
        + 0.30 * bright * np.sin(2 * ph)
        + 0.15 * bright * np.sin(3 * ph)
        + 0.07 * bright * np.sin(4 * ph)
    )
    env = np.minimum(1.0, t / 0.025) * np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.05))
    return sig * env


def synth_pluck(freq: float, dur: float) -> np.ndarray:
    """Crisp pizzicato / upright bass / harpsichord pluck."""
    n = max(1, int(SR * dur))
    t = np.arange(n) / SR
    ph = 2.0 * math.pi * freq * t
    sig = 0.65 * np.sin(ph) + 0.25 * np.sin(2 * ph) * np.exp(-t * 9.0) + 0.10 * np.sin(3 * ph) * np.exp(-t * 14.0)
    env = np.minimum(1.0, t / 0.005) * np.exp(-t / max(0.08, dur * 0.42))
    return sig * env


def synth_snare(rng: np.random.Generator, accent: float = 1.0) -> np.ndarray:
    """Crisp Victorian military marching snare tap."""
    n = int(SR * 0.14)
    t = np.arange(n) / SR
    noise = bandpass(rng.standard_normal(n), 1100, 6200) * np.exp(-t / 0.032)
    body = np.sin(2.0 * math.pi * (195.0 - 40.0 * np.minimum(1.0, t / 0.04)) * t) * np.exp(-t / 0.028)
    return (0.72 * noise + 0.45 * body) * accent


def synth_timpani(freq: float = 98.0) -> np.ndarray:
    n = int(SR * 0.45)
    t = np.arange(n) / SR
    f_env = freq * (1.0 + 0.18 * np.exp(-t / 0.025))
    ph = 2.0 * math.pi * np.cumsum(f_env) / SR
    return (0.85 * np.sin(ph) + 0.20 * np.sin(1.5 * ph) * np.exp(-t / 0.09)) * np.exp(-t / 0.16)


def synth_cannon(rng: np.random.Generator, heavy: float = 1.0) -> np.ndarray:
    """Thunderous naval cannon blast: sub-bass thump + supersonic crack + rolling harbour echo."""
    dur = 1.45 if heavy >= 1.0 else 1.0
    n = int(SR * dur)
    t = np.arange(n) / SR
    # Sub-bass 75 -> 36 Hz cannon chest punch
    f_sub = 36.0 + 68.0 * np.exp(-t / 0.055)
    ph = 2.0 * math.pi * np.cumsum(f_sub) / SR
    sub = np.sin(ph) * np.exp(-t / (0.28 * heavy))
    # Mid-crack & black-powder blast roar
    raw = rng.standard_normal(n)
    crack = bandpass(raw, 400, 3200) * np.exp(-t / 0.055)
    roar = one_pole_lp(raw, 340.0) * np.exp(-t / (0.38 * heavy))
    # Harbour reflection tail
    echo = np.zeros(n)
    dly = int(0.18 * SR)
    echo[dly:] = roar[:-dly] * 0.36
    sig = 0.85 * sub + 0.62 * crack + 0.95 * roar + echo
    return np.tanh(sig * 1.4) * heavy


def synth_tick(hi: bool = True) -> np.ndarray:
    """Crisp brass Victorian pocket-watch tick / tock."""
    n = int(SR * 0.055)
    t = np.arange(n) / SR
    f = 3350.0 if hi else 2680.0
    sig = (np.sin(2.0 * math.pi * f * t) + 0.45 * np.sin(2.0 * math.pi * f * 1.47 * t)) * np.exp(-t / 0.008)
    return sig


def synth_splash(rng: np.random.Generator) -> np.ndarray:
    """Massive sinking yacht splash + turbulent foam wash."""
    n = int(SR * 2.2)
    t = np.arange(n) / SR
    raw = rng.standard_normal(n)
    plunge = one_pole_lp(raw, 480.0) * np.exp(-t / 0.25) * np.minimum(1.0, t / 0.02)
    spray = bandpass(raw, 700, 5200) * np.exp(-t / 0.65) * np.minimum(1.0, t / 0.03)
    # Rising water-bubble glugs
    bub = np.zeros(n)
    for k in range(10):
        st = int((0.18 + k * 0.14) * SR)
        bn = int(0.08 * SR)
        if st + bn < n:
            bt = np.arange(bn) / SR
            bf = (240.0 + k * 35.0) * (1.0 + 0.85 * (bt / 0.08))
            bub[st : st + bn] += np.sin(2.0 * math.pi * np.cumsum(bf) / SR) * np.sin(math.pi * bt / 0.08) * 0.16
    return np.tanh((0.85 * plunge + 0.72 * spray + bub) * 1.1)


def synth_tiny_pop() -> np.ndarray:
    """Comical dainty little 'pew / cork-pop!' for wooden yacht HHS Glasgow's tiny cannon."""
    n = int(SR * 0.18)
    t = np.arange(n) / SR
    f = 420.0 + 520.0 * np.exp(-t / 0.022)
    pop = np.sin(2.0 * math.pi * np.cumsum(f) / SR) * np.exp(-t / 0.025)
    ping = np.sin(2.0 * math.pi * 1480.0 * t) * np.exp(-t / 0.065) * 0.35
    return pop + ping


def synth_train_whistle(rng: np.random.Generator, dur: float = 1.65) -> np.ndarray:
    """Iconic multi-chime Victorian steam locomotive whistle + steam hiss."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    # Classic minor-6th / diminished-chord steam whistle (F#4, A4, C5, D#5)
    sig = np.zeros(n)
    for f, a in [(370.0, 0.40), (440.0, 0.32), (523.25, 0.28), (622.25, 0.22)]:
        ph = 2.0 * math.pi * f * (1.0 - 0.015 * np.exp(-t / 0.08)) * t
        sig += a * (np.sin(ph) + 0.28 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph))
    hiss = bandpass(rng.standard_normal(n), 1800, 6500) * 0.16
    # Two classic blasts: WHOOO - WHOOOOO!
    env = np.zeros(n)
    for a, b in [(0.0, 0.48), (0.62, dur)]:
        m = (t >= a) & (t <= b)
        u = (t[m] - a) / max(0.01, b - a)
        env[m] = np.minimum(1.0, u / 0.09) * np.minimum(1.0, (1.0 - u) / 0.16)
    return (sig + hiss) * env


def synth_kaching() -> np.ndarray:
    """Crisp vintage brass cash-register bell + spring drawer chime for the 500-shell ammo bill punchline!"""
    n = int(SR * 0.95)
    t = np.arange(n) / SR
    # Metallic spring click at 0.0s, bright gleaming bell at 0.08s
    click = np.sin(2.0 * math.pi * 1600 * t) * np.exp(-t / 0.01) * 0.4
    bt = np.maximum(0.0, t - 0.075)
    bm = (t >= 0.075).astype(np.float64)
    bell = bm * (
        0.65 * np.sin(2.0 * math.pi * 2349.0 * bt) * np.exp(-bt / 0.38)
        + 0.35 * np.sin(2.0 * math.pi * 4698.0 * bt) * np.exp(-bt / 0.22)
        + 0.22 * np.sin(2.0 * math.pi * 3520.0 * bt) * np.exp(-bt / 0.28)
    )
    return click + bell


def synth_teacup_clink() -> np.ndarray:
    n = int(SR * 0.35)
    t = np.arange(n) / SR
    return (
        0.6 * np.sin(2.0 * math.pi * 4120.0 * t) * np.exp(-t / 0.08)
        + 0.4 * np.sin(2.0 * math.pi * 5890.0 * t) * np.exp(-t / 0.05)
    )


def synth_paper_rustle(rng: np.random.Generator, dur: float = 0.32) -> np.ndarray:
    n = int(SR * dur)
    t = np.arange(n) / SR
    env = np.sin(math.pi * t / dur) ** 1.3
    return bandpass(rng.standard_normal(n), 1400, 6800) * env


def synth_wood_crunch(rng: np.random.Generator) -> np.ndarray:
    n = int(SR * 0.65)
    t = np.arange(n) / SR
    raw = rng.standard_normal(n)
    snaps = np.zeros(n)
    for k in [0.02, 0.09, 0.17, 0.26, 0.38]:
        snaps += np.exp(-np.abs(t - k) / 0.012)
    return bandpass(raw, 250, 3200) * snaps * np.exp(-t / 0.32)


def main():
    voice = load_voice(ROOT / "out" / "voice.wav")
    rng = np.random.default_rng(18960827)

    music_L = np.zeros(N, dtype=np.float64)
    music_R = np.zeros(N, dtype=np.float64)
    sfx_L = np.zeros(N, dtype=np.float64)
    sfx_R = np.zeros(N, dtype=np.float64)

    # ---- 1. CONTINUOUS TROPICAL HARBOUR WAVES AMBIENCE ----
    t_all = np.arange(N) / SR
    raw_amb = rng.standard_normal(N)
    waves = one_pole_lp(raw_amb, 420.0) * (0.55 + 0.45 * np.sin(2.0 * math.pi * 0.16 * t_all))
    breeze = bandpass(rng.standard_normal(N), 500, 1800) * (0.4 + 0.3 * np.sin(2.0 * math.pi * 0.11 * t_all + 1.2))
    # Fade out ambience smoothly at start/end
    amb_env = np.minimum(1.0, t_all / 0.6) * np.minimum(1.0, (DUR - t_all) / 1.2)
    sfx_L += (waves * 0.048 + breeze * 0.014) * amb_env
    sfx_R += (np.roll(waves, 900) * 0.048 + np.roll(breeze, 1200) * 0.014) * amb_env

    # ---- 2. ORIGINAL VICTORIAN ROYAL NAVY FIFE-AND-BRASS MARCH SCORE (114 BPM) ----
    beat = 60.0 / 114.0  # 0.5263 s/beat

    # G-major jaunty naval march motif (8-beat phrase) & tense minor bridge
    motif_maj = [
        (0.0, 67, 0.48), (0.5, 71, 0.48), (1.0, 74, 0.72), (1.75, 76, 0.24),
        (2.0, 74, 0.48), (2.5, 71, 0.48), (3.0, 69, 0.90),
        (4.0, 71, 0.48), (4.5, 74, 0.48), (5.0, 79, 0.72), (5.75, 78, 0.24),
        (6.0, 76, 0.48), (6.5, 74, 0.48), (7.0, 74, 0.90),
    ]
    bass_maj = [(0, 43), (1, 50), (2, 47), (3, 45), (4, 43), (5, 50), (6, 48), (7, 50)]
    motif_tense = [
        (0.0, 67, 0.48), (0.5, 70, 0.48), (1.0, 74, 0.90), (2.0, 72, 0.48), (2.5, 70, 0.48), (3.0, 69, 0.90),
        (4.0, 67, 0.48), (4.5, 70, 0.48), (5.0, 75, 0.70), (5.75, 74, 0.24), (6.0, 72, 0.48), (6.5, 70, 0.48), (7.0, 69, 0.90),
    ]
    bass_tense = [(0, 43), (1, 50), (2, 46), (3, 45), (4, 43), (5, 48), (6, 46), (7, 45)]

    # Render musical phrases from 0.2s to 103.5s, dynamically matched to each Act!
    cur_t = 0.20
    bar_idx = 0
    while cur_t < 102.2:
        f_cur = cur_t * FPS
        # Quiet tension pause during 9:00->9:02 pocket watch (f=1118..1182) & 9:40 cease-fire (f=1998..2092)
        if (1110 <= f_cur < 1184) or (1995 <= f_cur < 2088):
            cur_t += beat * 2
            continue

        is_hook_tea = 112 <= f_cur < 237
        is_battle = (1184 <= f_cur < 1680) or (1762 <= f_cur < 1904)
        is_sneaky = 2090 <= f_cur < 2281
        is_finale = f_cur >= 2281

        if is_hook_tea:
            # Posh light plucked teacup cadence
            for off, m in [(0.0, 67), (0.5, 71), (1.0, 74), (1.5, 79), (2.0, 78), (2.5, 74), (3.0, 71), (3.5, 67)]:
                st = int((cur_t + off * beat) * SR)
                add_stereo(music_L, music_R, st, synth_pluck(midi_hz(m), 0.36), 0.20, 0.22 if off % 1 else -0.22)
            cur_t += beat * 4
            continue

        if is_sneaky:
            # Playful tip-toe pizzicato bass for the German Consulate boat-carry!
            for off, m in [(0.0, 55), (0.5, 58), (1.0, 62), (1.5, 61), (2.0, 60), (2.5, 58), (3.0, 55), (3.5, 50)]:
                st = int((cur_t + off * beat) * SR)
                add_stereo(music_L, music_R, st, synth_pluck(midi_hz(m), 0.24), 0.24, -0.18 if off % 1 else 0.18)
                if off % 1 == 0:
                    add_stereo(music_L, music_R, st, synth_snare(rng, 0.45), 0.08, 0.15)
            cur_t += beat * 4
            continue

        mel = motif_tense if is_battle else motif_maj
        bas = bass_tense if is_battle else bass_maj

        for off, m, d in mel:
            t_note = cur_t + off * beat
            if t_note >= 102.6:
                break
            st = int(t_note * SR)
            if is_battle:
                add_stereo(music_L, music_R, st, synth_brass(midi_hz(m - 12), d * beat), 0.22, -0.25)
            else:
                add_stereo(music_L, music_R, st, synth_fife(midi_hz(m), d * beat), 0.18 if not is_finale else 0.22, 0.25)
                if bar_idx % 2 == 1 or is_finale:
                    add_stereo(music_L, music_R, st, synth_brass(midi_hz(m - 12), d * beat), 0.11, -0.25)

        for off, m in bas:
            t_note = cur_t + off * beat
            if t_note >= 102.6:
                break
            st = int(t_note * SR)
            add_stereo(music_L, music_R, st, synth_pluck(midi_hz(m), 0.45), 0.22, -0.12)
            # Crisp military marching snare & timpani pulse
            if off % 2 == 0:
                add_stereo(music_L, music_R, st, synth_timpani(midi_hz(m)), 0.20 if is_battle else 0.13, 0.0)
            else:
                add_stereo(music_L, music_R, st, synth_snare(rng, 1.0 if is_battle else 0.72), 0.12, 0.18)
            add_stereo(music_L, music_R, st + int(0.5 * beat * SR), synth_snare(rng, 0.42), 0.07, 0.18)

        cur_t += beat * 8
        bar_idx += 1

    # Warm final resolving G-major nautical chord at 102.6s -> 104.8s
    for m, pan in [(43, 0.0), (55, -0.3), (59, 0.3), (62, -0.15), (67, 0.15)]:
        add_stereo(music_L, music_R, int(102.6 * SR), synth_brass(midi_hz(m), 2.1) * np.exp(-np.arange(int(SR * 2.1)) / (SR * 0.9)), 0.14, pan)
    add_stereo(music_L, music_R, int(102.6 * SR), synth_timpani(midi_hz(43)), 0.24, 0.0)

    # ---- 3. FRAME-ACCURATE STORY & BATTLE SFX ----
    # Shot 1a Hook: distant warship cannon volleys (f=28, 56, 84)
    for cf, pan in [(28, -0.3), (56, 0.25), (84, -0.15)]:
        add_stereo(sfx_L, sfx_R, f2s(cf), synth_cannon(rng, 0.75), 0.38, pan)
    # Shot 1b Hook: dainty porcelain teacup clink (f=138) + soft white-flash whoosh (f=230)
    add_stereo(sfx_L, sfx_R, f2s(138), synth_teacup_clink(), 0.42, 0.2)
    whoosh_n = int(SR * 0.42)
    wt = np.arange(whoosh_n) / SR
    whoosh = bandpass(rng.standard_normal(whoosh_n), 350, 2600) * np.sin(math.pi * wt / 0.42) ** 1.5
    add_stereo(sfx_L, sfx_R, f2s(230), whoosh, 0.30, 0.0)

    # Shot 3: Khalid tosses away treaty parchment (f=485)
    add_stereo(sfx_L, sfx_R, f2s(485), synth_paper_rustle(rng, 0.35), 0.42, 0.25)

    # Shot 4b: 5 Royal Navy warships deep foghorn/brass swell (f=706)
    add_stereo(sfx_L, sfx_R, f2s(706), synth_brass(midi_hz(43), 1.4), 0.25, -0.2)
    add_stereo(sfx_L, sfx_R, f2s(706), synth_brass(midi_hz(50), 1.4), 0.18, 0.2)

    # Shot 6: Khalid smug wax-sealed note snap (f=1066)
    add_stereo(sfx_L, sfx_R, f2s(1066), synth_paper_rustle(rng, 0.24), 0.45, 0.2)

    # Shot 7a: 9:00 -> 9:02 AM crisp brass pocket-watch ticks + tense snare roll into broadside!
    for k, tf in enumerate(range(1122, 1180, 12)):
        add_stereo(sfx_L, sfx_R, f2s(tf), synth_tick(k % 2 == 0), 0.44, 0.0)
    for k in range(18):
        rf = 1152 + k * 1.7
        add_stereo(sfx_L, sfx_R, f2s(rf), synth_snare(rng, 0.35 + 0.65 * (k / 18.0)), 0.16, 0.0)

    # Shot 7b: 9:02 AM ALL FIVE WARSHIPS FIRE AT ONCE! (f=1184..)
    for cf, heavy, pan in [(1184, 1.25, -0.35), (1186, 1.15, 0.35), (1192, 1.0, -0.1), (1202, 1.1, 0.25), (1214, 1.0, -0.25), (1224, 0.95, 0.15)]:
        add_stereo(sfx_L, sfx_R, f2s(cf), synth_cannon(rng, heavy), 0.56, pan)

    # Shot 7c: Shore bronze cannon flattened & wooden palace balconies erupt into flames (f=1244)
    add_stereo(sfx_L, sfx_R, f2s(1244), synth_cannon(rng, 1.1), 0.50, -0.2)
    add_stereo(sfx_L, sfx_R, f2s(1246), synth_wood_crunch(rng), 0.52, 0.15)
    # Roaring palace fire crackle bed during Shot 7c (f=1246..1336) & Shot 10b (f=1762..1904)
    for a_f, b_f, vol in [(1246, 1336, 0.22), (1762, 1904, 0.16)]:
        fn = f2s(b_f) - f2s(a_f)
        ft = np.arange(fn) / SR
        roar = bandpass(rng.standard_normal(fn), 180, 1200) * 0.45
        crk = bandpass(rng.standard_normal(fn) * (rng.random(fn) > 0.996), 2200, 7500) * 2.5
        fenv = np.minimum(1.0, ft / 0.15) * np.minimum(1.0, (fn / SR - ft) / 0.25)
        add_stereo(sfx_L, sfx_R, f2s(a_f), (roar + crk) * fenv, vol, 0.0)

    # Shot 8: Khalid sprinting full-tilt down sandy alley (comical fast footsteps!)
    for k in range(14):
        add_stereo(sfx_L, sfx_R, f2s(1340 + k * 6.5), synth_snare(rng, 0.35), 0.16, -0.3 + 0.6 * (k / 14.0))

    # Shot 9: 9:05 AM — Little wooden Glasgow tiny "pop!" (f=1484) -> HMS St George KABOOM (f=1554) -> GIANT SPLASH (f=1560)!
    add_stereo(sfx_L, sfx_R, f2s(1484), synth_tiny_pop(), 0.58, -0.25)
    add_stereo(sfx_L, sfx_R, f2s(1554), synth_cannon(rng, 1.35), 0.62, 0.2)
    add_stereo(sfx_L, sfx_R, f2s(1560), synth_splash(rng), 0.52, -0.1)

    # Shot 10a: Cheeky little brass bell ding on "one British sailor lightly wounded" (f=1718)
    add_stereo(sfx_L, sfx_R, f2s(1718), synth_teacup_clink(), 0.36, 0.0)

    # Shot 11: Golden-Sunset Analogy — Classic steam train whistle + rhythmic iron chug + slingshot twang!
    add_stereo(sfx_L, sfx_R, f2s(1908), synth_train_whistle(rng, 1.75), 0.34, 0.1)
    for k in range(14):
        ch_n = int(SR * 0.14)
        ch_t = np.arange(ch_n) / SR
        chug = bandpass(rng.standard_normal(ch_n), 400, 2600) * np.exp(-ch_t / 0.045)
        add_stereo(sfx_L, sfx_R, f2s(1910 + k * 6.0), chug, 0.18, -0.25 if k % 2 else 0.25)
    # Tiny rubber-band slingshot twang (f=1956)
    tw_n = int(SR * 0.28)
    tw_t = np.arange(tw_n) / SR
    twang = np.sin(2.0 * math.pi * (280.0 + 180.0 * np.sin(18 * tw_t)) * tw_t) * np.exp(-tw_t / 0.09)
    add_stereo(sfx_L, sfx_R, f2s(1956), twang, 0.34, -0.15)

    # Shot 12: 9:40 AM pocket watch rapid sweep ticks -> Royal Navy cease-fire bugle call (f=2036)!
    for k, tf in enumerate(range(2000, 2034, 6)):
        add_stereo(sfx_L, sfx_R, f2s(tf), synth_tick(k % 2 == 0), 0.36, 0.0)
    for off, m, d in [(0.0, 67, 0.22), (0.24, 72, 0.22), (0.48, 76, 0.28), (0.78, 79, 0.85)]:
        add_stereo(sfx_L, sfx_R, f2s(2036) + int(off * SR), synth_brass(midi_hz(m), d), 0.34, 0.0)

    # Shot 13: German sailors marching boat off consulate sand -> gentle boat splash in water (f=2260)
    for k in range(10):
        add_stereo(sfx_L, sfx_R, f2s(2140 + k * 11), synth_timpani(110.0), 0.10, -0.2 if k % 2 else 0.2)
    add_stereo(sfx_L, sfx_R, f2s(2260), synth_splash(rng)[: int(SR * 0.9)], 0.24, 0.1)

    # Shot 14 Twist: Unfurling ammo invoice paper zip (f=2302) -> Vintage cash-register KA-CHING! (f=2340)
    add_stereo(sfx_L, sfx_R, f2s(2302), synth_paper_rustle(rng, 0.42), 0.48, -0.15)
    add_stereo(sfx_L, sfx_R, f2s(2340), synth_kaching(), 0.56, 0.15)

    # ---- 4. SMOOTH VOICE-ENVELOPE SIDECHAIN DUCKING ----
    # Compute smooth RMS speech activity envelope (20 ms frames interpolated cleanly)
    hop = int(SR * 0.02)
    n_blocks = N // hop + 1
    env_b = np.zeros(n_blocks, dtype=np.float64)
    for i in range(n_blocks):
        seg = voice[i * hop : min(N, (i + 1) * hop)]
        if len(seg):
            env_b[i] = math.sqrt(float(np.mean(seg * seg)))
    # Smooth with fast attack (0.45), gentle release (0.14) so music dips smoothly under words and rises in pauses
    sm = np.zeros_like(env_b)
    cur = 0.0
    for i in range(n_blocks):
        a = 0.48 if env_b[i] > cur else 0.14
        cur = cur + a * (env_b[i] - cur)
        sm[i] = cur
    speech_env = np.interp(np.arange(N), np.arange(n_blocks) * hop, sm)
    duck_k = np.clip(speech_env / 0.045, 0.0, 1.0)
    # Duck music ~10 dB when voice speaks (1.0 -> 0.30), SFX ~3 dB (1.0 -> 0.72) so impacts still punch!
    music_gain = 0.82 * (1.0 - 0.68 * duck_k)
    sfx_gain = 0.90 * (1.0 - 0.26 * duck_k)

    # Final stereo master mix: Voice centered & crisp, Music + SFX stereo balanced
    out_L = voice * 0.88 + music_L * music_gain + sfx_L * sfx_gain
    out_R = voice * 0.88 + music_R * music_gain + sfx_R * sfx_gain

    # Gentle soft-knee limiter & normalize to -1.0 dBFS (0.891)
    peak = max(float(np.max(np.abs(out_L))), float(np.max(np.abs(out_R))), 1e-6)
    if peak > 0.92:
        out_L = np.tanh(out_L * (0.95 / peak)) * 0.95
        out_R = np.tanh(out_R * (0.95 / peak)) * 0.95
    peak2 = max(float(np.max(np.abs(out_L))), float(np.max(np.abs(out_R))), 1e-6)
    scale = 0.891 / peak2
    out_L *= scale
    out_R *= scale

    # Interleave 16-bit PCM stereo WAV
    inter = np.empty(N * 2, dtype=np.int16)
    inter[0::2] = np.clip(np.round(out_L * 32767.0), -32768, 32767).astype(np.int16)
    inter[1::2] = np.clip(np.round(out_R * 32767.0), -32768, 32767).astype(np.int16)

    out_path = ROOT / "out" / "mix_105s.wav"
    with wave.open(str(out_path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(inter.tobytes())

    rms_db = 20.0 * math.log10(math.sqrt(float(np.mean(0.5 * (out_L**2 + out_R**2)))) + 1e-12)
    peak_db = 20.0 * math.log10(max(float(np.max(np.abs(out_L))), float(np.max(np.abs(out_R)))) + 1e-12)
    print(f"Wrote {out_path} ({DUR:.3f}s stereo 48kHz, peak={peak_db:.2f} dBFS, RMS={rms_db:.2f} dBFS)")


if __name__ == "__main__":
    main()
