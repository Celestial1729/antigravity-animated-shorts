// Complete Three.js scene controller for "The 38-Minute War" (105s Anglo-Zanzibar War short, 24 fps).
// Poses the Stone Town harbor, Beit al-Hukm palace, 5 Royal Navy warships, sinking HHS Glasgow,
// German Consulate escape, trains-vs-canoe analogy, 2D cardShade cast, pocket watch insert, and battle VFX.
import * as THREE from "three";
import { buildZanzibarWorld, ZanzibarBuilt, D0, V, V3 } from "./zanzibarBuild";
import { drawZanzibarChar, CharOpts, fxPocketWatch, fxCannonBlast, fxFlame, fxSmokeCloud } from "./zanzibarCast";
import { ctex, waterNear, waterFar, cloudHD } from "./paint";
import { Pen, fxContact, fxSplash, fxRing, fxPuff } from "./toon";
import { LIGHTS, LOOK } from "./lights";
import { TONE, CHAR, LFB, untone } from "./shade";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";
import { NOINK, applyNoInkFallback } from "./postEngine";
import {
  FPS, SHOTS, shotAt, camAt, dofAt, FLASH_AT, clamp01, smooth, glide,
  F_BROADSIDE, F_SHORE_HIT, F_GLASGOW_POP, F_STGEORGE_BLAST, F_UNLUCKILY, F_FLAG_DROP,
} from "./story";

export const SU = 0.00216;
const BODY_GEO = (() => {
  const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU);
  g.translate(0, (975 - 500) * SU, 0);
  return g;
})();
const CARD_GEO = new THREE.PlaneGeometry(1, 1);

const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 54, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,235,190,0.85)"); gr.addColorStop(0.35, "rgba(255,205,140,0.35)"); gr.addColorStop(1, "rgba(255,190,120,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});

const WATER_DECL = `#include <common>
varying vec3 vWP;
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime;`;
const WATER_COL = `
  vec3 wV = vWP - cameraPosition;
  float wd = length(wV);
  float wDep = asin(clamp(-wV.y / wd, 0.0, 1.0));
  float wf = 1.0 - smoothstep(0.0, 0.42, wDep);
  vec3 wc = mix(mix(wNearC, wMidC, smoothstep(0.0, 0.55, wf)), wFarC, smoothstep(0.55, 1.0, wf));
  vec2 wp = vWP.xz + vec2(0.45 * wTime, 0.12 * wTime);
  vec4 mk = mix(texture2D(wNearTex, wp / 8.0), texture2D(wFarTex, wp / 40.0 + 0.37), smoothstep(25.0, 90.0, wd));
  wc = mix(wc, wTrough, mk.g * 0.55);
  wc = mix(wc, wCrest, mk.r * 0.72);
  wc = mix(wc, wGlint, mk.b * (0.35 + 0.5 * wf));
  diffuseColor.rgb = wc;`;

function quadWater(x0: number, x1: number, z0: number, z1: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, 0, z1, x1, 0, z1, x1, 0, z0, x0, 0, z1, x1, 0, z0, x0, 0, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
}

// Reusable canvas pool for 2D cast cards
type PoolEntry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
class CanvasPool {
  private live = new Map<string, PoolEntry>();
  private free: PoolEntry[] = [];
  private usedKeys = new Set<string>();
  begin() { this.usedKeys.clear(); }
  get(key: string, w: number, h: number, scale: number, draw: (p: Pen) => void): THREE.CanvasTexture {
    const k = `${w}x${h}|${key}`;
    this.usedKeys.add(k);
    let e = this.live.get(k);
    if (!e) {
      const fi = this.free.findIndex((x) => x.w === w && x.h === h);
      if (fi >= 0) {
        e = this.free.splice(fi, 1)[0];
      } else {
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        e = { cv, tex, w, h };
      }
      const g = e.cv.getContext("2d")!;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(scale, 0, 0, scale, 0, 0);
      draw(new Pen(g));
      e.tex.needsUpdate = true;
      this.live.set(k, e);
    }
    return e.tex;
  }
  end() {
    for (const [k, e] of this.live) {
      if (!this.usedKeys.has(k)) { this.live.delete(k); this.free.push(e); }
    }
  }
}

const blankTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();

class ActorMesh {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial;
  constructor(parent: THREE.Object3D) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blankTex, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blankTex, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(BODY_GEO, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => {
      const rt = r.getRenderTarget();
      CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920;
    };
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.visible = false; this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1;
    this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  setTex(t: THREE.CanvasTexture) { this.mat.map = t; this.dmat.map = t; }
}

type ActorSpec = { x: number; y: number; z: number; scale?: number; mirror?: boolean; opts: CharOpts; blob?: boolean };

const LID = [0.5, 1, 1, 0.5];
const blinkAt = (f: number, seed: number) => {
  const period = 54 + (seed * 17) % 38;
  const k = (f + seed * 19) % period;
  return k < 4 ? LID[k] : 0;
};

export class ZanzibarWorld {
  scene = new THREE.Scene();
  private built: ZanzibarBuilt;
  private pool = new CanvasPool();
  private actors: ActorMesh[] = [];
  private blobs: THREE.Mesh[] = [];
  private blobTex: THREE.CanvasTexture;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#b8d0ec", 28, 340);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite;
  private sunHalo: THREE.Sprite;
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private smokePlumes: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: V3; k: number; dark: boolean }[] = [];
  private flames: THREE.Mesh[] = [];
  private blasts: THREE.Mesh[] = [];
  private splashM: THREE.Mesh;
  private ringM: THREE.Mesh;
  private puffM: THREE.Mesh;
  private watchM: THREE.Mesh;
  private sunCache = new Map<number, THREE.Vector3>();

  constructor() {
    const S = this.scene;

    // Sky 5-stop elevation dome
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() },
      },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    S.add(this.sky);

    // Sun disc + golden halo (golden shots 11 & 14)
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(4.5, 3.4, 1.9), fog: false, depthWrite: false, toneMapped: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1.2, 1.0, 0.7), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); S.add(m); }

    // Lights (1024 shadow map for crisp speed)
    this.hemi = new THREE.HemisphereLight("#dcecff", "#b49a78", 0.55);
    this.sun = new THREE.DirectionalLight("#fff3e0", 2.8);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    S.add(this.hemi, this.sun, this.sun.target);

    // Painted cumulus clouds
    this.cloudMaps = {
      day: [0, 1, 2, 3].map((k) => cloudHD(k + 1, LOOK.day.cloud)),
      golden: [0, 1, 2, 3].map((k) => cloudHD(k + 1, LOOK.golden.cloud)),
    };
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25, d = 560 + (i % 3) * 65;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], transparent: true, depthWrite: false, fog: false }));
      const w = 140 + (i % 3) * 35;
      m.position.set(Math.cos(a) * d, 105 + (i % 4) * 34, Math.sin(a) * d);
      m.scale.set(w, w * 0.48, 1); m.layers.set(NOINK);
      this.clouds.push(m); S.add(m);
    }

    // Build 3D Stone Town, Palace, 5 Warships, Glasgow, German Consulate & Shot 11 Analogy Set!
    this.built = buildZanzibarWorld(S);

    // Tropical turquoise Indian Ocean water
    const wNear = waterNear(), wFar = waterFar();
    for (const t of [wNear, wFar]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 2; t.needsUpdate = true; }
    this.WU = {
      wNearC: { value: new THREE.Color() }, wMidC: { value: new THREE.Color() }, wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() }, wTrough: { value: new THREE.Color() }, wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.5, 0.56, 0.72) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
    };
    const waterM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    waterM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.WU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", WATER_DECL)
        .replace("#include <map_fragment>", WATER_COL)
        .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB)
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis);\n  reflectedLight.indirectDiffuse = vec3(0.0);");
    };
    waterM.customProgramCacheKey = () => "zanzibarWater1";
    const wm = new THREE.Mesh(quadWater(-400, 420, -320, 90), waterM);
    wm.receiveShadow = true;
    S.add(wm);

    // Funnel & Palace smoke plumes (NOINK)
    const smLight = ctex("zSmokeL", 256, 256, (g) => fxSmokeCloud(new Pen(g), false));
    const smDark = ctex("zSmokeD", 256, 256, (g) => fxSmokeCloud(new Pen(g), true));
    for (const fn of this.built.funnels) {
      for (let k = 0; k < 4; k++) {
        const mat = new THREE.MeshBasicMaterial({ map: smLight, transparent: true, depthWrite: false, opacity: 0.75 });
        const m = new THREE.Mesh(CARD_GEO, mat); m.layers.set(NOINK); m.renderOrder = 2;
        this.smokePlumes.push({ m, mat, base: fn, k: k / 4, dark: false }); S.add(m);
      }
    }
    // Palace fire dark smoke columns (active when palace is burning / ruined)
    for (const px of [-7.5, -1.5, 4.5, 8.5]) {
      for (let k = 0; k < 4; k++) {
        const mat = new THREE.MeshBasicMaterial({ map: smDark, transparent: true, depthWrite: false, opacity: 0.8 });
        const m = new THREE.Mesh(CARD_GEO, mat); m.layers.set(NOINK); m.renderOrder = 2.2;
        this.smokePlumes.push({ m, mat, base: [px, D0 + 6.5, 29.2], k: k / 4, dark: true }); S.add(m);
      }
    }

    // Animated palace flames (HDR bright so they bloom softly!)
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: blankTex, transparent: true, depthWrite: false, color: new THREE.Color(1.45, 1.25, 0.95), toneMapped: false });
      const m = new THREE.Mesh(CARD_GEO, mat); m.layers.set(NOINK); m.renderOrder = 2.5; m.visible = false;
      this.flames.push(m); S.add(m);
    }

    // Cannon muzzle blasts (HDR glowing orange!)
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: blankTex, transparent: true, depthWrite: false, color: new THREE.Color(1.85, 1.45, 0.95), toneMapped: false });
      const m = new THREE.Mesh(CARD_GEO, mat); m.layers.set(NOINK); m.renderOrder = 3; m.visible = false;
      this.blasts.push(m); S.add(m);
    }

    // Splash, expanding ring, sprint dust puff, and Brass Pocket Watch insert!
    const mkFx = (ro: number) => {
      const m = new THREE.Mesh(CARD_GEO, new THREE.MeshBasicMaterial({ map: blankTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.layers.set(NOINK); m.renderOrder = ro; m.visible = false; S.add(m); return m;
    };
    this.splashM = mkFx(2.6);
    this.ringM = mkFx(2.1); this.ringM.rotation.x = -Math.PI / 2;
    this.puffM = mkFx(2.3);
    this.watchM = new THREE.Mesh(
      CARD_GEO,
      new THREE.MeshBasicMaterial({ map: blankTex, alphaTest: 0.5, depthTest: true, depthWrite: true, side: THREE.DoubleSide }),
    );
    this.watchM.layers.set(NOINK); this.watchM.renderOrder = 5.0; this.watchM.visible = false; S.add(this.watchM);

    // Ground contact shadow texture
    const bcv = document.createElement("canvas"); bcv.width = bcv.height = 128;
    fxContact(new Pen(bcv.getContext("2d")!), "#646268");
    this.blobTex = new THREE.CanvasTexture(bcv);
    this.blobTex.generateMipmaps = false; this.blobTex.minFilter = THREE.LinearFilter;

    applyNoInkFallback(S);
  }

  private shotSun(id: number, azDeg: number, elDeg: number) {
    let v = this.sunCache.get(id);
    if (v) return v;
    const s = SHOTS[id - 1];
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 8) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(azDeg), el = THREE.MathUtils.degToRad(elDeg);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private getActor(i: number) { while (this.actors.length <= i) this.actors.push(new ActorMesh(this.scene)); return this.actors[i]; }
  private getBlob(i: number) {
    while (this.blobs.length <= i) {
      const m = new THREE.Mesh(CARD_GEO, blobMaterial(this.blobTex));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 0.5; m.layers.set(NOINK); m.visible = false;
      this.scene.add(m); this.blobs.push(m);
    }
    return this.blobs[i];
  }

  private waveFlag(fl: THREE.Mesh, t: number, amp = 0.25) {
    const p = fl.geometry.attributes.position as THREE.BufferAttribute;
    const w = (fl.geometry as THREE.PlaneGeometry).parameters.width;
    const h = (fl.geometry as THREE.PlaneGeometry).parameters.height;
    const cols = 11;
    for (let i = 0; i < p.count; i++) {
      const u = (i % cols) / (cols - 1);
      const y = i < cols ? h / 2 : -h / 2;
      p.setXYZ(i, u * w, y + 0.06 * u * Math.sin(t * 4.5 - u * 3), amp * u * Math.sin(t * 6.2 - u * 4.8 + fl.position.x));
    }
    p.needsUpdate = true;
  }

  /** Build per-frame cast placement table for the active shot. */
  private castFor(id: number, f: number, t: number): ActorSpec[] {
    const out: ActorSpec[] = [];
    if (id === 1 && f >= 112) {
      // Shot 1b: Admiral calmly sipping steaming porcelain teacup solo on HMS St George's open quarterdeck!
      out.push({ x: 8.05, y: 3.48, z: -31.6, opts: { role: "admiral", expr: "neutral", prop: "teacup", facing: 1, blink: blinkAt(f, 1), seed: 1 } });
    } else if (id === 2) {
      // Shot 2: Smug Khalid posing at the palace entrance steps flanked by guards
      out.push({ x: 0.0, y: D0 + 0.88, z: 27.6, opts: { role: "khalid", expr: "grin", facing: 0, blink: blinkAt(f, 3), seed: 3 } });
      out.push({ x: -2.4, y: D0 + 0.22, z: 26.8, opts: { role: "defender", expr: "neutral", prop: "rifle", facing: 1, blink: blinkAt(f, 4), seed: 4 } });
      out.push({ x: 2.4, y: D0 + 0.22, z: 26.8, opts: { role: "defender", expr: "neutral", prop: "rifle", facing: -1, blink: blinkAt(f, 5), seed: 5 } });
    } else if (id === 3) {
      // Shot 3: Khalid skips treaty scroll & marches confidently up the palace steps!
      const u = clamp01((f - 429) / 145);
      const kz = 24.4 + u * 4.0, ky = D0 + smooth((kz - 27.0) / 2.2) * 0.88;
      const tossed = f > 480 && f < 560;
      out.push({
        x: 0.0, y: ky, z: kz,
        opts: { role: "khalid", expr: "grin", mode: u < 0.85 ? "walk" : "stand", phase: t * 1.4, prop: tossed ? "treaty_toss" : "none", facing: 1, blink: blinkAt(f, 3), seed: 3 },
      });
      out.push({ x: -2.8, y: D0 + 0.22, z: 26.9, opts: { role: "defender", expr: f > 495 ? "shock" : "neutral", prop: "rifle", facing: 1, blink: blinkAt(f, 6), seed: 6 } });
      out.push({ x: 2.8, y: D0 + 0.22, z: 26.9, opts: { role: "defender", expr: f > 505 ? "nervous" : "neutral", prop: "rifle", facing: -1, blink: blinkAt(f, 7), seed: 7 } });
    } else if (id === 4) {
      // Shot 4a: Consul Basil Cave stern CU!
      if (f < 715) {
        out.push({ x: 22.4, y: D0, z: 20.5, opts: { role: "consul_cave", expr: "stern", facing: -1, headTilt: -2, blink: blinkAt(f, 8), seed: 8 } });
      }
      // Admiral Rawson standing on HMS St George open quarterdeck during warship pan
      out.push({ x: 8.0, y: 3.48, z: -31.8, opts: { role: "admiral", expr: "stern", facing: 0, blink: blinkAt(f, 1), seed: 1 } });
    } else if (id === 5) {
      // Shot 5: Zanzibari defenders lined up by the bronze shore cannon & wooden balconies + cheerful sailor on Glasgow!
      for (const [dx, dz, sd] of [[-4.2, 22.8, 11], [-8.2, 22.6, 12], [-2.2, 24.0, 13], [2.2, 24.0, 14]] as const) {
        out.push({ x: dx, y: D0, z: dz, opts: { role: "defender", expr: "neutral", prop: "rifle", facing: 0, blink: blinkAt(f, sd), seed: sd } });
      }
      for (const bx of [-6.0, -2.0, 2.0, 6.0]) {
        out.push({ x: bx, y: D0 + 4.24, z: 28.5, opts: { role: "defender", expr: "neutral", prop: "rifle", facing: 0, seed: 20 + Math.abs(bx) }, blob: false });
      }
      out.push({ x: 3.2, y: 1.44, z: -5.4, opts: { role: "defender", expr: "grin", facing: -1, blink: blinkAt(f, 15), seed: 15 }, blob: false });
    } else if (id === 6) {
      // Shot 6: Khalid cocky refusal note CU dead-center between wooden balcony posts!
      out.push({ x: -0.5, y: D0 + 4.24, z: 28.6, opts: { role: "khalid", expr: "grin", prop: "note", facing: 1, headTilt: 3, blink: blinkAt(f, 3), seed: 3 }, blob: false });
    } else if (id === 7 && f >= 1235) {
      // Shot 7c: Defenders scattering in shock as shells smash the plaza!
      const u = clamp01((f - 1235) / 95);
      out.push({ x: -4.2 - u * 6, y: D0, z: 23.0 + u * 2, opts: { role: "defender", expr: "shock", mode: "sprint", phase: t * 2.8, facing: -1, seed: 11 } });
      out.push({ x: 3.2 + u * 6, y: D0, z: 23.5 + u * 2, opts: { role: "defender", expr: "shock", mode: "sprint", phase: t * 2.8 + 0.4, facing: 1, seed: 12 } });
    } else if (id === 8) {
      // Shot 8: Khalid bolting full-tilt out the back door down the sandy alley!
      const u = clamp01((f - 1336) / 99);
      const kx = -9.5 - u * 12.5;
      out.push({ x: kx, y: D0, z: 45.2, opts: { role: "khalid", expr: "shock", mode: "sprint", phase: t * 3.2, facing: -1, seed: 3 } });
    } else if (id === 9) {
      // Shot 9: Sailor on HHS Glasgow reacts clearly on foredeck -> bobs safely beside sunken masts!
      const sinkU = f >= F_STGEORGE_BLAST + 8 ? glide((f - (F_STGEORGE_BLAST + 8)) / 78) : 0;
      const sy = sinkU < 0.5 ? 1.44 - sinkU * 3.0 : -0.15;
      out.push({
        x: 3.1, y: sy, z: -5.3,
        opts: { role: "defender", expr: f >= F_STGEORGE_BLAST ? "shock" : "stern", mode: sinkU >= 0.5 ? "sit" : "stand", facing: -1, seed: 15 },
        blob: false,
      });
    } else if (id === 10 && f < F_UNLUCKILY) {
      // Shot 10a: "Luckily for Britain..." — cheering sailors + 1 mildly wounded petty officer on open quarterdeck!
      out.push({ x: 8.2, y: 3.48, z: -31.8, opts: { role: "rn_wounded", expr: "pained", facing: 0, blink: blinkAt(f, 30), seed: 30 } });
      out.push({ x: 6.9, y: 3.48, z: -32.1, opts: { role: "rn_sailor", expr: "grin", mode: "cheer", facing: 1, blink: blinkAt(f, 31), seed: 31 } });
      out.push({ x: 9.5, y: 3.48, z: -32.1, opts: { role: "rn_sailor", expr: "grin", mode: "cheer", facing: -1, blink: blinkAt(f, 32), seed: 32 } });
    } else if (id === 11) {
      // Shot 11: Wide-eyed nervous paddler with wooden slingshot in tiny dugout canoe facing 5 freight trains!
      out.push({
        x: 140.0, y: 0.25 + 0.08 * Math.sin(t * 2.5), z: -10.2,
        opts: { role: "paddler", expr: "nervous", mode: "sit", prop: "slingshot", facing: 0, blink: blinkAt(f, 40), seed: 40 },
        blob: false,
      });
    } else if (id === 13) {
      // Shot 13: British Royal Marines rigidly guarding outside German Consulate fence while German sailors carry Khalid in a boat!
      for (const [mx, sd] of [[29.2, 51], [31.2, 52], [36.8, 53], [38.8, 54]] as const) {
        out.push({ x: mx, y: D0, z: 21.6, opts: { role: "rn_marine", expr: "stern", prop: "rifle", facing: 0, blink: blinkAt(f, sd), seed: sd } });
      }
      // German sailors marching forward down the consulate beach ramp carrying the wooden boat cleanly overhead with Khalid inside!
      const u = glide((f - 2135) / 135);
      const bz = 27.5 - u * 11.5;
      const by = bz > 18.5 ? D0 : D0 * clamp01((bz - 12.5) / 6.0);
      out.push({ x: 32.8, y: by, z: bz, opts: { role: "german_sailor", expr: "neutral", mode: "walk", phase: t * 1.6, prop: "carry_up", facing: 0, seed: 61 } });
      out.push({ x: 35.2, y: by, z: bz, opts: { role: "german_sailor", expr: "neutral", mode: "walk", phase: t * 1.6 + 0.5, prop: "carry_up", facing: 0, seed: 62 } });
      out.push({ x: 34.0, y: by + 1.94, z: bz, opts: { role: "khalid", expr: "grin", mode: "sit", facing: 0, blink: blinkAt(f, 3), seed: 3 }, blob: false });
      this.built.consulateBoat.visible = true;
      this.built.consulateBoat.position.set(34.0, by + 1.80, bz);
    } else if (id === 14) {
      // Shot 14: Prim British Officer (screen-left) handing absurdly long cannonball invoice dead-center to dazed Sultan Hamud (screen-right)!
      out.push({ x: 0.78, y: D0 + 0.88, z: 27.4, opts: { role: "admiral", expr: "neutral", prop: "invoice", facing: 1, blink: blinkAt(f, 1), seed: 1 } });
      out.push({ x: -0.78, y: D0 + 0.88, z: 27.4, opts: { role: "sultan_hamud", expr: f > 2335 ? "dazed" : "shock", facing: -1, blink: blinkAt(f, 70), seed: 70 } });
    }
    if (id !== 13) this.built.consulateBoat.visible = false;
    return out;
  }

  update(f: number, cam: THREE.PerspectiveCamera) {
    const t = f / FPS;
    const s = shotAt(f);
    const id = s.id;
    const L = LIGHTS[s.light];
    const K = LOOK[s.light];

    // ---- 1. Camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focusVec = V(...c.look);
    const dist = cam.position.distanceTo(focusVec);
    cam.layers.enable(NOINK);

    // ---- 2. Light Rig + Two-Tone & Card Uniforms ----
    const sunDir = this.shotSun(id, s.sunAz, s.sunEl);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    const Rr = THREE.MathUtils.clamp(dist * 1.15 + 12, 16, 72);
    this.sun.position.copy(focusVec).addScaledVector(sunDir, 180);
    this.sun.target.position.copy(focusVec);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 400; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 14);

    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(...K.bounce); TONE.uSat.value = K.sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade;
    CHAR.uGrad.value = L.charGrad; CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);

    // ---- 3. Sky, Fog, Sun Disc & Clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    this.scene.fog = this.fog;

    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 820);
      this.sunDisc.scale.setScalar(2 * 820 * Math.tan(THREE.MathUtils.degToRad(2.2)));
      this.sunHalo.position.copy(this.sunDisc.position);
      this.sunHalo.scale.setScalar(2 * 820 * Math.tan(THREE.MathUtils.degToRad(18)));
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i];
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      (m.material as THREE.MeshBasicMaterial).map = this.cloudMaps[s.light][i % 4];
    }

    // ---- 4. Tropical Turquoise Water ----
    const W = this.WU, wc = K.water;
    untone(wc.near, W.wNearC.value); untone(wc.mid, W.wMidC.value); untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value); untone(wc.trough, W.wTrough.value); untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade); W.wTime.value = t;

    // ---- 5. Dynamic World State (Palace damage, Cannon wrecked, Flags, Glasgow sinking, Canoe bobbing!) ----
    const isDamaged = s.palaceDamaged || (id === 7 && f >= F_SHORE_HIT);
    const isCannonWrecked = s.cannonWrecked || (id === 7 && f >= F_SHORE_HIT);
    const isBurning = s.palaceBurning && (id !== 7 || f >= F_SHORE_HIT - 8);
    this.built.balconiesIntact.visible = !isDamaged;
    this.built.balconiesCharred.visible = isDamaged;
    this.built.cannonIntact.visible = !isCannonWrecked;
    this.built.cannonWrecked.visible = isCannonWrecked;

    // Flags waving + crimson palace flag dropping cleanly at 9:40 AM (Shot 12)!
    const flagDropU = id < 12 ? 0 : id > 12 ? 1 : glide((f - F_FLAG_DROP) / 36);
    this.built.palaceFlag.position.y = this.built.palaceFlagBaseY - flagDropU * 4.4;
    this.built.palaceFlag.visible = flagDropU < 0.98;
    this.waveFlag(this.built.palaceFlag, t, 0.28);
    this.waveFlag(this.built.germanFlag, t, 0.24);
    this.waveFlag(this.built.rnFlag, t, 0.26);
    this.waveFlag(this.built.glasgowPennant, t, 0.16);

    // HHS Glasgow bobbing -> sinking smoothly in Shot 9 leaving masts sticking straight out of harbour!
    const glSink = id < 9 ? 0 : id > 9 ? 1 : f < F_STGEORGE_BLAST + 6 ? 0 : glide((f - (F_STGEORGE_BLAST + 6)) / 80);
    this.built.glasgow.position.set(1.5, -3.55 * glSink + 0.12 * Math.sin(t * 1.9) * (1 - glSink), -6.5);
    this.built.glasgow.rotation.set(0.03 * Math.sin(t * 2.1) * (1 - glSink), 0, -0.14 * glSink * (1 - 0.65 * glSink));

    // Shot 11 Analogy canoe bobbing gently
    this.built.canoe.position.y = 0.06 + 0.08 * Math.sin(t * 2.5);
    this.built.canoe.rotation.z = 0.05 * Math.sin(t * 2.1);

    // ---- 6. Smoke Plumes, Palace Flames, Cannon Blasts, Splash & Pocket Watch Insert ----
    for (const sp of this.smokePlumes) {
      if (sp.dark && !isBurning && !(id === 14 && f < 2520)) { sp.m.visible = false; continue; }
      const u = (t * (sp.dark ? 0.16 : 0.14) + sp.k) % 1;
      const sz = (sp.dark ? 3.5 : 2.2) + u * (sp.dark ? 11.5 : 7.0);
      sp.m.visible = true;
      sp.m.position.set(sp.base[0] - u * 9.0, sp.base[1] + u * (sp.dark ? 16 : 10), sp.base[2] + u * 2.5);
      sp.m.scale.set(sz, sz, 1);
      sp.m.quaternion.copy(cam.quaternion);
      sp.mat.opacity = (id === 14 && sp.dark ? 0.38 : 0.78) * (1 - u) ** 1.15;
    }

    // Animated HDR glowing palace flames when blazing
    const flameSpots: V3[] = [[-8.5, D0 + 4.8, 28.5], [-3.2, D0 + 5.2, 28.2], [1.8, D0 + 4.9, 28.4], [6.8, D0 + 5.1, 28.6], [-5.2, D0 + 8.8, 28.6], [3.6, D0 + 8.9, 28.5]];
    this.pool.begin();
    const ftQ = Math.floor(t * 12);
    const flameTex = isBurning ? this.pool.get(`fl_${ftQ % 12}`, 300, 360, 1, (p) => fxFlame(p, (ftQ % 12) / 12 * Math.PI * 2 / 9.5)) : null;
    this.flames.forEach((fm, idx) => {
      if (!isBurning || !flameTex) { fm.visible = false; return; }
      const pt = flameSpots[idx];
      fm.visible = true;
      (fm.material as THREE.MeshBasicMaterial).map = flameTex;
      fm.position.set(pt[0], pt[1], pt[2]);
      fm.quaternion.copy(cam.quaternion);
      const sz = 2.8 + 0.55 * Math.sin(t * 7 + idx * 1.9);
      fm.scale.set(sz, sz * 1.2, 1);
    });

    // Cannon muzzle flashes during Shot 1 hook (f 15..95), Shot 7 broadside (f >= 1184), and Shot 9 battle!
    let bi = 0;
    const addBlast = (pos: V3, age: number, dur: number, sz: number) => {
      if (age < 0 || age >= dur || bi >= this.blasts.length) return;
      const u = age / dur;
      const bq = Math.round(u * 10);
      const tex = this.pool.get(`blast_${bq}`, 400, 400, 1, (p) => fxCannonBlast(p, bq / 10));
      const m = this.blasts[bi++];
      m.visible = true;
      (m.material as THREE.MeshBasicMaterial).map = tex;
      m.position.set(pos[0], pos[1], pos[2]);
      m.quaternion.copy(cam.quaternion);
      m.scale.setScalar(sz * (0.7 + 0.65 * u));
    };
    if (id === 1 && f < 112) {
      this.built.muzzles.forEach((mz, idx) => {
        const age = (((f - 12 - (idx % 5) * 6) % 30) + 30) % 30;
        addBlast(mz, age, 14, 6.2);
      });
    } else if (id === 7) {
      if (f >= F_BROADSIDE && f < 1238) {
        this.built.muzzles.forEach((mz, idx) => {
          const age = (((f - F_BROADSIDE - idx * 3) % 18) + 18) % 18;
          addBlast(mz, age, 16, 7.2);
        });
      }
      if (f >= F_SHORE_HIT && f < F_SHORE_HIT + 18) {
        addBlast([-6.2, D0 + 1.6, 22.0], f - F_SHORE_HIT, 16, 6.8);
        addBlast([0.5, D0 + 5.8, 28.0], f - F_SHORE_HIT - 4, 16, 7.2);
      }
    } else if (id === 9) {
      // Comical tiny puff from Glasgow!
      if (f >= F_GLASGOW_POP && f < F_GLASGOW_POP + 12) addBlast([4.3, 2.2, -8.2], f - F_GLASGOW_POP, 12, 1.4);
      // Colossal blast from HMS St George + explosion on Glasgow!
      if (f >= F_STGEORGE_BLAST && f < F_STGEORGE_BLAST + 16) {
        addBlast([15.0, 5.2, -26.2], f - F_STGEORGE_BLAST, 14, 7.2);
        addBlast([1.5, 2.4, -6.5], f - F_STGEORGE_BLAST - 4, 16, 7.6);
      }
    }
    for (let i = bi; i < this.blasts.length; i++) this.blasts[i].visible = false;

    // Giant splash crown & water ring when HHS Glasgow sinks in Shot 9!
    if (id === 9 && f >= F_STGEORGE_BLAST + 6 && f < F_STGEORGE_BLAST + 60) {
      const u = clamp01((f - (F_STGEORGE_BLAST + 6)) / 52);
      const q = Math.round(u * 18);
      (this.splashM.material as THREE.MeshBasicMaterial).map = this.pool.get(`spl_${q}`, 600, 600, 0.75, (p) => fxSplash(p, q / 18));
      this.splashM.position.set(1.5, 1.25, -4.6);
      this.splashM.quaternion.copy(cam.quaternion);
      this.splashM.scale.set(5.4, 3.2, 1);
      this.splashM.visible = true;

      (this.ringM.material as THREE.MeshBasicMaterial).map = this.pool.get(`rng_${q}`, 600, 600, 1, (p) => fxRing(p, q / 18));
      this.ringM.position.set(1.5, 0.08, -6.5);
      this.ringM.scale.setScalar(8 + 12 * u);
      this.ringM.visible = true;
    } else {
      this.splashM.visible = this.ringM.visible = false;
    }

    // Trailing sprint dust puff behind Khalid in Shot 8!
    if (id === 8) {
      const u = clamp01((f - 1336) / 99);
      const kx = -9.5 - u * 12.5;
      const pq = (f % 12) / 12;
      (this.puffM.material as THREE.MeshBasicMaterial).map = this.pool.get(`pf_${f % 12}`, 300, 300, 1, (p) => fxPuff(p, pq));
      this.puffM.position.set(kx + 1.2, D0 + 0.45, 45.2);
      this.puffM.quaternion.copy(cam.quaternion);
      this.puffM.scale.set(1.5, 1.5, 1);
      this.puffM.visible = true;
    } else {
      this.puffM.visible = false;
    }

    // Brass Pocket Watch insert hovering cleanly in upper-center during 9:00->9:02 (Shot 7) & 9:40 (Shot 12)!
    const showWatch7 = id === 7 && f >= 1120 && f < 1178;
    const showWatch12 = id === 12 && f >= 1998 && f < 2042;
    if (showWatch7 || showWatch12) {
      const mins = showWatch7 ? (f < 1152 ? 0 : 2 * glide((f - 1152) / 18)) : 38 * glide((f - 1998) / 22);
      const mq = Math.round(mins * 2) / 2;
      (this.watchM.material as THREE.MeshBasicMaterial).map = this.pool.get(`watch_${mq}`, 512, 512, 1, (p) => fxPocketWatch(p, mq));
      const fwd = V(0, 0, -1).applyQuaternion(cam.quaternion);
      const up = V(0, 1, 0).applyQuaternion(cam.quaternion);
      this.watchM.position.copy(cam.position).addScaledVector(fwd, 2.2).addScaledVector(up, 0.34);
      this.watchM.quaternion.copy(cam.quaternion);
      this.watchM.scale.setScalar(0.62);
      this.watchM.visible = true;
    } else {
      this.watchM.visible = false;
    }

    // ---- 7. Cast Actors + Ground Contact Blobs ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const sx = sunDir.dot(right), sy = -sunDir.y;
    const light2D = Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
    const specs = this.castFor(id, f, t);
    let ai = 0, biBlob = 0;
    for (const sp of specs) {
      const a = this.getActor(ai++);
      const o = { ...sp.opts, light: light2D };
      const phQ = o.phase !== undefined ? Math.round(o.phase * 12) / 12 : 0;
      const key = `${o.role}|${o.expr}|${o.mode ?? "stand"}|${o.prop ?? "none"}|${o.blink ?? 0}|${o.facing ?? 0}|${phQ}|${light2D.toFixed(1)}|${o.seed ?? 1}`;
      const d = cam.position.distanceTo(V(sp.x, sp.y + 1.1, sp.z));
      const [cw, ch, cs] = d < 7.0 ? [600, 1000, 1.0] : d < 16 ? [420, 700, 0.7] : [300, 500, 0.5];
      const tex = this.pool.get(key, cw, ch, cs, (p) => drawZanzibarChar(p, { ...o, phase: phQ }));
      a.setTex(tex);
      a.mesh.visible = true;
      a.mesh.position.set(sp.x, sp.y, sp.z);
      a.mesh.rotation.set(0, Math.atan2(cam.position.x - sp.x, cam.position.z - sp.z), 0);
      const sc2 = sp.scale ?? 1;
      a.mesh.scale.set(sp.mirror ? -sc2 : sc2, sc2, sc2);
      if (sp.blob !== false) {
        const bl = this.getBlob(biBlob++);
        bl.visible = true;
        bl.position.set(sp.x, sp.y + 0.015, sp.z);
        bl.scale.set(1.15 * sc2, 0.68 * sc2, 1);
      }
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    for (let i = biBlob; i < this.blobs.length; i++) this.blobs[i].visible = false;
    this.pool.end();

    // Return DOF + post params for this frame
    const dof = dofAt(f);
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    const fpt = dof.focus ? V(...dof.focus) : focusVec.clone();
    const focusDist = Math.max(0.4, fpt.sub(cam.position).dot(fwd));
    const flash = f >= FLASH_AT && f < FLASH_AT + 4 ? [1.0, 0.72, 0.42, 0.18][f - FLASH_AT] : 0;
    return { focus: focusDist, cInf: dof.cInf, light: s.light, flash };
  }
}
