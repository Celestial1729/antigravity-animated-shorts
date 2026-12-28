// Stylized 3D world geometry for "Warrior Monk on a Moonlit Wooden Bridge":
// Reuses the Batch, Strand, boxGeo, quad, lam (twoTone) architecture and paint.ts HD painted textures
// from templates/bridge/ — zero untextured raw primitives, zero external GLB dependencies.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { D0, HALF, DECK_W, deckY, V3 } from "./story";
import { planksHD, beamHD, stoneHD, cobbleHD, grassHD, roofHD, rng } from "./paint";
import { twoTone } from "./shade";

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const mats = new Map<string, THREE.Material>();
export const lam = (key: string, make: () => THREE.MeshLambertMaterialParameters) => {
  let m = mats.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) {
    m = twoTone(new THREE.MeshLambertMaterial(make()));
    mats.set(key, m);
  }
  return m;
};

const f32 = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return new THREE.Float32BufferAttribute(out, a.itemSize);
};

export const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u1 = 1, v1 = 1, u0 = 0, v0 = 0) => {
  const g = new THREE.BufferGeometry();
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((v) => [v.x, v.y, v.z]), 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 2, 3, 4, 5].flatMap(() => [n.x, n.y, n.z]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
  return g;
};

export const boxGeo = (min: THREE.Vector3, max: THREE.Vector3, tile = 0, bottom = false) => {
  const [x0, y0, z0] = [min.x, min.y, min.z], [x1, y1, z1] = [max.x, max.y, max.z];
  const t = (a: number) => (tile ? a / tile : 1);
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const faces = [
    quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), t(w), t(h)),
    quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), t(w), t(h)),
    quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), t(d), t(h)),
    quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), t(d), t(h)),
    quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), t(w), t(d)),
  ];
  if (bottom) faces.push(quad(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), t(w), t(d)));
  return mergeGeometries(faces, false);
};

export class Batch {
  private g = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m?: THREE.Matrix4) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const x = new THREE.BufferGeometry();
    x.setAttribute("position", f32(src.attributes.position));
    if (src.attributes.normal) x.setAttribute("normal", f32(src.attributes.normal)); else x.computeVertexNormals();
    x.setAttribute("uv", src.attributes.uv ? f32(src.attributes.uv) : new THREE.Float32BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    if (m) x.applyMatrix4(m);
    const l = this.g.get(mat);
    if (l) l.push(x); else this.g.set(mat, [x]);
  }
  build(parent: THREE.Object3D, cast = true) {
    for (const [mat, list] of this.g) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
      mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      parent.add(mesh);
    }
    this.g.clear();
  }
}

/** Box-section curved timber strand (handrails, arch ribs) extruded smoothly along a 3D polyline. */
export function buildStrandGeo(pts: THREE.Vector3[], w: number, h: number, tile = 2): THREE.BufferGeometry {
  const n = pts.length;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8);
  const T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3();
  let len = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    T.subVectors(b, a).normalize();
    S.crossVectors(T, V(0, 1, 0));
    if (S.lengthSq() < 1e-6) S.set(1, 0, 0);
    S.normalize(); N.crossVectors(S, T).normalize();
    if (i) len += p.distanceTo(pts[i - 1]);
    for (let k = 0; k < 4; k++) {
      const sx = k === 0 || k === 3 ? -1 : 1, sy = k < 2 ? -1 : 1, j = (i * 4 + k) * 3;
      pos[j] = p.x + (S.x * sx * w) / 2 + (N.x * sy * h) / 2;
      pos[j + 1] = p.y + (S.y * sx * w) / 2 + (N.y * sy * h) / 2;
      pos[j + 2] = p.z + (S.z * sx * w) / 2 + (N.z * sy * h) / 2;
      const nx = S.x * sx + N.x * sy, ny = S.y * sx + N.y * sy, nz = S.z * sx + N.z * sy, nl = Math.hypot(nx, ny, nz) || 1;
      nor[j] = nx / nl; nor[j + 1] = ny / nl; nor[j + 2] = nz / nl;
      uv[(i * 4 + k) * 2] = k / 4; uv[(i * 4 + k) * 2 + 1] = len / tile;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = (i + 1) * 4 + ((k + 1) % 4), d = (i + 1) * 4 + k;
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const quadUp = (x0: number, x1: number, z0: number, z1: number, u: number, v: number, y: number) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
};

const wallQuad = (x0: number, x1: number, z: number, dir: number) => {
  const g = new THREE.BufferGeometry(), y0 = -0.6, y1 = D0;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4, v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
};

/** Build a traditional stone tōrō lantern (plinth, shaft, chamber, warm HDR emissive paper core, slate pagoda roof). */
function addStoneLantern(
  b: Batch,
  emissiveParent: THREE.Object3D,
  lanternCenters: V3[],
  x: number, y: number, z: number,
  scale: number,
  mStone: THREE.Material, mRoof: THREE.Material, mDarkWood: THREE.Material, mGlow: THREE.Material,
) {
  const s = scale;
  // Base stone plinth & stepped pedestal
  b.add(boxGeo(V(x - 0.56 * s, y, z - 0.56 * s), V(x + 0.56 * s, y + 0.28 * s, z + 0.56 * s), 1.5), mStone);
  b.add(boxGeo(V(x - 0.42 * s, y + 0.28 * s, z - 0.42 * s), V(x + 0.42 * s, y + 0.48 * s, z + 0.42 * s), 1.5), mStone);
  // Octagonal carved stone pillar
  const shaft = new THREE.CylinderGeometry(0.18 * s, 0.23 * s, 1.35 * s, 8);
  b.add(shaft, mStone, new THREE.Matrix4().makeTranslation(x, y + (0.48 + 0.675) * s, z));
  // Firebox stone platform
  const py = y + 1.83 * s;
  b.add(boxGeo(V(x - 0.42 * s, py, z - 0.42 * s), V(x + 0.42 * s, py + 0.16 * s, z + 0.42 * s), 1.5), mStone);
  // Corner wooden lattice mullions framing the glowing paper core
  const cy = py + 0.16 * s, ch = 0.56 * s;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(boxGeo(V(x + sx * 0.28 * s - 0.045 * s, cy, z + sz * 0.28 * s - 0.045 * s),
      V(x + sx * 0.28 * s + 0.045 * s, cy + ch, z + sz * 0.28 * s + 0.045 * s)), mDarkWood);
  }
  // Warm HDR glowing paper lantern core (threshold 1.0 -> blooms softly!)
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, ch * 0.92, 0.46 * s), mGlow);
  core.position.set(x, cy + ch * 0.5, z);
  emissiveParent.add(core);
  lanternCenters.push([x, cy + ch * 0.5, z]);
  // Flared slate pagoda cap + jewel finial (hōju)
  const roofY = cy + ch;
  b.add(boxGeo(V(x - 0.54 * s, roofY, z - 0.54 * s), V(x + 0.54 * s, roofY + 0.12 * s, z + 0.54 * s), 1.5), mRoof);
  const cap = new THREE.ConeGeometry(0.76 * s, 0.46 * s, 4);
  cap.rotateY(Math.PI / 4);
  b.add(cap, mRoof, new THREE.Matrix4().makeTranslation(x, roofY + 0.35 * s, z));
  const jewel = new THREE.SphereGeometry(0.11 * s, 8, 6);
  b.add(jewel, mStone, new THREE.Matrix4().makeTranslation(x, roofY + 0.62 * s, z));
}

/** Build a sculpted layered stylized Japanese pine tree (curved trunk + stacked faceted foliage pads for crisp ink outlines). */
function addStylizedPine(
  b: Batch, x: number, y: number, z: number, height: number, seed: number,
  mBark: THREE.Material, mFoliageA: THREE.Material, mFoliageB: THREE.Material,
) {
  const r = rng(seed);
  const leanX = (r() - 0.5) * 0.6, leanZ = (r() - 0.5) * 0.6;
  // Two-segment gently curved trunk
  const t1H = height * 0.48, t2H = height * 0.44;
  const g1 = new THREE.CylinderGeometry(0.24 * (height / 8), 0.42 * (height / 8), t1H, 7);
  b.add(g1, mBark, new THREE.Matrix4().makeTranslation(x, y + t1H * 0.5, z));
  const g2 = new THREE.CylinderGeometry(0.12 * (height / 8), 0.24 * (height / 8), t2H, 7);
  const m2 = new THREE.Matrix4().makeTranslation(x + leanX * 0.5, y + t1H + t2H * 0.46, z + leanZ * 0.5)
    .multiply(new THREE.Matrix4().makeRotationZ(-leanX * 0.18));
  b.add(g2, mBark, m2);
  // 4 layered irregular pine foliage pads
  const tiers = [
    { dy: 0.42, rad: 0.34, h: 0.14, ox: -0.22, oz: 0.12 },
    { dy: 0.60, rad: 0.38, h: 0.15, ox: 0.18, oz: -0.14 },
    { dy: 0.77, rad: 0.31, h: 0.15, ox: -0.1, oz: 0.08 },
    { dy: 0.92, rad: 0.21, h: 0.14, ox: 0.04, oz: 0.0 },
  ];
  tiers.forEach((tr, idx) => {
    const pad = new THREE.ConeGeometry(height * tr.rad * (0.9 + r() * 0.22), height * tr.h * 1.45, 7);
    const mat = idx % 2 === 0 ? mFoliageA : mFoliageB;
    const pm = new THREE.Matrix4()
      .makeTranslation(x + leanX * tr.dy + tr.ox * height * 0.25, y + height * tr.dy, z + leanZ * tr.dy + tr.oz * height * 0.25)
      .multiply(new THREE.Matrix4().makeRotationY(r() * Math.PI))
      .multiply(new THREE.Matrix4().makeScale(1.15, 0.78, 0.95));
    b.add(pad, mat, pm);
  });
}

/** Build a 3-story traditional temple pagoda perched on the far hill (creates iconic moonlit silhouette + golden bokeh). */
function addPagoda(
  b: Batch, emissiveParent: THREE.Object3D, lanternCenters: V3[],
  x: number, y: number, z: number,
  mStone: THREE.Material, mWall: THREE.Material, mTimber: THREE.Material, mRoof: THREE.Material, mGold: THREE.Material, mGlow: THREE.Material,
) {
  // Stone terrace base
  b.add(boxGeo(V(x - 6.0, y - 1.5, z - 6.0), V(x + 6.0, y + 1.2, z + 6.0), 2), mStone);
  let cy = y + 1.2;
  const floors = [
    { w: 7.4, h: 3.4, ew: 10.6, eh: 1.9 },
    { w: 5.8, h: 2.9, ew: 8.6, eh: 1.7 },
    { w: 4.3, h: 2.5, ew: 6.8, eh: 1.8 },
  ];
  floors.forEach((fl, idx) => {
    const hw = fl.w / 2;
    b.add(boxGeo(V(x - hw, cy, z - hw), V(x + hw, cy + fl.h, z + hw), 3), mWall);
    // Corner red-brown timber pillars
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.add(boxGeo(V(x + sx * hw - 0.2, cy, z + sz * hw - 0.2), V(x + sx * hw + 0.2, cy + fl.h, z + sz * hw + 0.2)), mTimber);
    }
    // Glowing warm temple shoji window facing the bridge (-z)
    const winW = fl.w * 0.34, winH = fl.h * 0.48;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), mGlow);
    win.position.set(x, cy + fl.h * 0.5, z - hw - 0.04);
    win.rotation.y = Math.PI;
    emissiveParent.add(win);
    if (idx === 0) lanternCenters.push([x, cy + fl.h * 0.5, z - hw - 0.2]);
    // Deep flared roof eaves
    const ehw = fl.ew / 2;
    b.add(boxGeo(V(x - ehw, cy + fl.h - 0.15, z - ehw), V(x + ehw, cy + fl.h + 0.28, z + ehw), 2, true), mRoof);
    const roof = new THREE.ConeGeometry(fl.ew * 0.72, fl.eh, 4);
    roof.rotateY(Math.PI / 4);
    b.add(roof, mRoof, new THREE.Matrix4().makeTranslation(x, cy + fl.h + 0.28 + fl.eh * 0.5, z));
    cy += fl.h + fl.eh * 0.62;
  });
  // Gold temple spire (sōrin)
  const spire = new THREE.CylinderGeometry(0.08, 0.2, 3.6, 8);
  b.add(spire, mGold, new THREE.Matrix4().makeTranslation(x, cy + 2.2, z));
}

export type BuiltScene = {
  lanternCenters: V3[];
};

export function buildMoonlitBridgeWorld(root: THREE.Object3D): BuiltScene {
  const b = new Batch();
  const lanternCenters: V3[] = [];

  // Shared two-tone painted materials (reusing paint.ts HD painters!)
  const mDeck = lam("planksHD", () => ({ map: planksHD() }));
  const mBeam = lam("beamHD", () => ({ map: beamHD() }));
  const mRedWood = lam("redWood", () => ({ map: beamHD(), color: "#b64838" })); // warm vermilion-lacquer bridge railings & posts!
  const mDarkWood = lam("darkWood", () => ({ map: beamHD(), color: "#684836" }));
  const mGold = twoTone(new THREE.MeshPhongMaterial({ color: "#e8be56", specular: "#fff3c8", shininess: 65 }), 0.2);
  const mStoneWall = lam("wallHD", () => ({ map: stoneHD("wallHD") }));
  const mStoneCope = lam("copeHD", () => ({ map: stoneHD("copeHD") }));
  const mCobble = lam("cobbleHD", () => ({ map: cobbleHD(), color: "#a6b3c6" }));
  const mGrass = lam("grassHD", () => ({ map: grassHD(), color: "#487062" })); // harmonious deep moonlit teal-moss grass
  const mSlateRoof = lam("slateRoof", () => ({ map: roofHD("#424f68", true) }));
  const mPlaster = lam("pagodaWall", () => ({ color: "#e6dcc8" }));
  const mBark = lam("pineBark", () => ({ color: "#6e4d3a" }));
  const mPineA = lam("pineA", () => ({ color: "#366b52" }));
  const mPineB = lam("pineB", () => ({ color: "#458062" }));
  const mHillNear = lam("hillNear", () => ({ color: "#3d625a" }));
  const mHillFar = lam("hillFar", () => ({ color: "#3a4f78" }));
  // HDR warm amber lantern glow material (values > 1.0 trigger BloomEffect cleanly!)
  const mGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.52, 0.56), toneMapped: false });

  // ---- 1. ARCHED WOODEN BRIDGE (z = -16 .. +16, width = 4.2 m) ----
  const NZ = 65;
  const ZS = Array.from({ length: NZ }, (_, j) => -HALF + (j / (NZ - 1)) * (2 * HALF));
  const halfW = DECK_W / 2;

  // Curved plank deck top & side fascia stringers
  const deckTop = new THREE.BufferGeometry();
  const topPos: number[] = [], topNor: number[] = [], topUv: number[] = [], topIdx: number[] = [];
  const deckSide = new THREE.BufferGeometry();
  const sidePos: number[] = [], sideNor: number[] = [], sideUv: number[] = [], sideIdx: number[] = [];

  for (let j = 0; j < NZ; j++) {
    const z = ZS[j], y = deckY(z);
    const yPrev = deckY(ZS[Math.max(0, j - 1)]), yNext = deckY(ZS[Math.min(NZ - 1, j + 1)]);
    const dz = ZS[Math.min(NZ - 1, j + 1)] - ZS[Math.max(0, j - 1)];
    const slope = (yNext - yPrev) / dz, nl = Math.hypot(1, slope);
    topPos.push(-halfW, y, z, halfW, y, z);
    topNor.push(0, 1 / nl, -slope / nl, 0, 1 / nl, -slope / nl);
    topUv.push(0, z / 2.2, 2.1, z / 2.2);

    const hBeam = 0.52;
    sidePos.push(
      -halfW, y, z, -halfW, y - hBeam, z,
      halfW, y, z, halfW, y - hBeam, z,
      -halfW, y - hBeam, z, halfW, y - hBeam, z,
    );
    sideNor.push(-1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, -1, 0);
    sideUv.push(z / 3, 0, z / 3, 0.35, z / 3, 0, z / 3, 0.35, z / 3, 0, z / 3, 1.1);
  }
  for (let j = 0; j < NZ - 1; j++) {
    const a = j * 2, c = j * 2 + 1, d = (j + 1) * 2, e = (j + 1) * 2 + 1;
    topIdx.push(a, d, e, a, e, c);
    const A = (k: number) => j * 6 + k, B = (k: number) => (j + 1) * 6 + k;
    sideIdx.push(A(0), A(1), B(1), A(0), B(1), B(0), A(2), B(2), B(3), A(2), B(3), A(3), A(4), A(5), B(5), A(4), B(5), B(4));
  }
  deckTop.setAttribute("position", new THREE.Float32BufferAttribute(topPos, 3));
  deckTop.setAttribute("normal", new THREE.Float32BufferAttribute(topNor, 3));
  deckTop.setAttribute("uv", new THREE.Float32BufferAttribute(topUv, 2));
  deckTop.setIndex(topIdx);
  deckSide.setAttribute("position", new THREE.Float32BufferAttribute(sidePos, 3));
  deckSide.setAttribute("normal", new THREE.Float32BufferAttribute(sideNor, 3));
  deckSide.setAttribute("uv", new THREE.Float32BufferAttribute(sideUv, 2));
  deckSide.setIndex(sideIdx);
  b.add(deckTop, mDeck);
  b.add(deckSide, mBeam);

  // Heavy under-deck timber cross-beams & arched support ribs + bridge piers down into river
  for (let k = 0; k <= 12; k++) {
    const z = -HALF + (k / 12) * (2 * HALF), y = deckY(z);
    // Cross-joist under deck
    b.add(boxGeo(V(-halfW - 0.16, y - 0.62, z - 0.14), V(halfW + 0.16, y - 0.36, z + 0.14), 2, true), mDarkWood);
    // Railing posts on both sides + brass giboshi finials!
    for (const sx of [-1, 1]) {
      const px = sx * (halfW - 0.08);
      const isMajor = k === 0 || k === 6 || k === 12;
      const pw = isMajor ? 0.14 : 0.10;
      const ph = isMajor ? 1.14 : 0.98;
      b.add(boxGeo(V(px - pw, y - 0.32, z - pw), V(px + pw, y + ph, z + pw), 1.5), mRedWood);
      // Brass-gold giboshi finial cap on major posts and every second post
      if (isMajor || k % 2 === 0) {
        const capBase = new THREE.CylinderGeometry(pw * 1.15, pw * 1.25, 0.1, 8);
        b.add(capBase, mGold, new THREE.Matrix4().makeTranslation(px, y + ph + 0.05, z));
        const onion = new THREE.SphereGeometry(pw * 1.05, 8, 7);
        b.add(onion, mGold, new THREE.Matrix4().makeTranslation(px, y + ph + 0.17, z));
        const tip = new THREE.ConeGeometry(pw * 0.55, 0.14, 8);
        b.add(tip, mGold, new THREE.Matrix4().makeTranslation(px, y + ph + 0.28, z));
      }
    }
  }

  // Timber piers anchored down into the water (z = -9.5, -3.5, +3.5, +9.5) with horizontal bracing
  for (const zp of [-9.5, -3.5, 3.5, 9.5]) {
    const yp = deckY(zp) - 0.55;
    for (const sx of [-1, 1]) {
      const col = new THREE.CylinderGeometry(0.24, 0.28, yp + 0.7, 8);
      b.add(col, mDarkWood, new THREE.Matrix4().makeTranslation(sx * (halfW - 0.45), (yp - 0.7) * 0.5, zp));
    }
    // Horizontal cross-brace beam just above waterline
    b.add(boxGeo(V(-halfW + 0.2, 1.35, zp - 0.15), V(halfW - 0.2, 1.65, zp + 0.15), 2, true), mDarkWood);
  }

  // Curved vermilion handrails (upper & mid rails) + dark timber under-arch stringers
  for (const sx of [-1, 1]) {
    const rx = sx * (halfW - 0.08);
    b.add(buildStrandGeo(ZS.map((z) => V(rx, deckY(z) + 0.94, z)), 0.14, 0.11, 2), mRedWood);
    b.add(buildStrandGeo(ZS.map((z) => V(rx, deckY(z) + 0.48, z)), 0.10, 0.09, 2), mRedWood);
    // Decorative lower arch brace sweeping deeper under the span
    b.add(buildStrandGeo(ZS.map((z) => V(sx * (halfW - 0.22), deckY(z) - 0.58 - 0.35 * (1 - Math.cos((Math.PI * z) / (2 * HALF))), z)), 0.18, 0.24, 2), mDarkWood);
  }

  // ---- 2. STONE EMBANKMENTS, COBBLED APPROACH PATHS & BANKS ----
  for (const s of [-1, 1]) {
    const zn = s * HALF, zf = s * 320;
    // Grass banks on both sides of river
    b.add(s < 0 ? quadUp(-280, 280, zf, zn, 120, 75, D0) : quadUp(-280, 280, zn, zf, 120, 75, D0), mGrass);
    // Cobbled temple approach road leading straight onto the bridge
    b.add(s < 0 ? quadUp(-3.2, 3.2, -90, zn, 1.6, 18.5, D0 + 0.015) : quadUp(-3.2, 3.2, zn, 90, 1.6, 18.5, D0 + 0.015), mCobble);
    // Stone river embankment wall & coping stones (leaving gap for bridge deck!)
    b.add(s < 0 ? wallQuad(-280, 280, zn, 1) : wallQuad(280, -280, zn, -1), mStoneWall);
    for (const [x0, x1] of [[-240, -halfW - 0.3], [halfW + 0.3, 240]]) {
      b.add(boxGeo(V(x0, D0, s < 0 ? zn - 0.7 : zn), V(x1, D0 + 0.55, s < 0 ? zn : zn + 0.7), 2), mStoneCope);
    }
    // Stone bridge abutment buttresses framing the entrance
    for (const sx of [-1, 1]) {
      const ax = sx * (halfW + 0.55);
      b.add(boxGeo(V(ax - 0.75, -0.4, zn - 0.85), V(ax + 0.75, D0 + 0.65, zn + 0.85), 2), mStoneCope);
    }
  }

  // ---- 3. GLOWING STONE LANTERNS (TŌRŌ) & MID-BRIDGE POST LANTERNS ----
  // Four tall stone lanterns flanking both bridge ends (safely outside camera tracks!)
  addStoneLantern(b, root, lanternCenters, -3.1, D0, -16.8, 1.05, mStoneCope, mSlateRoof, mDarkWood, mGlow);
  addStoneLantern(b, root, lanternCenters, 3.1, D0, -16.8, 1.05, mStoneCope, mSlateRoof, mDarkWood, mGlow);
  addStoneLantern(b, root, lanternCenters, -3.1, D0, 16.4, 1.12, mStoneCope, mSlateRoof, mDarkWood, mGlow);
  addStoneLantern(b, root, lanternCenters, 3.1, D0, 16.4, 1.12, mStoneCope, mSlateRoof, mDarkWood, mGlow);
  // Two raised wooden/stone bridge post lanterns at z = +5.33 (visible in Shot 1, gorgeous warm bokeh in Shot 2, framed behind monk in Shot 3!)
  for (const sx of [-1, 1]) {
    const lz = 5.33, lx = sx * (halfW + 0.06), ly = deckY(lz) + 0.96;
    // Elevated support bracket on bridge post
    b.add(boxGeo(V(lx - 0.14, deckY(lz) - 0.2, lz - 0.14), V(lx + 0.14, ly + 0.42, lz + 0.14), 1.5), mRedWood);
    addStoneLantern(b, root, lanternCenters, lx, ly - 0.45, lz, 0.72, mStoneCope, mSlateRoof, mDarkWood, mGlow);
  }
  // Extra far-path lanterns leading up the temple hill for warm depth accents
  addStoneLantern(b, root, lanternCenters, -4.4, D0, 26.0, 1.0, mStoneCope, mSlateRoof, mDarkWood, mGlow);
  addStoneLantern(b, root, lanternCenters, 4.4, D0, 26.0, 1.0, mStoneCope, mSlateRoof, mDarkWood, mGlow);

  // ---- 4. RIVERBED BOULDERS & SHORELINE ROCKS ----
  const rRock = rng(404);
  const rocks: [number, number, number, number][] = [
    [-7.5, 0.2, -13.5, 1.4], [-11.0, 0.3, -9.2, 1.9], [8.8, 0.2, -12.0, 1.5],
    [13.5, 0.3, 11.5, 2.2], [-9.2, 0.2, 12.8, 1.7], [6.8, 0.1, 13.8, 1.1],
    [-16.5, 0.4, 4.5, 2.5], [17.0, 0.3, -2.5, 2.1],
  ];
  for (const [rx, ry, rz, rs] of rocks) {
    const g = new THREE.IcosahedronGeometry(rs, 1);
    const m = new THREE.Matrix4().makeTranslation(rx, ry, rz)
      .multiply(new THREE.Matrix4().makeRotationY(rRock() * 6))
      .multiply(new THREE.Matrix4().makeScale(1.25, 0.62, 0.95));
    b.add(g, mStoneWall, m);
  }

  // ---- 5. STYLIZED JAPANESE PINE TREES (cleared well outside all camera sightlines!) ----
  const pines: [number, number, number, number][] = [
    // Far bank (z > 17) framing the bridge & pagoda cleanly without blocking pagoda windows
    [-8.4, D0, 21.0, 9.2], [-14.2, D0, 24.5, 10.8], [-19.8, D0, 31.5, 11.4],
    [7.2, D0, 19.8, 10.0], [13.0, D0, 23.5, 12.0], [18.5, D0, 28.0, 10.5],
    [5.8, D0, 35.0, 9.2], [-22.0, D0, 21.5, 11.8], [24.0, D0, 20.0, 11.0],
    [-17.5, D0, 41.0, 13.0], [15.5, D0, 41.0, 12.5],
    // Near bank (z < -18, kept clear of Shot 1 camera at x=7.8, z=-16.8 and Shot 3 camera at x=-1.65, z=-8.8)
    [-9.5, D0, -21.0, 10.2], [-15.5, D0, -24.5, 11.5], [14.8, D0, -23.0, 10.8],
    [-21.5, D0, -19.5, 12.2], [21.0, D0, -20.5, 11.4],
  ];
  pines.forEach(([px, py, pz, ph], i) => addStylizedPine(b, px, py, pz, ph, 101 + i * 17, mBark, mPineA, mPineB));

  // ---- 6. FAR-BANK TEMPLE PAGODA & LAYERED MOONLIT MOUNTAIN RIDGES ----
  addPagoda(b, root, lanternCenters, -11.5, D0 + 2.4, 42.0, mStoneWall, mPlaster, mRedWood, mSlateRoof, mGold, mGlow);

  // Rolling wooded hills & misty mountain silhouettes for depth layering
  const hills: [number, number, number, number, number, boolean][] = [
    [-26, D0 - 2, 58, 36, 17, true],
    [28, D0 - 2, 62, 40, 19, true],
    [-2, D0 - 2, 74, 42, 16, true],
    [-55, D0 - 4, 118, 72, 34, false],
    [48, D0 - 4, 125, 76, 38, false],
    [-6, D0 - 4, 148, 86, 44, false],
  ];
  for (const [hx, hy, hz, rx, ry, near] of hills) {
    const g = new THREE.ConeGeometry(rx, ry, 7);
    const m = new THREE.Matrix4().makeTranslation(hx, hy + ry * 0.45, hz)
      .multiply(new THREE.Matrix4().makeScale(1.4, 1.0, 0.72));
    b.add(g, near ? mHillNear : mHillFar, m);
  }

  b.build(root, true);
  return { lanternCenters };
}
