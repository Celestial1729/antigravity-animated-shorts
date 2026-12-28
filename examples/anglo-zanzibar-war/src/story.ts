// 105-second (2,520-frame @ 24 fps) timeline for "The 38-Minute War" (Anglo-Zanzibar War, Aug 27, 1896).
// Every shot boundary and visual reaction is locked directly to out/words.json!
// Follows SKILL.md camera grammar:
//   - Hard cuts on big reframes; 4-frame white flash after hook (f = 237)
//   - Continuous push-ins and smootherstep glides (zero static holds >= 4 f)
//   - 7-frame decaying flip-kick camera shakes on the 9:02 AM broadside & HMS St George blast
//   - Thin-lens DOF on CU/MS beats (~1/3 of runtime), establishing & wides stay sharp
import type { V3 } from "./zanzibarBuild";
import { D0 } from "./zanzibarBuild";

export const FPS = 24;
export const TOTAL = 2520; // exact 105.00 s @ 24 fps
export const FLASH_AT = 237; // 4-frame white flash right after hook ("start to finish.")

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

export type LightKind = "day" | "golden";
export type ShotDef = {
  id: number;
  a: number;
  b: number;
  light: LightKind;
  sunAz: number;
  sunEl: number;
  palaceDamaged: boolean;
  palaceBurning: boolean;
  cannonWrecked: boolean;
};

// Exact shot frame boundaries generated from out/words.json!
export const SHOTS: ShotDef[] = [
  { id: 1,  a: 0,    b: 237,  light: "day",    sunAz: 65,  sunEl: 46, palaceDamaged: false, palaceBurning: true,  cannonWrecked: false }, // Hook: broadside & morning tea!
  { id: 2,  a: 237,  b: 429,  light: "day",    sunAz: 72,  sunEl: 48, palaceDamaged: false, palaceBurning: false, cannonWrecked: false }, // Setting: Stone Town, palace, Khalid
  { id: 3,  a: 429,  b: 628,  light: "day",    sunAz: 58,  sunEl: 44, palaceDamaged: false, palaceBurning: false, cannonWrecked: false }, // Takeover: skips treaty, climbs steps
  { id: 4,  a: 628,  b: 859,  light: "day",    sunAz: 70,  sunEl: 45, palaceDamaged: false, palaceBurning: false, cannonWrecked: false }, // Consul Cave CU -> 5 Royal Navy warships
  { id: 5,  a: 859,  b: 1060, light: "day",    sunAz: 64,  sunEl: 46, palaceDamaged: false, palaceBurning: false, cannonWrecked: false }, // Khalid's defenses: men, bronze gun, Glasgow
  { id: 6,  a: 1060, b: 1118, light: "day",    sunAz: -52, sunEl: 42, palaceDamaged: false, palaceBurning: false, cannonWrecked: false }, // Cocky refusal note CU (DOF!)
  { id: 7,  a: 1118, b: 1336, light: "day",    sunAz: 62,  sunEl: 44, palaceDamaged: false, palaceBurning: true,  cannonWrecked: false }, // 9:00 -> 9:02 AM BROADSIDE! (dynamic)
  { id: 8,  a: 1336, b: 1435, light: "day",    sunAz: 55,  sunEl: 40, palaceDamaged: true,  palaceBurning: true,  cannonWrecked: true  }, // Khalid bolts out the back door!
  { id: 9,  a: 1435, b: 1680, light: "day",    sunAz: 68,  sunEl: 46, palaceDamaged: true,  palaceBurning: true,  cannonWrecked: true  }, // 9:05 AM: Glasgow shoots St George -> SINKS!
  { id: 10, a: 1680, b: 1904, light: "day",    sunAz: 60,  sunEl: 42, palaceDamaged: true,  palaceBurning: true,  cannonWrecked: true  }, // Luckily (1 wounded) / Unluckily (500 shells)
  { id: 11, a: 1904, b: 1998, light: "golden", sunAz: 10,  sunEl: 11, palaceDamaged: true,  palaceBurning: false, cannonWrecked: true  }, // Analogy: wooden canoe vs 5 freight trains!
  { id: 12, a: 1998, b: 2093, light: "day",    sunAz: 74,  sunEl: 44, palaceDamaged: true,  palaceBurning: true,  cannonWrecked: true  }, // 9:40 AM: Red flag drops! 38 minutes flat!
  { id: 13, a: 2093, b: 2281, light: "day",    sunAz: 66,  sunEl: 45, palaceDamaged: true,  palaceBurning: false, cannonWrecked: true  }, // German Consulate: sailors carry Khalid in boat!
  { id: 14, a: 2281, b: 2520, light: "golden", sunAz: 145, sunEl: 24, palaceDamaged: true,  palaceBurning: false, cannonWrecked: true  }, // Twist: new Sultan handed 500-shell ammo bill!
];

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];

// Key narrative action frames synced to words.json
export const F_BROADSIDE = 1184; // "At nine-oh-two, all five warships fired at once"
export const F_SHORE_HIT = 1244; // "Within two minutes, the shore guns were flattened"
export const F_GLASGOW_POP = 1484; // "little wooden Glasgow shot straight at..."
export const F_STGEORGE_BLAST = 1554; // "Saint George fired once —"
export const F_UNLUCKILY = 1762; // Hard split inside Shot 10 ("Luckily..." -> "Unluckily...")
export const F_FLAG_DROP = 2036; // "At nine-forty, the red flag fell"

// ---------------- camera grammar ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type ShotCam = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => ShotCam };

const mixCam = (a: Cam, b: Cam, k: number): Cam => ({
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

const CAMS: Record<number, Key[]> = {
  // Shot 1: Wide harbour showing warships blasting blazing palace -> cut to Admiral sipping tea on open quarterdeck!
  1: [
    { f: 0, s: (f) => dolly([-30, 17.5, -58], [2, 5.8, 6], pushK(f, 0, 0.0022), { fov: 48, roll: -0.02 }) },
    { f: 112, cut: true, s: (f) => dolly([8.4, 4.95, -35.8], [8.1, 4.65, -31.6], pushK(f, 112, 0.0024), { fov: 38, roll: 0.025 }) }, // Admiral sipping tea!
  ],
  // Shot 2: Stone Town aerial -> waterfront palace promenade glide -> Khalid posing!
  2: [
    { f: 237, s: (f) => dolly([-16, 14.5, -14], [0, 8.5, 31], pushK(f, 237, 0.0022), { fov: 44 }) },
    { f: 330, dur: 42, s: (f) => dolly([4.2, D0 + 3.0, 14.5], [0, D0 + 2.2, 26.5], pushK(f, 330, 0.0025), { fov: 38, roll: -0.02 }) },
  ],
  // Shot 3: Palace entrance steps — Khalid skips treaty & marches up past guards!
  3: [
    { f: 429, s: (f) => dolly([3.6, D0 + 2.1, 21.0], [0, D0 + 2.0, 27.6], pushK(f, 429, 0.0022), { fov: 38, roll: 0.02 }) },
    { f: 525, dur: 36, s: (f) => dolly([-2.6, D0 + 2.4, 22.8], [0, D0 + 2.5, 28.5], pushK(f, 525, 0.0025), { fov: 36, roll: -0.025 }) },
  ],
  // Shot 4: Consul Basil Cave stern CU -> cut to dramatic 5-warship Royal Navy line!
  4: [
    { f: 628, s: (f) => dolly([23.6, D0 + 1.65, 16.5], [22.4, D0 + 1.55, 20.5], pushK(f, 628, 0.0022), { fov: 34, roll: -0.02 }) }, // Consul Cave CU
    { f: 705, cut: true, s: (f) => dolly([-30, 13.0, 8.0], [2, 5.5, -28.0], pushK(f, 705, 0.002), { fov: 46, roll: 0.015 }) }, // 5 warships!
    { f: 775, dur: 52, s: (f) => dolly([28, 12.5, 6.0], [-4, 5.5, -26.0], pushK(f, 775, 0.0022), { fov: 44, roll: -0.02 }) },
  ],
  // Shot 5: Khalid's arsenal — defenders & 17th-c bronze cannon -> pan out to tiny yacht Glasgow!
  5: [
    { f: 859, s: (f) => dolly([0.8, D0 + 2.45, 12.6], [-5.2, D0 + 1.45, 22.8], pushK(f, 859, 0.0024), { fov: 44, roll: -0.02 }) }, // Bronze cannon + defenders
    { f: 965, cut: true, s: (f) => dolly([-8.5, 4.8, 3.6], [1.5, 2.4, -6.5], pushK(f, 965, 0.0025), { fov: 42, roll: 0.025 }) }, // Yacht Glasgow!
  ],
  // Shot 6: Khalid cocky refusal note CU (centered cleanly between timber posts with harbor bokeh!)
  6: [
    { f: 1060, s: (f) => dolly([0.3, D0 + 5.75, 24.4], [-0.5, D0 + 5.55, 28.6], pushK(f, 1060, 0.003), { fov: 36, roll: 0.025 }) },
  ],
  // Shot 7: 9:00->9:02 pocket watch over harbour -> Broadside! -> Palace balconies blazing & cannon flattened!
  7: [
    { f: 1118, s: (f) => dolly([-14, 11.0, 2.0], [2, 6.0, -24.0], pushK(f, 1118, 0.0024), { fov: 44 }) }, // Ships poised
    { f: 1180, cut: true, s: (f) => dolly([-24, 11.5, -6.0], [2, 5.5, -24.0], pushK(f, 1180, 0.0028), { fov: 46, roll: -0.035 }) }, // BROADSIDE!
    { f: 1238, cut: true, s: (f) => dolly([-14.5, D0 + 5.5, 6.5], [-1.5, D0 + 5.6, 28.5], pushK(f, 1238, 0.0026), { fov: 48, roll: 0.03 }) }, // Palace blazing & shore gun flattened!
  ],
  // Shot 8: Khalid sprinting full-tilt out the back door down the sandy Stone Town alley!
  8: [
    { f: 1336, s: (f) => {
      const u = clamp01((f - 1336) / 99);
      const kx = -9.5 - u * 12.5;
      return dolly([kx + 2.2, D0 + 1.85, 50.8], [kx - 0.8, D0 + 1.35, 45.2], pushK(f, 1336, 0.002), { fov: 40, roll: -0.04 });
    } },
  ],
  // Shot 9: 9:05 AM — Little wooden Glasgow fires tiny puff at towering St George -> St George blasts -> Glasgow sinks!
  9: [
    { f: 1435, s: (f) => dolly([-6.5, 4.0, 2.2], [6.5, 4.2, -16.5], pushK(f, 1435, 0.0022), { fov: 44, roll: 0.02 }) }, // Glasgow vs St George
    { f: 1546, cut: true, s: (f) => dolly([-9.2, 5.6, 5.4], [1.5, 2.2, -6.5], pushK(f, 1546, 0.0022), { fov: 45, roll: -0.03 }) }, // Sinking splash & masts sticking out!
  ],
  // Shot 10: Luckily (British sailors + 1 bandaged petty officer on open quarterdeck) -> Unluckily (smoldering ruined palace!)
  10: [
    { f: 1680, s: (f) => dolly([8.2, 5.0, -36.4], [8.2, 4.65, -31.8], pushK(f, 1680, 0.0024), { fov: 42, roll: 0.02 }) }, // St George open quarterdeck!
    { f: F_UNLUCKILY, cut: true, s: (f) => dolly([-14.5, D0 + 6.5, 8.5], [0, D0 + 5.8, 30.0], pushK(f, F_UNLUCKILY, 0.0024), { fov: 44, roll: -0.025 }) }, // Ruined palace!
  ],
  // Shot 11: Golden-Sunset Analogy — tiny canoe with slingshot dead-center vs 5 colossal iron steam trains at x = +140!
  11: [
    { f: 1904, s: (f) => dolly([138.8, 3.2, -20.5], [140.0, 2.6, 4.0], pushK(f, 1904, 0.003), { fov: 52, roll: -0.02 }) },
  ],
  // Shot 12: 9:40 AM — Pocket watch -> Palace flagpole dropping crimson flag!
  12: [
    { f: 1998, s: (f) => dolly([-10.5, D0 + 14.2, 14.0], [0, D0 + 18.5, 34.1], pushK(f, 1998, 0.0026), { fov: 38, roll: 0.02 }) },
  ],
  // Shot 13: German Consulate — British marines glaring outside gate -> German sailors carrying Khalid in wooden boat!
  13: [
    { f: 2093, s: (f) => dolly([29.5, D0 + 2.8, 12.2], [34.0, D0 + 2.0, 23.0], pushK(f, 2093, 0.0022), { fov: 44, roll: -0.02 }) },
    { f: 2175, dur: 44, s: (f) => dolly([34.5, D0 + 3.2, 10.6], [34.0, D0 + 2.1, 21.5], pushK(f, 2175, 0.0024), { fov: 46, roll: 0.02 }) },
  ],
  // Shot 14: Twist — Prim Royal Navy officer hands 500-shell ammo invoice to dazed Sultan Hamud -> crane-out over Stone Town!
  14: [
    { f: 2281, s: (f) => dolly([0.2, D0 + 2.55, 20.4], [0.0, D0 + 2.05, 27.4], pushK(f, 2281, 0.002), { fov: 44, roll: -0.015 }) },
    { f: 2412, dur: 92, s: (f) => dolly([-18.0, 15.5, -10.0], [0, 6.0, 24.0], pushK(f, 2412, 0.0014), { fov: 45, roll: 0.0 }) },
  ],
};

// 7-frame decaying flip-kick shakes on impacts!
const KICKS: { f: number; amp: number }[] = [
  { f: 28, amp: 0.045 },           // Hook cannon volley
  { f: F_BROADSIDE, amp: 0.085 },  // 9:02 AM all-5-warships broadside!
  { f: F_BROADSIDE + 18, amp: 0.06 },
  { f: F_SHORE_HIT, amp: 0.075 },  // Shore bronze cannon flattened!
  { f: F_STGEORGE_BLAST, amp: 0.085 }, // HMS St George blasts Glasgow!
];

export const camAt = (id: number, f: number): Cam => {
  const keys = CAMS[id];
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mixCam(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  for (const k of KICKS) {
    const df = f - k.f;
    if (df >= 0 && df < 8) {
      const a = k.amp * (df % 2 ? -1 : 1) * Math.exp(-df / 2.5);
      cur = {
        ...cur,
        pos: [cur.pos[0] + a * 0.6, cur.pos[1] + a * 1.1, cur.pos[2]],
        look: [cur.look[0] + a * 0.4, cur.look[1] + a * 0.9, cur.look[2]],
        roll: cur.roll + a * 0.5,
      };
    }
  }
  return cur;
};

export type Dof = { cInf: number; focus?: V3 };

// Thin-lens DOF on CU/MS beats (~1/3 of runtime); establishing wides stay crisp!
export const dofAt = (f: number): Dof => {
  if (f >= 112 && f < 237) return { cInf: 11.0, focus: [8.1, 4.65, -31.6] }; // Hook tea officer CU
  if (f >= 429 && f < 628) return { cInf: 8.5, focus: [0, D0 + 2.2, 28.0] }; // Palace takeover MS
  if (f >= 628 && f < 705) return { cInf: 13.0, focus: [22.4, D0 + 1.55, 20.5] }; // Consul Cave CU
  if (f >= 1060 && f < 1118) return { cInf: 13.5, focus: [-0.5, D0 + 5.55, 28.6] }; // Khalid cocky note CU
  if (f >= 1680 && f < F_UNLUCKILY) return { cInf: 10.5, focus: [8.2, 4.65, -31.8] }; // Wounded sailor MS
  if (f >= 2281 && f < 2412) return { cInf: 9.0, focus: [0.0, D0 + 2.05, 27.4] }; // Ammo invoice punchline MS
  return { cInf: 0 };
};
