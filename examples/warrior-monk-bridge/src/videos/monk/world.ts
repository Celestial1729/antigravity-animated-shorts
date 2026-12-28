// Complete Three.js scene for "Warrior Monk on a Moonlit Wooden Bridge":
// Reuses the exact sky elevation shader, depression-angle river water shader, cloudHD sprites,
// NOINK layer separation, Actor cardShade billboard, multiply contact shadow blob, and 2D cartoon impact VFX
// from templates/bridge/world.ts & cast.ts.
import * as THREE from "three";
import { buildMoonlitBridgeWorld, V } from "./monkBuild";
import { ctex, waterNear, waterFar, cloudHD } from "./paint";
import { Pen, fxContact, fxRing } from "./toon";
import { drawWarriorMonk, fxMonkImpact, fxMonkDust, MONK_DESIGN_W, MONK_DESIGN_H, MONK_SOLE_Y } from "./monkToon";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, LFB, untone } from "./shade";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";
import { FPS, SHOTS, MONK_POS, IMPACT_F, camAt, monkStateAt, V3, ShotDef, clamp01 } from "./story";

export const SU = 0.00216; // metres per design unit (soles at MONK_SOLE_Y -> exact world y=0)
const BODY_GEO = (() => {
  const g = new THREE.PlaneGeometry(MONK_DESIGN_W * SU, MONK_DESIGN_H * SU);
  g.translate(0, (MONK_SOLE_Y - MONK_DESIGN_H / 2) * SU, 0); // maps soles (y=1195) strictly to local y=0!
  return g;
})();
const CARD_GEO = new THREE.PlaneGeometry(1, 1);

/** Hand-painted luminous full moon disc with subtle storybook craters (NOINK, HDR bloom). */
const moonDiscTex = () => ctex("moonDisc", 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 106, 128, 128, 126);
  gr.addColorStop(0, "rgba(255,252,240,1)");
  gr.addColorStop(0.92, "rgba(255,248,228,1)");
  gr.addColorStop(1, "rgba(255,248,228,0)");
  g.fillStyle = gr;
  g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.save();
  g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.clip();
  // Soft painterly lunar maria patches
  for (const [cx, cy, rx, ry, a] of [
    [92, 98, 34, 26, 0.14], [154, 116, 28, 22, 0.12], [116, 158, 36, 20, 0.11],
    [160, 74, 18, 14, 0.10], [74, 148, 20, 16, 0.09],
  ] as const) {
    g.fillStyle = `rgba(170,185,212,${a})`;
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0.3, 0, Math.PI * 2); g.fill();
  }
  g.restore();
});

const haloTex = (key: string, rgb: string) => ctex(key, 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, `rgba(${rgb},0.82)`);
  gr.addColorStop(0.28, `rgba(${rgb},0.36)`);
  gr.addColorStop(0.65, `rgba(${rgb},0.09)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});

const fireflyTex = () => ctex("firefly", 64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, "rgba(255,245,195,1)");
  gr.addColorStop(0.35, "rgba(255,210,110,0.75)");
  gr.addColorStop(1, "rgba(255,180,60,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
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
  vec2 wp = vWP.xz + vec2(0.45 * wTime, 0.0);
  vec4 mk = mix(texture2D(wNearTex, wp / 7.5), texture2D(wFarTex, wp / 38.0 + 0.37), smoothstep(22.0, 85.0, wd));
  wc = mix(wc, wTrough, mk.g * 0.55);
  wc = mix(wc, wCrest, mk.r * 0.65);
  wc = mix(wc, wGlint, mk.b * (0.35 + 0.55 * wf));
  diffuseColor.rgb = wc;`;

function quadWater(x0: number, x1: number, z0: number, z1: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, 0, z1, x1, 0, z1, x1, 0, z0, x0, 0, z1, x1, 0, z0, x0, 0, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
}

class CanvasSprite {
  cv: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  constructor(w: number, h: number, mat: THREE.Material, geo: THREE.BufferGeometry = CARD_GEO) {
    this.cv = document.createElement("canvas");
    this.cv.width = w; this.cv.height = h;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    if ("map" in mat) (mat as THREE.MeshBasicMaterial).map = this.tex;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.layers.set(NOINK);
  }
  redraw(scale: number, draw: (p: Pen) => void) {
    const g = this.cv.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    draw(new Pen(g));
    this.tex.needsUpdate = true;
  }
}

export class MonkWorld {
  root = new THREE.Group();
  private hemi: THREE.HemisphereLight;
  private moon: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#7da3ce", 34, 250);
  private WU: Record<string, THREE.IUniform>;
  private moonDisc: THREE.Sprite;
  private moonHalo: THREE.Sprite;
  private clouds: THREE.Mesh[] = [];
  private lanternHalos: { s: THREE.Sprite; base: V3; seed: number }[] = [];
  private fireflies: { s: THREE.Sprite; base: V3; seed: number }[] = [];
  private sunCache = new Map<number, THREE.Vector3>();

  // Hero Warrior Monk actor + tight ground contact shadow + staff impact FX
  private monkCv: HTMLCanvasElement;
  private monkTex: THREE.CanvasTexture;
  private monkMat: THREE.MeshLambertMaterial;
  private monkDMat: THREE.MeshDepthMaterial;
  private monkMesh: THREE.Mesh;
  private monkKey = "";
  private shadowBlob: THREE.Mesh;
  private fxRingSp: CanvasSprite;
  private fxBurstSp: CanvasSprite;
  private fxPuffL: CanvasSprite;
  private fxPuffR: CanvasSprite;

  constructor() {
    const R = this.root;

    // ---- Sky dome (5-stop elevation gradient, untoned for PBR-Neutral!) ----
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
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);

    // ---- Giant Luminous Full Moon + Soft Halo (NOINK, blooms cleanly!) ----
    this.moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonDiscTex(), color: new THREE.Color(2.2, 2.15, 1.95), fog: false, depthWrite: false, toneMapped: false,
    }));
    this.moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex("moonHalo", "195,218,255"), color: new THREE.Color(1.05, 1.12, 1.25),
      fog: false, depthWrite: false, depthTest: true, transparent: true, blending: THREE.AdditiveBlending,
    }));
    this.moonDisc.renderOrder = -0.5; this.moonHalo.renderOrder = 2;
    for (const m of [this.moonDisc, this.moonHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }

    // ---- Lights (Moon directional key + subtle hemisphere fill) ----
    this.hemi = new THREE.HemisphereLight("#8eb0e0", "#3b4870", 0.55);
    this.moon = new THREE.DirectionalLight("#d4e6ff", 3.4);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024); // clean crisp shadows, 4x faster on SwiftShader!
    R.add(this.hemi, this.moon, this.moon.target);

    // ---- Moonlit Cumulus Clouds (cloudHD from paint.ts, NOINK) ----
    const cloudMaps = [0, 1, 2, 3].map((k) => cloudHD(k + 5, LOOK.moon.cloud));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.18, d = 480 + (i % 3) * 55;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: cloudMaps[i % 4], color: new THREE.Color(0.95, 0.98, 1.06), transparent: true, opacity: 0.78, depthWrite: false, fog: false }),
      );
      const w = 135 + (i % 3) * 32;
      m.position.set(Math.cos(a) * d, 88 + (i % 4) * 28, Math.sin(a) * d);
      m.scale.set(w, w * 0.48, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- 3D Bridge, Lanterns, Pines, Pagoda & Mountains ----
    const { lanternCenters } = buildMoonlitBridgeWorld(R);

    // Warm additive lantern aura halos (NOINK)
    const warmHalo = haloTex("warmHalo", "255,190,95");
    lanternCenters.forEach((pt, idx) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: warmHalo, color: new THREE.Color(1.0, 0.85, 0.52), transparent: true, opacity: 0.65,
        depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      s.position.set(pt[0], pt[1], pt[2]);
      s.scale.setScalar(2.6);
      s.layers.set(NOINK); s.renderOrder = 3;
      this.lanternHalos.push({ s, base: pt, seed: idx * 2.13 + 0.7 });
      R.add(s);
    });

    // Gentle golden fireflies drifting over the moonlit bridge & river (NOINK)
    const ffTex = fireflyTex();
    const ffSeeds: V3[] = [
      [-1.7, MONK_POS[1] + 1.3, -1.8], [1.6, MONK_POS[1] + 1.9, -1.2], [-2.3, MONK_POS[1] + 0.8, 3.2],
      [2.1, MONK_POS[1] + 1.5, 4.4], [-3.4, MONK_POS[1] + 0.2, -7.2], [3.6, MONK_POS[1] + 0.9, -5.8],
      [-0.9, MONK_POS[1] + 2.3, 1.8], [1.3, MONK_POS[1] + 1.1, 2.2], [-2.8, 2.5, -9.5], [2.9, 2.8, -8.2],
    ];
    ffSeeds.forEach((pt, idx) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: ffTex, color: new THREE.Color(2.2, 1.7, 0.8), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      }));
      s.scale.setScalar(0.18);
      s.layers.set(NOINK); s.renderOrder = 4;
      this.fireflies.push({ s, base: pt, seed: idx * 1.91 + 0.4 });
      R.add(s);
    });

    // ---- Shimmering Moonlit River Water (exact depression-angle shader from world.ts!) ----
    const wNear = waterNear(), wFar = waterFar();
    for (const t of [wNear, wFar]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.needsUpdate = true; }
    this.WU = {
      wNearC: { value: new THREE.Color() }, wMidC: { value: new THREE.Color() }, wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() }, wTrough: { value: new THREE.Color() }, wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.42, 0.48, 0.68) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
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
    waterM.customProgramCacheKey = () => "moonRiver1";
    const wm = new THREE.Mesh(quadWater(-400, 400, -16, 16), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- Hero Warrior Monk Billboard (cardShade on NOINK, 1.4x = 840x1708 -> razor sharp at 720p/1080p & 2x faster upload!) ----
    this.monkCv = document.createElement("canvas");
    this.monkCv.width = Math.round(MONK_DESIGN_W * 1.4); this.monkCv.height = Math.round(MONK_DESIGN_H * 1.4);
    this.monkTex = new THREE.CanvasTexture(this.monkCv);
    this.monkTex.colorSpace = THREE.SRGBColorSpace;
    this.monkTex.anisotropy = 8;
    this.monkMat = cardShade(new THREE.MeshLambertMaterial({ map: this.monkTex, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.monkMat.alphaToCoverage = false;
    this.monkDMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.monkTex, alphaTest: 0.5, side: THREE.DoubleSide });
    this.monkMesh = new THREE.Mesh(BODY_GEO, this.monkMat);
    this.monkMesh.customDepthMaterial = this.monkDMat;
    this.monkMesh.onBeforeRender = (r) => {
      const rt = r.getRenderTarget();
      CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920;
    };
    this.monkMesh.castShadow = true;
    this.monkMesh.receiveShadow = true;
    this.monkMesh.rotation.order = "YXZ";
    this.monkMesh.renderOrder = 1;
    this.monkMesh.layers.set(NOINK);
    R.add(this.monkMesh);

    // Tight multiply contact shadow blob right beneath both planted sandals & staff butt (ZERO floating feet!)
    const blobCv = document.createElement("canvas");
    blobCv.width = 128; blobCv.height = 128;
    fxContact(new Pen(blobCv.getContext("2d")!), "#464e74");
    const blobTex = new THREE.CanvasTexture(blobCv);
    blobTex.generateMipmaps = false; blobTex.minFilter = THREE.LinearFilter;
    this.shadowBlob = new THREE.Mesh(CARD_GEO, blobMaterial(blobTex));
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.set(MONK_POS[0] + 0.08, MONK_POS[1] + 0.015, MONK_POS[2]);
    this.shadowBlob.scale.set(1.42, 0.78, 1);
    this.shadowBlob.renderOrder = 0.5;
    this.shadowBlob.layers.set(NOINK);
    R.add(this.shadowBlob);

    // ---- 2D Cartoon Staff-Plant Impact VFX (NOINK) ----
    this.fxRingSp = new CanvasSprite(600, 600, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.fxRingSp.mesh.rotation.x = -Math.PI / 2;
    this.fxRingSp.mesh.renderOrder = 2;
    this.fxRingSp.mesh.visible = false;
    R.add(this.fxRingSp.mesh);

    this.fxBurstSp = new CanvasSprite(500, 500, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.fxBurstSp.mesh.renderOrder = 2.5;
    this.fxBurstSp.mesh.visible = false;
    R.add(this.fxBurstSp.mesh);

    this.fxPuffL = new CanvasSprite(300, 300, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.fxPuffR = new CanvasSprite(300, 300, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    for (const sp of [this.fxPuffL, this.fxPuffR]) { sp.mesh.renderOrder = 2.2; sp.mesh.visible = false; R.add(sp.mesh); }
  }

  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 4) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(s.sunAz ?? L.az), el = THREE.MathUtils.degToRad(s.sunEl ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light], K = LOOK[s.light];

    // ---- Camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);

    // ---- Moonlight Rig + Two-Tone & Card Uniforms ----
    const moonDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.moon.color.set(L.sunCol); this.moon.intensity = L.sunI;
    const Rr = THREE.MathUtils.clamp(dist * 1.1 + 10, 14, 42);
    this.moon.position.copy(focus).addScaledVector(moonDir, 160);
    this.moon.target.position.copy(focus);
    const sc = this.moon.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 360; sc.updateProjectionMatrix();
    this.moon.shadow.bias = L.bias; this.moon.shadow.normalBias = L.normalBias * (Rr / 14);

    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(...K.bounce); TONE.uSat.value = K.sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade;
    CHAR.uGrad.value = L.charGrad; CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);

    // ---- Sky, Fog, Moon Disc & Clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;

    this.moonDisc.visible = this.moonHalo.visible = s.moonInSky;
    if (s.moonInSky) {
      this.moonDisc.position.copy(cam.position).addScaledVector(moonDir, 760);
      // Giant storybook full moon neatly framed inside the upper-right sky!
      const degR = id === 3 ? 3.9 : 3.2;
      this.moonDisc.scale.setScalar(2 * 760 * Math.tan(THREE.MathUtils.degToRad(degR)));
      this.moonHalo.position.copy(this.moonDisc.position);
      this.moonHalo.scale.setScalar(2 * 760 * Math.tan(THREE.MathUtils.degToRad(degR * 3.8)));
    }
    for (const m of this.clouds) {
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
    }

    // Gentle candle flicker on lantern halos & drifting fireflies
    for (const lh of this.lanternHalos) {
      const flk = 1 + 0.08 * Math.sin(t * 7.2 + lh.seed) + 0.05 * Math.cos(t * 13.4 + lh.seed * 2);
      lh.s.scale.setScalar(2.45 * flk);
      (lh.s.material as THREE.SpriteMaterial).opacity = 0.58 * flk;
    }
    for (const ff of this.fireflies) {
      ff.s.position.set(
        ff.base[0] + 0.45 * Math.sin(t * 0.9 + ff.seed),
        ff.base[1] + 0.25 * Math.cos(t * 1.3 + ff.seed * 1.7),
        ff.base[2] + 0.35 * Math.sin(t * 0.7 + ff.seed * 2.3),
      );
      const pulse = 0.45 + 0.55 * Math.sin(t * 2.8 + ff.seed * 3.1);
      (ff.s.material as THREE.SpriteMaterial).opacity = pulse;
      ff.s.scale.setScalar(0.14 + 0.09 * pulse);
    }

    // ---- River Water ----
    const W = this.WU, wc = K.water;
    untone(wc.near, W.wNearC.value); untone(wc.mid, W.wMidC.value); untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value); untone(wc.trough, W.wTrough.value); untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade); W.wTime.value = t;

    // ---- Hero Warrior Monk Pose + 2D Canvas Redraw ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const sx = moonDir.dot(right), sy = -moonDir.y;
    const light2D = Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
    const ms = monkStateAt(f);
    const facing: -1 | 0 | 1 = id === 1 ? -1 : id === 2 ? 0 : 1;
    const windQ = Math.round(ms.wind * 5) / 5; // classic 2s cloth-flutter feel + avoids redundant uploads
    const key = `${ms.expr}|${ms.look.toFixed(2)}|${ms.blink}|${ms.staffLift.toFixed(3)}|${ms.stance.toFixed(2)}|${ms.tilt.toFixed(2)}|${ms.headTilt.toFixed(2)}|${windQ.toFixed(2)}|${ms.ringShake.toFixed(2)}|${light2D.toFixed(2)}|${facing}`;
    if (key !== this.monkKey) {
      this.monkKey = key;
      const g = this.monkCv.getContext("2d")!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.monkCv.width, this.monkCv.height);
      g.setTransform(1.4, 0, 0, 1.4, 0, 0);
      drawWarriorMonk(new Pen(g), { ...ms, wind: windQ, light: light2D, facing });
      this.monkTex.needsUpdate = true;
    }
    this.monkMesh.position.set(MONK_POS[0], MONK_POS[1], MONK_POS[2]);
    this.monkMesh.rotation.set(0, Math.atan2(cam.position.x - MONK_POS[0], cam.position.z - MONK_POS[2]), 0);
    this.shadowBlob.scale.set(1.36 + 0.24 * ms.stance, 0.78, 1);

    // ---- Staff Plant Impact VFX (f >= IMPACT_F = 268) ----
    const staffWorld = V(MONK_POS[0], MONK_POS[1], MONK_POS[2]).addScaledVector(right, 0.30);
    const df = f - IMPACT_F;
    if (df >= 0 && df < 24) {
      const uRing = clamp01(df / 20);
      this.fxRingSp.redraw(1, (p) => fxRing(p, uRing));
      this.fxRingSp.mesh.position.set(staffWorld.x, MONK_POS[1] + 0.025, staffWorld.z);
      this.fxRingSp.mesh.scale.setScalar(1.3 + 1.5 * uRing);
      (this.fxRingSp.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - uRing) * 0.85;
      this.fxRingSp.mesh.visible = true;
    } else {
      this.fxRingSp.mesh.visible = false;
    }

    if (df >= 0 && df < 11) {
      const uBurst = clamp01(df / 10);
      this.fxBurstSp.redraw(1, (p) => fxMonkImpact(p, uBurst));
      this.fxBurstSp.mesh.position.set(staffWorld.x, MONK_POS[1] + 0.14, staffWorld.z)
        .addScaledVector(cam.position.clone().sub(staffWorld).normalize(), 0.14);
      this.fxBurstSp.mesh.quaternion.copy(cam.quaternion);
      this.fxBurstSp.mesh.scale.setScalar(0.85 + 0.35 * uBurst);
      this.fxBurstSp.mesh.visible = true;
    } else {
      this.fxBurstSp.mesh.visible = false;
    }

    if (df >= 0 && df < 22) {
      const uPuff = clamp01(df / 21);
      for (const [sp, dir] of [[this.fxPuffL, -1], [this.fxPuffR, 1]] as const) {
        sp.redraw(1, (p) => fxMonkDust(p, uPuff));
        // Shift left dust puff further out past the monk's feet so both sandals & shin wraps stay 100% readable!
        const offsetX = dir < 0 ? -(0.62 + 0.55 * uPuff) : (0.34 + 0.58 * uPuff);
        sp.mesh.position.set(staffWorld.x, MONK_POS[1] + 0.16 + 0.14 * uPuff, staffWorld.z)
          .addScaledVector(right, offsetX);
        sp.mesh.quaternion.copy(cam.quaternion);
        sp.mesh.scale.set(dir * (0.68 + 0.3 * uPuff), 0.62 + 0.25 * uPuff, 1);
        sp.mesh.visible = true;
      }
    } else {
      this.fxPuffL.mesh.visible = false;
      this.fxPuffR.mesh.visible = false;
    }

    return focus;
  }
}
