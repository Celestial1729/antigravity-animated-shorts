// 12-second (360-frame, 30 fps) timeline for "Warrior Monk on a Moonlit Wooden Bridge".
// Follows the exact camera grammar from SKILL.md / templates/bridge/story.ts:
//   - Hard cuts on big reframes (Shot 1 -> Shot 2 -> Shot 3)
//   - Smoothstep glides and continuous subtle push-ins (zero static holds >= 4 f)
//   - 7-frame decaying flip-kick camera shake on the staff plant impact (frame 268)
//   - Thin-lens DOF focused on the monk's eyes for the close-up beat
import type { LightMode } from "./lights";

export const FPS = 30;
export const TOTAL = 360; // 12.0 seconds @ 30 fps
export const D0 = 4.2;    // bank top height above water y = 0 (m)
export const HALF = 16.0; // bridge span z = -16 .. +16 (32 m)
export const ARCH_H = 1.55; // arch rise at mid-span z = 0 (m)
export const DECK_W = 4.2;  // deck width x = -2.1 .. +2.1 (m)
export const IMPACT_F = 268; // 8.93 s: monk slams ringed staff onto planks

export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

/** Smooth arched bridge deck height at z; flat at D0 on both banks (|z| >= HALF). */
export const deckY = (z: number) => {
  if (Math.abs(z) >= HALF) return D0;
  const c = Math.max(0, Math.cos((Math.PI * z) / (2 * HALF)));
  return D0 + ARCH_H * Math.pow(c, 1.35);
};

/** Bridge deck slope dy/dz for placing posts/lanterns cleanly. */
export const deckSlope = (z: number) => (deckY(z + 0.05) - deckY(z - 0.05)) / 0.1;

export const MONK_POS: V3 = [0, deckY(0), 0]; // standing squarely at bridge crest

// ---------------- shots ----------------
export type ShotDef = {
  id: number;
  a: number;
  b: number;
  light: LightMode;
  sunAz: number;
  sunEl: number;
  moonInSky: boolean;
};

export const SHOTS: ShotDef[] = [
  // Shot 1 (0.0 - 4.0s): Establishing 3/4 moonlit bridge glide across river toward lone warrior monk + full moon in upper-right
  { id: 1, a: 0, b: 120, light: "moon", sunAz: 9, sunEl: 13.5, moonInSky: true },
  // Shot 2 (4.0 - 8.0s): Intimate 3/4 medium close-up with thin-lens DOF (eyes in focus, lanterns bokeh)
  { id: 2, a: 120, b: 240, light: "moon", sunAz: -42, sunEl: 30, moonInSky: false },
  // Shot 3 (8.0 - 12.0s): Low heroic corridor view -> staff strike impact (f 268) -> crane reveal against full moon cleanly inside upper-right sky!
  { id: 3, a: 240, b: TOTAL, light: "moon", sunAz: 6.5, sunEl: 13.5, moonInSky: true },
];

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];

// ---------------- monk acting & animation state ----------------
export type MonkState = {
  expr: "neutral" | "stern";
  look: number;      // -1..+1 eye look
  blink: number;     // 0 open .. 1 shut (4-frame blink across expression swap)
  staffLift: number; // 0 planted solidly on planks .. 1 raised before strike
  stance: number;    // 0 calm guard .. 1 wide braced martial stance
  tilt: number;      // subtle body lean (deg)
  headTilt: number;  // subtle head tilt (deg)
  wind: number;      // continuous breeze phase for robe & sash flutter
  ringShake: number; // 0..1 vibration of staff rings right after impact
};

const LID = [0.5, 1, 1, 0.5];
const BLINK_AT = [56, 155, 298]; // natural blinks; f 155 hides the neutral -> stern expression swap!

export const monkStateAt = (f: number): MonkState => {
  const t = f / FPS;
  let blink = 0;
  for (const bf of BLINK_AT) {
    const k = f - bf;
    if (k >= 0 && k < 4) { blink = LID[k]; break; }
  }
  const expr = f >= 157 ? "stern" : "neutral";
  // Gaze: scans right slightly in opening & early CU, snaps locked forward right after the f 155 blink
  const look = f < 156 ? 0.55 - 0.15 * Math.sin(t * 0.8) : 0.0;
  // Staff lift & strike in Shot 3: lifts f 246..260, decisive slam f 260..268 (impact at f 268!)
  let staffLift = 0;
  if (f >= 246 && f < 260) {
    staffLift = glide((f - 246) / 14);
  } else if (f >= 260 && f < IMPACT_F) {
    const u = (f - 260) / (IMPACT_F - 260);
    staffLift = 1 - u * u * u; // snappy accelerating slam down to exact plank surface!
  }
  const stance = f < 240 ? 0.15 : 0.15 + 0.85 * glide((f - 242) / 18);
  const tilt = f < 120 ? 0.8 * Math.sin(t * 1.1)
    : f < 240 ? -1.0 * glide((f - 156) / 20)
    : -2.2 * staffLift + (f >= IMPACT_F ? 1.8 * Math.exp(-(f - IMPACT_F) / 7) : 0);
  const headTilt = f >= 157 && f < 240 ? -2.2 * glide((f - 157) / 16) : 0;
  const ringShake = f >= IMPACT_F ? Math.exp(-(f - IMPACT_F) / 14) : 0.12 * staffLift;
  return { expr, look, blink, staffLift, stance, tilt, headTilt, wind: t * 2.4, ringShake };
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type ShotCam = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => ShotCam };

const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: [a.pos[0] + (b.pos[0] - a.pos[0]) * k, a.pos[1] + (b.pos[1] - a.pos[1]) * k, a.pos[2] + (b.pos[2] - a.pos[2]) * k],
  look: [a.look[0] + (b.look[0] - a.look[0]) * k, a.look[1] + (b.look[1] - a.look[1]) * k, a.look[2] + (b.look[2] - a.look[2]) * k],
  fov: a.fov + (b.fov - a.fov) * k,
  roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: ShotCam): Cam => ({ fov: 40, roll: 0, ...c });
const pushK = (f: number, f0: number, rate: number) => Math.exp(-rate * Math.max(0, f - f0));
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): ShotCam => ({
  pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k],
  look,
  ...rest,
});

const MY = MONK_POS[1]; // deck crest y = 5.75 m

// Shot 1: Wide moonlit river + arched wooden bridge glide -> closer 3/4 view of monk
// Lens height stays well above rail top (~6.75 m) so bridge railing crosses legs, never torso/head!
const S1a = (f: number) => dolly([7.8, MY + 2.6, -16.8], [0.2, MY + 1.35, 0.2], pushK(f, 0, 0.0028), { fov: 44, roll: 0.01 });
const S1b = (f: number) => dolly([5.2, MY + 2.05, -10.8], [0.1, MY + 1.3, 0.0], pushK(f, 52, 0.0024), { fov: 40, roll: -0.025 });

// Shot 2: Intimate 3/4 Medium Close-Up on the warrior monk (DOF active, focus on eyes, full staff finial visible with margin!)
const S2a = (f: number) => dolly([1.55, MY + 1.56, -4.35], [0.08, MY + 1.44, 0.0], pushK(f, 120, 0.0018), { fov: 37, roll: -0.025 });
const S2b = (f: number) => dolly([1.28, MY + 1.58, -3.85], [0.06, MY + 1.48, 0.0], pushK(f, 168, 0.0018), { fov: 35, roll: 0.032 });

// Shot 3: Heroic low-angle corridor framing along bridge planks -> staff slam -> crane-out reveal against giant full moon
const S3a = (f: number) => dolly([-1.15, MY + 1.28, -5.25], [0.15, MY + 1.50, 0.0], pushK(f, 240, 0.002), { fov: 40, roll: -0.028 });
const S3b = (f: number) => dolly([-1.65, MY + 2.15, -8.9], [0.1, MY + 1.68, 0.5], pushK(f, 282, 0.0016), { fov: 44, roll: 0.02 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 42, dur: 48, s: S1b },
  ],
  2: [
    { f: 120, s: S2a },
    { f: 162, dur: 32, s: S2b }, // subtle roll & closer lock right after blink/stern beat
  ],
  3: [
    { f: 240, s: S3a },
    { f: 280, dur: 58, s: S3b }, // heroic crane-back after the staff impact!
  ],
};

// 7-frame decaying flip-kick camera shake on staff slam impact (same grammar as templates/bridge/story.ts)
const KICKS: { f: number; amp: number }[] = [{ f: IMPACT_F, amp: 0.055 }];

export const camAt = (id: number, f: number): Cam => {
  const keys = CAMS[id];
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  for (const k of KICKS) {
    const df = f - k.f;
    if (df >= 0 && df < 8) {
      const a = k.amp * (df % 2 ? -1 : 1) * Math.exp(-df / 2.6);
      cur = {
        ...cur,
        pos: [cur.pos[0] + a * 0.45, cur.pos[1] + a * 1.15, cur.pos[2]],
        look: [cur.look[0] + a * 0.25, cur.look[1] + a * 0.9, cur.look[2]],
        roll: cur.roll + a * 0.45,
      };
    }
  }
  return cur;
};

// ---------------- thin-lens DOF table ----------------
export type Dof = { cInf: number; focus?: (f: number) => V3 };
const MONK_EYES = (): V3 => [0, MY + 1.56, 0];

export const dofAt = (f: number): Dof => {
  if (f < 120) return { cInf: 0 }; // SKILL.md: establishing & wide shots stay sharp
  if (f < 240) return { cInf: 12.5, focus: MONK_EYES }; // crisp eyes, dreamy bokeh lanterns/pagoda in CU (1/3 of short)
  const t = glide((f - 278) / 34);
  return { cInf: 8.5 * (1 - t), focus: MONK_EYES }; // punchy focus on impact -> crisp wide reveal on crane-out
};
