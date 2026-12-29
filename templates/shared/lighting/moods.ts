/**
 * Universal High-Contrast Split-Toned Lighting Moods, Soft Atmospheric Fog & Feathered Light Shafts
 * -------------------------------------------------------------------------------------------------
 * Provides calibrated lighting, multi-stop sky domes, soft horizon atmospheric fog, height-fog
 * attenuation, feathered volumetric light shafts, water/cloud palettes, split-toned color grade
 * targets, and HDR-safe practical lights across six universal moods:
 *   - `dawn`
 *   - `daylight`      (alias: `day`)
 *   - `golden_hour`   (alias: `golden`)
 *   - `sunset`
 *   - `overcast`      (alias: `overcast_coastal`)
 *   - `night`
 *
 * Universal Look-Dev Guarantees:
 *  1. High-contrast warm-vs-cool split-toning: strictly bans flat monochromatic/sepia/muddy washes
 *     where sky, fog, key light, shadows, and ground share one desaturated hue. Every preset pairs
 *     complementary warm key/highlights with cool slate/cobalt hemisphere fill & grounded shadows.
 *  2. Visible multi-stop zenith-to-horizon sky gradient above midground silhouettes (never swallowed
 *     by an opaque brown/grey fog curtain or hard diagonal horizon bands).
 *  3. Soft height/distance atmospheric perspective (`THREE.FogExp2` + `applyHeightFogToMaterial`).
 *  4. Feathered Gaussian volumetric light shafts (`createFeatheredLightShafts`) at low additive
 *     opacity — strictly banning sharp hard-edged cone/plane god-rays.
 *  5. HDR-safe emissive ceilings + bloom thresholds (`>= 1.12`) so lamps, embers, and rim lights
 *     visibly pop with colored radiance instead of clipping flat white.
 */
import * as THREE from "three";
import {
  GRADES,
  GRADE_STRENGTH,
  type GradeParams,
} from "../../bridge/grade";
import { NOINK_LAYER } from "../materials/proceduralPBR";

export type MoodId =
  | "dawn"
  | "daylight"
  | "golden_hour"
  | "sunset"
  | "overcast"
  | "night";

/** Legacy aliases supported for 100% backward compatibility with older templates. */
export type MoodLike = MoodId | "day" | "golden" | "overcast_coastal";

export function normalizeMoodId(mood: MoodLike): MoodId {
  if (mood === "day") return "daylight";
  if (mood === "golden") return "golden_hour";
  if (mood === "overcast_coastal") return "overcast";
  return mood;
}

/**
 * Maximum safe linear emissive intensity for standard lit fixtures (`toneMapped: true`).
 * For true HDR emitters that need to push past the bloom threshold, use `applyHotEmitter` /
 * `createHotEmitterMaterial` (the ONLY helpers permitted to set `toneMapped: false`).
 */
export const MAX_EMISSIVE_INTENSITY = 1.85;
/** Hard ceiling on hemisphere / ambient fill intensity (keeps key-to-fill contrast crisp). */
export const MAX_AMBIENT_INTENSITY = 0.18;
/** Calibrated directional key light intensity band `[2.0 .. 3.1]`. */
export const KEY_INTENSITY_MIN = 2.0;
export const KEY_INTENSITY_MAX = 3.1;
/** HDR-separated selective bloom bounds (`@react-three/postprocessing` / `postprocessing` mipmapBlur). */
export const BLOOM_MIN_LUMINANCE_THRESHOLD = 1.08;
export const BLOOM_MAX_LUMINANCE_THRESHOLD = 1.20;
export const BLOOM_LUMINANCE_SMOOTHING = 0.08;
export const BLOOM_MIN_INTENSITY = 0.24;
export const BLOOM_MAX_INTENSITY = 0.48;
export const BLOOM_MIN_RADIUS = 0.45;
export const BLOOM_MAX_RADIUS = 0.60;
/** Hard ceiling on transient fire/explosion/flash point lights so bright events preserve sky & figure separation. */
export const MAX_ADDITIVE_EVENT_LIGHT_INTENSITY = 6.5;
/** Hard ceiling on additive glow/flash sprite opacity so flashes never flood the viewport. */
export const MAX_ADDITIVE_GLOW_OPACITY = 0.58;
/** Maximum allowed fraction of frame pixels blown into mono-hue bloom/fog wash (20%). */
export const MAX_BLOWN_FRAME_FRACTION = 0.20;
/** Minimum cool complementary hemisphere fill retained inside smoky/glowing beats (strictly <= MAX_AMBIENT_INTENSITY). */
export const MIN_COMPLEMENTARY_SHADOW_FILL = 0.12;

export type SkyGradientSpec = {
  /** 5 hex stops from horizon (0 deg) toward zenith (45+ deg). */
  colors: [string, string, string, string, string];
  /** Elevations in degrees corresponding to each stop. */
  elevationsDeg: [number, number, number, number, number];
  /** Subtle directional solar/lunar atmospheric scatter glow tint along the horizon. */
  scatterGlowColor: string;
  /** Scattering lobe strength [0..0.45] (kept gentle so upper sky gradient stays clean). */
  scatterGlowStrength: number;
};

export type MoodPreset = {
  id: MoodId;
  label: string;
  /** Directional key light (sun or moon) relative to world or shot camera. */
  key: {
    color: string;
    intensity: number;
    /** Azimuth in degrees (0 = ahead/backlight, +90 = right, 180 = behind camera). */
    azimuthDeg: number;
    /** Elevation above horizon in degrees. */
    elevationDeg: number;
    shadowBias: number;
    shadowNormalBias: number;
    shadowMapSize: number;
  };
  /** Complementary hemisphere ambient fill (kept cool/restrained so shadows stay grounded & crisp). */
  hemi: {
    skyColor: string;
    groundColor: string;
    intensity: number;
  };
  /** Dedicated opposing rim directional light to carve instant silhouette separation. */
  rim: {
    color: string;
    intensity: number;
    azimuthOffsetDeg: number;
    elevationDeg: number;
  };
  /** Soft atmospheric perspective fog (`THREE.FogExp2`) blending far ridges into the horizon. */
  fog: {
    color: string;
    density: number;
    /** Distance (m) where background ink outlines begin fading into atmosphere. */
    inkFadeStart: number;
    /** Distance (m) where background ink outlines finish fading out. */
    inkFadeEnd: number;
    /** Strength [0..1] of fog-driven outline attenuation in `InkPass`. */
    inkFogSuppress: number;
    /** Distance (m) where fine interior architectural creases fade out (kills pan shimmer). */
    creaseFadeStart: number;
    creaseFadeEnd: number;
  };
  /** 5-stop vertical sky gradient + gentle horizon atmospheric scatter lobe. */
  sky: SkyGradientSpec;
  /** Default cloud lighting stops for `createSoftCloudTexture`. */
  cloud: {
    lit: string;
    mid: string;
    shade: string;
  };
  /** Default water palette for `createWaterMaterial`. */
  water: {
    deepColor: string;
    shallowColor: string;
    specularTint: string;
    roughness: number;
  };
  /** Suggested celestial disc configuration (null/hidden if obscured by cloud cover). */
  celestial: {
    visible: boolean;
    kind: "sun" | "moon";
    coreColor: string;
    haloColor: string;
    haloOpacity: number;
    emissiveBoost: number;
  };
  /** Ambient tint fed to non-clipart dust/smoke particles so FX sit inside the lighting. */
  fxAmbientTint: string;
  /** Recommended HDR-safe practical light color & intensity cap for local point lights. */
  practical: {
    color: string;
    pointIntensity: number;
    pointDistance: number;
    emissiveIntensity: number;
  };
  /** Split-toned display grade parameters (`GradeEffect`) synced with `templates/bridge/grade.ts`. */
  grade: GradeParams;
  gradeAmount: number;
  bloom: {
    intensity: number;
    luminanceThreshold: number;
    luminanceSmoothing: number;
    radius: number;
  };
  /** Subtle anti-banding film grain to eliminate 8-bit sky/fog gradient banding cleanly. */
  antiBandingGrain: number;
};

export const MOODS: Record<MoodId, MoodPreset> = {
  dawn: {
    id: "dawn",
    label: "Crisp Split-Toned Dawn",
    key: {
      color: "#ffb182",
      intensity: 2.70,
      azimuthDeg: 34,
      elevationDeg: 11,
      shadowBias: -0.00035,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      // Cool steel-blue sky & deep slate shadow fill (<= 0.18 ambient ceiling) opposing warm dawn key
      skyColor: "#6d8ec7",
      groundColor: "#28334a",
      intensity: 0.16,
    },
    rim: {
      color: "#ffd3a6",
      intensity: 1.05,
      azimuthOffsetDeg: -160,
      elevationDeg: 18,
    },
    fog: {
      color: "#b79eb5",
      density: 0.0028,
      inkFadeStart: 24,
      inkFadeEnd: 118,
      inkFogSuppress: 0.80,
      creaseFadeStart: 10,
      creaseFadeEnd: 36,
    },
    sky: {
      colors: ["#f0b088", "#d6929b", "#8a78a8", "#48598f", "#1e2e5c"],
      elevationsDeg: [0, 5, 13, 25, 48],
      scatterGlowColor: "#ffc794",
      scatterGlowStrength: 0.30,
    },
    cloud: {
      lit: "#ffd3b2",
      mid: "#b38ca8",
      shade: "#4a547d",
    },
    water: {
      deepColor: "#122447",
      shallowColor: "#264672",
      specularTint: "#ffcba0",
      roughness: 0.14,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffe1bd",
      haloColor: "#ff9d6e",
      haloOpacity: 0.48,
      emissiveBoost: 1.55,
    },
    fxAmbientTint: "#9896b0",
    practical: {
      color: "#ffa046",
      pointIntensity: 3.8,
      pointDistance: 11,
      emissiveIntensity: 1.48,
    },
    grade: GRADES.dawn,
    gradeAmount: GRADE_STRENGTH.dawn,
    bloom: {
      intensity: 0.36,
      luminanceThreshold: 1.12,
      luminanceSmoothing: 0.08,
      radius: 0.52,
    },
    antiBandingGrain: 0.007,
  },

  daylight: {
    id: "daylight",
    label: "High-Contrast Daylight",
    key: {
      // Warm sunlit key (2.0-3.1) paired with crisp cool azure hemisphere fill (<= 0.18)
      color: "#fff0d6",
      intensity: 3.05,
      azimuthDeg: 62,
      elevationDeg: 44,
      shadowBias: -0.00025,
      shadowNormalBias: 0.02,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: "#7db6f2",
      groundColor: "#465162",
      intensity: 0.18,
    },
    rim: {
      color: "#cfe7ff",
      intensity: 0.72,
      azimuthOffsetDeg: -148,
      elevationDeg: 32,
    },
    fog: {
      color: "#a8c7e8",
      density: 0.0022,
      inkFadeStart: 28,
      inkFadeEnd: 130,
      inkFogSuppress: 0.74,
      creaseFadeStart: 12,
      creaseFadeEnd: 40,
    },
    sky: {
      colors: ["#b8d6f4", "#8dbce8", "#5695db", "#3170c4", "#1b4b9e"],
      elevationsDeg: [0, 5, 13, 25, 50],
      scatterGlowColor: "#fff4d8",
      scatterGlowStrength: 0.16,
    },
    cloud: {
      lit: "#fffaf0",
      mid: "#cedef0",
      shade: "#7c94b8",
    },
    water: {
      deepColor: "#0e355e",
      shallowColor: "#1d6f96",
      specularTint: "#fff4dc",
      roughness: 0.15,
    },
    celestial: {
      visible: false,
      kind: "sun",
      coreColor: "#fff4d8",
      haloColor: "#ffe4b5",
      haloOpacity: 0.32,
      emissiveBoost: 1.45,
    },
    fxAmbientTint: "#c4c6cc",
    practical: {
      color: "#ffba6b",
      pointIntensity: 2.0,
      pointDistance: 8,
      emissiveIntensity: 1.25,
    },
    grade: GRADES.daylight,
    gradeAmount: GRADE_STRENGTH.daylight,
    bloom: {
      intensity: 0.26,
      luminanceThreshold: 1.18,
      luminanceSmoothing: 0.08,
      radius: 0.46,
    },
    antiBandingGrain: 0.006,
  },

  overcast: {
    id: "overcast",
    label: "Crisp Slate Overcast",
    key: {
      // Cool-bright sky break with deliberate directional modeling (never flat murky grey)
      color: "#edf4fc",
      intensity: 2.20,
      azimuthDeg: 50,
      elevationDeg: 36,
      shadowBias: -0.0003,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      // Cool slate-blue sky overhead contrasted against subtle warm-earth bounce below (<= 0.18)
      skyColor: "#89a6c4",
      groundColor: "#4a433b",
      intensity: 0.18,
    },
    rim: {
      color: "#dcedfa",
      intensity: 0.85,
      azimuthOffsetDeg: -155,
      elevationDeg: 28,
    },
    fog: {
      color: "#98afc4",
      density: 0.0038,
      inkFadeStart: 22,
      inkFadeEnd: 102,
      inkFogSuppress: 0.84,
      creaseFadeStart: 10,
      creaseFadeEnd: 34,
    },
    sky: {
      colors: ["#a7bccf", "#8ea7bf", "#6f8ca8", "#516e8c", "#354d69"],
      elevationsDeg: [0, 5, 14, 28, 52],
      scatterGlowColor: "#d9e6f2",
      scatterGlowStrength: 0.14,
    },
    cloud: {
      lit: "#d8e3ed",
      mid: "#9db0c4",
      shade: "#596e85",
    },
    water: {
      deepColor: "#132c3f",
      shallowColor: "#284c63",
      specularTint: "#d5e5f2",
      roughness: 0.20,
    },
    celestial: {
      visible: false,
      kind: "sun",
      coreColor: "#e8eef5",
      haloColor: "#c5d3df",
      haloOpacity: 0.20,
      emissiveBoost: 1.15,
    },
    fxAmbientTint: "#97a6b5",
    practical: {
      // Warm amber practical lights pop dramatically against the cool slate overcast fill
      color: "#ffad52",
      pointIntensity: 3.6,
      pointDistance: 10,
      emissiveIntensity: 1.45,
    },
    grade: GRADES.overcast,
    gradeAmount: GRADE_STRENGTH.overcast,
    bloom: {
      intensity: 0.28,
      luminanceThreshold: 1.16,
      luminanceSmoothing: 0.08,
      radius: 0.48,
    },
    antiBandingGrain: 0.0072,
  },

  golden_hour: {
    id: "golden_hour",
    label: "Split-Toned Golden Hour",
    key: {
      // Rich warm golden key (<= 3.1) vs decisive cool slate-indigo hemisphere fill (<= 0.18)
      color: "#ffb459",
      intensity: 3.10,
      azimuthDeg: 28,
      elevationDeg: 14,
      shadowBias: -0.00038,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: "#6d84b8",
      groundColor: "#293247",
      intensity: 0.16,
    },
    rim: {
      color: "#ffd48e",
      intensity: 1.15,
      azimuthOffsetDeg: -164,
      elevationDeg: 17,
    },
    fog: {
      color: "#c79b8e",
      density: 0.0029,
      inkFadeStart: 24,
      inkFadeEnd: 116,
      inkFogSuppress: 0.78,
      creaseFadeStart: 10,
      creaseFadeEnd: 36,
    },
    sky: {
      // Radiant apricot horizon rising cleanly into clear cobalt-violet upper sky
      colors: ["#f7b874", "#e69672", "#b37c94", "#64699c", "#2d4278"],
      elevationsDeg: [0, 5, 13, 25, 48],
      scatterGlowColor: "#ffc97d",
      scatterGlowStrength: 0.34,
    },
    cloud: {
      lit: "#ffd69e",
      mid: "#d18f8e",
      shade: "#53608c",
    },
    water: {
      deepColor: "#12264f",
      shallowColor: "#254575",
      specularTint: "#ffd596",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffe1ad",
      haloColor: "#ffa552",
      haloOpacity: 0.50,
      emissiveBoost: 1.62,
    },
    fxAmbientTint: "#b29c9b",
    practical: {
      color: "#ff9b3d",
      pointIntensity: 3.8,
      pointDistance: 11,
      emissiveIntensity: 1.50,
    },
    grade: GRADES.golden_hour,
    gradeAmount: GRADE_STRENGTH.golden_hour,
    bloom: {
      intensity: 0.40,
      luminanceThreshold: 1.10,
      luminanceSmoothing: 0.08,
      radius: 0.54,
    },
    antiBandingGrain: 0.007,
  },

  sunset: {
    id: "sunset",
    label: "High-Contrast Sunset Dusk",
    key: {
      color: "#ff8042",
      intensity: 2.85,
      azimuthDeg: 14,
      elevationDeg: 7,
      shadowBias: -0.00045,
      shadowNormalBias: 0.028,
      shadowMapSize: 2048,
    },
    hemi: {
      // Cool twilight cobalt fill (<= 0.18) keeps shadow pockets deep & complementary to fiery highlights
      skyColor: "#586ea6",
      groundColor: "#1f243d",
      intensity: 0.14,
    },
    rim: {
      color: "#ffac66",
      intensity: 1.25,
      azimuthOffsetDeg: -170,
      elevationDeg: 13,
    },
    fog: {
      color: "#8c6178",
      density: 0.0036,
      inkFadeStart: 20,
      inkFadeEnd: 98,
      inkFogSuppress: 0.84,
      creaseFadeStart: 9,
      creaseFadeEnd: 32,
    },
    sky: {
      colors: ["#ed8252", "#c85d66", "#834c78", "#413c73", "#161f47"],
      elevationsDeg: [0, 4, 11, 22, 45],
      scatterGlowColor: "#ff9d5c",
      scatterGlowStrength: 0.36,
    },
    cloud: {
      lit: "#ffa46b",
      mid: "#a65978",
      shade: "#343666",
    },
    water: {
      deepColor: "#0e1938",
      shallowColor: "#232e59",
      specularTint: "#ffa062",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffb978",
      haloColor: "#f0683e",
      haloOpacity: 0.54,
      emissiveBoost: 1.65,
    },
    fxAmbientTint: "#8c6f82",
    practical: {
      color: "#ff9838",
      pointIntensity: 4.8,
      pointDistance: 12,
      emissiveIntensity: 1.58,
    },
    grade: GRADES.sunset,
    gradeAmount: GRADE_STRENGTH.sunset,
    bloom: {
      intensity: 0.44,
      luminanceThreshold: 1.08,
      luminanceSmoothing: 0.08,
      radius: 0.56,
    },
    antiBandingGrain: 0.0078,
  },

  night: {
    id: "night",
    label: "Deep Moonlit Night",
    key: {
      color: "#9ec2ff",
      intensity: 2.00,
      azimuthDeg: 22,
      elevationDeg: 34,
      shadowBias: -0.00035,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      // Deep midnight indigo fill (<= 0.18) so cool moonlight rim & warm amber practical pools carve dramatic relief
      skyColor: "#1e3261",
      groundColor: "#090d1a",
      intensity: 0.10,
    },
    rim: {
      color: "#c4dfff",
      intensity: 1.45,
      azimuthOffsetDeg: -162,
      elevationDeg: 38,
    },
    fog: {
      color: "#111e3d",
      density: 0.0052,
      inkFadeStart: 16,
      inkFadeEnd: 78,
      inkFogSuppress: 0.92,
      creaseFadeStart: 8,
      creaseFadeEnd: 28,
    },
    sky: {
      colors: ["#1d315e", "#15254a", "#0e1938", "#081026", "#040814"],
      elevationsDeg: [0, 5, 14, 27, 52],
      scatterGlowColor: "#7ea6eb",
      scatterGlowStrength: 0.20,
    },
    cloud: {
      lit: "#607db5",
      mid: "#2b3e6b",
      shade: "#101a33",
    },
    water: {
      deepColor: "#050b1c",
      shallowColor: "#0c1b3b",
      specularTint: "#a3c6ff",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "moon",
      coreColor: "#dce8fc",
      haloColor: "#759ee3",
      haloOpacity: 0.46,
      emissiveBoost: 1.48,
    },
    fxAmbientTint: "#3c5078",
    practical: {
      // Warm amber-orange fire/lamp pools contrast crisply against cool cobalt moonlight
      color: "#ff9a38",
      pointIntensity: 5.8,
      pointDistance: 13,
      emissiveIntensity: 1.62,
    },
    grade: GRADES.night,
    gradeAmount: GRADE_STRENGTH.night,
    bloom: {
      intensity: 0.46,
      luminanceThreshold: 1.08,
      luminanceSmoothing: 0.08,
      radius: 0.58,
    },
    antiBandingGrain: 0.0082,
  },
};

export function getMoodPreset(mood: MoodLike): MoodPreset {
  return MOODS[normalizeMoodId(mood)];
}

// ============================================================================
// SKY DOME & DIRECTION HELPERS
// ============================================================================

/** Computes a unit direction vector from azimuth/elevation relative to a forward XZ vector. */
export function lightDirectionFromAngles(
  azimuthDeg: number,
  elevationDeg: number,
  referenceForward?: THREE.Vector3,
): THREE.Vector3 {
  let fx = 0;
  let fz = -1;
  if (referenceForward) {
    const len = Math.hypot(referenceForward.x, referenceForward.z);
    if (len > 1e-4) {
      fx = referenceForward.x / len;
      fz = referenceForward.z / len;
    }
  }
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const hx = fx * Math.cos(az) - fz * Math.sin(az);
  const hz = fz * Math.cos(az) + fx * Math.sin(az);
  return new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
}

export type MoodSkyDome = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setMood: (mood: MoodLike) => void;
  setSunDirection: (dir: THREE.Vector3) => void;
};

/**
 * Builds a 5-stop zenith-to-horizon gradient sky dome with soft directional solar/lunar
 * horizon scattering. Tagged on `NOINK_LAYER` (`userData.noInk = true`) and `fog: false`
 * so the clean multi-stop sky stays richly visible above midground silhouettes.
 */
export function createMoodSkyDome(mood: MoodLike, radius = 950): MoodSkyDome {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      c0: { value: new THREE.Color() },
      c1: { value: new THREE.Color() },
      c2: { value: new THREE.Color() },
      c3: { value: new THREE.Color() },
      c4: { value: new THREE.Color() },
      elev: { value: new THREE.Vector4() },
      sunDir: { value: new THREE.Vector3(0.4, 0.35, -0.85).normalize() },
      glowCol: { value: new THREE.Color("#ffd4a3") },
      glowStr: { value: 0.22 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 c0, c1, c2, c3, c4;
      uniform vec4 elev;
      uniform vec3 sunDir;
      uniform vec3 glowCol;
      uniform float glowStr;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float el = asin(clamp(dir.y, -1.0, 1.0));
        float below = smoothstep(-0.22, 0.0, el);
        vec3 col = mix(c0 * 0.55, c0, below);
        col = mix(col, c1, smoothstep(0.0, elev.x, el));
        col = mix(col, c2, smoothstep(elev.x, elev.y, el));
        col = mix(col, c3, smoothstep(elev.y, elev.z, el));
        col = mix(col, c4, smoothstep(elev.z, elev.w, el));
        // Soft directional horizon atmospheric scattering (never washes out the upper zenith)
        float mu = max(0.0, dot(dir, normalize(sunDir)));
        float horizonBand = exp(-max(0.0, el) * 4.2) * smoothstep(-0.1, 0.04, el);
        float scatter = (pow(mu, 6.0) * 0.65 + pow(mu, 22.0) * 0.35) * (0.35 + 0.65 * horizonBand);
        col += glowCol * scatter * glowStr;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), material);
  mesh.name = "MoodSkyDome";
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  mesh.layers.set(NOINK_LAYER);
  mesh.userData.noInk = true;

  const setMood = (m: MoodLike) => {
    const preset = getMoodPreset(m);
    const u = material.uniforms;
    (u.c0.value as THREE.Color).set(preset.sky.colors[0]);
    (u.c1.value as THREE.Color).set(preset.sky.colors[1]);
    (u.c2.value as THREE.Color).set(preset.sky.colors[2]);
    (u.c3.value as THREE.Color).set(preset.sky.colors[3]);
    (u.c4.value as THREE.Color).set(preset.sky.colors[4]);
    const e = preset.sky.elevationsDeg.map((deg) => THREE.MathUtils.degToRad(deg));
    (u.elev.value as THREE.Vector4).set(e[1], e[2], e[3], e[4]);
    (u.glowCol.value as THREE.Color).set(preset.sky.scatterGlowColor);
    u.glowStr.value = preset.sky.scatterGlowStrength;
  };

  const setSunDirection = (dir: THREE.Vector3) => {
    (material.uniforms.sunDir.value as THREE.Vector3).copy(dir).normalize();
  };

  setMood(mood);
  return { mesh, material, setMood, setSunDirection };
}

// ============================================================================
// HEIGHT-ATTENUATED ATMOSPHERIC PERSPECTIVE FOG HELPER
// ============================================================================

export type HeightFogOptions = {
  /** World Y height where low-lying valley/horizon fog is at full strength (default 0 m). */
  baseY?: number;
  /** Vertical falloff scale in meters: higher ridges smoothly clear above valley mist (default 28 m). */
  falloffHeight?: number;
  /** Minimum atmospheric aerial-perspective retention at high elevation [0..1] (default 0.30). */
  minAerialRetention?: number;
};

/**
 * Patches any lit `MeshStandardMaterial` so Three.js's built-in `FogExp2` attenuates smoothly
 * with world elevation Y — mist pools organically along valleys and horizons without turning
 * into an opaque brown/grey curtain over upper ridges or creating hard diagonal cutoff bands.
 */
export function applyHeightFogToMaterial<T extends THREE.Material>(
  material: T,
  opts: HeightFogOptions = {},
): T {
  const baseY = opts.baseY ?? 0;
  const falloff = Math.max(2, opts.falloffHeight ?? 28);
  const minKeep = THREE.MathUtils.clamp(opts.minAerialRetention ?? 0.30, 0.05, 1.0);
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () =>
    `${prevKey ? prevKey() : "std"}_heightfog_${baseY.toFixed(1)}_${falloff.toFixed(1)}`;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uHeightFogParams = { value: new THREE.Vector3(baseY, 1 / falloff, minKeep) };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying float vHeightFogWorldY;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>\nvHeightFogWorldY = (modelMatrix * vec4(transformed, 1.0)).y;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform vec3 uHeightFogParams;\nvarying float vHeightFogWorldY;`,
      )
      .replace(
        "#include <fog_fragment>",
        /* glsl */ `
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          float hAbove = max(0.0, vHeightFogWorldY - uHeightFogParams.x);
          float hAtten = mix(uHeightFogParams.z, 1.0, exp(-hAbove * uHeightFogParams.y));
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, clamp(fogFactor * hAtten, 0.0, 0.94) );
        #endif
        `,
      );
  };
  material.needsUpdate = true;
  return material;
}

// ============================================================================
// FEATHERED VOLUMETRIC LIGHT SHAFTS (BANS SHARP HARD-EDGED GOD-RAY CONES)
// ============================================================================

export type FeatheredLightShaftOptions = {
  /** Number of overlapping soft light ribbons (default 3). */
  count?: number;
  /** Tint color (defaults to active mood's key/scatter tint). */
  color?: THREE.ColorRepresentation;
  /** Peak additive opacity per ribbon (keep subtle: 0.05..0.16, default 0.10). */
  opacity?: number;
  /** Width of each shaft ribbon (meters, default 5.5). */
  width?: number;
  /** Length along beam axis (meters, default 26). */
  length?: number;
  /** Lateral spread across the group (meters, default 9). */
  spread?: number;
  /** Deterministic seed for shaft offsets and subtle dust-mote modulation. */
  seed?: number;
};

export type FeatheredLightShaftRig = {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  /** Orient shafts cleanly along a light direction vector (e.g. `lightDirectionFromAngles`). */
  alignToDirection: (lightDir: THREE.Vector3) => void;
  /** Optional deterministic frame-driven gentle dust shimmer inside the beams. */
  update: (frame: number, fps?: number) => void;
  dispose: () => void;
};

/**
 * Builds soft, Gaussian-feathered additive volumetric light shafts with automatic view-angle
 * grazing fade (`pow(abs(dot(vNormal, vViewDir)), 1.75)`) so polygon silhouette edges NEVER
 * appear as sharp hard-edged cones or diagonal planes. Automatically mounted on `NOINK_LAYER`.
 */
export function createFeatheredLightShafts(
  opts: FeatheredLightShaftOptions = {},
): FeatheredLightShaftRig {
  const count = Math.max(1, Math.round(opts.count ?? 3));
  const width = opts.width ?? 5.5;
  const length = opts.length ?? 26;
  const spread = opts.spread ?? 9;
  const seed = opts.seed ?? 71;
  const opacity = THREE.MathUtils.clamp(opts.opacity ?? 0.10, 0.01, 0.24);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(opts.color ?? "#ffd79c") },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uSeed: { value: seed },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        // Smooth Gaussian radial falloff across ribbon width (zero hard left/right borders)
        float dx = (vUv.x - 0.5) * 2.0;
        float radial = exp(-dx * dx * 3.8) * smoothstep(1.0, 0.62, abs(dx));
        // Soft source-to-ground longitudinal decay (fades softly at both ends)
        float topFade = smoothstep(1.0, 0.72, vUv.y);
        float bottomFade = smoothstep(0.0, 0.58, vUv.y);
        // View-angle grazing fade eliminates sharp card-edge artifacts from oblique camera angles
        float facing = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
        // Subtle organic air-column shimmer (pure deterministic low-frequency waves)
        float shimmer = 0.86 + 0.14 * sin(vUv.x * 7.5 + vUv.y * 2.4 - uTime * 0.9 + uSeed);
        float alpha = radial * topFade * bottomFade * facing * shimmer * uOpacity;
        if (alpha < 0.001) discard;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });

  const group = new THREE.Group();
  group.name = "FeatheredLightShafts";
  group.layers.set(NOINK_LAYER);
  group.userData.noInk = true;

  const geo = new THREE.PlaneGeometry(width, length, 1, 1);
  // Crossed pair per shaft gives soft volumetric feel from any horizontal camera angle
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
    const ox = frac * spread;
    const oz = Math.sin(i * 2.1 + seed) * spread * 0.28;
    const scaleW = 0.85 + ((i * 37 + seed) % 10) * 0.035;
    for (let cross = 0; cross < 2; cross++) {
      const m = new THREE.Mesh(geo, material);
      m.position.set(ox, 0, oz);
      m.rotation.y = cross * (Math.PI * 0.5) + frac * 0.25;
      m.scale.set(scaleW, 1, 1);
      m.renderOrder = 4;
      m.layers.set(NOINK_LAYER);
      m.userData.noInk = true;
      group.add(m);
    }
  }

  const upAxis = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();

  return {
    group,
    material,
    alignToDirection(lightDir: THREE.Vector3) {
      tmpDir.copy(lightDir).normalize();
      group.quaternion.setFromUnitVectors(upAxis, tmpDir);
    },
    update(frame: number, fps = 30) {
      material.uniforms.uTime.value = frame / Math.max(1, fps);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

// ============================================================================
// MOOD LIGHT RIG & SCENE ATMOSPHERE CONTROLLER
// ============================================================================

export type MoodLightRig = {
  mood: MoodPreset;
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  skyDome: MoodSkyDome;
  fog: THREE.FogExp2;
  /** Reposition lights, shadow frustum, sky scatter direction, and sky dome around active subject. */
  update: (opts: {
    camera: THREE.Camera;
    focusTarget: THREE.Vector3;
    shadowExtent?: number;
    azimuthOverrideDeg?: number;
    elevationOverrideDeg?: number;
    referenceForward?: THREE.Vector3;
  }) => void;
  /** Switch mood dynamically (e.g., time-of-day transitions across shots). */
  setMood: (scene: THREE.Scene, nextMood: MoodLike, fogDensityScale?: number) => MoodPreset;
};

/**
 * Installs a calibrated split-toned directional key light (with soft shadows), complementary
 * low-fill hemisphere light, opposing subject rim light, 5-stop sky dome with atmospheric
 * scatter glow, and soft `THREE.FogExp2` distance fog onto `scene`.
 */
export function createMoodLightRig(
  scene: THREE.Scene,
  mood: MoodLike,
  opts: {
    skyRadius?: number;
    fogDensityScale?: number;
    shadowMapSize?: number;
  } = {},
): MoodLightRig {
  const preset = getMoodPreset(mood);
  const group = new THREE.Group();
  group.name = "UniversalMoodLightRig";

  const keyLight = new THREE.DirectionalLight(
    preset.key.color,
    THREE.MathUtils.clamp(preset.key.intensity, KEY_INTENSITY_MIN, KEY_INTENSITY_MAX),
  );
  keyLight.castShadow = true;
  const mapSz = opts.shadowMapSize ?? preset.key.shadowMapSize;
  keyLight.shadow.mapSize.set(mapSz, mapSz);
  keyLight.shadow.bias = preset.key.shadowBias;
  keyLight.shadow.normalBias = preset.key.shadowNormalBias;
  keyLight.shadow.radius = 2.5;

  const hemiLight = new THREE.HemisphereLight(
    preset.hemi.skyColor,
    preset.hemi.groundColor,
    Math.min(preset.hemi.intensity, MAX_AMBIENT_INTENSITY),
  );

  const rimLight = new THREE.DirectionalLight(preset.rim.color, preset.rim.intensity);
  rimLight.castShadow = false;

  const skyDome = createMoodSkyDome(preset.id, opts.skyRadius ?? 950);
  const fog = new THREE.FogExp2(
    preset.fog.color,
    preset.fog.density * (opts.fogDensityScale ?? 1.0),
  );

  group.add(keyLight, keyLight.target, hemiLight, rimLight, rimLight.target, skyDome.mesh);
  scene.add(group);
  scene.fog = fog;
  scene.background = null;

  const rig: MoodLightRig = {
    mood: preset,
    group,
    keyLight,
    hemiLight,
    rimLight,
    skyDome,
    fog,

    setMood(targetScene: THREE.Scene, nextMood: MoodLike, fogDensityScale = 1.0) {
      const p = getMoodPreset(nextMood);
      rig.mood = p;
      keyLight.color.set(p.key.color);
      keyLight.intensity = THREE.MathUtils.clamp(p.key.intensity, KEY_INTENSITY_MIN, KEY_INTENSITY_MAX);
      keyLight.shadow.bias = p.key.shadowBias;
      keyLight.shadow.normalBias = p.key.shadowNormalBias;
      hemiLight.color.set(p.hemi.skyColor);
      hemiLight.groundColor.set(p.hemi.groundColor);
      hemiLight.intensity = Math.min(p.hemi.intensity, MAX_AMBIENT_INTENSITY);
      rimLight.color.set(p.rim.color);
      rimLight.intensity = p.rim.intensity;
      skyDome.setMood(p.id);
      fog.color.set(p.fog.color);
      fog.density = p.fog.density * fogDensityScale;
      targetScene.fog = fog;
      targetScene.background = null;
      return p;
    },

    update({
      camera,
      focusTarget,
      shadowExtent,
      azimuthOverrideDeg,
      elevationOverrideDeg,
      referenceForward,
    }) {
      const p = rig.mood;
      const az = azimuthOverrideDeg ?? p.key.azimuthDeg;
      const el = elevationOverrideDeg ?? p.key.elevationDeg;
      const keyDir = lightDirectionFromAngles(az, el, referenceForward);
      const rimDir = lightDirectionFromAngles(
        az + p.rim.azimuthOffsetDeg,
        p.rim.elevationDeg,
        referenceForward,
      );

      const distToFocus = camera.position.distanceTo(focusTarget);
      const extent = shadowExtent ?? THREE.MathUtils.clamp(distToFocus * 1.15 + 8, 12, 85);

      keyLight.position.copy(focusTarget).addScaledVector(keyDir, 120);
      keyLight.target.position.copy(focusTarget);
      keyLight.target.updateMatrixWorld();

      const sc = keyLight.shadow.camera;
      sc.left = -extent;
      sc.right = extent;
      sc.top = extent;
      sc.bottom = -extent;
      sc.near = 10;
      sc.far = 280;
      sc.updateProjectionMatrix();

      rimLight.position.copy(focusTarget).addScaledVector(rimDir, 80);
      rimLight.target.position.copy(focusTarget);
      rimLight.target.updateMatrixWorld();

      skyDome.setSunDirection(keyDir);
      skyDome.mesh.position.copy(camera.position);
    },
  };

  return rig;
}

// ============================================================================
// HDR-SAFE EMISSIVE, HOT-EMITTER (SOLE `toneMapped: false` PATH) & PRACTICAL LIGHTS
// ============================================================================

/**
 * Clamps emissive intensity to an HDR-safe ceiling (`MAX_EMISSIVE_INTENSITY`) while keeping
 * `toneMapped: true` for standard glowing windows, lamps, and practical fixtures.
 */
export function applySafeEmissive(
  material: THREE.MeshStandardMaterial,
  emissiveColor: THREE.ColorRepresentation,
  intensity = 1.45,
  emissiveMap?: THREE.Texture | null,
): THREE.MeshStandardMaterial {
  const safe = THREE.MathUtils.clamp(intensity, 0, MAX_EMISSIVE_INTENSITY);
  material.emissive.set(emissiveColor);
  material.emissiveIntensity = safe;
  if (emissiveMap !== undefined) {
    material.emissiveMap = emissiveMap;
  }
  material.toneMapped = true;
  material.needsUpdate = true;
  return material;
}

/**
 * Dedicated hot-emitter helper — the ONLY sanctioned path to set `toneMapped: false` on a
 * material so tiny genuine HDR cores (flame hearts, molten sparks, beacon filaments) push
 * cleanly above the `1.08–1.20` HDR bloom threshold without bleeding bloom onto normal meshes.
 */
export function applyHotEmitter<T extends THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>(
  material: T,
  color: THREE.ColorRepresentation,
  hdrBoost = 1.85,
): T {
  const safeBoost = THREE.MathUtils.clamp(hdrBoost, 1.15, 3.0);
  if ((material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const std = material as THREE.MeshStandardMaterial;
    std.emissive.set(color);
    std.emissiveIntensity = safeBoost;
    std.toneMapped = false;
  } else {
    const basic = material as THREE.MeshBasicMaterial;
    basic.color.set(color).multiplyScalar(safeBoost);
    basic.toneMapped = false;
  }
  material.userData.isHotEmitter = true;
  material.needsUpdate = true;
  return material;
}

/**
 * Creates a self-contained HDR hot-emitter `MeshBasicMaterial` (`toneMapped: false` exclusively
 * via `applyHotEmitter`) for small true bloom-triggering cores (filament, ember heart, spark core).
 */
export function createHotEmitterMaterial(opts: {
  color: THREE.ColorRepresentation;
  hdrBoost?: number;
  transparent?: boolean;
  opacity?: number;
}): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
    depthWrite: !(opts.transparent ?? false),
  });
  return applyHotEmitter(mat, opts.color, opts.hdrBoost ?? 1.85);
}

export type PracticalLightOptions = {
  color?: THREE.ColorRepresentation;
  intensity?: number;
  distance?: number;
  decay?: number;
  castShadow?: boolean;
  /** Optional subtle organic flicker amplitude [0..0.25]. */
  flickerAmp?: number;
  /** Optional seed for deterministic frame-driven flicker. */
  seed?: number;
};

/**
 * Creates a localized practical `PointLight` tuned for PBR surfaces (realistic physical
 * falloff + calibrated radius to throw warm/colored pools across nearby decks, walls, and
 * characters without blowing out the frame).
 */
export function createPracticalLight(
  mood: MoodLike,
  opts: PracticalLightOptions = {},
): {
  light: THREE.PointLight;
  baseIntensity: number;
  update: (frame: number, fps?: number) => void;
} {
  const preset = getMoodPreset(mood);
  const baseIntensity = opts.intensity ?? preset.practical.pointIntensity;
  const light = new THREE.PointLight(
    opts.color ?? preset.practical.color,
    baseIntensity,
    opts.distance ?? preset.practical.pointDistance,
    opts.decay ?? 2.0,
  );
  light.castShadow = opts.castShadow ?? false;
  if (light.castShadow) {
    light.shadow.mapSize.set(512, 512);
    light.shadow.bias = -0.001;
  }

  const flickerAmp = THREE.MathUtils.clamp(opts.flickerAmp ?? 0.05, 0, 0.25);
  const seed = opts.seed ?? 17;

  return {
    light,
    baseIntensity,
    update(frame: number, fps = 30) {
      if (flickerAmp <= 0) {
        light.intensity = baseIntensity;
        return;
      }
      const t = frame / Math.max(1, fps);
      const wave =
        Math.sin(t * 7.3 + seed * 1.7) * 0.55 +
        Math.sin(t * 13.9 + seed * 3.1) * 0.3 +
        Math.sin(t * 23.1 + seed * 5.3) * 0.15;
      light.intensity = Math.max(0.05, baseIntensity * (1 + wave * flickerAmp));
    },
  };
}

/** Clamps additive glow/flash sprite opacity so transient flashes never wash out the frame. */
export function clampAdditiveGlowOpacity(opacity: number): number {
  return THREE.MathUtils.clamp(opacity, 0, MAX_ADDITIVE_GLOW_OPACITY);
}

/**
 * Creates a strictly exposure-capped transient event `PointLight` (fire, burst, spark, or
 * electrical arc) clamped at `<= MAX_ADDITIVE_EVENT_LIGHT_INTENSITY` with quadratic physical
 * decay so bright events illuminate nearby surfaces without flooding the whole viewport into
 * solid yellow/orange/white soup.
 */
export function createCappedEventLight(
  mood: MoodLike,
  opts: PracticalLightOptions = {},
): {
  light: THREE.PointLight;
  setPeakIntensity: (requested: number) => number;
  update: (frame: number, fps?: number, envelope01?: number) => void;
} {
  const preset = getMoodPreset(mood);
  let cappedPeak = THREE.MathUtils.clamp(
    opts.intensity ?? Math.min(preset.practical.pointIntensity, MAX_ADDITIVE_EVENT_LIGHT_INTENSITY),
    0,
    MAX_ADDITIVE_EVENT_LIGHT_INTENSITY,
  );
  const light = new THREE.PointLight(
    opts.color ?? preset.practical.color,
    cappedPeak,
    THREE.MathUtils.clamp(opts.distance ?? preset.practical.pointDistance, 2, 18),
    Math.max(1.8, opts.decay ?? 2.0),
  );
  light.castShadow = false;

  const flickerAmp = THREE.MathUtils.clamp(opts.flickerAmp ?? 0.12, 0, 0.25);
  const seed = opts.seed ?? 43;

  return {
    light,
    setPeakIntensity(requested: number) {
      cappedPeak = THREE.MathUtils.clamp(requested, 0, MAX_ADDITIVE_EVENT_LIGHT_INTENSITY);
      return cappedPeak;
    },
    update(frame: number, fps = 30, envelope01 = 1) {
      const env = THREE.MathUtils.clamp(envelope01, 0, 1);
      if (env <= 1e-4) {
        light.intensity = 0;
        return;
      }
      const t = frame / Math.max(1, fps);
      const wave =
        Math.sin(t * 8.1 + seed * 1.3) * 0.52 +
        Math.sin(t * 15.7 + seed * 2.9) * 0.32 +
        Math.sin(t * 24.3 + seed * 4.7) * 0.16;
      light.intensity = THREE.MathUtils.clamp(
        cappedPeak * env * (1 + wave * flickerAmp),
        0,
        MAX_ADDITIVE_EVENT_LIGHT_INTENSITY,
      );
    },
  };
}

/**
 * Guarantees that cool complementary shadow fill stays alive even during intense smoky or
 * glowing action beats while strictly obeying the `<= MAX_AMBIENT_INTENSITY (0.18)` ceiling.
 */
export function ensureComplementaryShadowFill(
  hemiLight: THREE.HemisphereLight,
  mood: MoodLike,
  warmEventStrength01 = 0.5,
): void {
  const preset = getMoodPreset(mood);
  const coolSky = new THREE.Color(preset.hemi.skyColor);
  const coolGround = new THREE.Color(preset.hemi.groundColor);
  // Nudge sky/ground fill subtly toward crisp slate-indigo as warm glow increases
  const coolAnchorSky = new THREE.Color("#5674ad");
  const coolAnchorGround = new THREE.Color("#1a2238");
  const blend = THREE.MathUtils.clamp(warmEventStrength01 * 0.35, 0, 0.35);
  hemiLight.color.copy(coolSky).lerp(coolAnchorSky, blend);
  hemiLight.groundColor.copy(coolGround).lerp(coolAnchorGround, blend);
  const floorInt = preset.id === "night" ? 0.10 : MIN_COMPLEMENTARY_SHADOW_FILL;
  hemiLight.intensity = THREE.MathUtils.clamp(hemiLight.intensity, floorInt, MAX_AMBIENT_INTENSITY);
}

