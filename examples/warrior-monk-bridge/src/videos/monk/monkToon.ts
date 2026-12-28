// Warrior Monk 2D-in-3D cartoon character drawing, built directly on toon.ts's Pen API & construction grammar:
//   - Design space 600 x 1220 units, soles planted strictly at y = 1195 (gives generous headroom above crown so
//     the tall Khakkhara ringed staff & spire NEVER clip even at full lift!)
//   - Superellipse bean head (h/w ~0.94), plum thick-thin variable outline (#241726), stern/calm lidded eyes,
//     6 subtle monastic forehead dots, wooden prayer beads, draped saffron kesa, fluttering crimson obi ribbon,
//     open martial guard left hand clearly readable outside torso silhouette, calf wraps & planted straw sandals.
import { Pen, Blob, Expr, INK, mul, mix, shade, headBlob, blobPts, thickAngle } from "./toon";

export const MONK_DESIGN_W = 600;
export const MONK_DESIGN_H = 1220;
export const MONK_SOLE_Y = 1195;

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

export type MonkDrawOpts = {
  expr: Expr;
  look: number;
  blink: number;
  staffLift: number; // 0 planted at MONK_SOLE_Y .. 1 raised
  stance: number;    // 0 calm .. 1 wide braced martial guard
  tilt: number;
  headTilt: number;
  wind: number;
  ringShake: number;
  light: number;
  facing?: -1 | 0 | 1;
};

const SH_SKIN: [number, number, number] = [0.95, 0.87, 0.88];
const SH_ROBE: [number, number, number] = [0.68, 0.56, 0.52];
const SH_TUNIC: [number, number, number] = [0.62, 0.66, 0.78];

const drawMonkFace = (p: Pen, cx: number, cy: number, W: number, expr: Expr, facing: number, look: number, lid: number) => {
  const u = W / 100;
  const fx = cx + 6 * u * facing;
  const ex = 13 * u, ey = cy + 1 * u;
  const lw = 3.9 * u;
  const stern = expr === "stern";
  for (const side of [-1, 1]) {
    const x = fx + side * ex;
    const lx = x + look * 3.2 * u;
    if (lid >= 1) {
      p.stroke([[x - 8.5 * u, ey], [x + 8.5 * u, ey]], lw);
    } else if (lid > 0) {
      p.ell(lx, ey, 7.2 * u, 2.7 * u, INK, 0, 0, 180);
      p.stroke([[x - 9 * u, ey], [x + 9 * u, ey]], lw);
    } else {
      p.ell(lx, ey - u, 7.2 * u, 6.2 * u, INK, 0, 0, 180);
      p.stroke([[x - 9.2 * u, ey - u], [x + 9.2 * u, ey - u]], lw);
    }
    const by = ey - 18.5 * u;
    const dI = stern ? 4.4 : 0.6;
    const dO = stern ? -3.2 : -1.5;
    taper(p, [x - side * 9.5 * u, by + dI * u], [x + side * 9.5 * u, by + dO * u], 5.6 * u, 2.6 * u);
  }
  const mx = cx + 7 * u * facing, my = cy + 20 * u;
  if (stern) {
    p.arc(mx, my + 3.2 * u, 6.8 * u, 3.2 * u, 200, 340, 4.0 * u);
  } else {
    p.stroke([[mx - 6 * u, my], [mx + 6 * u, my - 0.6 * u]], 3.8 * u);
  }
  const fy = cy - 29 * u;
  for (const row of [-1, 1]) {
    for (const col of [-1, 0, 1]) {
      p.dot(fx + col * 5.2 * u, fy + row * 3.6 * u, 1.35 * u, "#8c5c42");
    }
  }
};

export const drawWarriorMonk = (p: Pen, opts: MonkDrawOpts) => {
  const { expr, look, blink, staffLift, stance, tilt, headTilt, wind, ringShake, light, facing = 0 } = opts;
  const seed = 3;
  const skin = "#f8d8b6";
  const tunicCol = "#2d4060";
  const robeCol = "#e88b2c";
  const sashCol = "#b8362c";
  const sandalCol = "#d4b072";
  const wrapCol = "#dfd6c4";

  const H: Blob = headBlob(seed, 114, facing);
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100;
  const sole = MONK_SOLE_Y;
  const torsoH = 1.14 * HH;
  const legsH = (1.38 - 0.06 * stance) * HH;
  const torsoBot = sole - legsH;
  const chin = torsoBot - torsoH;
  const hc = chin - H.b;
  const hipY = torsoBot - 0.1 * HH;
  const thick = thickAngle(light), ow = 5.0 * u;

  const footSpread = (18 + 14 * stance) * u;
  const legCol = mix(tunicCol, INK, 0.45);
  const legW = 6.2 * u;

  // ---- 1. LEGS, SHIN WRAPS & PLANTED SANDALS (soles strictly at y = MONK_SOLE_Y!) ----
  p.rot = null;
  for (const side of [-1, 1]) {
    const hx = 300 + side * 16 * u;
    const fx = 300 + side * footSpread;
    const fy = sole - 4.2 * u;
    const kx = (hx + fx) / 2 + side * (3 + 4 * stance) * u;
    const ky = (hipY + fy) / 2;
    p.stroke(curve([hx, hipY], [kx, ky], [fx, fy]), legW, legCol);
    const mid: P2 = [kx + (fx - kx) * 0.2, ky + (fy - ky) * 0.2];
    p.band([mid, [fx, fy - 2 * u]], wrapCol, 6.0 * u, 1.8 * u, "round");
    for (let k = 0; k < 3; k++) {
      const t = 0.25 + k * 0.24;
      const wx = mid[0] + (fx - mid[0]) * t, wy = mid[1] + (fy - mid[1]) * t;
      p.stroke([[wx - 3.6 * u, wy - 1.5 * u], [wx + 3.6 * u, wy + 1.5 * u]], 1.8 * u, INK);
    }
    // Straw waraji sandal resting cleanly on y = MONK_SOLE_Y
    p.stroke([[fx - side * 5 * u, fy], [fx + side * 14 * u, fy + 0.5 * u]], 8.4 * u, INK);
    p.stroke([[fx - side * 4 * u, fy - 0.8 * u], [fx + side * 13 * u, fy - 0.3 * u]], 5.2 * u, sandalCol);
  }

  // ---- 2. UPPER BODY + FLOWING ROBES + STAFF ----
  const breathe = 0.6 * Math.sin(wind * 0.9);
  const A = tilt + breathe * 0.4;
  p.rot = A ? [rad(A), 300, hipY] : null;

  const T: Blob = {
    a: 0.41 * W, b: 0.52 * (torsoBot - (chin - 0.22 * HH)),
    nTop: 2.15, nBot: 2.55, egg: 0.14, asym: 0.03 * facing, rot: 0, noise: 0.006, seed: seed + 7,
  };
  const tcx = 300 + 2 * u * facing;
  const tcy = torsoBot - T.b;
  const tp = blobPts(tcx, tcy, T);

  // Flowing lower hakama skirt catching the night breeze
  const flutter1 = Math.sin(wind) * 14 * u;
  const flutter2 = Math.cos(wind * 1.25 + 0.8) * 10 * u;
  const skirtPts: P2[] = [
    [tcx - 0.82 * T.a, torsoBot - 0.22 * HH],
    [tcx + 0.82 * T.a, torsoBot - 0.22 * HH],
    [tcx + 1.05 * T.a + flutter1 * 0.55, torsoBot + 0.58 * HH],
    [tcx + 0.35 * T.a + flutter2 * 0.4, torsoBot + 0.64 * HH],
    [tcx - 0.15 * T.a + flutter1 * 0.3, torsoBot + 0.56 * HH],
    [tcx - 1.05 * T.a + flutter1 * 0.85, torsoBot + 0.62 * HH],
  ];
  p.gradFill(skirtPts, tunicCol, mul(tunicCol, SH_TUNIC), light);
  p.inkRing(skirtPts, ow * 0.9, thick);

  // Fluttering crimson sash ribbon behind body
  const sashTail: P2[] = [
    [tcx - 0.55 * T.a, torsoBot - 0.12 * HH],
    [tcx - 0.95 * T.a - 14 * u + flutter1 * 0.9, torsoBot + 0.25 * HH],
    [tcx - 1.28 * T.a - 24 * u + flutter1 * 1.35, torsoBot + 0.52 * HH + flutter2 * 0.5],
    [tcx - 1.02 * T.a - 16 * u + flutter1 * 1.2, torsoBot + 0.60 * HH + flutter2 * 0.5],
    [tcx - 0.72 * T.a - 6 * u + flutter1 * 0.6, torsoBot + 0.28 * HH],
    [tcx - 0.32 * T.a, torsoBot - 0.08 * HH],
  ];
  p.gradFill(sashTail, sashCol, mul(sashCol, SH_ROBE), light);
  p.poly(sashTail, null, ow * 0.72);

  // Shoulder & arms coordinates
  const shL: P2 = [tcx - 0.86 * T.a, chin + 0.15 * HH];
  const shR: P2 = [tcx + 0.85 * T.a, chin + 0.14 * HH];

  // Left arm: stays cleanly OUTSIDE the torso silhouette!
  // At calm guard (stance ~0.15): hangs relaxed near hip; at braced stance (stance -> 1): raises out into a crisp martial guard fist/palm!
  const elbowL: P2 = [
    tcx - (1.22 + 0.14 * stance) * T.a - 6 * u,
    shL[1] + (0.44 - 0.10 * stance) * HH,
  ];
  const handL: P2 = [
    tcx - (1.06 + 0.42 * stance) * T.a - 8 * u,
    chin + (0.96 - 0.36 * stance) * HH,
  ];

  // Tall ringed Khakkhara monk staff on screen-right (plenty of headroom inside 1220 height!)
  const liftY = staffLift * 115;
  const staffXBot = 300 + (55 + 6 * stance) * u;
  const staffXTop = 300 + (62 + 2 * stance) * u;
  const staffBot: P2 = [staffXBot, sole - 3 * u - liftY];
  const staffTop: P2 = [staffXTop, hc - H.b - 0.32 * HH - liftY];
  const gripY = chin + 0.62 * HH - liftY * 0.75;
  const gripT = (gripY - staffBot[1]) / (staffTop[1] - staffBot[1]);
  const gripPt: P2 = [staffBot[0] + (staffTop[0] - staffBot[0]) * gripT, gripY];
  const elbowR: P2 = [tcx + 1.18 * T.a + 8 * u, (shR[1] + gripPt[1]) * 0.52 + 8 * u];

  const armColL = mix(robeCol, INK, 0.35);
  const armColR = mix(tunicCol, INK, 0.42);

  // Left arm drawn cleanly outside torso silhouette (no stray belly dot!)
  p.stroke(curve(shL, elbowL, handL), 5.6 * u, armColL);
  p.dot(handL[0], handL[1], 6.0 * u, INK);

  // ---- TORSO BASE (Indigo under-tunic + diagonal saffron kesa draped cleanly inside silhouette) ----
  p.gradFill(tp, tunicCol, mul(tunicCol, SH_TUNIC), light);
  p.clip(tp, () => {
    const kesa: P2[] = [
      [tcx - 1.25 * T.a, chin - 0.12 * HH],
      [tcx + 0.12 * T.a, chin - 0.12 * HH],
      [tcx + 1.25 * T.a, torsoBot - 0.25 * HH],
      [tcx + 1.25 * T.a, torsoBot + 0.15 * HH],
      [tcx - 1.25 * T.a, torsoBot + 0.15 * HH],
    ];
    p.gradFill(kesa, robeCol, mul(robeCol, SH_ROBE), light);
    p.poly(kesa, null, 2.8 * u);
    // Clean curved robe drape lapel across left chest (clipped cleanly inside torso!)
    const lapel = curve(
      [tcx - 1.05 * T.a, chin + 0.30 * HH],
      [tcx - 0.35 * T.a, chin + 0.34 * HH],
      [tcx + 0.16 * T.a, chin - 0.06 * HH],
      12,
    );
    p.stroke(lapel, 2.6 * u, shade(robeCol, 0.48));
    // Secondary diagonal cloth crease
    p.stroke([[tcx - 0.72 * T.a, chin + 0.36 * HH], [tcx + 0.62 * T.a, torsoBot - 0.30 * HH]], 2.0 * u, shade(robeCol, 0.56));
    // Crimson martial waist obi sash
    p.band([[tcx - 1.3 * T.a, torsoBot - 0.24 * HH], [tcx + 1.3 * T.a, torsoBot - 0.24 * HH]], sashCol, 0.16 * HH, 2.0 * u);
    p.ell(tcx - 0.20 * T.a, torsoBot - 0.24 * HH, 6.2 * u, 4.6 * u, "#e8be56", 2.0 * u);
  });
  p.inkRing(tp, ow, thick);

  // Wooden prayer beads (mala) hanging smoothly over collar
  const nBeads = 9;
  for (let i = 0; i < nBeads; i++) {
    const s = (i / (nBeads - 1)) * 2 - 1;
    const bx = tcx + s * 0.52 * T.a;
    const by = chin + 0.07 * HH + (1 - s * s) * 0.22 * HH;
    p.ell(bx, by, 5.2 * u, 5.2 * u, "#6e381e", 2.2 * u);
    p.dot(bx - 1.5 * u, by - 1.5 * u, 1.4 * u, "#c48454");
  }

  // ---- RIGHT ARM + KHAKKHARA MONK STAFF ----
  p.band([staffBot, staffTop], "#7c4624", 6.2 * u, 2.0 * u, "butt");
  const ferrTop: P2 = [
    staffBot[0] + (staffTop[0] - staffBot[0]) * 0.08,
    staffBot[1] + (staffTop[1] - staffBot[1]) * 0.08,
  ];
  p.band([staffBot, ferrTop], "#9ca8b8", 7.0 * u, 2.0 * u, "round");
  const colBot: P2 = [
    staffBot[0] + (staffTop[0] - staffBot[0]) * 0.88,
    staffBot[1] + (staffTop[1] - staffBot[1]) * 0.88,
  ];
  p.band([colBot, staffTop], "#d4b468", 7.4 * u, 1.8 * u, "round");

  // Ornate Khakkhara ringed finial crown (now completely inside canvas with generous top margin!)
  const fx0 = staffTop[0], fy0 = staffTop[1] - 24 * u;
  const jingle = Math.sin(wind * 9.5) * 7 * u * ringShake;
  const g = p.g;
  g.save();
  p.path(blobPts(fx0, fy0, { a: 18 * u, b: 24 * u, nTop: 2.0, nBot: 2.0, egg: 0, asym: 0, rot: 0, noise: 0, seed: 1 }, 36), true);
  g.strokeStyle = INK; g.lineWidth = 7.4 * u; g.stroke();
  g.strokeStyle = "#e6c36c"; g.lineWidth = 3.4 * u; g.stroke();
  g.restore();
  // Gleaming golden finial spire tip (well inside y > 100!)
  p.poly([[fx0 - 5.5 * u, fy0 - 23 * u], [fx0, fy0 - 40 * u], [fx0 + 5.5 * u, fy0 - 23 * u]], "#e6c36c", 2.4 * u);
  // 4 hanging bronze jingle rings
  for (const [rx, ry, dir] of [[-17, -6, -1], [-17, 7, -1], [17, -6, 1], [17, 7, 1]] as const) {
    const cxR = fx0 + rx * u + dir * 2 * u + jingle * 0.6;
    const cyR = fy0 + ry * u + Math.abs(jingle) * 0.2;
    g.save();
    p.path(blobPts(cxR, cyR, { a: 5.5 * u, b: 5.5 * u, nTop: 2, nBot: 2, egg: 0, asym: 0, rot: 0, noise: 0, seed: 2 }, 20), true);
    g.strokeStyle = INK; g.lineWidth = 4.6 * u; g.stroke();
    g.strokeStyle = "#f2d682"; g.lineWidth = 2.0 * u; g.stroke();
    g.restore();
  }

  // Right arm gripping staff
  p.stroke(curve(shR, elbowR, gripPt), 5.6 * u, armColR);
  p.dot(gripPt[0], gripPt[1], 6.2 * u, INK);

  // ---- 3. HEAD: SHAVED WARRIOR MONK BEAN HEAD ----
  const Ah = A + headTilt;
  const [cpx, cpy] = rotAbout([300, chin], rad(A), [300, hipY]);
  p.rot = Ah ? [rad(Ah), 300, chin, cpx - 300, cpy - chin] : null;
  const hp = blobPts(300, hc, H);
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.clip(hp, () => {
    const sx = 300 + Math.cos(light) * 28 * u, sy = hc - 0.56 * H.b;
    p.ell(sx, sy, 26 * u, 11 * u, "rgba(255,252,245,0.28)", 0, 0, 360, Math.cos(light) * -18);
  });
  p.inkRing(hp, ow, thick);
  drawMonkFace(p, 300, hc, W, expr, facing, look, blink);
  p.rot = null;
};

/** Clean golden-ivory anime impact star-sparks for the staff slam (500 x 500 canvas, soft crisp wedges — never spider legs!). */
export const fxMonkImpact = (p: Pen, t: number) => {
  const c = 250;
  const e = 1 - (1 - t) ** 3;
  const fade = Math.max(0, 1 - t * 0.9);
  const g = p.g;
  // Soft radiant golden glow core
  const gr = g.createRadialGradient(c, c, 0, c, c, 90 + 90 * e);
  gr.addColorStop(0, `rgba(255,248,210,${(0.95 * fade).toFixed(3)})`);
  gr.addColorStop(0.45, `rgba(255,215,120,${(0.55 * fade).toFixed(3)})`);
  gr.addColorStop(1, "rgba(255,200,90,0)");
  g.fillStyle = gr;
  g.beginPath(); g.arc(c, c, 185, 0, Math.PI * 2); g.fill();
  // Crisp upward/sideways golden spark wedges (7 clean tapered diamonds, thin warm-ink rim)
  const angles = [-165, -135, -105, -75, -45, -15, 15];
  for (let i = 0; i < angles.length; i++) {
    const a = rad(angles[i]);
    const r0 = 30 + 68 * e;
    const r1 = r0 + (72 + 28 * (i % 2)) * (1 - 0.55 * t);
    const w = (13 - 6 * t);
    const nx = -Math.sin(a), ny = Math.cos(a);
    const mid = (r0 + r1) * 0.45;
    const pts: P2[] = [
      [c + r0 * Math.cos(a), c + r0 * Math.sin(a)],
      [c + mid * Math.cos(a) + nx * w, c + mid * Math.sin(a) + ny * w],
      [c + r1 * Math.cos(a), c + r1 * Math.sin(a)],
      [c + mid * Math.cos(a) - nx * w, c + mid * Math.sin(a) - ny * w],
    ];
    p.poly(pts, "#fff0a8", Math.max(2, 3.8 * fade));
  }
};

/** Translucent stylized wind-dust wisp (300 x 300 canvas) that stays low and light so legs remain readable. */
export const fxMonkDust = (p: Pen, t: number) => {
  const a = 0.58 * (1 - t) ** 1.15;
  for (let i = 0; i < 4; i++) {
    const ang = rad(172 + i * 32), d = 32 + 78 * t, r = (26 + 14 * (i % 2)) * (1 - 0.45 * t);
    p.ell(150 + d * Math.cos(ang), 192 + d * 0.25 * Math.sin(ang), r * 1.15, r * 0.68, `rgba(218,228,242,${a.toFixed(3)})`, 0);
  }
};
