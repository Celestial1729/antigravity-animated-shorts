// 3D Stylized World for "The 38-Minute War" (Anglo-Zanzibar War, August 27, 1896):
// Reuses Batch, boxGeo, quad, lam (twoTone) and paint.ts HD painted textures from templates/bridge/.
// Builds:
//   - Stone Town waterfront quay, coral-stone embankment, sandy beach, coconut palm trees, Omani townhouses
//   - Beit al-Hukm Palace (3-story coral-stone facade + 3 tiers of dark timber balconies + dynamic damaged/burning states + palace flagpole)
//   - 17th-century bronze shore cannon + carriage (intact vs shattered after 9:02 AM)
//   - 5 Victorian Royal Navy Warships (HMS St George, Philomel, Racoon, Thrush, Sparrow) with gun muzzle world coords
//   - Dynamic HHS Glasgow royal pleasure yacht (bobs -> fires tiny puff -> sinks leaving masts poking out!)
//   - German Consulate compound (white plaster, wrought-iron gate, beach ramp, 1896 black-white-red Imperial flag)
//   - Shot 11 Analogy Set (x = +140): 5 massive ink-outlined iron steam trains vs tiny wooden dugout canoe
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { planksHD, beamHD, stoneHD, cobbleHD, grassHD, roofHD, facadeHD, ctex, rng } from "./paint";
import { twoTone } from "./shade";

export const D0 = 2.6; // Stone Town waterfront quay height above water y = 0 (m)
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export type V3 = [number, number, number];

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

const quadUp = (x0: number, x1: number, z0: number, z1: number, u: number, v: number, y: number) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
};

const wallQuad = (x0: number, x1: number, z: number, dir: number, y1 = D0) => {
  const g = new THREE.BufferGeometry(), y0 = -0.8;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4, v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
};

/** Period-accurate 1896 flags: plain crimson Sultanate of Zanzibar, Royal Navy White Ensign, Imperial German Tricolour. */
export const zanzibarFlagTex = () => ctex("flag_zanzibar", 256, 160, (g) => {
  g.fillStyle = "#c8282c"; g.fillRect(0, 0, 256, 160);
  g.fillStyle = "rgba(0,0,0,0.08)"; g.fillRect(0, 130, 256, 30);
});

export const germanFlagTex = () => ctex("flag_german_1896", 256, 160, (g) => {
  g.fillStyle = "#1d1e24"; g.fillRect(0, 0, 256, 54);
  g.fillStyle = "#f4f1e8"; g.fillRect(0, 54, 256, 53);
  g.fillStyle = "#cc2a28"; g.fillRect(0, 107, 256, 53);
});

export const whiteEnsignTex = () => ctex("flag_rn_1896", 256, 160, (g) => {
  g.fillStyle = "#f7f4ec"; g.fillRect(0, 0, 256, 160);
  // St George red cross across whole ensign
  g.fillStyle = "#c82828"; g.fillRect(114, 0, 28, 160); g.fillRect(0, 66, 256, 28);
  // Union canton top-left
  g.fillStyle = "#1d3a78"; g.fillRect(0, 0, 114, 66);
  g.strokeStyle = "#f7f4ec"; g.lineWidth = 10;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(114, 66); g.moveTo(114, 0); g.lineTo(0, 66); g.stroke();
  g.fillStyle = "#f7f4ec"; g.fillRect(48, 0, 18, 66); g.fillRect(0, 25, 114, 16);
  g.fillStyle = "#c82828"; g.fillRect(52, 0, 10, 66); g.fillRect(0, 29, 114, 8);
});

/** Curving tropical coconut palm tree with segmented trunk & arched fronds. */
function addPalm(b: Batch, x: number, y: number, z: number, height: number, seed: number, mTrunk: THREE.Material, mLeaf: THREE.Material) {
  const r = rng(seed);
  const leanX = (r() - 0.5) * 2.2, leanZ = (r() - 0.5) * 1.8;
  const segs = 5;
  let px = x, py = y, pz = z;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const nx = x + leanX * t1 * t1, ny = y + height * t1, nz = z + leanZ * t1 * t1;
    const dx = nx - px, dy = ny - py, dz = nz - pz, len = Math.hypot(dx, dy, dz);
    const rad0 = 0.24 * (1 - 0.52 * t0), rad1 = 0.24 * (1 - 0.52 * t1);
    const cyl = new THREE.CylinderGeometry(rad1, rad0, len + 0.08, 7);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(dx / len, dy / len, dz / len));
    b.add(cyl, mTrunk, new THREE.Matrix4().compose(V((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2), q, V(1, 1, 1)));
    px = nx; py = ny; pz = nz;
  }
  // 7 arching palm fronds radiating from crown
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.35;
    const fl = 2.6 + r() * 0.9;
    const frond = new THREE.ConeGeometry(0.62, fl, 4);
    frond.rotateX(Math.PI / 2);
    frond.scale(1.0, 0.22, 1.0);
    const m = new THREE.Matrix4()
      .makeTranslation(px + Math.cos(a) * fl * 0.48, py - 0.15, pz + Math.sin(a) * fl * 0.48)
      .multiply(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2))
      .multiply(new THREE.Matrix4().makeRotationX(0.32 + (i % 2) * 0.18));
    b.add(frond, mLeaf, m);
  }
}

/** Victorian Royal Navy steel warship (broadside facing +z toward the palace). Returns gun muzzle & funnel positions. */
function addWarship(
  b: Batch,
  x: number, z: number, len: number, beamW: number, big: boolean,
  mHull: THREE.Material, mDeck: THREE.Material, mFunnel: THREE.Material, mBlack: THREE.Material, mBrass: THREE.Material, mWhite: THREE.Material,
  muzzles: V3[], funnels: V3[],
) {
  const hl = len / 2, hw = beamW / 2, hHull = big ? 3.4 : 2.3;
  // Tapered main steel hull + pointed bow & stern wedges
  b.add(boxGeo(V(x - hl * 0.72, -0.4, z - hw), V(x + hl * 0.72, hHull, z + hw), 4), mHull);
  // Bow (+x) and stern (-x) prows
  const bow = new THREE.CylinderGeometry(0.15, hw * 1.15, hl * 0.42, 4);
  bow.rotateZ(-Math.PI / 2); bow.rotateX(Math.PI / 4);
  b.add(bow, mHull, new THREE.Matrix4().makeTranslation(x + hl * 0.88, hHull * 0.46, z).multiply(new THREE.Matrix4().makeScale(1, hHull / (hw * 1.4), 1.1)));
  const stern = new THREE.CylinderGeometry(0.35, hw * 1.12, hl * 0.34, 4);
  stern.rotateZ(Math.PI / 2); stern.rotateX(Math.PI / 4);
  b.add(stern, mHull, new THREE.Matrix4().makeTranslation(x - hl * 0.84, hHull * 0.46, z).multiply(new THREE.Matrix4().makeScale(1, hHull / (hw * 1.4), 1.05)));
  // White hull waterline stripe & wooden top deck
  b.add(boxGeo(V(x - hl * 0.70, hHull - 0.06, z - hw + 0.12), V(x + hl * 0.70, hHull + 0.08, z + hw - 0.12), 2), mDeck);
  // Armored superstructure / bridge deck (compact so quarterdeck & foredeck stay open for characters!)
  const sH = big ? 2.2 : 1.4;
  b.add(boxGeo(V(x - hl * 0.30, hHull, z - hw * 0.62), V(x + hl * 0.30, hHull + sH, z + hw * 0.62), 3), mWhite);
  b.add(boxGeo(V(x + hl * 0.12, hHull + sH, z - hw * 0.50), V(x + hl * 0.28, hHull + sH + 1.35, z + hw * 0.50), 2), mWhite);
  // Tall ochre-buff Victorian naval funnels with black top bands!
  const fCount = big ? 2 : 1;
  for (let i = 0; i < fCount; i++) {
    const fx = x + (fCount === 2 ? (i === 0 ? -hl * 0.11 : hl * 0.08) : 0);
    const fH = big ? 6.2 : 4.4, fR = big ? 0.92 : 0.65;
    const fTop = hHull + sH + fH;
    b.add(new THREE.CylinderGeometry(fR * 0.96, fR, fH * 0.78, 10), mFunnel, new THREE.Matrix4().makeTranslation(fx, hHull + sH + fH * 0.39, z));
    b.add(new THREE.CylinderGeometry(fR * 0.98, fR * 0.96, fH * 0.22, 10), mBlack, new THREE.Matrix4().makeTranslation(fx, hHull + sH + fH * 0.89, z));
    funnels.push([fx, fTop + 0.3, z]);
  }
  // Fighting masts with yards & crow's nests
  for (const mx of [x - hl * 0.54, x + hl * 0.50]) {
    const mH = big ? 12.0 : 8.5;
    b.add(new THREE.CylinderGeometry(0.14, 0.22, mH, 8), mFunnel, new THREE.Matrix4().makeTranslation(mx, hHull + mH * 0.5, z));
    b.add(new THREE.CylinderGeometry(0.75, 0.55, 0.65, 8), mHull, new THREE.Matrix4().makeTranslation(mx, hHull + mH * 0.62, z));
    b.add(boxGeo(V(mx - 0.1, hHull + mH * 0.72, z - 2.6), V(mx + 0.1, hHull + mH * 0.72 + 0.18, z + 2.6)), mBlack);
  }
  // Heavy armoured gun turrets + protruding cannon barrels aimed directly at the palace (+z)!
  const tXs = big ? [x - hl * 0.66, x, x + hl * 0.66] : [x - hl * 0.38, x + hl * 0.38];
  for (const tx of tXs) {
    const ty = hHull + (tx === x ? sH + 0.45 : 0.65);
    b.add(new THREE.CylinderGeometry(big ? 1.35 : 0.95, big ? 1.45 : 1.0, 1.15, 10), mHull, new THREE.Matrix4().makeTranslation(tx, ty, z + hw * 0.15));
    const bLen = big ? 3.8 : 2.6;
    const bar = new THREE.CylinderGeometry(0.14, 0.21, bLen, 8);
    bar.rotateX(Math.PI / 2);
    b.add(bar, mBlack, new THREE.Matrix4().makeTranslation(tx, ty + 0.18, z + hw * 0.45 + bLen * 0.5));
    b.add(new THREE.CylinderGeometry(0.24, 0.24, 0.25, 8), mBrass, new THREE.Matrix4().makeTranslation(tx, ty + 0.72, z + hw * 0.15));
    muzzles.push([tx, ty + 0.18, z + hw * 0.45 + bLen + 0.25]);
  }
}

/** Build the Sultan's wooden royal pleasure yacht HHS Glasgow as its own movable THREE.Group (bobs & sinks!). */
function buildGlasgow(
  mWoodHull: THREE.Material, mDeck: THREE.Material, mWhite: THREE.Material, mFunnel: THREE.Material, mBrass: THREE.Material, mBlack: THREE.Material,
): { group: THREE.Group; gunTip: THREE.Vector3; pennant: THREE.Mesh } {
  const g = new THREE.Group();
  const b = new Batch();
  // Cute wooden cream-and-ochre yacht hull (length 11 m, beam 3.2 m, centered at local origin)
  b.add(boxGeo(V(-3.8, -0.6, -1.5), V(3.8, 1.35, 1.5), 2), mWhite);
  b.add(boxGeo(V(-3.9, 1.05, -1.58), V(3.9, 1.42, 1.58), 2), mWoodHull);
  const bow = new THREE.CylinderGeometry(0.1, 1.5, 2.2, 4);
  bow.rotateZ(-Math.PI / 2); bow.rotateX(Math.PI / 4);
  b.add(bow, mWhite, new THREE.Matrix4().makeTranslation(4.8, 0.4, 0).multiply(new THREE.Matrix4().makeScale(1, 0.88, 1.0)));
  const stern = new THREE.CylinderGeometry(0.3, 1.45, 1.7, 4);
  stern.rotateZ(Math.PI / 2); stern.rotateX(Math.PI / 4);
  b.add(stern, mWhite, new THREE.Matrix4().makeTranslation(-4.5, 0.4, 0).multiply(new THREE.Matrix4().makeScale(1, 0.88, 1.0)));
  b.add(boxGeo(V(-3.6, 1.34, -1.4), V(3.6, 1.44, 1.4), 1.5), mDeck);
  // Tiny wooden cabin & dainty cream funnel
  b.add(boxGeo(V(-2.2, 1.44, -0.95), V(1.2, 2.45, 0.95), 2), mWoodHull);
  b.add(new THREE.CylinderGeometry(0.34, 0.38, 2.4, 10), mFunnel, new THREE.Matrix4().makeTranslation(-0.3, 3.6, 0));
  b.add(new THREE.CylinderGeometry(0.35, 0.35, 0.4, 10), mBlack, new THREE.Matrix4().makeTranslation(-0.3, 4.75, 0));
  // Two tall raked wooden masts (height 7.8 m — so even when hull sinks to y = -3.4, top 4.4 m of masts stick cleanly above water!)
  for (const mx of [-2.4, 2.0]) {
    b.add(new THREE.CylinderGeometry(0.08, 0.14, 7.6, 8), mWoodHull, new THREE.Matrix4().makeTranslation(mx, 5.1, 0));
    b.add(boxGeo(V(mx - 0.06, 6.2, -1.4), V(mx + 0.06, 6.32, 1.4)), mWoodHull);
  }
  // Comical gleaming brass Gatling gun + tiny 9-pounder aimed toward HMS St George (-z)!
  const gat = new THREE.CylinderGeometry(0.14, 0.16, 1.35, 8);
  gat.rotateX(Math.PI / 2);
  b.add(gat, mBrass, new THREE.Matrix4().makeTranslation(2.8, 2.05, -0.9));
  b.add(new THREE.CylinderGeometry(0.1, 0.25, 0.7, 6), mBlack, new THREE.Matrix4().makeTranslation(2.8, 1.72, -0.4));
  b.build(g, true);
  const pennant = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.75, 8, 1),
    lam("zFlagM", () => ({ map: zanzibarFlagTex(), side: THREE.DoubleSide })),
  );
  pennant.position.set(2.0, 8.4, 0);
  g.add(pennant);
  return { group: g, gunTip: V(2.8, 2.05, -1.7), pennant };
}

/** Shot 11 Analogy Set at x = +140: 5 colossal ink-outlined iron steam trains thundering toward a tiny wooden canoe. */
function buildAnalogySet(root: THREE.Object3D, mIron: THREE.Material, mBlack: THREE.Material, mRed: THREE.Material, mBrass: THREE.Material, mWood: THREE.Material, mStone: THREE.Material) {
  const b = new Batch();
  const X0 = 140;
  // Wide stone causeway pier running across the sunset water (z = -4 .. +60)
  b.add(boxGeo(V(X0 - 15, -0.5, -2), V(X0 + 15, 1.6, 65), 3), mStone);
  // 5 huge iron steam locomotives lined abreast facing -z toward the tiny canoe!
  const xs = [-10.4, -5.2, 0, 5.2, 10.4];
  xs.forEach((dx, idx) => {
    const tx = X0 + dx, tz = 7.0 + Math.abs(dx) * 0.25;
    // Heavy steel chassis + scarlet front buffer beam
    b.add(boxGeo(V(tx - 1.55, 2.1, tz - 3.5), V(tx + 1.55, 3.1, tz + 7.5), 2), mBlack);
    b.add(boxGeo(V(tx - 1.65, 2.35, tz - 4.0), V(tx + 1.65, 2.95, tz - 3.45)), mRed);
    // Angled iron cowcatcher wedge below buffer beam
    for (let bar = -3; bar <= 3; bar++) {
      const bx = tx + bar * 0.42;
      b.add(boxGeo(V(bx - 0.08, 1.65, tz - 4.55 + Math.abs(bar) * 0.16), V(bx + 0.08, 2.42, tz - 3.75)), mBlack);
    }
    // Massive cylindrical iron boiler + tall smokestack + gleaming brass boiler dome & front headlamp!
    const boil = new THREE.CylinderGeometry(1.38, 1.38, 8.2, 14);
    boil.rotateX(Math.PI / 2);
    b.add(boil, mIron, new THREE.Matrix4().makeTranslation(tx, 4.45, tz + 0.8));
    // Boiler front smokebox door & gleaming brass headlamp facing camera (-z)!
    const front = new THREE.CylinderGeometry(1.12, 1.18, 0.35, 14);
    front.rotateX(Math.PI / 2);
    b.add(front, mBlack, new THREE.Matrix4().makeTranslation(tx, 4.45, tz - 3.42));
    const lamp = new THREE.CylinderGeometry(0.46, 0.46, 0.52, 12);
    lamp.rotateX(Math.PI / 2);
    b.add(lamp, mBrass, new THREE.Matrix4().makeTranslation(tx, 5.75, tz - 3.55));
    b.add(new THREE.CylinderGeometry(0.55, 0.36, 2.4, 10), mBlack, new THREE.Matrix4().makeTranslation(tx, 6.75, tz - 2.2));
    b.add(new THREE.SphereGeometry(0.62, 10, 8), mBrass, new THREE.Matrix4().makeTranslation(tx, 5.85, tz + 0.6));
    // Tall iron cab behind boiler
    b.add(boxGeo(V(tx - 1.65, 3.1, tz + 4.4), V(tx + 1.65, 7.2, tz + 8.0), 2), idx % 2 ? mRed : mIron);
    b.add(boxGeo(V(tx - 1.85, 7.2, tz + 4.1), V(tx + 1.85, 7.55, tz + 8.3), 2), mBlack);
    // Big red spoked drive wheels
    for (const wz of [-1.2, 1.4, 4.0]) for (const sx of [-1.55, 1.55]) {
      const wh = new THREE.CylinderGeometry(0.95, 0.95, 0.26, 12);
      wh.rotateZ(Math.PI / 2);
      b.add(wh, mRed, new THREE.Matrix4().makeTranslation(tx + sx, 2.55, tz + wz));
    }
  });
  b.build(root, true);

  // Tiny wooden dugout canoe bobbing at (X0, 0.12, -10.5)
  const canoeG = new THREE.Group();
  const cb = new Batch();
  cb.add(boxGeo(V(-0.55, 0.0, -1.35), V(0.55, 0.55, 1.35), 1.2), mWood);
  for (const s of [-1, 1]) {
    const tip = new THREE.ConeGeometry(0.58, 1.15, 4);
    tip.rotateX(s > 0 ? Math.PI / 2 : -Math.PI / 2); tip.rotateZ(Math.PI / 4);
    cb.add(tip, mWood, new THREE.Matrix4().makeTranslation(0, 0.3, s * 1.88));
  }
  cb.build(canoeG, true);
  canoeG.position.set(X0, 0.05, -10.2);
  root.add(canoeG);
  return canoeG;
}

export type ZanzibarBuilt = {
  muzzles: V3[];
  funnels: V3[];
  palaceFlag: THREE.Mesh;
  palaceFlagBaseY: number;
  germanFlag: THREE.Mesh;
  rnFlag: THREE.Mesh;
  balconiesIntact: THREE.Group;
  balconiesCharred: THREE.Group;
  cannonIntact: THREE.Group;
  cannonWrecked: THREE.Group;
  glasgow: THREE.Group;
  glasgowPennant: THREE.Mesh;
  canoe: THREE.Group;
  consulateBoat: THREE.Group;
};

export function buildZanzibarWorld(root: THREE.Object3D): ZanzibarBuilt {
  const b = new Batch();
  const muzzles: V3[] = [];
  const funnels: V3[] = [];

  // Shared two-tone painted materials (all built on templates/bridge/paint.ts HD painters!)
  const mWall = lam("zWall", () => ({ map: stoneHD("wallHD") }));
  const mCope = lam("zCope", () => ({ map: stoneHD("copeHD") }));
  const mPalaceCream = lam("palaceCream", () => ({ map: stoneHD("tstoneHD"), color: "#f6ecd8" }));
  const mSandQuay = lam("sandQuay", () => ({ map: cobbleHD(), color: "#e6d4b2" }));
  const mGrass = lam("zGrass", () => ({ map: grassHD(), color: "#76b050" }));
  const mDeckWood = lam("zDeck", () => ({ map: planksHD() }));
  const mDarkTimber = lam("zTimber", () => ({ map: beamHD(), color: "#7d4f32" }));
  const mCharredWood = lam("zCharred", () => ({ map: beamHD(), color: "#3d3330" }));
  const mRedTrim = lam("zRedTrim", () => ({ color: "#c23b32" }));
  const mTerracotta = lam("zRoofTerra", () => ({ map: roofHD("#c4583d") }));
  const mSlate = lam("zRoofSlate", () => ({ map: roofHD("#4c566a", true) }));
  const mSteelHull = twoTone(new THREE.MeshPhongMaterial({ color: "#596474", specular: "#b4c0cf", shininess: 40 }), 0.2);
  const mFunnelBuff = lam("rnFunnel", () => ({ color: "#e5ba68" }));
  const mShipWhite = lam("rnWhite", () => ({ color: "#f0ece2" }));
  const mIronBlack = twoTone(new THREE.MeshPhongMaterial({ color: "#333842", specular: "#8a92a0", shininess: 45 }), 0.15);
  const mBrass = twoTone(new THREE.MeshPhongMaterial({ color: "#e5bc54", specular: "#fff4cc", shininess: 70 }), 0.2);
  const mBronzePatina = twoTone(new THREE.MeshPhongMaterial({ color: "#528c74", specular: "#b2dfd0", shininess: 55 }), 0.2);
  const mPalmTrunk = lam("palmTrunk", () => ({ color: "#8c6444" }));
  const mPalmLeaf = lam("palmLeaf", () => ({ color: "#4d9c44" }));
  const mConsulWhite = lam("consulWhite", () => ({ color: "#f6f2e8" }));
  const mWinGlass = lam("palaceGlass", () => ({ color: "#5870a8" }));
  const mHill = lam("zHill", () => ({ color: "#6a9e5e" }));

  // ---- 1. WATERFRONT QUAY, EMBANKMENT & STONE TOWN PROMENADE ----
  b.add(quadUp(-260, 260, 18, 220, 90, 50, D0), mGrass);
  b.add(quadUp(-90, 90, 18, 46, 22, 7, D0 + 0.02), mSandQuay);
  // Sandy ramp down to water at the German Consulate beach (x = 26..42, z = 14..18.5)
  b.add(quad(V(24, -0.3, 12.5), V(44, -0.3, 12.5), V(44, D0 + 0.03, 18.5), V(24, D0 + 0.03, 18.5), 4, 2), mSandQuay);
  // Coral-stone sea wall (split around the German Consulate beach ramp!)
  b.add(wallQuad(-240, 24, 18, -1, D0), mWall);
  b.add(wallQuad(44, 240, 18, -1, D0), mWall);
  b.add(boxGeo(V(-140, D0, 17.6), V(24, D0 + 0.35, 18.4), 2), mCope);
  b.add(boxGeo(V(44, D0, 17.6), V(140, D0 + 0.35, 18.4), 2), mCope);

  // ---- 2. BEIT AL-HUKM PALACE (x = -12..+12, z = 30..44, y = D0) ----
  const PZ = 30, PW = 22, PD = 13, PH = 12.6;
  // Main 3-story cream coral-stone palace core
  b.add(boxGeo(V(-PW / 2, D0, PZ), V(PW / 2, D0 + PH, PZ + PD), 3), mPalaceCream);
  // Crenellated coral-stone roof parapet & central clock/flag cupola tower
  b.add(boxGeo(V(-PW / 2 - 0.3, D0 + PH, PZ - 0.3), V(PW / 2 + 0.3, D0 + PH + 0.85, PZ + PD + 0.3), 2), mCope);
  b.add(boxGeo(V(-3.4, D0 + PH + 0.85, PZ + 1.0), V(3.4, D0 + PH + 4.4, PZ + 7.2), 2), mPalaceCream);
  b.add(boxGeo(V(-3.8, D0 + PH + 4.4, PZ + 0.7), V(3.8, D0 + PH + 4.9, PZ + 7.5), 2), mCope);
  const dome = new THREE.ConeGeometry(4.2, 2.2, 4);
  dome.rotateY(Math.PI / 4);
  b.add(dome, mTerracotta, new THREE.Matrix4().makeTranslation(0, D0 + PH + 6.0, PZ + 4.1));
  // Tall wooden palace flagpole
  const poleTop = D0 + PH + 11.4;
  b.add(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8), mShipWhite, new THREE.Matrix4().makeTranslation(0, poleTop - 3.1, PZ + 4.1));
  // Grand palace entrance stairs facing the harbour
  for (let st = 0; st < 4; st++) {
    b.add(boxGeo(V(-4.2 - st * 0.25, D0 + st * 0.22, PZ - 2.6 + st * 0.55), V(4.2 + st * 0.25, D0 + (st + 1) * 0.22, PZ + 0.1), 2), mCope);
  }
  // Ornate dark arched palace doors & upper facade windows
  b.add(boxGeo(V(-2.0, D0 + 0.88, PZ - 0.15), V(2.0, D0 + 4.2, PZ + 0.1), 1.5), mDarkTimber);
  for (let fl = 0; fl < 3; fl++) {
    for (const wx of [-8.2, -4.6, 4.6, 8.2]) {
      const wy = D0 + 1.4 + fl * 3.8;
      b.add(boxGeo(V(wx - 0.95, wy, PZ - 0.12), V(wx + 0.95, wy + 2.2, PZ + 0.08)), mWinGlass);
      b.add(boxGeo(V(wx - 1.15, wy - 0.15, PZ - 0.18), V(wx + 1.15, wy, PZ + 0.08)), mCope);
    }
  }
  // Back door alley side of palace (x = -11, z = 43.2) for Shot 8 Khalid escape!
  b.add(boxGeo(V(-11.2, D0, PZ + PD - 0.1), V(-7.6, D0 + 3.4, PZ + PD + 0.25)), mDarkTimber);

  // Dynamic Palace Wooden Balconies (INTACT vs CHARRED/SHATTERED!)
  const balconiesIntact = new THREE.Group();
  const bi = new Batch();
  for (let fl = 1; fl <= 2; fl++) {
    const by = D0 + fl * 3.9;
    bi.add(boxGeo(V(-PW / 2 - 1.4, by, PZ - 2.3), V(PW / 2 + 1.4, by + 0.34, PZ + 0.1), 2, true), mDarkTimber);
    bi.add(boxGeo(V(-PW / 2 - 1.4, by + 1.12, PZ - 2.3), V(PW / 2 + 1.4, by + 1.28, PZ - 2.12), 2), mDarkTimber);
    for (let px = -PW / 2 - 1.2; px <= PW / 2 + 1.25; px += 2.6) {
      bi.add(boxGeo(V(px - 0.12, by - 3.9, PZ - 2.25), V(px + 0.12, by + 1.2, PZ - 2.02), 1.5), mDarkTimber);
    }
  }
  // Deep pitched wooden veranda roof overhang
  bi.add(boxGeo(V(-PW / 2 - 1.7, D0 + PH - 0.6, PZ - 2.5), V(PW / 2 + 1.7, D0 + PH - 0.2, PZ + 0.1), 2, true), mTerracotta);
  bi.build(balconiesIntact, true);
  root.add(balconiesIntact);

  const balconiesCharred = new THREE.Group();
  const bc = new Batch();
  for (let fl = 1; fl <= 2; fl++) {
    const by = D0 + fl * 3.9;
    // Left & right broken jagged stubs (center blasted away!)
    bc.add(boxGeo(V(-PW / 2 - 1.2, by, PZ - 2.0), V(-4.2, by + 0.32, PZ + 0.1), 2, true), mCharredWood);
    bc.add(boxGeo(V(4.6, by, PZ - 1.9), V(PW / 2 + 1.2, by + 0.32, PZ + 0.1), 2, true), mCharredWood);
    for (const px of [-11.4, -7.8, 7.8, 11.4]) {
      bc.add(boxGeo(V(px - 0.12, by - 3.9, PZ - 1.95), V(px + 0.12, by + 0.85, PZ - 1.72)), mCharredWood);
    }
  }
  // Fallen charred timber rubble piled on the palace steps
  for (const [rx, rz, rot] of [[-3.2, PZ - 3.4, 0.3], [1.4, PZ - 4.1, -0.5], [4.2, PZ - 2.8, 0.8], [-0.8, PZ - 2.9, -0.2]] as const) {
    bc.add(boxGeo(V(-1.4, 0, -0.18), V(1.4, 0.24, 0.18)), mCharredWood, new THREE.Matrix4().makeTranslation(rx, D0 + 0.15, rz).multiply(new THREE.Matrix4().makeRotationY(rot)));
  }
  bc.build(balconiesCharred, true);
  balconiesCharred.visible = false;
  root.add(balconiesCharred);

  // ---- 3. 17th-CENTURY BRONZE SHORE CANNON (Intact vs Shattered!) ----
  const cannonIntact = new THREE.Group();
  const ci = new Batch();
  const cx = -6.2, cz = 22.4;
  // Wooden gun carriage & spoked wheels
  ci.add(boxGeo(V(cx - 0.65, D0 + 0.42, cz - 0.7), V(cx + 0.65, D0 + 0.92, cz + 1.35), 1), mDarkTimber);
  for (const sx of [-0.72, 0.72]) {
    const wh = new THREE.CylinderGeometry(0.55, 0.55, 0.18, 12);
    wh.rotateZ(Math.PI / 2);
    ci.add(wh, mDarkTimber, new THREE.Matrix4().makeTranslation(cx + sx, D0 + 0.55, cz - 0.15));
  }
  // Ornate green-patina bronze cannon barrel aimed out at the 5 warships (-z)!
  const barrel = new THREE.CylinderGeometry(0.18, 0.30, 2.55, 10);
  barrel.rotateX(Math.PI / 2);
  ci.add(barrel, mBronzePatina, new THREE.Matrix4().makeTranslation(cx, D0 + 1.15, cz - 0.35));
  ci.add(new THREE.SphereGeometry(0.22, 8, 8), mBrass, new THREE.Matrix4().makeTranslation(cx, D0 + 1.15, cz + 1.0));
  // Rounded burlap canvas sandbag parapet
  const mBurlap = lam("burlapSandbag", () => ({ color: "#d5bc8e" }));
  for (let row = 0; row < 2; row++) {
    for (let k = -2; k <= 2 - row; k++) {
      const bx = cx + (k + row * 0.5) * 0.78, by = D0 + 0.22 + row * 0.34, bz = cz - 1.78 + Math.abs(k) * 0.14;
      const bag = new THREE.SphereGeometry(0.45, 9, 7);
      bag.scale(1.05, 0.48, 0.62);
      ci.add(bag, mBurlap, new THREE.Matrix4().makeTranslation(bx, by, bz).multiply(new THREE.Matrix4().makeRotationY(k * -0.12)));
    }
  }
  ci.build(cannonIntact, true);
  root.add(cannonIntact);

  const cannonWrecked = new THREE.Group();
  const cw = new Batch();
  const wBar = new THREE.CylinderGeometry(0.18, 0.30, 2.55, 10);
  wBar.rotateX(Math.PI / 2);
  cw.add(wBar, mBronzePatina, new THREE.Matrix4().makeTranslation(cx + 0.4, D0 + 0.25, cz + 0.5).multiply(new THREE.Matrix4().makeRotationY(0.7)).multiply(new THREE.Matrix4().makeRotationZ(0.25)));
  for (const [dx, dz, ry] of [[-0.8, -0.3, 0.4], [0.9, -0.6, -0.7], [-0.2, 0.9, 1.1]] as const) {
    cw.add(boxGeo(V(-0.6, 0, -0.12), V(0.6, 0.18, 0.12)), mCharredWood, new THREE.Matrix4().makeTranslation(cx + dx, D0 + 0.08, cz + dz).multiply(new THREE.Matrix4().makeRotationY(ry)));
  }
  cw.build(cannonWrecked, true);
  cannonWrecked.visible = false;
  root.add(cannonWrecked);

  // ---- 4. GERMAN CONSULATE NEXT DOOR (x = +34, z = 30, white colonial facade + black iron gate + beach!) ----
  const GX = 34, GZ = 31;
  b.add(boxGeo(V(GX - 6.5, D0, GZ), V(GX + 6.5, D0 + 7.4, GZ + 9.0), 3), mConsulWhite);
  b.add(boxGeo(V(GX - 7.1, D0 + 7.4, GZ - 0.5), V(GX + 7.1, D0 + 7.85, GZ + 9.5), 2), mTerracotta);
  const gRoof = new THREE.ConeGeometry(8.5, 2.6, 4);
  gRoof.rotateY(Math.PI / 4);
  b.add(gRoof, mTerracotta, new THREE.Matrix4().makeTranslation(GX, D0 + 9.1, GZ + 4.5));
  // Consulate windows & dark arched door
  b.add(boxGeo(V(GX - 1.3, D0, GZ - 0.1), V(GX + 1.3, D0 + 3.0, GZ + 0.1)), mDarkTimber);
  for (const wx of [GX - 4.0, GX + 4.0]) for (const wy of [D0 + 1.2, D0 + 4.4]) {
    b.add(boxGeo(V(wx - 0.85, wy, GZ - 0.1), V(wx + 0.85, wy + 1.8, GZ + 0.08)), mWinGlass);
  }
  // White stone compound wall + black iron fence + open gate facing British marines at z = 23.2
  for (const [fx0, fx1] of [[GX - 8.5, GX - 2.4], [GX + 2.4, GX + 8.5]]) {
    b.add(boxGeo(V(fx0, D0, 23.0), V(fx1, D0 + 0.9, 23.5), 2), mConsulWhite);
    b.add(boxGeo(V(fx0, D0 + 2.05, 23.18), V(fx1, D0 + 2.2, 23.32)), mIronBlack);
    for (let px = fx0 + 0.3; px <= fx1 - 0.2; px += 0.65) {
      b.add(boxGeo(V(px - 0.04, D0 + 0.9, 23.2), V(px + 0.04, D0 + 2.25, 23.3)), mIronBlack);
    }
  }
  // Gate pillars
  for (const px of [GX - 2.4, GX + 2.4]) {
    b.add(boxGeo(V(px - 0.38, D0, 22.85), V(px + 0.38, D0 + 2.7, 23.65), 1.5), mConsulWhite);
  }
  // German Consulate flagpole
  b.add(new THREE.CylinderGeometry(0.07, 0.1, 6.0, 8), mShipWhite, new THREE.Matrix4().makeTranslation(GX + 4.8, D0 + 10.6, GZ + 0.4));

  // Wooden rowboat used by German sailors in Shot 13 to carry Khalid off consulate sand!
  const consulateBoat = new THREE.Group();
  const cbb = new Batch();
  cbb.add(boxGeo(V(-1.7, 0, -0.68), V(1.7, 0.62, 0.68), 1.5), mDarkTimber);
  for (const sx of [-1, 1]) {
    const end = new THREE.ConeGeometry(0.68, 0.85, 4);
    end.rotateZ(sx > 0 ? -Math.PI / 2 : Math.PI / 2); end.rotateX(Math.PI / 4);
    cbb.add(end, mDarkTimber, new THREE.Matrix4().makeTranslation(sx * 2.1, 0.32, 0));
  }
  cbb.build(consulateBoat, true);
  consulateBoat.visible = false;
  root.add(consulateBoat);

  // ---- 5. STONE TOWN WATERFRONT TOWNHOUSES, BACK ALLEY & PALM TREES ----
  const houses: [number, number, number, number, number, string, string][] = [
    [-22, 34, 11, 8.6, 10, "#ebd8b8", "#507a78"],
    [-35, 36, 12, 9.8, 11, "#dfbe96", "#426888"],
    [-49, 34, 13, 8.2, 10, "#e8d2b2", "#8a483a"],
    [-20, 50, 12, 8.8, 10, "#e5cba2", "#4e6d68"], // palace back alley wall!
    [-34, 52, 11, 9.4, 10, "#eddac0", "#684e40"],
    [18, 35, 10, 8.0, 9, "#e6d2b0", "#426888"],
    [50, 35, 13, 9.2, 10, "#dfc29a", "#587858"],
    [-6, 54, 14, 9.0, 10, "#ead6b8", "#78483c"],
  ];
  houses.forEach(([hx, hz, hw, hh, hd, wall, shut], i) => {
    const fM = lam(`st_fac_${i}`, () => ({ map: facadeHD(`st_${i}`, hw, hh, { wall, shutter: shut, door: i % 2 === 0 }) }));
    b.add(boxGeo(V(hx - hw / 2, D0, hz), V(hx + hw / 2, D0 + hh, hz + hd), 0), fM);
    b.add(boxGeo(V(hx - hw / 2 - 0.25, D0 + hh, hz - 0.25), V(hx + hw / 2 + 0.25, D0 + hh + 0.55, hz + hd + 0.25), 2), mCope);
  });

  // Tropical coconut palm trees framing the quay & beach (strictly clear of all camera paths!)
  const palms: [number, number, number][] = [
    [-15.2, 23.5, 9.2], [-28.5, 22.5, 10.5], [-42.0, 24.0, 9.8],
    [14.8, 24.0, 9.5], [22.2, 26.5, 10.2], [43.5, 23.0, 10.0],
    [48.5, 27.5, 11.2], [-14.0, 44.5, 9.6], [15.5, 45.0, 10.4],
  ];
  palms.forEach(([px, pz, ph], i) => addPalm(b, px, D0, pz, ph, 700 + i * 19, mPalmTrunk, mPalmLeaf));

  // Distant sunny green island hills behind Stone Town
  for (const [hx, hz, rx, ry] of [[-55, 115, 65, 22], [10, 128, 78, 26], [68, 118, 68, 24]] as const) {
    const h = new THREE.ConeGeometry(rx, ry, 7);
    b.add(h, mHill, new THREE.Matrix4().makeTranslation(hx, D0 + ry * 0.42, hz).multiply(new THREE.Matrix4().makeScale(1.4, 1, 0.7)));
  }

  // ---- 6. THE FIVE ROYAL NAVY WARSHIPS LINED UP OFF THE PALACE ----
  // HMS St George (flagship armoured cruiser, right-center)
  addWarship(b, 15.0, -33.0, 34, 6.2, true, mSteelHull, mDeckWood, mFunnelBuff, mIronBlack, mBrass, mShipWhite, muzzles, funnels);
  // HMS Philomel (cruiser, left-center)
  addWarship(b, -18.5, -31.0, 26, 5.0, true, mSteelHull, mDeckWood, mFunnelBuff, mIronBlack, mBrass, mShipWhite, muzzles, funnels);
  // HMS Racoon (cruiser, front center right outside palace windows!)
  addWarship(b, -2.5, -23.0, 23, 4.5, false, mSteelHull, mDeckWood, mFunnelBuff, mIronBlack, mBrass, mShipWhite, muzzles, funnels);
  // HMS Thrush & HMS Sparrow (flanking gunboats)
  addWarship(b, -38.0, -25.0, 18, 3.8, false, mSteelHull, mDeckWood, mFunnelBuff, mIronBlack, mBrass, mShipWhite, muzzles, funnels);
  addWarship(b, 38.0, -25.5, 18, 3.8, false, mSteelHull, mDeckWood, mFunnelBuff, mIronBlack, mBrass, mShipWhite, muzzles, funnels);

  b.build(root, true);

  // ---- 7. DYNAMIC FLAGS (Palace crimson flag, German Imperial flag, Royal Navy White Ensign) ----
  const palaceFlag = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.8, 10, 1),
    lam("zFlagPal", () => ({ map: zanzibarFlagTex(), side: THREE.DoubleSide })),
  );
  const palaceFlagBaseY = poleTop - 1.0;
  palaceFlag.position.set(0, palaceFlagBaseY, PZ + 4.1);
  root.add(palaceFlag);

  const germanFlag = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 1.5, 10, 1),
    lam("gFlagM", () => ({ map: germanFlagTex(), side: THREE.DoubleSide })),
  );
  germanFlag.position.set(GX + 4.8, D0 + 12.8, GZ + 0.4);
  root.add(germanFlag);

  const rnFlag = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 1.6, 10, 1),
    lam("rnFlagM", () => ({ map: whiteEnsignTex(), side: THREE.DoubleSide })),
  );
  rnFlag.position.set(15.0 - 15.5, 8.6, -33.0);
  root.add(rnFlag);

  // ---- 8. DYNAMIC HHS GLASGOW ROYAL PLEASURE YACHT ----
  const gl = buildGlasgow(mDarkTimber, mDeckWood, mShipWhite, mFunnelBuff, mBrass, mIronBlack);
  gl.group.position.set(1.5, 0.0, -6.5);
  root.add(gl.group);

  // ---- 9. SHOT 11 ANALOGY SET (x = +140: 5 Iron Steam Trains vs Tiny Wooden Canoe) ----
  const canoe = buildAnalogySet(root, mSteelHull, mIronBlack, mRedTrim, mBrass, mDarkTimber, mCope);

  return {
    muzzles,
    funnels,
    palaceFlag,
    palaceFlagBaseY,
    germanFlag,
    rnFlag,
    balconiesIntact,
    balconiesCharred,
    cannonIntact,
    cannonWrecked,
    glasgow: gl.group,
    glasgowPennant: gl.pennant,
    canoe,
    consulateBoat,
  };
}
