// 2D-in-3D cartoon cast & 2D VFX for "The 38-Minute War" (Anglo-Zanzibar War, 1896).
// Built directly on templates/bridge/toon.ts's Pen API (600 x 1000 design space, soles strictly at y = 975,
// bean heads h/w 0.94, plum #241726 variable-width ink outlines, deadpan/stern/grin/shock/dazed expressions).
import { Pen, Blob, Expr, INK, SKIN, mul, mix, shade, headBlob, blobPts, thickAngle } from "./toon";

type P2 = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const rotPts = (pts: P2[], a: number, cx: number, cy: number): P2[] =>
  pts.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
const rotAbout = (q: P2, a: number, c: P2): P2 => rotPts([q], a, c[0], c[1])[0];
const curve = (a: P2, k: P2, b: P2, n = 10): P2[] => {
  const c: P2 = [2 * k[0] - (a[0] + b[0]) / 2, 2 * k[1] - (a[1] + b[1]) / 2], out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t;
    out.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]);
  }
  return out;
};
const taper = (p: Pen, a: P2, b: P2, wa: number, wb: number, col = INK) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  p.poly([[a[0] + nx * wa / 2, a[1] + ny * wa / 2], [b[0] + nx * wb / 2, b[1] + ny * wb / 2],
    [b[0] - nx * wb / 2, b[1] - ny * wb / 2], [a[0] - nx * wa / 2, a[1] - ny * wa / 2]], col, 0);
  p.dot(a[0], a[1], wa / 2, col); p.dot(b[0], b[1], wb / 2, col);
};

export type Role =
  | "khalid"
  | "sultan_hamud"
  | "consul_cave"
  | "admiral"
  | "rn_sailor"
  | "rn_wounded"
  | "rn_marine"
  | "defender"
  | "german_sailor"
  | "paddler";

export type HandProp =
  | "none"
  | "teacup"
  | "treaty_toss"
  | "note"
  | "rifle"
  | "slingshot"
  | "invoice"
  | "carry_up";

export type CharOpts = {
  role: Role;
  expr: Expr;
  look?: number;
  blink?: number;
  phase?: number;
  mode?: "stand" | "walk" | "sprint" | "sit" | "cheer";
  prop?: HandProp;
  tilt?: number;
  headTilt?: number;
  light?: number;
  facing?: -1 | 0 | 1;
  seed?: number;
};

type RoleSpec = {
  skin: string;
  coat: string;
  pants: string;
  boots: string;
  hat: "fez" | "turban" | "pith" | "naval_cap" | "sailor_cap" | "german_cap" | "none";
  sash?: string;
  gold?: boolean;
  cloak?: string;
  moustache?: string;
  beard?: string;
  stout?: boolean;
};

const SPECS: Record<Role, RoleSpec> = {
  khalid:        { skin: "#d99e72", coat: "#f5efe2", pants: "#e4d8c4", boots: "#6e4226", hat: "fez", sash: "#c83232", gold: true, cloak: "#2c3448", moustache: "#231a18" },
  sultan_hamud:  { skin: "#c98f64", coat: "#2c6d74", pants: "#e4d8c4", boots: "#6e4226", hat: "turban", sash: "#e6b84c", gold: true, beard: "#423a36" },
  consul_cave:   { skin: "#fbdac0", coat: "#f2ead6", pants: "#d8cdb4", boots: "#4a3224", hat: "pith", gold: true, moustache: "#5e3e28", stout: true },
  admiral:       { skin: "#f9d6ba", coat: "#233658", pants: "#f2eee2", boots: "#1e1a22", hat: "naval_cap", sash: "#e5bc54", gold: true, moustache: "#8c867e", stout: true },
  rn_sailor:     { skin: "#fae0c6", coat: "#f2f0e8", pants: "#263a5c", boots: "#231a24", hat: "sailor_cap", sash: "#263a5c" },
  rn_wounded:    { skin: "#fae0c6", coat: "#f2f0e8", pants: "#263a5c", boots: "#231a24", hat: "sailor_cap", sash: "#263a5c" },
  rn_marine:     { skin: "#f8d8bc", coat: "#c23434", pants: "#242c44", boots: "#201822", hat: "pith", sash: "#f4f0e4", moustache: "#4a3022" },
  defender:      { skin: "#be8358", coat: "#f0e8d6", pants: "#dfd4bc", boots: "#5c3b24", hat: "fez", sash: "#c23434" },
  german_sailor: { skin: "#fae0c6", coat: "#284068", pants: "#223454", boots: "#201822", hat: "german_cap", sash: "#e6edf8" },
  paddler:       { skin: "#f4d0ae", coat: "#d96b38", pants: "#3d5478", boots: "#5a3c28", hat: "none" },
};

const SH_SKIN: [number, number, number] = [0.95, 0.86, 0.86];
const SH_CLOTH: [number, number, number] = [0.66, 0.68, 0.76];

const drawFace = (p: Pen, cx: number, cy: number, W: number, expr: Expr, facing: number, look: number, lid: number, spec: RoleSpec) => {
  const u = W / 100;
  const fx = cx + 7 * u * facing, ex = 13 * u, ey = cy, lw = 3.8 * u;
  const shock = expr === "shock";
  const stern = expr === "stern";
  const grin = expr === "grin" || expr === "relief";
  const dazed = expr === "dazed";
  const pained = expr === "pained";
  const nervous = expr === "nervous";

  for (const side of [-1, 1]) {
    const x = fx + side * ex, lx = x + look * 3 * u;
    if (lid >= 1) {
      p.stroke([[x - 8.5 * u, ey], [x + 8.5 * u, ey]], lw);
    } else if (lid > 0) {
      p.ell(lx, ey, 7 * u, 2.5 * u, INK, 0, 0, 180);
      p.stroke([[x - 9 * u, ey], [x + 9 * u, ey]], lw);
    } else if (shock) {
      p.ell(x, ey, 11 * u, 11 * u, "#ffffff", 2.6 * u);
      p.dot(lx - side * 1.2 * u, ey + 1.2 * u, 3.2 * u, INK);
    } else if (dazed) {
      const s: P2[] = [];
      for (let t = 1; t < 15; t++) s.push([x + Math.cos(t * 0.9) * t * 0.55 * u, ey + Math.sin(t * 0.9) * t * 0.55 * u]);
      p.stroke(s, 2.5 * u);
    } else if (grin) {
      p.arc(x, ey + 3 * u, 8 * u, 6 * u, 200, 340, lw);
    } else if (pained && side < 0) {
      p.stroke([[x + 6 * u * side, ey - 5 * u], [x - 6 * u * side, ey], [x + 6 * u * side, ey + 5 * u]], lw);
    } else if (nervous) {
      p.ell(lx, ey, 3.4 * u, 4.8 * u, INK, 0);
    } else {
      p.ell(lx, ey - u, 7 * u, 6 * u, INK, 0, 0, 180);
      p.stroke([[x - 9 * u, ey - u], [x + 9 * u, ey - u]], lw);
    }
    const by = ey - 18.5 * u;
    if (shock) {
      p.arc(x, by - 5 * u, 9 * u, 3 * u, 200, 340, 3.8 * u);
    } else {
      const dI = stern ? 4.2 : nervous || pained ? -3 : grin ? -2.5 : 0.4;
      const dO = stern ? -2.8 : nervous || pained ? 2.5 : grin ? -2.5 : -1.2;
      taper(p, [x - side * 8.8 * u, by + dI * u], [x + side * 8.8 * u, by + dO * u], 5.2 * u, 2.4 * u);
    }
  }
  const mx = cx + 8 * u * facing, my = cy + 20 * u;
  if (shock) {
    p.ell(mx, my + 2 * u, 8.5 * u, 10.5 * u, "#5a1e28", 3 * u);
  } else if (grin) {
    p.ell(mx, my - u, 12 * u, 8 * u, "#5a1e28", 0, 0, 180);
    p.clip([[mx - 12 * u, my - u], [mx + 12 * u, my - u], [mx + 12 * u, my + 2.5 * u], [mx - 12 * u, my + 2.5 * u]], () => p.ell(mx, my - u, 12 * u, 8 * u, "#ffffff", 0, 0, 180));
    p.ell(mx, my - u, 12 * u, 8 * u, null, 2.8 * u, 0, 180);
  } else if (stern) {
    p.arc(mx, my + 3 * u, 6.5 * u, 3.2 * u, 200, 340, 3.8 * u);
  } else if (nervous || dazed) {
    const s: P2[] = [];
    for (let i = 0; i <= 10; i++) s.push([mx - 8 * u + i * 1.6 * u, my + 1.6 * u * Math.sin(i * 1.4)]);
    p.stroke(s, 3.0 * u);
  } else if (pained) {
    p.poly([[mx - 10 * u, my - 3.5 * u], [mx + 10 * u, my - 3.5 * u], [mx + 9 * u, my + 3.5 * u], [mx - 9 * u, my + 3.5 * u]], "#ffffff", 2.6 * u);
  } else {
    p.stroke([[mx - 5.5 * u, my], [mx + 5.5 * u, my - 0.7 * u]], 3.8 * u);
  }
  if (spec.moustache) {
    for (const s of [-1, 1]) {
      taper(p, [mx + s * 1.5 * u, cy + 12.5 * u], [mx + s * (spec.stout ? 20 : 15) * u, cy + (spec.stout ? 10 : 14.5) * u], spec.stout ? 5.8 * u : 4.6 * u, 1.8 * u, spec.moustache);
    }
  }
  if (spec.beard) {
    p.arc(cx + 6 * u * facing, cy + 28 * u, 24 * u, 16 * u, 15, 165, 9 * u, spec.beard);
  }
  if (nervous || shock) {
    p.ell(cx + 42 * u * (facing || 1), cy - 22 * u, 3.2 * u, 5.2 * u, "#9fd8ff", 2 * u);
  }
};

const drawHat = (p: Pen, spec: RoleSpec, H: Blob, cx: number, hc: number, light: number, facing: number) => {
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, crown = hc - H.b, ow = 4.2 * u;
  const a = H.rot;
  const R = (pts: P2[]) => rotPts(pts, a, cx, hc);
  const deg = (a * 180) / Math.PI;

  if (spec.hat === "fez") {
    const yb = crown + 0.22 * HH, ht = 0.42 * HH;
    const body = R([[cx - 38 * u, yb], [cx + 38 * u, yb], [cx + 31 * u, yb - ht], [cx - 31 * u, yb - ht]]);
    p.shadedFill(body, "#c82c30", "#7d1c22", light, 38 * u, 0.4);
    p.poly(body, null, ow);
    // Swinging black silk tassel
    const t0 = R([[cx + 4 * u, yb - ht]])[0], t1 = R([[cx + 35 * u, yb - ht + 10 * u]])[0], t2 = R([[cx + 40 * u, yb + 4 * u]])[0];
    p.stroke([t0, t1, t2], 4.2 * u, INK);
  } else if (spec.hat === "turban") {
    const [tx, ty] = R([[cx, crown + 0.14 * HH]])[0];
    p.ell(tx, ty, 56 * u, 25 * u, "#2e7a82", ow, 0, 360, deg);
    p.ell(tx, ty - 6 * u, 42 * u, 16 * u, "#e8be54", ow * 0.75, 0, 360, deg);
    p.ell(tx + 4 * u * facing, ty - 14 * u, 7 * u, 9 * u, "#d43838", 2.2 * u);
  } else if (spec.hat === "pith") {
    // Classic British Victorian white colonial pith helmet
    const yb = crown + 0.24 * HH;
    const [dx, dy] = R([[cx, yb]])[0];
    p.ell(dx, dy - 2 * u, 48 * u, 30 * u, "#f3ebd6", ow, 180, 360, deg);
    p.ell(dx, dy + 2 * u, 64 * u, 9 * u, "#e5dac0", ow, 0, 360, deg);
    p.ell(dx, dy - 33 * u, 5 * u, 4 * u, "#d4b054", 2 * u);
  } else if (spec.hat === "naval_cap") {
    // Victorian Royal Navy Officer white-topped peaked cap with gold band
    const yb = crown + 0.24 * HH;
    const body = R([[cx - 46 * u, yb], [cx + 46 * u, yb], [cx + 54 * u, yb - 24 * u], [cx - 54 * u, yb - 24 * u]]);
    p.shadedFill(body, "#f7f4ec", "#cbd2df", light, 50 * u, 0.4);
    p.clip(body, () => p.band(R([[cx - 52 * u, yb - 5 * u], [cx + 52 * u, yb - 5 * u]]), "#202e4c", 11 * u, 1.5 * u));
    p.poly(body, null, ow);
    const [px, py] = R([[cx + 6 * u * facing, yb + 3 * u]])[0];
    p.ell(px, py, 36 * u, 7 * u, "#181a22", 2.5 * u, 0, 180, deg);
    const [bx, by] = R([[cx + 4 * u * facing, yb - 9 * u]])[0];
    p.ell(bx, by, 7 * u, 5 * u, "#e8c45a", 1.8 * u);
  } else if (spec.hat === "sailor_cap" || spec.hat === "german_cap") {
    const yb = crown + 0.22 * HH;
    const dark = spec.hat === "german_cap";
    const [bx, by] = R([[cx, yb - 12 * u]])[0];
    p.ell(bx, by, 48 * u, 16 * u, dark ? "#243658" : "#f4f0e4", ow, 0, 360, deg);
    p.band(R([[cx - 42 * u, yb - 3 * u], [cx + 42 * u, yb - 3 * u]]), "#1a243a", 8 * u, 1.5 * u);
    // Trailing sailor cap ribbons on back
    const r0 = R([[cx - 38 * u, yb - 2 * u]])[0], r1 = R([[cx - 54 * u, yb + 18 * u]])[0];
    p.stroke([r0, r1], 3.5 * u, "#1a243a");
  }
};

export const drawZanzibarChar = (p: Pen, opts: CharOpts) => {
  const { role, expr, look = 0, blink = 0, phase = 0, mode = "stand", prop = "none", tilt = 0, headTilt = 0, light = rad(-120), facing = 0, seed = 1 } = opts;
  const spec = SPECS[role];
  const two = Math.PI * 2;
  const H: Blob = headBlob(seed, 114, facing);
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100;
  const sole = 975;
  const torsoK = spec.stout ? 1.15 : 1.10, legsK = spec.stout ? 1.32 : 1.38, tw = spec.stout ? 0.90 : 0.80;
  const bob = mode === "sprint" ? 0.04 * (3.5 * HH) * Math.abs(Math.sin(two * phase))
    : mode === "walk" ? 0.02 * (3.5 * HH) * Math.cos(2 * two * phase) : 0;
  const torsoBot = mode === "sit" ? sole - 0.35 * HH : sole - legsK * HH + bob;
  const chin = torsoBot - torsoK * HH, hc = chin - H.b, hipY = torsoBot - 0.12 * HH;
  const thick = thickAngle(light), ow = 4.8 * u;
  const legCol = mix(spec.pants, INK, 0.5), armCol = mix(spec.coat, INK, 0.48);
  const legW = 5.8 * u, footW = 7.6 * u;

  // ---- 1. LEGS & PLANTED FEET (soles strictly at y = 975!) ----
  p.rot = null;
  if (mode === "sit") {
    for (const side of [-1, 1]) {
      const h: P2 = [300 + side * 15 * u, hipY], k: P2 = [300 + side * 34 * u, hipY + 0.18 * HH], f: P2 = [300 + side * 42 * u, sole - 8 * u];
      p.stroke(curve(h, k, f), legW, legCol);
      p.stroke([f, [f[0] + side * 12 * u, f[1] - 4 * u]], footW, spec.boots);
    }
  } else {
    const stride = mode === "sprint" ? 44 * u : mode === "walk" ? 20 * u : 0;
    const liftH = mode === "sprint" ? 68 : mode === "walk" ? 28 : 0;
    for (const [side, ph] of [[-1, 0], [1, 0.5]] as const) {
      const c = Math.sin(two * (phase + ph));
      const up = Math.max(0, c) * liftH;
      const hx = 300 + side * 15 * u;
      const fx = 300 + side * 20 * u + (mode === "sprint" ? Math.cos(two * (phase + ph)) * stride : 0);
      const fy = sole - 4 * u - up;
      const k: P2 = [(hx + fx) / 2 + side * (2 * u + up * 0.15), (hipY + fy) / 2 - up * 0.1];
      p.stroke(curve([hx, hipY], k, [fx, fy]), legW, legCol);
      p.stroke([[fx - side * 3 * u, fy], [fx + side * 13 * u, fy + 0.5 * u]], footW, spec.boots);
    }
  }

  // ---- 2. UPPER BODY + ARMS + PROPS ----
  const lean = mode === "sprint" ? 16 * (facing || 1) : tilt;
  const sway = mode === "walk" ? 1.5 * Math.sin(two * phase) : mode === "sprint" ? 4 * Math.sin(two * phase) : 0;
  const A = lean + sway;
  p.rot = A ? [rad(A), 300, hipY] : null;

  const T: Blob = { a: (tw / 2) * W / 1.05, b: 0.5 * (torsoBot - (chin - 0.24 * HH)), nTop: 2.2, nBot: 2.6, egg: spec.stout ? 0.18 : 0.12, asym: 0.04 * facing, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 2 * u * facing, tcy = torsoBot - T.b, tp = blobPts(tcx, tcy, T);
  const sh = (side: number): P2 => [tcx + side * 0.86 * T.a, chin + 0.13 * HH];

  // Lower kanzu robe hem for Khalid / Sultan / Zanzibari defenders
  if (role === "khalid" || role === "sultan_hamud" || role === "defender") {
    const hem: P2[] = [
      [tcx - 0.85 * T.a, torsoBot - 0.15 * HH], [tcx + 0.85 * T.a, torsoBot - 0.15 * HH],
      [tcx + 0.96 * T.a, torsoBot + 0.52 * HH], [tcx - 0.96 * T.a, torsoBot + 0.52 * HH],
    ];
    p.gradFill(hem, spec.coat, mul(spec.coat, SH_CLOTH), light);
    p.inkRing(hem, ow * 0.85, thick);
  }

  // Compute left & right arm curves cleanly outside torso
  const sw = mode === "sprint" ? 1.3 * Math.sin(two * phase) : mode === "walk" ? 0.6 * Math.sin(two * phase) : 0;
  const hang = (side: number, f: number): [P2, P2, P2] => {
    const S = sh(side), ex = tcx + side * (1.16 * T.a + 5 * u);
    return [S, [ex, S[1] + 0.44 * HH], [ex + side * (4 * u + f * 18 * u), chin + 0.98 * HH - Math.abs(f) * 18 * u]];
  };

  let armL: [P2, P2, P2] = hang(-1, -sw);
  let armR: [P2, P2, P2] = hang(1, sw);

  if (mode === "cheer") {
    armL = [sh(-1), [tcx - 1.25 * T.a - 12 * u, chin - 0.1 * HH], [tcx - 1.15 * T.a - 18 * u, chin - 0.55 * HH]];
    armR = [sh(1), [tcx + 1.25 * T.a + 12 * u, chin - 0.1 * HH], [tcx + 1.15 * T.a + 18 * u, chin - 0.55 * HH]];
  } else if (prop === "carry_up") {
    armL = [sh(-1), [tcx - 1.18 * T.a - 8 * u, chin - 0.12 * HH], [tcx - 0.8 * T.a - 8 * u, hc - 0.65 * HH]];
    armR = [sh(1), [tcx + 1.18 * T.a + 8 * u, chin - 0.12 * HH], [tcx + 0.8 * T.a + 8 * u, hc - 0.65 * HH]];
  } else if (prop === "teacup") {
    armR = [sh(1), [tcx + 1.25 * T.a + 10 * u, chin + 0.42 * HH], [tcx + 1.05 * T.a + 22 * u, chin + 0.12 * HH]];
  } else if (prop === "note" || prop === "treaty_toss" || prop === "invoice" || prop === "slingshot") {
    armR = [sh(1), [tcx + 1.25 * T.a + 10 * u, chin + 0.35 * HH], [tcx + 1.22 * T.a + 26 * u, chin + 0.08 * HH]];
  } else if (prop === "rifle") {
    armR = [sh(1), [tcx + 1.15 * T.a + 6 * u, chin + 0.52 * HH], [tcx + 1.08 * T.a + 10 * u, chin + 0.72 * HH]];
  }

  // Draw rifle behind right arm if armed
  if (prop === "rifle") {
    const r0: P2 = [tcx + 1.08 * T.a + 10 * u, torsoBot + 0.18 * HH];
    const r1: P2 = [tcx + 1.22 * T.a + 14 * u, hc - H.b - 0.35 * HH];
    p.band([r0, r1], "#7a4b2a", 5 * u, 1.5 * u, "round");
    p.band([[r0[0] + (r1[0] - r0[0]) * 0.58, r0[1] + (r1[1] - r0[1]) * 0.58], r1], "#8c949e", 2.6 * u, 1.2 * u, "round");
  }

  // Draw arms
  for (const aPts of [armL, armR]) {
    p.stroke(curve(aPts[0], aPts[1], aPts[2]), 5.4 * u, armCol);
    p.dot(aPts[2][0], aPts[2][1], 5.6 * u, INK);
  }

  // ---- TORSO FILL + UNIFORM DETAILS ----
  p.gradFill(tp, spec.coat, mul(spec.coat, SH_CLOTH), light);
  p.clip(tp, () => {
    if (spec.cloak) {
      // Khalid's dark embroidered bisht cloak framing both shoulders!
      p.poly([[tcx - 1.2 * T.a, chin - 0.2 * HH], [tcx - 0.35 * T.a, chin - 0.2 * HH], [tcx - 0.55 * T.a, torsoBot + 0.2 * HH], [tcx - 1.2 * T.a, torsoBot + 0.2 * HH]], spec.cloak, 2.5 * u);
      p.poly([[tcx + 0.35 * T.a, chin - 0.2 * HH], [tcx + 1.2 * T.a, chin - 0.2 * HH], [tcx + 1.2 * T.a, torsoBot + 0.2 * HH], [tcx + 0.55 * T.a, torsoBot + 0.2 * HH]], spec.cloak, 2.5 * u);
    }
    if (role === "rn_sailor" || role === "rn_wounded") {
      // Classic navy sailor V-collar bib!
      p.poly([[tcx - 0.72 * T.a, chin - 0.05 * HH], [tcx + 0.72 * T.a, chin - 0.05 * HH], [tcx, chin + 0.42 * HH]], "#223860", 2.2 * u);
    }
    if (role === "german_sailor") {
      // Classic horizontal blue/white naval stripes!
      for (let k = 0; k < 5; k++) {
        const y = chin + (0.14 + k * 0.18) * HH;
        p.band([[tcx - 1.2 * T.a, y], [tcx + 1.2 * T.a, y]], "#eef2f8", 4.5 * u, 0.8 * u);
      }
    }
    if (spec.sash) {
      p.band([[tcx - 1.3 * T.a, torsoBot - 0.26 * HH], [tcx + 1.3 * T.a, torsoBot - 0.26 * HH]], spec.sash, 0.14 * HH, 1.8 * u);
    }
    if (spec.gold) {
      for (let i = 0; i < 4; i++) {
        const y = chin + (0.16 + i * 0.18) * HH;
        p.dot(tcx + 2 * u * facing, y, 2.8 * u, INK);
        p.dot(tcx + 2 * u * facing, y, 2.0 * u, "#e8c45a");
      }
    }
    if (role === "rn_wounded") {
      // Neat white bandage sling across chest for the 1 wounded British petty officer!
      p.band([[tcx - 0.65 * T.a, chin + 0.05 * HH], [tcx + 0.85 * T.a, torsoBot - 0.18 * HH]], "#ffffff", 9 * u, 2.0 * u);
      p.dot(tcx + 0.15 * T.a, chin + 0.42 * HH, 3.6 * u, "#d43838");
    }
  });
  p.inkRing(tp, ow, thick);

  // Gold epaulettes on Admiral / Consul
  if (role === "admiral") {
    for (const s of [-1, 1]) p.ell(tcx + s * 0.88 * T.a, chin + 0.10 * HH, 9 * u, 5 * u, "#e8c45a", 2.2 * u);
  }

  // ---- HELD PROPS IN FRONT OF HAND ----
  const [hx, hy] = armR[2];
  if (prop === "teacup") {
    // Steaming porcelain teacup & saucer (Hook beat: "before their morning tea went cold"!)
    p.ell(hx, hy + 8 * u, 16 * u, 4.5 * u, "#f8f6f0", 2.4 * u);
    p.poly([[hx - 11 * u, hy - 9 * u], [hx + 11 * u, hy - 9 * u], [hx + 8 * u, hy + 7 * u], [hx - 8 * u, hy + 7 * u]], "#ffffff", 2.4 * u);
    p.arc(hx + 11 * u, hy - 1 * u, 5 * u, 5 * u, -80, 90, 2.4 * u);
    // Gentle rising steam wisps
    for (const dx of [-4, 4]) {
      p.stroke([[hx + dx * u, hy - 14 * u], [hx + (dx + 3) * u, hy - 26 * u], [hx + (dx - 2) * u, hy - 38 * u]], 2.6 * u, "rgba(255,255,255,0.85)");
    }
  } else if (prop === "note") {
    // Cocky wax-sealed royal refusal envelope held out!
    const a: P2 = [hx - 4 * u, hy - 22 * u], b: P2 = [hx + 36 * u, hy - 26 * u], c: P2 = [hx + 38 * u, hy + 8 * u], d: P2 = [hx - 2 * u, hy + 12 * u];
    p.poly([a, b, c, d], "#fbf3dc", 2.8 * u);
    // Crisp triangular envelope flap fold lines so it reads instantly as a royal letter!
    p.stroke([a, [hx + 17 * u, hy - 7 * u], b], 2.2 * u, "#8b7c65");
    p.stroke([d, [hx + 17 * u, hy - 7 * u], c], 1.6 * u, "#b5a78e");
    // Crimson royal wax seal + tiny ribbon tail
    p.stroke([[hx + 17 * u, hy - 7 * u], [hx + 22 * u, hy + 5 * u]], 2.8 * u, "#c82c30");
    p.dot(hx + 17 * u, hy - 7 * u, 4.8 * u, "#c82c30");
    p.dot(hx + 16 * u, hy - 8 * u, 1.8 * u, "#f4968c");
  } else if (prop === "treaty_toss") {
    // Rolled white treaty parchment tossed away!
    p.poly([[hx + 8 * u, hy - 32 * u], [hx + 38 * u, hy - 44 * u], [hx + 44 * u, hy - 28 * u], [hx + 14 * u, hy - 16 * u]], "#fbf3dc", 2.8 * u);
    p.stroke([[hx + 22 * u, hy - 36 * u], [hx + 28 * u, hy - 22 * u]], 3.2 * u, "#c82c30");
  } else if (prop === "slingshot") {
    // Classic Y-shaped wooden slingshot!
    p.stroke([[hx, hy + 8 * u], [hx, hy - 14 * u], [hx - 12 * u, hy - 34 * u]], 4.8 * u, "#7c4b2a");
    p.stroke([[hx, hy - 14 * u], [hx + 12 * u, hy - 34 * u]], 4.8 * u, "#7c4b2a");
    p.stroke([[hx - 12 * u, hy - 34 * u], [hx, hy - 24 * u], [hx + 12 * u, hy - 34 * u]], 2.4 * u, "#c83232");
  } else if (prop === "invoice") {
    // Ridiculously long unfurled white ammo bill with cannonball pictograms & big crimson stamp (Shot 14 punchline!)
    const x0 = hx - 6 * u, x1 = hx + 46 * u, y0 = hy - 16 * u, y1 = hy + 132 * u;
    const pts: P2[] = [[x0, y0], [x1, y0], [x1 + 3 * u, y1]];
    for (let z = 4; z >= 0; z--) pts.push([x0 + (z / 4) * (x1 - x0), y1 + (z % 2 ? 7 * u : 0)]);
    p.poly(pts, "#fcf6e4", 3.2 * u);
    // Top header bar
    p.stroke([[x0 + 7 * u, y0 + 12 * u], [x1 - 7 * u, y0 + 12 * u]], 4.2 * u, "#2a2d36");
    // 5 itemized cannonball rows (black cannonball icon + crisp ledger tally line)
    for (let row = 0; row < 5; row++) {
      const ry = y0 + 30 * u + row * 17 * u;
      p.dot(x0 + 11 * u, ry, 4.8 * u, "#2a2d36");
      p.dot(x0 + 9.5 * u, ry - 1.5 * u, 1.5 * u, "#7e8694");
      p.stroke([[x0 + 21 * u, ry], [x1 - 6 * u, ry]], 2.8 * u, "#5a4e44");
    }
    // Big red official wax/ink seal at bottom of invoice
    p.ell(x0 + 28 * u, y1 - 16 * u, 13 * u, 8.5 * u, "#d43232", 2.2 * u);
  }

  // ---- 3. HEAD & PERIOD HAT ----
  const Ah = A + headTilt;
  const [cpx, cpy] = rotAbout([300, chin], rad(A), [300, hipY]);
  p.rot = Ah ? [rad(Ah), 300, chin, cpx - 300, cpy - chin] : null;
  const hp = blobPts(300, hc, H);
  p.shadedFill(hp, spec.skin, mul(spec.skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  drawHat(p, spec, H, 300, hc, light, facing);
  drawFace(p, 300, hc, W, expr, facing, look, blink, spec);
  p.rot = null;
};

// ---------------- 2D INSERT CARDS & CARTOON BATTLE VFX (NOINK) ----------------

/** Iconic Victorian Brass Pocket Watch insert (512 x 512 canvas): shows exact 9:00 -> 9:02 -> 9:40 visually with zero text! */
export const fxPocketWatch = (p: Pen, minutesAfterNine: number) => {
  const c = 256;
  // Crown stem & top hanging ring
  p.ell(c, 58, 34, 34, null, 14);
  p.poly([[c - 22, 62], [c + 22, 62], [c + 22, 108], [c - 22, 108]], "#d9ad46", 9);
  // Outer gleaming brass case + cream enamel dial
  p.ell(c, 286, 194, 194, "#e6bb54", 12);
  p.ell(c, 286, 166, 166, "#fbf5e4", 9);
  // 12 hour tick marks (bold on 12, 3, 6, 9)
  for (let i = 0; i < 12; i++) {
    const a = rad(i * 30 - 90);
    const r0 = i % 3 === 0 ? 124 : 138, r1 = 154;
    p.stroke([[c + r0 * Math.cos(a), 286 + r0 * Math.sin(a)], [c + r1 * Math.cos(a), 286 + r1 * Math.sin(a)]], i % 3 === 0 ? 11 : 6, INK);
  }
  // Red sector highlight showing the 38-minute elapsed wedge when minutes > 0!
  if (minutesAfterNine > 0.5) {
    const g = p.g;
    g.save();
    g.fillStyle = "rgba(214, 52, 46, 0.34)";
    g.beginPath();
    g.moveTo(c, 286);
    g.arc(c, 286, 146, -Math.PI / 2, -Math.PI / 2 + rad(minutesAfterNine * 6));
    g.closePath();
    g.fill();
    g.restore();
  }
  // Hour hand (9 o'clock + fraction) & Minute hand (minutesAfterNine * 6 deg)
  const hAng = rad((9 + minutesAfterNine / 60) * 30 - 90);
  const mAng = rad(minutesAfterNine * 6 - 90);
  p.stroke([[c, 286], [c + 86 * Math.cos(hAng), 286 + 86 * Math.sin(hAng)]], 14, INK);
  p.stroke([[c, 286], [c + 128 * Math.cos(mAng), 286 + 128 * Math.sin(mAng)]], 9, "#c82a2a");
  p.dot(c, 286, 14, "#d9ad46");
  p.dot(c, 286, 7, INK);
};

/** Cartoon cannon muzzle flash / shell explosion (400 x 400 canvas, t in 0..1). */
export const fxCannonBlast = (p: Pen, t: number) => {
  const c = 200, e = 1 - (1 - t) ** 3, fade = Math.max(0, 1 - t);
  const g = p.g;
  const gr = g.createRadialGradient(c, c, 0, c, c, 70 + 115 * e);
  gr.addColorStop(0, `rgba(255,252,215,${fade.toFixed(3)})`);
  gr.addColorStop(0.45, `rgba(255,158,42,${(0.92 * fade).toFixed(3)})`);
  gr.addColorStop(0.8, `rgba(220,62,24,${(0.55 * fade).toFixed(3)})`);
  gr.addColorStop(1, "rgba(180,40,20,0)");
  g.fillStyle = gr;
  g.beginPath(); g.arc(c, c, 190, 0, Math.PI * 2); g.fill();
  // Stylized spiky orange-gold cartoon star burst
  const pts: P2[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.15;
    const r = (i % 2 === 0 ? 155 : 68) * (0.45 + 0.55 * e) * (0.4 + 0.6 * fade);
    pts.push([c + r * Math.cos(a), c + r * Math.sin(a)]);
  }
  if (fade > 0.15) p.poly(pts, "#ffcf58", 6 * fade);
};

/** Organic multi-tongued roaring cartoon fire (300 x 360 canvas, continuous phase t). */
export const fxFlame = (p: Pen, t: number) => {
  const w1 = Math.sin(t * 9.5) * 26, w2 = Math.cos(t * 13.0) * 20, w3 = Math.sin(t * 15.0 + 1.4) * 16;
  const g = p.g;
  const drawTongue = (pts: P2[], fill: string, stroke: number) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 2) {
      const ctrl = pts[i], end = pts[Math.min(i + 1, pts.length - 1)];
      g.quadraticCurveTo(ctrl[0], ctrl[1], end[0], end[1]);
    }
    g.closePath();
    g.fillStyle = fill; g.fill();
    if (stroke > 0) { g.strokeStyle = INK; g.lineWidth = stroke; g.lineJoin = "round"; g.stroke(); }
  };
  // Outer red-orange roaring flame with 3 organic licking tips
  drawTongue([
    [150, 336],
    [76, 332], [54, 260],
    [40, 200], [72 + w3, 128],
    [82, 185], [104, 175],
    [102 + w1 * 0.4, 92], [148 + w1, 26],
    [186 + w1 * 0.4, 102], [198, 172],
    [224, 165], [234 + w2, 118],
    [262, 198], [244, 264],
    [224, 332], [150, 336],
  ], "#ee5d1e", 7);
  // Inner hot golden flame core
  drawTongue([
    [150, 322],
    [102, 314], [92, 246],
    [114 + w2 * 0.4, 186], [148 + w2 * 0.8, 104],
    [186 + w1 * 0.3, 182], [208, 246],
    [198, 314], [150, 322],
  ], "#ffe368", 0);
};

/** Clean unified painted cartoon gunsmoke / funnel steam puff (256 x 256 canvas). */
export const fxSmokeCloud = (p: Pen, dark = false) => {
  const base = dark ? "#5c5864" : "#eef2f8";
  const hi = dark ? "#767180" : "#ffffff";
  for (const [x, y, r] of [[86, 150, 52], [168, 146, 54], [128, 110, 62], [116, 152, 48], [150, 118, 44]] as const) {
    p.ell(x, y, r, r * 0.88, base, 0);
  }
  for (const [x, y, r] of [[126, 98, 42], [102, 134, 34], [154, 122, 32]] as const) {
    p.ell(x, y, r, r * 0.85, hi, 0);
  }
};
