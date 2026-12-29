/**
 * Universal Bright Punchy Split-Toned Lighting Moods, Procedural Sky-Dome IBL,
 * Fire VFX Shaders & Exposure-Capped HDR Bloom Ceilings (`templates/shared/lighting/moods.ts`)
 * --------------------------------------------------------------------------------------------
 * Provides vivid, luminous, non-muddy lighting, procedural `PMREMGenerator` sky-dome IBL
 * (zero external HDRs), multi-stop sky domes, light airy atmospheric fog, height-fog
 * attenuation, feathered volumetric light shafts, rich orange-gold fire shaders, and
 * HDR-safe practical/hot-emitter helpers across universal moods:
 *   - `daylight`       (DEFAULT; alias: `day`)
 *   - `bright_coastal`
 *   - `golden_hour`    (alias: `golden`)
 *   - `sunset`
 *   - `overcast`       (alias: `overcast_coastal`)
 *   - `night`
 *   - `dawn`           (preserved legacy mood)
 *
 * Calibrated Numeric Standards (overrides legacy <= 0.18 ambient cap for bright punchy look):
 *   - `keyIntensity`: `2.8–3.8` (`daylight`, `bright_coastal`, `golden_hour`, `sunset`),
 *                     `2.0–2.6` (`night`, `overcast`).
 *   - `hemiIntensity`: `0.85–1.25` with vivid cool complementary bounce (`#6fb3ff` day/dusk/
 *                      golden_hour, `#3f73d9` night) so shadows stay luminous blue/violet.
 *   - `ambientIntensity`: `0.20–0.32` (prevents brown/black mud while keeping crisp relief).
 *   - `toneMappingExposure`: `1.15–1.30` paired with `AgXToneMapping` or `ACESFilmicToneMapping`.
 *   - Selective HDR Bloom: `mipmapBlur`, `luminanceThreshold` `1.08–1.20`, `luminanceSmoothing`
 *     `0.08`, `intensity` `0.24–0.48`, `radius` `0.45–0.60`.
 *   - Hot emitters (`toneMapped: false`): ONLY via `makeHotEmitterMaterial` / `applyHotEmitter`.
 *   - Fire VFX gradient: `#ff5e00` outer -> `#ffaa00` mid -> `#fff0a8` tight inner core.
 */
import * as THREE from "three";
import {
  GRADES,
  GRADE_STRENGTH,
  type GradeParams,
} from "../../bridge/grade";
import { NOINK_LAYER } from "../materials/proceduralPBR";
import type { PaletteThemeId } from "./palettes";

export type MoodId =
  | "daylight"
  | "bright_coastal"
  | "golden_hour"
  | "sunset"
  | "overcast"
  | "night"
  | "dawn";

/** Legacy aliases supported for 100% backward compatibility with older templates. */
export type MoodLike = MoodId | "day" | "golden" | "overcast_coastal";

/** Universal default outdoor mood. */
export const DEFAULT_MOOD: MoodId = "daylight";

export function normalizeMoodId(mood: MoodLike): MoodId {
  if (mood === "day") return "daylight";
  if (mood === "golden") return "golden_hour";
  if (mood === "overcast_coastal") return "overcast";
  return mood;
}

// ============================================================================
// CALIBRATED NUMERIC CONSTANTS (LIGHTING, EXPOSURE, GRADE & HDR BLOOM)
// ============================================================================

/** Maximum safe linear emissive intensity for standard lit fixtures (`toneMapped: true`). */
export const MAX_EMISSIVE_INTENSITY = 1.85;

/** Calibrated directional key light intensity bands. */
export const KEY_INTENSITY_DAY_MIN = 2.8;
export const KEY_INTENSITY_DAY_MAX = 3.8;
export const KEY_INTENSITY_LOW_MIN = 2.0;
export const KEY_INTENSITY_LOW_MAX = 2.6;
/** Backward-compatible overall key light envelope `[2.0 .. 3.8]`. */
export const KEY_INTENSITY_MIN = KEY_INTENSITY_LOW_MIN;
export const KEY_INTENSITY_MAX = KEY_INTENSITY_DAY_MAX;

/** Calibrated vivid cool complementary hemisphere fill band `[0.85 .. 1.25]`. */
export const HEMI_INTENSITY_MIN = 0.85;
export const HEMI_INTENSITY_MAX = 1.25;

/** Calibrated ambient fill band `[0.20 .. 0.32]` (avoids brown/black mud while keeping crisp shadows). */
export const AMBIENT_INTENSITY_MIN = 0.20;
export const AMBIENT_INTENSITY_MAX = 0.32;
/** Backward-compatible alias reflecting updated ambient ceiling `0.32`. */
export const MAX_AMBIENT_INTENSITY = AMBIENT_INTENSITY_MAX;

/** Vivid cool complementary hemisphere sky-bounce tints (keep shadows luminous blue/violet). */
export const COOL_HEMI_BOUNCE_DAY = "#6fb3ff";
export const COOL_HEMI_BOUNCE_NIGHT = "#3f73d9";

/** Calibrated renderer toneMappingExposure band `[1.15 .. 1.30]` for AgX / ACES Filmic. */
export const EXPOSURE_MIN = 1.15;
export const EXPOSURE_MAX = 1.30;

/** Luminance-safe color grade boost bands (applied cleanly after tone mapping). */
export const GRADE_SATURATION_BOOST_MIN = 0.20;
export const GRADE_SATURATION_BOOST_MAX = 0.28;
export const GRADE_CONTRAST_LIFT_MIN = 0.08;
export const GRADE_CONTRAST_LIFT_MAX = 0.14;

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
/** Minimum cool complementary hemisphere fill retained inside smoky/glowing beats. */
export const MIN_COMPLEMENTARY_SHADOW_FILL = HEMI_INTENSITY_MIN;

/** Rich physical fire/flame color gradient stops (strictly bans pale cream-peach flame columns). */
export const FIRE_GRADIENT_HEX = {
  outer: "#ff5e00",
  mid: "#ffaa00",
  core: "#fff0a8",
} as const;

export type SkyGradientSpec = {
  /** 5 hex stops from horizon (0 deg) toward zenith (45+ deg). */
  colors: [string, string, string, string, string];
  /** Elevations in degrees corresponding to each stop. */
  elevationsDeg: [number, number, number, number, number];
  /** Subtle directional solar/lunar atmospheric scatter glow tint along the horizon. */
  scatterGlowColor: string;
  /** Scattering lobe strength [0..0.42] (kept clean so upper sky stays vividly saturated). */
  scatterGlowStrength: number;
};

export type MoodPreset = {
  id: MoodId;
  label: string;
  /** Recommended default 5-slot multi-hue palette theme paired with this mood. */
  recommendedPalette: PaletteThemeId;
  /** Renderer exposure target in `[1.15 .. 1.30]` paired with AgX / ACES Filmic. */
  toneMappingExposure: number;
  /** Directional key light (sun or moon). */
  key: {
    color: string;
    intensity: number;
    azimuthDeg: number;
    elevationDeg: number;
    shadowBias: number;
    shadowNormalBias: number;
    shadowMapSize: number;
  };
  /** Vivid cool complementary hemisphere fill (`0.85–1.25`) so shadows read luminous blue/violet. */
  hemi: {
    skyColor: string;
    groundColor: string;
    intensity: number;
  };
  /** Clean ambient lift (`0.20–0.32`) preventing muddy brown/black shadow crush. */
  ambient: {
    color: string;
    intensity: number;
  };
  /** Dedicated opposing rim directional light carving crisp silhouette separation. */
  rim: {
    color: string;
    intensity: number;
    azimuthOffsetDeg: number;
    elevationDeg: number;
  };
  /** Light, airy atmospheric perspective fog (`THREE.FogExp2`, NEVER beige/taupe/muddy brown). */
  fog: {
    color: string;
    density: number;
    inkFadeStart: number;
    inkFadeEnd: number;
    inkFogSuppress: number;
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
  /** Multi-hue shallow -> mid -> deep water palette synced with `materials/water.ts`. */
  water: {
    shallowColor: string;
    midColor: string;
    deepColor: string;
    specularTint: string;
    foamColor: string;
    roughness: number;
  };
  /** Suggested celestial disc configuration. */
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
  /** Luminance-safe color grade boost applied cleanly after AgX / ACES tone mapping. */
  colorGrade: {
    saturationBoost: number;
    contrastLift: number;
    skinProtect: number;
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

export const MOOD_PRESETS: Record<MoodId, MoodPreset> = {
  daylight: {
    id: "daylight",
    label: "Crisp Vivid Daylight (Default)",
    recommendedPalette: "crisp_daylight_vivid",
    toneMappingExposure: 1.22,
    key: {
      color: "#ffe8bd",
      intensity: 3.45,
      azimuthDeg: 58,
      elevationDeg: 46,
      shadowBias: -0.00025,
      shadowNormalBias: 0.022,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_DAY,
      groundColor: "#7a7368",
      intensity: 0.92,
    },
    ambient: {
      color: "#c4d8f0",
      intensity: 0.22,
    },
    rim: {
      color: "#ffecc4",
      intensity: 0.72,
      azimuthOffsetDeg: -148,
      elevationDeg: 32,
    },
    fog: {
      color: "#c7e4ff",
      density: 0.0014,
      inkFadeStart: 30,
      inkFadeEnd: 138,
      inkFogSuppress: 0.72,
      creaseFadeStart: 12,
      creaseFadeEnd: 42,
    },
    sky: {
      // Airy light-blue horizon -> vivid azure mid-sky -> saturated cerulean zenith
      colors: ["#b8e5ff", "#78c6fa", "#3e97f0", "#2274e3", "#1252c4"],
      elevationsDeg: [0, 5, 14, 28, 52],
      scatterGlowColor: "#fff4d6",
      scatterGlowStrength: 0.16,
    },
    cloud: {
      lit: "#ffffff",
      mid: "#d6ebff",
      shade: "#79a4db",
    },
    water: {
      shallowColor: "#32d4db",
      midColor: "#198bd4",
      deepColor: "#12479c",
      specularTint: "#fff6de",
      foamColor: "#e6fcff",
      roughness: 0.18,
    },
    celestial: {
      visible: false,
      kind: "sun",
      coreColor: "#fff6dc",
      haloColor: "#ffe5a8",
      haloOpacity: 0.30,
      emissiveBoost: 1.45,
    },
    fxAmbientTint: "#bfd4eb",
    practical: {
      color: "#ffae38",
      pointIntensity: 2.2,
      pointDistance: 8,
      emissiveIntensity: 1.30,
    },
    colorGrade: {
      saturationBoost: 0.22,
      contrastLift: 0.10,
      skinProtect: 0.45,
    },
    grade: GRADES.daylight,
    gradeAmount: GRADE_STRENGTH.daylight,
    bloom: {
      intensity: 0.28,
      luminanceThreshold: 1.18,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.48,
    },
    antiBandingGrain: 0.0055,
  },

  bright_coastal: {
    id: "bright_coastal",
    label: "Bright Coastal Turquoise & Sun",
    recommendedPalette: "vibrant_coastal_tropical",
    toneMappingExposure: 1.24,
    key: {
      color: "#ffecd0",
      intensity: 3.60,
      azimuthDeg: 52,
      elevationDeg: 50,
      shadowBias: -0.00025,
      shadowNormalBias: 0.022,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_DAY,
      groundColor: "#638a96",
      intensity: 0.96,
    },
    ambient: {
      color: "#c2e0f5",
      intensity: 0.24,
    },
    rim: {
      color: "#fff1d0",
      intensity: 0.78,
      azimuthOffsetDeg: -145,
      elevationDeg: 34,
    },
    fog: {
      color: "#bfeaff",
      density: 0.0013,
      inkFadeStart: 32,
      inkFadeEnd: 145,
      inkFogSuppress: 0.70,
      creaseFadeStart: 12,
      creaseFadeEnd: 44,
    },
    sky: {
      colors: ["#a8f3ff", "#5fd6fa", "#29a4f0", "#147be0", "#0c56bf"],
      elevationsDeg: [0, 5, 14, 28, 52],
      scatterGlowColor: "#fff8d4",
      scatterGlowStrength: 0.18,
    },
    cloud: {
      lit: "#ffffff",
      mid: "#d4f2ff",
      shade: "#6ea8db",
    },
    water: {
      shallowColor: "#2ef0df",
      midColor: "#0ea8db",
      deepColor: "#0f4da8",
      specularTint: "#fff8df",
      foamColor: "#ebffff",
      roughness: 0.12,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#fff8dd",
      haloColor: "#ffe49e",
      haloOpacity: 0.34,
      emissiveBoost: 1.50,
    },
    fxAmbientTint: "#bce0f0",
    practical: {
      color: "#ff9e2b",
      pointIntensity: 2.4,
      pointDistance: 9,
      emissiveIntensity: 1.32,
    },
    colorGrade: {
      saturationBoost: 0.26,
      contrastLift: 0.11,
      skinProtect: 0.45,
    },
    grade: GRADES.bright_coastal,
    gradeAmount: GRADE_STRENGTH.bright_coastal,
    bloom: {
      intensity: 0.30,
      luminanceThreshold: 1.16,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.50,
    },
    antiBandingGrain: 0.0055,
  },

  golden_hour: {
    id: "golden_hour",
    label: "Luminous Golden Hour vs Royal Cobalt",
    recommendedPalette: "pastel_warm_cool",
    toneMappingExposure: 1.22,
    key: {
      color: "#ffc059",
      intensity: 3.30,
      azimuthDeg: 32,
      elevationDeg: 16,
      shadowBias: -0.00032,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_DAY,
      groundColor: "#3d5996",
      intensity: 0.96,
    },
    ambient: {
      color: "#7faeff",
      intensity: 0.24,
    },
    rim: {
      color: "#ffd98a",
      intensity: 1.15,
      azimuthOffsetDeg: -162,
      elevationDeg: 18,
    },
    fog: {
      // Airy blue-lavender horizon mist (never muddy beige or brown!)
      color: "#9bc2f2",
      density: 0.0019,
      inkFadeStart: 28,
      inkFadeEnd: 128,
      inkFogSuppress: 0.74,
      creaseFadeStart: 11,
      creaseFadeEnd: 38,
    },
    sky: {
      // Luminous amber-gold low horizon transitioning cleanly into royal-blue / cobalt zenith
      colors: ["#ffd180", "#f7a872", "#8ba2e3", "#3868cf", "#1b44ad"],
      elevationsDeg: [0, 5, 13, 26, 48],
      scatterGlowColor: "#ffd073",
      scatterGlowStrength: 0.30,
    },
    cloud: {
      lit: "#ffe2a6",
      mid: "#b3b8eb",
      shade: "#4668ba",
    },
    water: {
      shallowColor: "#36c9cf",
      midColor: "#247bc9",
      deepColor: "#174199",
      specularTint: "#ffd982",
      foamColor: "#eefaff",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffe8ad",
      haloColor: "#ffaa44",
      haloOpacity: 0.46,
      emissiveBoost: 1.58,
    },
    fxAmbientTint: "#9eb4db",
    practical: {
      color: "#ff9b2e",
      pointIntensity: 3.8,
      pointDistance: 11,
      emissiveIntensity: 1.50,
    },
    colorGrade: {
      saturationBoost: 0.25,
      contrastLift: 0.11,
      skinProtect: 0.50,
    },
    grade: GRADES.golden_hour,
    gradeAmount: GRADE_STRENGTH.golden_hour,
    bloom: {
      intensity: 0.38,
      luminanceThreshold: 1.12,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.52,
    },
    antiBandingGrain: 0.0062,
  },

  sunset: {
    id: "sunset",
    label: "Vivid Coral-Magenta Sunset vs Indigo Zenith",
    recommendedPalette: "pastel_warm_cool",
    toneMappingExposure: 1.18,
    key: {
      color: "#ff8647",
      intensity: 2.95,
      azimuthDeg: 18,
      elevationDeg: 9,
      shadowBias: -0.00038,
      shadowNormalBias: 0.026,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_DAY,
      groundColor: "#3e3e82",
      intensity: 0.90,
    },
    ambient: {
      color: "#738fff",
      intensity: 0.22,
    },
    rim: {
      color: "#ffb469",
      intensity: 1.25,
      azimuthOffsetDeg: -168,
      elevationDeg: 14,
    },
    fog: {
      // Luminous lavender-indigo atmospheric mist (never murky brown/taupe)
      color: "#746ec2",
      density: 0.0023,
      inkFadeStart: 24,
      inkFadeEnd: 110,
      inkFogSuppress: 0.78,
      creaseFadeStart: 10,
      creaseFadeEnd: 35,
    },
    sky: {
      // Vivid coral-orange -> glowing magenta-rose -> deep indigo-violet zenith
      colors: ["#ff774a", "#f05486", "#9a50bd", "#463ea8", "#1e226e"],
      elevationsDeg: [0, 4, 12, 24, 46],
      scatterGlowColor: "#ff9952",
      scatterGlowStrength: 0.34,
    },
    cloud: {
      lit: "#ffa870",
      mid: "#d46ba8",
      shade: "#3c4396",
    },
    water: {
      shallowColor: "#32a8c9",
      midColor: "#265cb8",
      deepColor: "#172d7a",
      specularTint: "#ff9d59",
      foamColor: "#e6f2ff",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffc478",
      haloColor: "#ff6642",
      haloOpacity: 0.50,
      emissiveBoost: 1.62,
    },
    fxAmbientTint: "#7f7eb8",
    practical: {
      color: "#ff9429",
      pointIntensity: 4.8,
      pointDistance: 12,
      emissiveIntensity: 1.56,
    },
    colorGrade: {
      saturationBoost: 0.26,
      contrastLift: 0.12,
      skinProtect: 0.50,
    },
    grade: GRADES.sunset,
    gradeAmount: GRADE_STRENGTH.sunset,
    bloom: {
      intensity: 0.42,
      luminanceThreshold: 1.10,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.54,
    },
    antiBandingGrain: 0.0068,
  },

  overcast: {
    id: "overcast",
    label: "Crisp Azure-Silver Overcast",
    recommendedPalette: "crisp_daylight_vivid",
    toneMappingExposure: 1.20,
    key: {
      color: "#f2f8ff",
      intensity: 2.45,
      azimuthDeg: 50,
      elevationDeg: 38,
      shadowBias: -0.00028,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_DAY,
      groundColor: "#4b698a",
      intensity: 1.12,
    },
    ambient: {
      color: "#94c4f0",
      intensity: 0.30,
    },
    rim: {
      color: "#e0f2ff",
      intensity: 0.88,
      azimuthOffsetDeg: -155,
      elevationDeg: 28,
    },
    fog: {
      color: "#b8daf2",
      density: 0.0023,
      inkFadeStart: 26,
      inkFadeEnd: 116,
      inkFogSuppress: 0.78,
      creaseFadeStart: 11,
      creaseFadeEnd: 36,
    },
    sky: {
      colors: ["#c8e4fa", "#9ec9ed", "#72abde", "#4d88c7", "#2e64a8"],
      elevationsDeg: [0, 5, 14, 28, 52],
      scatterGlowColor: "#e6f3ff",
      scatterGlowStrength: 0.14,
    },
    cloud: {
      lit: "#eef7ff",
      mid: "#b3d1eb",
      shade: "#638ab8",
    },
    water: {
      shallowColor: "#33b8c9",
      midColor: "#1f7cb0",
      deepColor: "#15467d",
      specularTint: "#e2f2ff",
      foamColor: "#eef9ff",
      roughness: 0.18,
    },
    celestial: {
      visible: false,
      kind: "sun",
      coreColor: "#edf5fc",
      haloColor: "#c8e0f5",
      haloOpacity: 0.20,
      emissiveBoost: 1.18,
    },
    fxAmbientTint: "#9ebcd6",
    practical: {
      color: "#ffaa3b",
      pointIntensity: 3.6,
      pointDistance: 10,
      emissiveIntensity: 1.45,
    },
    colorGrade: {
      saturationBoost: 0.22,
      contrastLift: 0.10,
      skinProtect: 0.45,
    },
    grade: GRADES.overcast,
    gradeAmount: GRADE_STRENGTH.overcast,
    bloom: {
      intensity: 0.26,
      luminanceThreshold: 1.16,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.48,
    },
    antiBandingGrain: 0.0062,
  },

  night: {
    id: "night",
    label: "Electric Cobalt Night vs Vivid Amber Gold",
    recommendedPalette: "electric_night_contrast",
    toneMappingExposure: 1.16,
    key: {
      color: "#a8d2ff",
      intensity: 2.25,
      azimuthDeg: 24,
      elevationDeg: 34,
      shadowBias: -0.00032,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_NIGHT,
      groundColor: "#1a2f66",
      intensity: 0.88,
    },
    ambient: {
      color: "#3f73d9",
      intensity: 0.21,
    },
    rim: {
      color: "#c7e4ff",
      intensity: 1.38,
      azimuthOffsetDeg: -162,
      elevationDeg: 38,
    },
    fog: {
      // Electric cobalt-indigo distance mist (never muddy black/grey)
      color: "#1c387a",
      density: 0.0031,
      inkFadeStart: 20,
      inkFadeEnd: 92,
      inkFogSuppress: 0.86,
      creaseFadeStart: 9,
      creaseFadeEnd: 30,
    },
    sky: {
      colors: ["#2d58b5", "#1f4294", "#153078", "#0e225c", "#081540"],
      elevationsDeg: [0, 5, 14, 27, 52],
      scatterGlowColor: "#78adff",
      scatterGlowStrength: 0.22,
    },
    cloud: {
      lit: "#6f9ce6",
      mid: "#385ba6",
      shade: "#182d69",
    },
    water: {
      shallowColor: "#2486b8",
      midColor: "#17549e",
      deepColor: "#0c2866",
      specularTint: "#b0d4ff",
      foamColor: "#a8d8ff",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "moon",
      coreColor: "#e6f0ff",
      haloColor: "#70a4ff",
      haloOpacity: 0.44,
      emissiveBoost: 1.48,
    },
    fxAmbientTint: "#4a6ca8",
    practical: {
      color: "#ffa024",
      pointIntensity: 5.8,
      pointDistance: 13,
      emissiveIntensity: 1.62,
    },
    colorGrade: {
      saturationBoost: 0.24,
      contrastLift: 0.12,
      skinProtect: 0.40,
    },
    grade: GRADES.night,
    gradeAmount: GRADE_STRENGTH.night,
    bloom: {
      intensity: 0.44,
      luminanceThreshold: 1.08,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.56,
    },
    antiBandingGrain: 0.0072,
  },

  dawn: {
    id: "dawn",
    label: "Luminous Rose-Gold Dawn vs Cerulean Sky",
    recommendedPalette: "pastel_warm_cool",
    toneMappingExposure: 1.20,
    key: {
      color: "#ffb884",
      intensity: 3.05,
      azimuthDeg: 34,
      elevationDeg: 13,
      shadowBias: -0.00032,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: COOL_HEMI_BOUNCE_DAY,
      groundColor: "#3f5b94",
      intensity: 0.94,
    },
    ambient: {
      color: "#80b2ff",
      intensity: 0.23,
    },
    rim: {
      color: "#ffd9ad",
      intensity: 1.08,
      azimuthOffsetDeg: -160,
      elevationDeg: 18,
    },
    fog: {
      color: "#a8c7f2",
      density: 0.0020,
      inkFadeStart: 26,
      inkFadeEnd: 122,
      inkFogSuppress: 0.76,
      creaseFadeStart: 10,
      creaseFadeEnd: 36,
    },
    sky: {
      colors: ["#ffbe94", "#f099b8", "#8e96e0", "#4270cf", "#1e44a3"],
      elevationsDeg: [0, 5, 13, 25, 48],
      scatterGlowColor: "#ffd099",
      scatterGlowStrength: 0.28,
    },
    cloud: {
      lit: "#ffe0c2",
      mid: "#b8a8e3",
      shade: "#4e6cb8",
    },
    water: {
      shallowColor: "#3ac4d1",
      midColor: "#247bc9",
      deepColor: "#174299",
      specularTint: "#ffd5a6",
      foamColor: "#eefaff",
      roughness: 0.14,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffe8c4",
      haloColor: "#ffa266",
      haloOpacity: 0.44,
      emissiveBoost: 1.54,
    },
    fxAmbientTint: "#9eb4db",
    practical: {
      color: "#ff9e36",
      pointIntensity: 3.6,
      pointDistance: 11,
      emissiveIntensity: 1.48,
    },
    colorGrade: {
      saturationBoost: 0.24,
      contrastLift: 0.10,
      skinProtect: 0.50,
    },
    grade: GRADES.dawn,
    gradeAmount: GRADE_STRENGTH.dawn,
    bloom: {
      intensity: 0.36,
      luminanceThreshold: 1.12,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      radius: 0.52,
    },
    antiBandingGrain: 0.0062,
  },
};

/** Backward-compatible alias for `MOOD_PRESETS`. */
export const MOODS: Record<MoodId, MoodPreset> = MOOD_PRESETS;

export function getMoodPreset(mood: MoodLike = DEFAULT_MOOD): MoodPreset {
  return MOOD_PRESETS[normalizeMoodId(mood)] ?? MOOD_PRESETS[DEFAULT_MOOD];
}

// ============================================================================
// SKY DOME, DIRECTION & PROCEDURAL PMREM SKY-DOME IBL (`createProceduralSkyEnvMap`)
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
 * so the clean vivid multi-stop sky stays richly visible above midground silhouettes.
 */
export function createMoodSkyDome(mood: MoodLike = DEFAULT_MOOD, radius = 950): MoodSkyDome {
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
        vec3 col = mix(c0 * 0.62, c0, below);
        col = mix(col, c1, smoothstep(0.0, elev.x, el));
        col = mix(col, c2, smoothstep(elev.x, elev.y, el));
        col = mix(col, c3, smoothstep(elev.y, elev.z, el));
        col = mix(col, c4, smoothstep(elev.z, elev.w, el));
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

export type ProceduralSkyEnvHandle = {
  /** Pre-filtered PMREM `envMap` ready to assign to `scene.environment`. */
  envMap: THREE.Texture;
  renderTarget: THREE.WebGLRenderTarget;
  moodId: MoodId;
  dispose: () => void;
};

/**
 * Generates a lightweight offline procedural sky-dome IBL `envMap` via Three.js `PMREMGenerator`
 * matching the selected mood's bright zenith, horizon, cool ground bounce, and soft solar/lunar lobe.
 * Requires ZERO external `.hdr`/`.exr` assets and keeps metallic trim, water, and beveled stone lively.
 */
export function createProceduralSkyEnvMap(
  renderer: THREE.WebGLRenderer,
  mood: MoodLike = DEFAULT_MOOD,
  opts: { sigma?: number; iblGain?: number } = {},
): ProceduralSkyEnvHandle {
  const preset = getMoodPreset(mood);
  const sigma = THREE.MathUtils.clamp(opts.sigma ?? 0.04, 0.0, 0.15);
  const gain = THREE.MathUtils.clamp(opts.iblGain ?? 0.48, 0.2, 1.5);

  const envScene = new THREE.Scene();
  const sunDir = lightDirectionFromAngles(preset.key.azimuthDeg, preset.key.elevationDeg);

  const envMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(preset.sky.colors[4]).multiplyScalar(gain) },
      uMidSky: { value: new THREE.Color(preset.sky.colors[2]).multiplyScalar(gain) },
      uHorizon: { value: new THREE.Color(preset.sky.colors[0]).multiplyScalar(gain) },
      uGround: { value: new THREE.Color(preset.hemi.groundColor).multiplyScalar(gain * 0.90) },
      uKeyCol: { value: new THREE.Color(preset.key.color).multiplyScalar(gain * 1.65) },
      uSunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uKeyCol;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col;
        if (y >= 0.0) {
          col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.35, y));
          col = mix(col, uZenith, smoothstep(0.32, 0.90, y));
        } else {
          col = mix(uHorizon * 0.55, uGround, smoothstep(0.0, -0.45, y));
        }
        float sunLobe = pow(max(0.0, dot(d, normalize(uSunDir))), 18.0);
        col += uKeyCol * sunLobe * 0.95;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const envGeo = new THREE.SphereGeometry(20, 32, 16);
  const envSphere = new THREE.Mesh(envGeo, envMat);
  envScene.add(envSphere);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const renderTarget = pmrem.fromScene(envScene, sigma);
  pmrem.dispose();
  envGeo.dispose();
  envMat.dispose();

  return {
    envMap: renderTarget.texture,
    renderTarget,
    moodId: preset.id,
    dispose() {
      renderTarget.dispose();
    },
  };
}

// ============================================================================
// HEIGHT-ATTENUATED ATMOSPHERIC PERSPECTIVE FOG HELPER
// ============================================================================

export type HeightFogOptions = {
  baseY?: number;
  falloffHeight?: number;
  minAerialRetention?: number;
};

/**
 * Patches any lit `MeshStandardMaterial` so Three.js's built-in `FogExp2` attenuates smoothly
 * with world elevation Y — preserving crisp upper-ridge contrast and clean sky visibility.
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
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, clamp(fogFactor * hAtten, 0.0, 0.90) );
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
  count?: number;
  color?: THREE.ColorRepresentation;
  opacity?: number;
  width?: number;
  length?: number;
  spread?: number;
  seed?: number;
};

export type FeatheredLightShaftRig = {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  alignToDirection: (lightDir: THREE.Vector3) => void;
  update: (frame: number, fps?: number) => void;
  dispose: () => void;
};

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
        float dx = (vUv.x - 0.5) * 2.0;
        float radial = exp(-dx * dx * 3.8) * smoothstep(1.0, 0.62, abs(dx));
        float topFade = smoothstep(1.0, 0.72, vUv.y);
        float bottomFade = smoothstep(0.0, 0.58, vUv.y);
        float facing = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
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
// RICH ORANGE-GOLD FIRE / FLAME VFX SHADER (NEVER PALE CREAM-PEACH COLUMNS)
// ============================================================================

export type FireVFXOptions = {
  /** Outer flame edge tint (default `#ff5e00`). */
  outerColor?: THREE.ColorRepresentation;
  /** Mid flame body tint (default `#ffaa00`). */
  midColor?: THREE.ColorRepresentation;
  /** Tight incandescent inner core tint (default `#fff0a8`). */
  coreColor?: THREE.ColorRepresentation;
  /** HDR core boost (kept crisp so bloom catches only the tight core, default 1.55). */
  coreHdrBoost?: number;
  /** Wind horizontal lean in meters at flame tip (default 0.16). */
  windLean?: number;
  seed?: number;
};

/**
 * Pure frame-addressed `(frame, fps)` procedural fBM volumetric fire shader with vivid
 * `#ff5e00` outer -> `#ffaa00` mid -> `#fff0a8` tight inner core ramp. Strictly replaces
 * washed-out pale cream-peach flame columns and jagged low-poly paper cones.
 */
export function createFireVFXShaderMaterial(opts: FireVFXOptions = {}): {
  material: THREE.ShaderMaterial;
  update: (frame: number, fps?: number, intensity01?: number) => void;
  dispose: () => void;
} {
  const outer = new THREE.Color(opts.outerColor ?? FIRE_GRADIENT_HEX.outer);
  const mid = new THREE.Color(opts.midColor ?? FIRE_GRADIENT_HEX.mid);
  const core = new THREE.Color(opts.coreColor ?? FIRE_GRADIENT_HEX.core).multiplyScalar(
    THREE.MathUtils.clamp(opts.coreHdrBoost ?? 1.55, 1.15, 2.2),
  );

  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uWindLean: { value: opts.windLean ?? 0.16 },
    uSeed: { value: opts.seed ?? 73 },
    uColOuter: { value: outer },
    uColMid: { value: mid },
    uColCore: { value: core },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindLean;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = clamp(uv.y, 0.0, 1.0);
        p.x += (sin(h * 5.4 - uTime * 8.2 + uSeed) * 0.14 + uWindLean) * h * h;
        p.z += cos(h * 4.6 - uTime * 7.1 + uSeed * 1.7) * 0.10 * h * h;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uSeed;
      uniform vec3 uColOuter;
      uniform vec3 uColMid;
      uniform vec3 uColCore;
      varying vec2 vUv;

      float fHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float fNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
          mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fFbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          s += a * fNoise(p);
          p = p * 2.04 + vec2(11.3, 6.7);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float n1 = fFbm(vec2(vUv.x * 3.8 + uSeed * 0.1, y * 2.9 - uTime * 3.0));
        float n2 = fFbm(vec2(vUv.x * 7.4 + n1 * 0.75, y * 5.2 - uTime * 4.9));
        float warpX = x + (n1 - 0.5) * 0.62 * (0.25 + y * 0.85);

        float widthAtY = mix(0.84, 0.08, pow(y, 0.82));
        float shape = 1.0 - smoothstep(widthAtY * 0.25, widthAtY * 1.04, abs(warpX));
        float vert = smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.42, 0.98, y + (n2 - 0.45) * 0.36));
        float density = clamp(shape * vert * (0.72 + n2 * 0.68), 0.0, 1.0);
        float alpha = smoothstep(0.14, 0.72, density) * uIntensity;
        if (alpha < 0.01) discard;

        // Strict rich gradient: #ff5e00 outer -> #ffaa00 mid -> tight #fff0a8 inner core near base
        float coreMask = clamp((1.0 - abs(warpX) / max(widthAtY, 0.12)) * (1.0 - smoothstep(0.15, 0.62, y)), 0.0, 1.0);
        float midMask = clamp(density * (1.12 - y * 0.58), 0.0, 1.0);
        vec3 col = mix(uColOuter, uColMid, smoothstep(0.22, 0.68, midMask));
        col = mix(col, uColCore, smoothstep(0.58, 0.92, coreMask * (0.65 + n2 * 0.5)));

        gl_FragColor = vec4(col, alpha * 0.94);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  return {
    material,
    update(frame: number, fps = 30, intensity01 = 1.0) {
      uniforms.uTime.value = frame / Math.max(1, fps);
      uniforms.uIntensity.value = THREE.MathUtils.clamp(intensity01, 0, 1);
    },
    dispose() {
      material.dispose();
    },
  };
}

// ============================================================================
// MOOD LIGHT RIG & SCENE ATMOSPHERE CONTROLLER (WITH OPTIONAL PROCEDURAL IBL)
// ============================================================================

export type MoodLightRig = {
  mood: MoodPreset;
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight;
  rimLight: THREE.DirectionalLight;
  skyDome: MoodSkyDome;
  fog: THREE.FogExp2;
  /** Active procedural sky-dome IBL handle (created when `renderer` is passed). */
  envHandle: ProceduralSkyEnvHandle | null;
  /** Reposition lights, shadow frustum, sky scatter direction, and sky dome around active subject. */
  update: (opts: {
    camera: THREE.Camera;
    focusTarget: THREE.Vector3;
    shadowExtent?: number;
    azimuthOverrideDeg?: number;
    elevationOverrideDeg?: number;
    referenceForward?: THREE.Vector3;
  }) => void;
  /** Switch mood dynamically (updates key/hemi/ambient/exposure/fog/skyDome and procedural sky IBL). */
  setMood: (scene: THREE.Scene, nextMood: MoodLike, fogDensityScale?: number) => MoodPreset;
  dispose: () => void;
};

function clampKeyForMood(preset: MoodPreset): number {
  const isLow = preset.id === "night" || preset.id === "overcast";
  return THREE.MathUtils.clamp(
    preset.key.intensity,
    isLow ? KEY_INTENSITY_LOW_MIN : KEY_INTENSITY_DAY_MIN,
    isLow ? KEY_INTENSITY_LOW_MAX : KEY_INTENSITY_DAY_MAX,
  );
}

/**
 * Installs a bright punchy split-toned directional key light (`2.8–3.8` day/coastal/golden,
 * `2.0–2.6` night/overcast), vivid cool complementary hemisphere fill (`0.85–1.25`), clean
 * ambient lift (`0.20–0.32`), opposing rim light, 5-stop sky dome, airy `FogExp2`, and
 * (when `renderer` is supplied) procedural `PMREMGenerator` sky-dome IBL + calibrated
 * `renderer.toneMappingExposure` (`1.15–1.30`).
 */
export function createMoodLightRig(
  scene: THREE.Scene,
  mood: MoodLike = DEFAULT_MOOD,
  opts: {
    skyRadius?: number;
    fogDensityScale?: number;
    shadowMapSize?: number;
    /** Optional renderer to automatically generate procedural sky-dome PMREM IBL & set exposure. */
    renderer?: THREE.WebGLRenderer;
    /** Apply `scene.environment` from procedural sky IBL when `renderer` is provided (default true). */
    enableSkyIBL?: boolean;
  } = {},
): MoodLightRig {
  const preset = getMoodPreset(mood);
  const group = new THREE.Group();
  group.name = "UniversalMoodLightRig";

  const keyLight = new THREE.DirectionalLight(preset.key.color, clampKeyForMood(preset));
  keyLight.castShadow = true;
  const mapSz = opts.shadowMapSize ?? preset.key.shadowMapSize;
  keyLight.shadow.mapSize.set(mapSz, mapSz);
  keyLight.shadow.bias = preset.key.shadowBias;
  keyLight.shadow.normalBias = preset.key.shadowNormalBias;
  keyLight.shadow.radius = 2.5;

  const hemiLight = new THREE.HemisphereLight(
    preset.hemi.skyColor,
    preset.hemi.groundColor,
    THREE.MathUtils.clamp(preset.hemi.intensity, HEMI_INTENSITY_MIN, HEMI_INTENSITY_MAX),
  );

  const ambientLight = new THREE.AmbientLight(
    preset.ambient.color,
    THREE.MathUtils.clamp(preset.ambient.intensity, AMBIENT_INTENSITY_MIN, AMBIENT_INTENSITY_MAX),
  );

  const rimLight = new THREE.DirectionalLight(preset.rim.color, preset.rim.intensity);
  rimLight.castShadow = false;

  const skyDome = createMoodSkyDome(preset.id, opts.skyRadius ?? 950);
  const fog = new THREE.FogExp2(
    preset.fog.color,
    preset.fog.density * (opts.fogDensityScale ?? 1.0),
  );

  group.add(keyLight, keyLight.target, hemiLight, ambientLight, rimLight, rimLight.target, skyDome.mesh);
  scene.add(group);
  scene.fog = fog;
  scene.background = null;

  const envCache = new Map<MoodId, ProceduralSkyEnvHandle>();
  const applyRendererMood = (p: MoodPreset, targetScene: THREE.Scene) => {
    if (!opts.renderer) return null;
    opts.renderer.toneMappingExposure = THREE.MathUtils.clamp(
      p.toneMappingExposure,
      EXPOSURE_MIN,
      EXPOSURE_MAX,
    );
    if (opts.enableSkyIBL !== false) {
      let handle = envCache.get(p.id);
      if (!handle) {
        handle = createProceduralSkyEnvMap(opts.renderer, p.id);
        envCache.set(p.id, handle);
      }
      targetScene.environment = handle.envMap;
      return handle;
    }
    return null;
  };

  let activeEnv = applyRendererMood(preset, scene);

  const rig: MoodLightRig = {
    mood: preset,
    group,
    keyLight,
    hemiLight,
    ambientLight,
    rimLight,
    skyDome,
    fog,
    get envHandle() {
      return activeEnv;
    },

    setMood(targetScene: THREE.Scene, nextMood: MoodLike, fogDensityScale = 1.0) {
      const p = getMoodPreset(nextMood);
      rig.mood = p;
      keyLight.color.set(p.key.color);
      keyLight.intensity = clampKeyForMood(p);
      keyLight.shadow.bias = p.key.shadowBias;
      keyLight.shadow.normalBias = p.key.shadowNormalBias;
      hemiLight.color.set(p.hemi.skyColor);
      hemiLight.groundColor.set(p.hemi.groundColor);
      hemiLight.intensity = THREE.MathUtils.clamp(p.hemi.intensity, HEMI_INTENSITY_MIN, HEMI_INTENSITY_MAX);
      ambientLight.color.set(p.ambient.color);
      ambientLight.intensity = THREE.MathUtils.clamp(p.ambient.intensity, AMBIENT_INTENSITY_MIN, AMBIENT_INTENSITY_MAX);
      rimLight.color.set(p.rim.color);
      rimLight.intensity = p.rim.intensity;
      skyDome.setMood(p.id);
      fog.color.set(p.fog.color);
      fog.density = p.fog.density * fogDensityScale;
      targetScene.fog = fog;
      targetScene.background = null;
      activeEnv = applyRendererMood(p, targetScene);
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

    dispose() {
      for (const h of envCache.values()) h.dispose();
      envCache.clear();
      skyDome.mesh.geometry.dispose();
      skyDome.material.dispose();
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
 * material so tiny genuine HDR cores (flame hearts, molten sparks, beacon filaments, lamps)
 * push cleanly above the `1.08–1.20` HDR bloom threshold without bleeding bloom onto normal meshes.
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
 * via `applyHotEmitter`) for small true bloom-triggering cores (lamps, sparks, embers, flame heart).
 */
export function makeHotEmitterMaterial(
  hex: THREE.ColorRepresentation,
  hdrMultiplier = 1.85,
  opts: { transparent?: boolean; opacity?: number } = {},
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
    depthWrite: !(opts.transparent ?? false),
  });
  return applyHotEmitter(mat, hex, hdrMultiplier);
}

/** Options-object companion alias for `makeHotEmitterMaterial`. */
export function createHotEmitterMaterial(opts: {
  color: THREE.ColorRepresentation;
  hdrBoost?: number;
  transparent?: boolean;
  opacity?: number;
}): THREE.MeshBasicMaterial {
  return makeHotEmitterMaterial(opts.color, opts.hdrBoost ?? 1.85, {
    transparent: opts.transparent,
    opacity: opts.opacity,
  });
}

export type PracticalLightOptions = {
  color?: THREE.ColorRepresentation;
  intensity?: number;
  distance?: number;
  decay?: number;
  castShadow?: boolean;
  flickerAmp?: number;
  seed?: number;
};

export function createPracticalLight(
  mood: MoodLike = DEFAULT_MOOD,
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
 * Creates a strictly exposure-capped transient event `PointLight` clamped at
 * `<= MAX_ADDITIVE_EVENT_LIGHT_INTENSITY (6.5)` with quadratic physical decay.
 */
export function createCappedEventLight(
  mood: MoodLike = DEFAULT_MOOD,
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
 * Guarantees vivid cool complementary blue/violet hemisphere fill stays alive inside
 * glowing or smoky beats inside the calibrated `[0.85 .. 1.25]` hemisphere band.
 */
export function ensureComplementaryShadowFill(
  hemiLight: THREE.HemisphereLight,
  mood: MoodLike = DEFAULT_MOOD,
  warmEventStrength01 = 0.5,
): void {
  const preset = getMoodPreset(mood);
  const isNight = preset.id === "night";
  const coolSky = new THREE.Color(preset.hemi.skyColor);
  const coolGround = new THREE.Color(preset.hemi.groundColor);
  const coolAnchorSky = new THREE.Color(isNight ? COOL_HEMI_BOUNCE_NIGHT : COOL_HEMI_BOUNCE_DAY);
  const coolAnchorGround = new THREE.Color(isNight ? "#1b2e66" : "#3a5b99");
  const blend = THREE.MathUtils.clamp(warmEventStrength01 * 0.35, 0, 0.35);
  hemiLight.color.copy(coolSky).lerp(coolAnchorSky, blend);
  hemiLight.groundColor.copy(coolGround).lerp(coolAnchorGround, blend);
  hemiLight.intensity = THREE.MathUtils.clamp(hemiLight.intensity, HEMI_INTENSITY_MIN, HEMI_INTENSITY_MAX);
}
