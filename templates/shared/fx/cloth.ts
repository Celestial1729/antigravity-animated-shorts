/**
 * Universal Vertex-Animated Cloth, Banner & Cape Wind Shader (`templates/shared/fx/cloth.ts`)
 * ------------------------------------------------------------------------------------------
 * Eliminates stiff, flat rigid rectangles for flags, banners, pennants, drapes, and capes
 * across ALL animated Shorts.
 *
 * Design guarantees:
 *  1. Purely deterministic evaluation driven by `(frame, fps)` — safe for Remotion parallel
 *     workers and frame seeking (zero `Date.now()` or `clock.getDelta()`).
 *  2. Multi-harmonic travelling wind waves + high-frequency trailing-edge flutter + gravity
 *     sag, pinned cleanly to any mounting edge (`left`, `right`, `top`, or `top_corners`).
 *  3. Lit PBR `MeshStandardMaterial` with analytical vertex normal recomputation so key light,
 *     rim highlights, and shadows roll smoothly across every moving fabric fold.
 *  4. Matching custom `MeshDepthMaterial` so cast shadows wave in exact lockstep with the cloth.
 */
import * as THREE from "three";
import { createPBRTextureSet } from "../materials/proceduralPBR";

export type ClothPinEdge = "left" | "right" | "top" | "top_corners";

export type AnimatedClothOptions = {
  /** World-space cloth width (meters, default 1.8). */
  width?: number;
  /** World-space cloth height (meters, default 1.1). */
  height?: number;
  /** Horizontal mesh subdivisions (default 28 for silky travelling waves). */
  segmentsX?: number;
  /** Vertical mesh subdivisions (default 18). */
  segmentsY?: number;
  /** Which edge stays anchored to pole/staff/shoulders (`left` = flag, `top` = banner/curtain, `top_corners` = cape). */
  pinEdge?: ClothPinEdge;
  /** Primary cloth albedo color (ignored if `map` supplies full artwork, or tints `map`). */
  color?: THREE.ColorRepresentation;
  /** Secondary woven fiber tone for built-in procedural weave when no custom `map` is provided. */
  accentColor?: THREE.ColorRepresentation;
  /** Optional custom albedo texture (e.g., striped/patterned fabric CanvasTexture). */
  map?: THREE.Texture;
  /** Optional alpha cutout map (e.g., swallowtail pennant or tattered edge). */
  alphaMap?: THREE.Texture;
  /** Alpha test threshold when `alphaMap` is provided (default 0.45). */
  alphaTest?: number;
  /** Primary wave amplitude in meters at the free trailing edge (default 0.14). */
  windAmplitude?: number;
  /** Wind speed scalar driving travelling wave propagation (default 1.35). */
  windSpeed?: number;
  /** Spatial frequency of primary billowing wave along free axis (default 1.65 cycles). */
  waveCycles?: number;
  /** Gentle downward droop at free edge (meters, default 0.08). */
  gravitySag?: number;
  /** Subtle trailing-edge flutter amplitude (meters, default 0.032). */
  flutterAmplitude?: number;
  /** Deterministic phase seed so multiple banners never wave in robotic unison. */
  seed?: number;
  /** Fabric roughness (default 0.82 — matte woven cloth). */
  roughness?: number;
  /** Enable shadows cast by the waving cloth (default true). */
  castShadow?: boolean;
  /** Enable shadows received onto the cloth folds (default true). */
  receiveShadow?: boolean;
};

export type AnimatedClothHandle = {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  depthMaterial: THREE.MeshDepthMaterial;
  /** Deterministic per-frame wind updater: call every frame with `(frame, fps)`. */
  update: (frame: number, fps?: number) => void;
  /** Adjust wind strength dynamically (e.g., calm vs gusting storm). */
  setWind: (opts: { amplitude?: number; speed?: number; flutter?: number }) => void;
  dispose: () => void;
};

type ClothUniformBag = {
  uClothTime: { value: number };
  uClothAmp: { value: number };
  uClothCycles: { value: number };
  uClothSag: { value: number };
  uClothFlutter: { value: number };
  uClothSeed: { value: number };
  uClothPinMode: { value: number }; // 0=left, 1=right, 2=top, 3=top_corners
  uClothWidth: { value: number };
  uClothHeight: { value: number };
};

function pinEdgeToInt(edge: ClothPinEdge): number {
  switch (edge) {
    case "right":
      return 1;
    case "top":
      return 2;
    case "top_corners":
      return 3;
    case "left":
    default:
      return 0;
  }
}

const CLOTH_DISPLACE_GLSL = /* glsl */ `
uniform float uClothTime;
uniform float uClothAmp;
uniform float uClothCycles;
uniform float uClothSag;
uniform float uClothFlutter;
uniform float uClothSeed;
uniform float uClothPinMode;
uniform float uClothWidth;
uniform float uClothHeight;

float clothPinWeight(vec2 pUv) {
  if (uClothPinMode < 0.5) {
    // left edge pinned (flag on vertical hoist)
    return pow(clamp(pUv.x, 0.0, 1.0), 1.35);
  } else if (uClothPinMode < 1.5) {
    // right edge pinned
    return pow(clamp(1.0 - pUv.x, 0.0, 1.0), 1.35);
  } else if (uClothPinMode < 2.5) {
    // top edge pinned (hanging banner / curtain)
    return pow(clamp(1.0 - pUv.y, 0.0, 1.0), 1.35);
  } else {
    // top corners pinned (cape / shoulder cloak): free across bottom & center dip
    float drop = pow(clamp(1.0 - pUv.y, 0.0, 1.0), 1.25);
    float midSag = (1.0 - abs(pUv.x * 2.0 - 1.0)) * 0.25 * (1.0 - drop);
    return clamp(drop + midSag, 0.0, 1.0);
  }
}

vec3 clothDisplace(vec3 basePos, vec2 pUv) {
  float w = clothPinWeight(pUv);
  float along = (uClothPinMode < 1.5) ? pUv.x : (1.0 - pUv.y);
  float across = (uClothPinMode < 1.5) ? pUv.y : pUv.x;
  float ph = uClothSeed * 1.73;

  // Multi-harmonic travelling waves along the free wind direction
  float k1 = along * uClothCycles * 6.2831853 - uClothTime * 3.4 + ph;
  float k2 = along * (uClothCycles * 1.85) * 6.2831853 + across * 3.1 - uClothTime * 5.2 + ph * 1.7;
  float k3 = along * (uClothCycles * 3.4) * 6.2831853 - across * 5.2 - uClothTime * 8.1 + ph * 2.9;

  float zWave = (0.66 * sin(k1) + 0.34 * sin(k2)) * uClothAmp * w;
  float zFlutter = sin(k3) * uClothFlutter * w * w;
  // Subtle cross-axis billowing and realistic fabric foreshortening so cloth doesn't stretch unnaturally
  float totalZ = zWave + zFlutter;
  float sagY = -uClothSag * w * (0.65 + 0.35 * cos(k1 * 0.5));
  float pullIn = -abs(totalZ) * 0.16 * w;

  vec3 outPos = basePos;
  outPos.z += totalZ;
  outPos.y += sagY;
  if (uClothPinMode < 0.5) {
    outPos.x += pullIn;
  } else if (uClothPinMode < 1.5) {
    outPos.x -= pullIn;
  } else {
    outPos.y -= pullIn * 0.5;
  }
  return outPos;
}
`;

function injectClothShader(
  mat: THREE.Material,
  uniforms: ClothUniformBag,
  recomputeNormal: boolean,
  cacheKeySuffix: string,
): void {
  mat.customProgramCacheKey = () => `universal_cloth_wind_${cacheKeySuffix}`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>\n${CLOTH_DISPLACE_GLSL}`,
    );

    if (recomputeNormal) {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        #include <beginnormal_vertex>
        {
          float du = 0.02;
          float dv = 0.02;
          vec3 p0 = clothDisplace(position, uv);
          vec3 pU = clothDisplace(position + vec3(uClothWidth * du, 0.0, 0.0), uv + vec2(du, 0.0));
          vec3 pV = clothDisplace(position + vec3(0.0, uClothHeight * dv, 0.0), uv + vec2(0.0, dv));
          vec3 nCalc = normalize(cross(pU - p0, pV - p0));
          if (dot(nCalc, nCalc) > 0.001) {
            objectNormal = nCalc;
          }
        }
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      /* glsl */ `
      vec3 transformed = clothDisplace(position, uv);
      `,
    );
  };
}

/**
 * Creates a reusable GPU vertex-animated cloth/banner/flag/cape mesh with analytical lit normals
 * and synchronized animated cast shadows.
 *
 * Pivot is placed cleanly at the pinned edge (`x = 0` for `left`/`right`, `y = 0` for `top`/`top_corners`)
 * so mounting onto a flagpole, mast, spear, banner rod, or character shoulders requires zero offset math.
 */
export function createAnimatedClothMesh(opts: AnimatedClothOptions = {}): AnimatedClothHandle {
  const width = opts.width ?? 1.8;
  const height = opts.height ?? 1.1;
  const segX = Math.max(8, Math.round(opts.segmentsX ?? 28));
  const segY = Math.max(6, Math.round(opts.segmentsY ?? 18));
  const pinEdge: ClothPinEdge = opts.pinEdge ?? "left";
  const seed = opts.seed ?? 41;

  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  // Shift geometry so the pinned edge rests directly on the local origin
  if (pinEdge === "left") {
    geo.translate(width * 0.5, 0, 0);
  } else if (pinEdge === "right") {
    geo.translate(-width * 0.5, 0, 0);
  } else {
    geo.translate(0, -height * 0.5, 0);
  }

  let ownedPbr: ReturnType<typeof createPBRTextureSet> | null = null;
  let albedoMap = opts.map ?? null;
  let normalMap: THREE.Texture | null = null;
  let roughnessMap: THREE.Texture | null = null;

  if (!albedoMap) {
    ownedPbr = createPBRTextureSet({
      preset: "translucentPaper",
      size: 512,
      seed: seed + 131,
      baseColor: opts.color ?? "#b8382c",
      accentColor: opts.accentColor ?? "#8e281f",
      latticeCells: 0,
      worldSize: [width, height],
    });
    albedoMap = ownedPbr.map;
    normalMap = ownedPbr.normalMap;
    roughnessMap = ownedPbr.roughnessMap;
  }

  const uniforms: ClothUniformBag = {
    uClothTime: { value: 0 },
    uClothAmp: { value: opts.windAmplitude ?? 0.14 },
    uClothCycles: { value: opts.waveCycles ?? 1.65 },
    uClothSag: { value: opts.gravitySag ?? 0.08 },
    uClothFlutter: { value: opts.flutterAmplitude ?? 0.032 },
    uClothSeed: { value: seed },
    uClothPinMode: { value: pinEdgeToInt(pinEdge) },
    uClothWidth: { value: width },
    uClothHeight: { value: height },
  };

  let windSpeed = opts.windSpeed ?? 1.35;

  const material = new THREE.MeshStandardMaterial({
    color: opts.map && opts.color ? new THREE.Color(opts.color) : new THREE.Color("#ffffff"),
    map: albedoMap,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap,
    roughness: opts.roughness ?? 0.82,
    metalness: 0.03,
    alphaMap: opts.alphaMap ?? null,
    alphaTest: opts.alphaMap ? (opts.alphaTest ?? 0.45) : 0,
    side: THREE.DoubleSide,
  });
  injectClothShader(material, uniforms, true, "pbr");

  // Synchronized depth material so waving cloth casts moving shadows
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    alphaMap: opts.alphaMap ?? null,
    alphaTest: opts.alphaMap ? (opts.alphaTest ?? 0.45) : 0,
    side: THREE.DoubleSide,
  });
  injectClothShader(depthMaterial, uniforms, false, "depth");

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `AnimatedCloth_${pinEdge}`;
  mesh.customDepthMaterial = depthMaterial;
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  // Never frustum-cull vertex-displaced cloth so mounted flags never disappear on oblique pans
  mesh.frustumCulled = false;
  mesh.userData.isAnimatedCloth = true;
  // Slightly expand bounding sphere so bounds queries reflect wave envelope cleanly
  geo.computeBoundingSphere();
  if (geo.boundingSphere) {
    geo.boundingSphere.radius += (opts.windAmplitude ?? 0.14) * 2 + (opts.gravitySag ?? 0.08) + 0.5;
  }

  return {
    mesh,
    material,
    depthMaterial,
    update(frame: number, fps = 30) {
      const t = frame / Math.max(1, fps);
      uniforms.uClothTime.value = t * windSpeed;
    },
    setWind(w) {
      if (w.amplitude !== undefined) uniforms.uClothAmp.value = w.amplitude;
      if (w.speed !== undefined) windSpeed = w.speed;
      if (w.flutter !== undefined) uniforms.uClothFlutter.value = w.flutter;
    },
    dispose() {
      geo.dispose();
      material.dispose();
      depthMaterial.dispose();
      ownedPbr?.dispose();
    },
  };
}

// ============================================================================
// ATOMIC MOUNTED FLAG / BANNER / PENNANT RETENTION GUARD (NO BARE POLES!)
// ============================================================================

export type MountedBannerOptions = AnimatedClothOptions & {
  /** Pole total height in meters (default 3.6 m). */
  poleHeight?: number;
  /** Pole base radius in meters (default 0.045 m). */
  poleRadius?: number;
  /** Optional horizontal crossbar width (automatically enabled when `pinEdge === "top"`). */
  crossbarWidth?: number;
  /** Material for pole & crossbar (defaults to weathered timber/dark metal). */
  poleMaterial?: THREE.Material;
  /** Semantic identifier for banner retention QA auditing. */
  bannerId?: string;
};

export type MountedBannerHandle = {
  /** Root group containing both pole/crossbar AND permanently bound cloth mesh. */
  group: THREE.Group;
  pole: THREE.Mesh;
  crossbar: THREE.Mesh | null;
  cloth: AnimatedClothHandle;
  /** Deterministically animates wind AND guarantees cloth remains attached and visible whenever the pole is visible. */
  update: (frame: number, fps?: number) => void;
  dispose: () => void;
};

/**
 * Creates a single atomic mounted pole/crossbar + animated cloth assembly so the cloth mesh
 * stays permanently attached and visible across EVERY shot (strictly prevents bare poles or
 * orphaned crossbars whose cloth disappeared on scene switches or frustum edges).
 */
export function createMountedClothBanner(opts: MountedBannerOptions = {}): MountedBannerHandle {
  const poleH = Math.max(0.8, opts.poleHeight ?? 3.6);
  const poleR = Math.max(0.015, opts.poleRadius ?? 0.045);
  const pinEdge: ClothPinEdge = opts.pinEdge ?? "left";
  const clothW = opts.width ?? 1.6;
  const clothH = opts.height ?? 0.95;

  const group = new THREE.Group();
  group.name = opts.bannerId ?? `MountedBanner_${pinEdge}`;
  group.userData.mountedBanner = true;

  let ownedPoleMat: THREE.MeshStandardMaterial | null = null;
  const poleMat =
    opts.poleMaterial ??
    (ownedPoleMat = new THREE.MeshStandardMaterial({
      color: "#4a3b2e",
      roughness: 0.88,
      metalness: 0.06,
    }));

  const poleGeo = new THREE.CylinderGeometry(poleR * 0.78, poleR, poleH, 16);
  poleGeo.translate(0, poleH * 0.5, 0);
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.name = "BannerPole";
  pole.castShadow = true;
  pole.receiveShadow = true;
  group.add(pole);

  let crossbar: THREE.Mesh | null = null;
  let crossbarGeo: THREE.BufferGeometry | null = null;
  const needsCrossbar = pinEdge === "top" || pinEdge === "top_corners" || (opts.crossbarWidth ?? 0) > 0;
  if (needsCrossbar) {
    const barW = Math.max(clothW + 0.14, opts.crossbarWidth ?? clothW + 0.14);
    crossbarGeo = new THREE.CylinderGeometry(poleR * 0.65, poleR * 0.65, barW, 12);
    crossbarGeo.rotateZ(Math.PI * 0.5);
    crossbar = new THREE.Mesh(crossbarGeo, poleMat);
    crossbar.name = "BannerCrossbar";
    crossbar.position.set(0, poleH - 0.12, 0);
    crossbar.castShadow = true;
    group.add(crossbar);
  }

  const cloth = createAnimatedClothMesh({
    ...opts,
    width: clothW,
    height: clothH,
    pinEdge,
  });
  if (pinEdge === "left" || pinEdge === "right") {
    cloth.mesh.position.set(pinEdge === "left" ? poleR * 0.85 : -poleR * 0.85, poleH - clothH * 0.5 - 0.1, 0);
  } else {
    cloth.mesh.position.set(0, poleH - 0.14, poleR * 0.85);
  }
  group.add(cloth.mesh);

  return {
    group,
    pole,
    crossbar,
    cloth,
    update(frame: number, fps = 30) {
      // Lock cloth attachment & visibility to parent pole so no shot ever displays a bare crossbar
      if (cloth.mesh.parent !== group) {
        group.add(cloth.mesh);
      }
      cloth.mesh.visible = group.visible && pole.visible;
      cloth.update(frame, fps);
    },
    dispose() {
      poleGeo.dispose();
      crossbarGeo?.dispose();
      ownedPoleMat?.dispose();
      cloth.dispose();
    },
  };
}

export type BannerRetentionReport = {
  ok: boolean;
  bareBannerIds: string[];
  warnings: string[];
};

/**
 * Audits every registered mounted flag/banner/pennant (`userData.mountedBanner === true`) in
 * `sceneRoot` and fails immediately if any visible pole/crossbar is missing its waving cloth mesh.
 */
export function validateMountedBanners(sceneRoot: THREE.Object3D): BannerRetentionReport {
  const bareBannerIds: string[] = [];
  const warnings: string[] = [];

  sceneRoot.traverse((obj) => {
    if (!obj.userData?.mountedBanner || !obj.visible) return;
    let hasVisibleCloth = false;
    obj.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh && m.visible && m.userData?.isAnimatedCloth) {
        hasVisibleCloth = true;
      }
    });
    if (!hasVisibleCloth) {
      const id = obj.name || "UnnamedBanner";
      bareBannerIds.push(id);
      warnings.push(
        `Bare flag pole/crossbar detected on "${id}": mounted cloth mesh is missing or hidden. Use createMountedClothBanner and call banner.update(frame, fps) every frame.`,
      );
    }
  });

  return { ok: bareBannerIds.length === 0, bareBannerIds, warnings };
}

