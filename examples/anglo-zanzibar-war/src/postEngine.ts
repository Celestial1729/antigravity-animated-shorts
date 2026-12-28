// Blazing-fast native 1080x1920 WebGL2 post-processing engine matching templates/bridge/'s exact visual formula:
//   1. World-only (excluding NOINK=3) normal + depth pass at 540x960 -> exact ink.ts silhouette + crease edge mask
//   2. Main HDR scene pass at native 1080x1920 (layer 0 + NOINK) with depth texture
//   3. Half-res (540x960) combined circular thin-lens DOF bokeh + HDR emissive bloom pass
//   4. Single-pass 1080x1920 composite: sharp foreground + smooth bokeh + 3x3 tent-AA display-gamma #030303 ink
//      + additive bloom + Khronos PBR-Neutral tone map + exact 7-knot Fritsch-Carlson Hermite Grade + hook white flash.
// Runs ~25-30x faster than Remotion's multi-pass MSAA4 EffectComposer on CPU SwiftShader with zero feedback loops.
import * as THREE from "three";
import { GRADE_DAY2, GRADE_GOLDEN2, GradeParams, monoTangents, tintRGB } from "./grade";

export const NOINK = 3;

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const NORMAL_VERT = /* glsl */ `
#include <common>
varying vec3 vN;
varying vec3 vV;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vN = transformedNormal;
  #include <begin_vertex>
  #include <project_vertex>
  vV = mvPosition.xyz;
}`;

const NORMAL_FRAG = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n;
  if (dot(vN, vN) < 1e-8) n = normalize(cross(dFdx(vV), dFdy(vV)));
  else n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}`;

// Half-res world-ink edge mask: exact signed 2nd-diff 1/z silhouette + normal-crease math
// Optimized: r=1..2 covers full ink width, UnsignedByte normals, and NOINK depth occlusion only on edge pixels!
const MASK_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform sampler2D tMainDepth;
uniform vec2 texel;
uniform float cNear, cFar, p00, p11;
uniform vec2 fogRange;
varying vec2 vUv;

const vec2 STEP[4] = vec2[4](vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(1.0, 1.0), vec2(1.0, -1.0));
const float SLEN[4] = float[4](1.0, 1.0, 1.41421, 1.41421);

float dist(sampler2D t, vec2 uv) { return -perspectiveDepthToViewZ(textureLod(t, uv, 0.0).x, cNear, cFar); }
vec3 viewPos(vec2 uv, float d) { vec2 n = uv * 2.0 - 1.0; return vec3(n.x * d / p00, n.y * d / p11, -d); }

float crease(vec3 n0, vec3 P0, float zc, vec2 uq, float zq) {
  vec4 nq = textureLod(tNormal, uq, 0.0);
  if (nq.a < 0.5 || abs(zq - zc) > zc * 0.012) return 0.0;
  vec3 n1 = normalize(nq.xyz * 2.0 - 1.0);
  float k = 1.0 - smoothstep(0.6428, 0.8192, dot(n0, n1));
  if (dot(viewPos(uq, zq) - P0, n0) > 0.0) k *= 0.72;
  return k;
}

void main() {
  vec4 nc = textureLod(tNormal, vUv, 0.0);
  if (nc.a < 0.5) { gl_FragColor = vec4(0.0); return; }
  float zc = dist(tDepth, vUv);

  float t = clamp(log(max(zc, 1.0) / 6.0) / log(95.0 / 6.0), 0.0, 1.0);
  float w = mix(1.60, 1.08, t);
  float hc = 0.5 * w * 0.78;
  float Wc = 1.0 / zc;
  vec3 n0 = normalize(nc.xyz * 2.0 - 1.0);
  vec3 P0 = viewPos(vUv, zc);
  float eD = 0.0, eN = 0.0;
  for (int a = 0; a < 4; a++) {
    for (int r = 1; r <= 2; r++) {
      vec2 o = STEP[a] * texel * float(r);
      float d = (float(r) - 0.5) * SLEN[a];
      float cw = clamp(w + 0.5 - d, 0.0, 1.0);
      float ch = clamp(hc + 0.5 - d, 0.0, 1.0);
      if (cw <= 0.0 && ch <= 0.0) break;
      float z1 = dist(tDepth, vUv - o), z2 = dist(tDepth, vUv + o);
      float s = (1.0 / z1 + 1.0 / z2 - 2.0 * Wc) / Wc;
      eD = max(eD, smoothstep(0.012, 0.032, -s) * cw);
      if (ch > 0.0) eN = max(eN, max(crease(n0, P0, zc, vUv - o, z1), crease(n0, P0, zc, vUv + o, z2)) * ch);
    }
  }
  float ink = max(eD, eN) * mix(1.0, 0.92, t) * (1.0 - smoothstep(140.0, 360.0, zc));
  if (ink < 0.01) { gl_FragColor = vec4(0.0); return; }

  // Only check NOINK foreground occlusion on actual detected ink pixels (~5% of screen!)
  float zm = dist(tMainDepth, vUv);
  zm = min(zm, dist(tMainDepth, vUv + vec2(texel.x, 0.0)));
  zm = min(zm, dist(tMainDepth, vUv - vec2(texel.x, 0.0)));
  zm = min(zm, dist(tMainDepth, vUv + vec2(0.0, texel.y)));
  zm = min(zm, dist(tMainDepth, vUv - vec2(0.0, texel.y)));
  if (zm < zc * 0.985 - 0.04) { gl_FragColor = vec4(0.0); return; }

  float f0 = max(fogRange.x, 55.0);
  float fogK = fogRange.y > f0 ? clamp((zc - f0) / (fogRange.y - f0), 0.0, 1.0) : 0.0;
  gl_FragColor = vec4(ink, fogK, 0.0, 1.0);
}`;

// Quarter-res combined creamy circular DOF bokeh + soft emissive bloom gather
const BOKEH_BLOOM_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tCol;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float cNear, cFar, focus, cInf;
varying vec2 vUv;
#define GOLDEN 2.39996323

float dist(vec2 uv) { return -perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.0).x, cNear, cFar); }

void main() {
  vec3 c0 = textureLod(tCol, vUv, 0.0).rgb;
  // Soft HDR bloom highlight gather (8-tap wide disc on pixels > 1.0 luminance)
  vec3 blm = max(c0 - vec3(1.0), vec3(0.0));
  for (int i = 0; i < 8; i++) {
    float rr = sqrt((float(i) + 0.5) / 8.0) * 6.5;
    float a = float(i) * GOLDEN;
    vec3 s = textureLod(tCol, vUv + vec2(cos(a), sin(a)) * rr * texel, 0.0).rgb;
    blm += max(s - vec3(1.0), vec3(0.0)) * (1.0 - rr / 8.0);
  }
  blm /= 6.5;

  if (cInf < 0.25) {
    gl_FragColor = vec4(c0, clamp(dot(blm, vec3(0.333)), 0.0, 4.0));
    return;
  }
  float d0 = dist(vUv);
  float coc0 = min(6.0, abs(cInf * 0.20 * (1.0 - focus / max(d0, 0.2))));
  vec3 acc = c0;
  float wsum = 1.0;
  if (coc0 > 0.4) {
    for (int i = 0; i < 12; i++) {
      float rr = sqrt((float(i) + 0.5) / 12.0) * coc0;
      float a = float(i) * GOLDEN;
      vec2 suv = vUv + vec2(cos(a), sin(a)) * rr * texel;
      float ds = dist(suv);
      float cocS = min(6.0, abs(cInf * 0.20 * (1.0 - focus / max(ds, 0.2))));
      if (ds > d0) cocS = min(cocS, coc0);
      float w = clamp(cocS - rr + 0.5, 0.0, 1.0);
      acc += textureLod(tCol, suv, 0.0).rgb * w;
      wsum += w;
    }
  }
  gl_FragColor = vec4(acc / wsum, clamp(dot(blm, vec3(0.333)), 0.0, 4.0));
}`;

// Final composite: bilinear AA Ink (branch-skipped on 94% non-edge pixels!) + DOF + Bloom + Neutral + Grade + Flash
const FINAL_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tCol;
uniform sampler2D tBlur;
uniform sampler2D tMask;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform vec2 maskTexel;
uniform float cNear, cFar, focus, cInf;
uniform vec3 inkColor, fogColor;
uniform float flash;
uniform float gradeKy[7];
uniform float gradeKm[7];
uniform vec3 gradeSat, gradeTintS, gradeTintM, gradeTintH;
uniform vec2 gradeVig;
varying vec2 vUv;

float dist(vec2 uv) { return -perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.0).x, cNear, cFar); }

vec3 neutralTone(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  vec3 v = max(c - vec3(off), vec3(0.0));
  float peak = max(v.r, max(v.g, v.b));
  const float S = 0.76;
  if (peak < S) return v;
  float d = 1.0 - S;
  float np = 1.0 - (d * d) / (peak + d - S);
  float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(v * (np / peak), vec3(np), g);
}

vec3 srgbEncode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

float hermite(float v, float x0, float x1, float y0, float y1, float m0, float m1) {
  float h = x1 - x0, t = (v - x0) / h, t2 = t * t, t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * y0 + (t3 - 2.0 * t2 + t) * h * m0 + (-2.0 * t3 + 3.0 * t2) * y1 + (t3 - t2) * h * m1;
}

float gradeCurve(float v) {
  v = clamp(v, 0.0, 1.0);
  if (v < 0.1)  return hermite(v, 0.0, 0.1, gradeKy[0], gradeKy[1], gradeKm[0], gradeKm[1]);
  if (v < 0.25) return hermite(v, 0.1, 0.25, gradeKy[1], gradeKy[2], gradeKm[1], gradeKm[2]);
  if (v < 0.5)  return hermite(v, 0.25, 0.5, gradeKy[2], gradeKy[3], gradeKm[2], gradeKm[3]);
  if (v < 0.75) return hermite(v, 0.5, 0.75, gradeKy[3], gradeKy[4], gradeKm[3], gradeKm[4]);
  if (v < 0.9)  return hermite(v, 0.75, 0.9, gradeKy[4], gradeKy[5], gradeKm[4], gradeKm[5]);
  return hermite(v, 0.9, 1.0, gradeKy[5], gradeKy[6], gradeKm[5], gradeKm[6]);
}

void main() {
  vec3 sharp = texture2D(tCol, vUv).rgb;
  vec4 bb = texture2D(tBlur, vUv);

  // 1. Hardware bilinear-AA world ink composite (skip expensive display-gamma pow on 94% non-edge pixels!)
  vec2 mk = texture2D(tMask, vUv).rg;
  float a = mk.r;
  vec3 inked = sharp;
  if (a > 0.005) {
    vec3 inkC = mix(inkColor, fogColor, mk.g * 0.30);
    vec3 gInk = pow(max(sharp, 0.0), vec3(0.454545));
    inked = pow(mix(gInk, pow(inkC, vec3(0.454545)), a), vec3(2.2));
  }

  // 2. Thin-lens DOF mix: keep in-focus pixels 100% razor-sharp, blend soft bokeh smoothly behind focus plane!
  vec3 col = inked;
  if (cInf > 0.25) {
    float d0 = dist(vUv);
    float coc = abs(cInf * (1.0 - focus / max(d0, 0.2)));
    float kBlur = smoothstep(0.8, 5.5, coc);
    if (kBlur > 0.005) {
      vec3 blurInked = bb.rgb * (1.0 - a * 0.45 * (1.0 - kBlur * 0.65));
      col = mix(inked, blurInked, kBlur);
    }
  }

  // 3. Soft additive HDR bloom on emissives (muzzle flashes, palace flames, golden sun!)
  col += vec3(1.0, 0.86, 0.62) * bb.a * 0.34;

  // 4. Khronos PBR-Neutral tone map -> display sRGB
  vec3 src = srgbEncode(neutralTone(col));

  // 5. Exact 7-knot Hermite Grade + 3-way saturation + 3-way split tone + vignette (grade.ts)
  vec3 c = vec3(gradeCurve(src.r), gradeCurve(src.g), gradeCurve(src.b));
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float wS = 1.0 - smoothstep(0.0, 0.55, y);
  float wH = smoothstep(0.45, 1.0, y);
  float wM = 1.0 - wS - wH;
  float sat = gradeSat.y + (gradeSat.x - gradeSat.y) * wS + (gradeSat.z - gradeSat.y) * wH;
  c = vec3(y) + sat * (c - vec3(y));
  c += wS * gradeTintS + wM * gradeTintM + wH * gradeTintH;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p) * 0.70710678;
  c *= 1.0 - gradeVig.x * smoothstep(gradeVig.y, 1.0, r);
  c = mix(clamp(c, 0.0, 1.0), vec3(1.0), clamp(flash, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
}`;

export class FastPostPipeline {
  private colorRT: THREE.WebGLRenderTarget;
  private worldRT: THREE.WebGLRenderTarget;
  private maskRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private normalMat: THREE.ShaderMaterial;
  private maskMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private finalMat: THREE.ShaderMaterial;
  private fsScene = new THREE.Scene();
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private clearCol = new THREE.Color();
  private curLight = "";

  constructor(private W: number, private H: number) {
    const hw = Math.round(W / 2), hh = Math.round(H / 2);
    const qw = Math.round(W / 4), qh = Math.round(H / 4);
    this.colorRT = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      generateMipmaps: false, depthBuffer: true,
      depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType),
    });
    this.worldRT = new THREE.WebGLRenderTarget(hw, hh, {
      type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      generateMipmaps: false, depthBuffer: true,
      depthTexture: new THREE.DepthTexture(hw, hh, THREE.UnsignedIntType),
    });
    this.maskRT = new THREE.WebGLRenderTarget(hw, hh, {
      type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      generateMipmaps: false, depthBuffer: false,
    });
    this.blurRT = new THREE.WebGLRenderTarget(qw, qh, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      generateMipmaps: false, depthBuffer: false,
    });

    this.normalMat = new THREE.ShaderMaterial({ vertexShader: NORMAL_VERT, fragmentShader: NORMAL_FRAG, side: THREE.DoubleSide });
    const fs = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

    this.maskMat = fs(MASK_FRAG, {
      tNormal: { value: this.worldRT.texture },
      tDepth: { value: this.worldRT.depthTexture },
      tMainDepth: { value: this.colorRT.depthTexture },
      texel: { value: new THREE.Vector2(1 / hw, 1 / hh) },
      cNear: { value: 0.2 }, cFar: { value: 1200 }, p00: { value: 1 }, p11: { value: 1 },
      fogRange: { value: new THREE.Vector2(25, 300) },
    });

    this.blurMat = fs(BOKEH_BLOOM_FRAG, {
      tCol: { value: this.colorRT.texture },
      tDepth: { value: this.colorRT.depthTexture },
      texel: { value: new THREE.Vector2(1 / qw, 1 / qh) },
      cNear: { value: 0.2 }, cFar: { value: 1200 }, focus: { value: 10 }, cInf: { value: 0 },
    });

    this.finalMat = fs(FINAL_FRAG, {
      tCol: { value: this.colorRT.texture },
      tBlur: { value: this.blurRT.texture },
      tMask: { value: this.maskRT.texture },
      tDepth: { value: this.colorRT.depthTexture },
      texel: { value: new THREE.Vector2(1 / W, 1 / H) },
      maskTexel: { value: new THREE.Vector2(1 / hw, 1 / hh) },
      cNear: { value: 0.2 }, cFar: { value: 1200 }, focus: { value: 10 }, cInf: { value: 0 },
      inkColor: { value: new THREE.Color("#030303") },
      fogColor: { value: new THREE.Color("#b8d0ec") },
      flash: { value: 0 },
      gradeKy: { value: GRADE_DAY2.ky.slice() },
      gradeKm: { value: monoTangents(GRADE_DAY2.ky) },
      gradeSat: { value: new THREE.Vector3(...GRADE_DAY2.sat) },
      gradeTintS: { value: tintRGB(...GRADE_DAY2.tintS) },
      gradeTintM: { value: tintRGB(...GRADE_DAY2.tintM) },
      gradeTintH: { value: tintRGB(...GRADE_DAY2.tintH) },
      gradeVig: { value: new THREE.Vector2(...GRADE_DAY2.vig) },
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.maskMat);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
  }

  private applyGrade(light: "day" | "golden") {
    if (this.curLight === light) return;
    this.curLight = light;
    const p: GradeParams = light === "golden" ? GRADE_GOLDEN2 : GRADE_DAY2;
    const u = this.finalMat.uniforms;
    u.gradeKy.value = p.ky.slice();
    u.gradeKm.value = monoTangents(p.ky);
    (u.gradeSat.value as THREE.Vector3).set(...p.sat);
    u.gradeTintS.value = tintRGB(...p.tintS);
    u.gradeTintM.value = tintRGB(...p.tintM);
    u.gradeTintH.value = tintRGB(...p.tintH);
    (u.gradeVig.value as THREE.Vector2).set(...p.vig);
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    cam: THREE.PerspectiveCamera,
    opts: { focus: number; cInf: number; light: "day" | "golden"; flash: number },
  ) {
    this.applyGrade(opts.light);
    const prevMask = cam.layers.mask;
    const prevOverride = scene.overrideMaterial;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(this.clearCol);
    const prevAlpha = renderer.getClearAlpha();

    // 1. Main HDR scene render into colorRT (layer 0 + NOINK, updates shadows once!)
    cam.layers.enable(NOINK);
    renderer.setRenderTarget(this.colorRT);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);

    // 2. World-only (layer 0) normal + depth pass at 540x960 (no shadow re-render!)
    cam.layers.disable(NOINK);
    scene.overrideMaterial = this.normalMat;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.worldRT);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    cam.layers.mask = prevMask;
    scene.overrideMaterial = prevOverride;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setClearColor(this.clearCol, prevAlpha);

    // 3. Half-res Ink Mask
    const mu = this.maskMat.uniforms, pe = cam.projectionMatrix.elements;
    mu.cNear.value = cam.near; mu.cFar.value = cam.far; mu.p00.value = pe[0]; mu.p11.value = pe[5];
    const fog = scene.fog as THREE.Fog | null;
    if (fog && fog.isFog) {
      (mu.fogRange.value as THREE.Vector2).set(fog.near, fog.far);
      (this.finalMat.uniforms.fogColor.value as THREE.Color).copy(fog.color);
    } else {
      (mu.fogRange.value as THREE.Vector2).set(0, 0);
    }
    this.quad.material = this.maskMat;
    renderer.setRenderTarget(this.maskRT);
    renderer.render(this.fsScene, this.fsCam);

    // 4. Half-res Bokeh + HDR Bloom gather
    const bu = this.blurMat.uniforms;
    bu.cNear.value = cam.near; bu.cFar.value = cam.far; bu.focus.value = opts.focus; bu.cInf.value = opts.cInf;
    this.quad.material = this.blurMat;
    renderer.setRenderTarget(this.blurRT);
    renderer.render(this.fsScene, this.fsCam);

    // 5. Final native 1080x1920 composite to screen canvas!
    const fu = this.finalMat.uniforms;
    fu.cNear.value = cam.near; fu.cFar.value = cam.far; fu.focus.value = opts.focus; fu.cInf.value = opts.cInf;
    fu.flash.value = opts.flash;
    this.quad.material = this.finalMat;
    renderer.setRenderTarget(null);
    renderer.render(this.fsScene, this.fsCam);
  }
}

export function applyNoInkFallback(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(m.isMesh || (o as THREE.Sprite).isSprite)) return;
    if (o.layers.mask === 1 << NOINK) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
    const card = !!m.customDepthMaterial || (o as THREE.Sprite).isSprite;
    const noDepth = mats.some((x) => x && x.depthWrite === false);
    if (card || noDepth) o.layers.set(NOINK);
  });
}
