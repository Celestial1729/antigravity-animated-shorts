/**
 * Universal Lighting Moods, Exponential Atmosphere & HDR-Safe Practical Light Module
 * ----------------------------------------------------------------------------------
 * Provides calibrated lighting, sky, exponential fog, water/cloud palettes, color grade
 * targets, and HDR-safe emissive/practical light helpers across five universal moods:
 *   - `daylight`
 *   - `overcast_coastal`
 *   - `golden_hour`
 *   - `sunset`
 *   - `night`
 *
 * Design principles (universal across all topics, eras, and settings):
 *  1. Calibrated key-to-fill contrast: intentionally restrained ambient/hemisphere fill
 *     so directional raking light, soft shadows, and PBR normal/roughness maps carve
 *     visible 3D relief rather than washing out flat.
 *  2. Dedicated subject rim light positioned at opposing azimuth/elevation to cleanly
 *     separate hero silhouettes from mid/background atmosphere.
 *  3. Smooth exponential distance fog (`THREE.FogExp2`) matched to the horizon sky stop
 *     so distant terrain, foliage, and architecture dissolve organically into atmospheric
 *     depth (and drive ink-outline attenuation with distance).
 *  4. HDR-safe emissive ceilings so practical light fixtures, lanterns, windows, and
 *     celestial glows read warm or tinted with controlled bloom instead of clipping to
 *     flat pure white.
 */
import * as THREE from "three";
import type { GradeParams } from "../../bridge/grade";
import { NOINK_LAYER } from "../materials/proceduralPBR";

export type MoodId =
  | "daylight"
  | "overcast_coastal"
  | "golden_hour"
  | "sunset"
  | "night";

/** Legacy aliases supported for backward compatibility with older templates. */
export type MoodLike = MoodId | "day" | "golden";

export function normalizeMoodId(mood: MoodLike): MoodId {
  if (mood === "day") return "daylight";
  if (mood === "golden") return "golden_hour";
  return mood;
}

/**
 * Maximum safe linear emissive intensity before neutral tone-mapping + bloom clips
 * colored fixtures to flat pure white. Keep practical lights within [0.8, MAX_EMISSIVE_INTENSITY].
 */
export const MAX_EMISSIVE_INTENSITY = 1.65;

export type SkyGradientSpec = {
  /** 5 hex stops from horizon (0 deg) toward zenith (45+ deg). */
  colors: [string, string, string, string, string];
  /** Elevations in degrees corresponding to each stop. */
  elevationsDeg: [number, number, number, number, number];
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
  /** Hemisphere ambient fill (kept restrained so normal maps and shadows hold contrast). */
  hemi: {
    skyColor: string;
    groundColor: string;
    intensity: number;
  };
  /** Dedicated rim directional light to carve silhouette separation from background. */
  rim: {
    color: string;
    intensity: number;
    azimuthOffsetDeg: number;
    elevationDeg: number;
  };
  /** Exponential distance fog (`THREE.FogExp2`) aligned to the horizon haze. */
  fog: {
    color: string;
    density: number;
    /** Distance (m) where background ink outlines begin fading into atmosphere. */
    inkFadeStart: number;
    /** Distance (m) where background ink outlines are suppressed into haze. */
    inkFadeEnd: number;
    /** Strength [0..1] of fog-driven outline attenuation in `InkPass`. */
    inkFogSuppress: number;
  };
  /** 5-stop vertical sky gradient. */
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
  /** Suggested celestial disc configuration (null if hidden by cloud cover). */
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
  /** Tone-mapped display grade parameters (`GradeEffect`) + subtle anti-banding grain. */
  grade: GradeParams;
  gradeAmount: number;
  bloom: {
    intensity: number;
    luminanceThreshold: number;
    luminanceSmoothing: number;
    radius: number;
  };
  /** Subtle film grain to prevent 8-bit sky/fog banding without inflating bitrate. */
  antiBandingGrain: number;
};

export const MOODS: Record<MoodId, MoodPreset> = {
  daylight: {
    id: "daylight",
    label: "Crisp Daylight",
    key: {
      color: "#fff4e2",
      intensity: 2.85,
      azimuthDeg: 62,
      elevationDeg: 44,
      shadowBias: -0.00025,
      shadowNormalBias: 0.02,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: "#bddaff",
      groundColor: "#7e6f5c",
      intensity: 0.58,
    },
    rim: {
      color: "#d4e8ff",
      intensity: 0.55,
      azimuthOffsetDeg: -145,
      elevationDeg: 32,
    },
    fog: {
      color: "#b4cde8",
      density: 0.0034,
      inkFadeStart: 28,
      inkFadeEnd: 135,
      inkFogSuppress: 0.72,
    },
    sky: {
      colors: ["#b8d0ec", "#96bce8", "#659ad9", "#427ecf", "#2960b5"],
      elevationsDeg: [0, 4, 11, 22, 48],
    },
    cloud: {
      lit: "#f9f6ee",
      mid: "#dde4f2",
      shade: "#adb9d6",
    },
    water: {
      deepColor: "#143e66",
      shallowColor: "#1e7496",
      specularTint: "#e8f3ff",
      roughness: 0.16,
    },
    celestial: {
      visible: false,
      kind: "sun",
      coreColor: "#fff4d8",
      haloColor: "#ffe4b5",
      haloOpacity: 0.35,
      emissiveBoost: 1.4,
    },
    fxAmbientTint: "#d4d0c5",
    practical: {
      color: "#ffbe73",
      pointIntensity: 1.8,
      pointDistance: 8,
      emissiveIntensity: 1.15,
    },
    grade: {
      ky: [0.0, 0.092, 0.265, 0.57, 0.825, 0.942, 1.0],
      sat: [0.98, 1.06, 1.02],
      tintS: [0.008, 0.001],
      tintM: [0.0, 0.0],
      tintH: [-0.003, 0.002],
      vig: [0.13, 0.48],
    },
    gradeAmount: 0.9,
    bloom: {
      intensity: 0.35,
      luminanceThreshold: 1.05,
      luminanceSmoothing: 0.22,
      radius: 0.55,
    },
    antiBandingGrain: 0.006,
  },

  overcast_coastal: {
    id: "overcast_coastal",
    label: "Overcast Coastal Haze",
    key: {
      color: "#e6eef7",
      intensity: 1.75,
      azimuthDeg: 48,
      elevationDeg: 38,
      shadowBias: -0.0003,
      shadowNormalBias: 0.025,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: "#b9c8d6",
      groundColor: "#545d63",
      intensity: 0.72,
    },
    rim: {
      color: "#d9e7f2",
      intensity: 0.65,
      azimuthOffsetDeg: -155,
      elevationDeg: 26,
    },
    fog: {
      color: "#9eadba",
      density: 0.0062,
      inkFadeStart: 22,
      inkFadeEnd: 98,
      inkFogSuppress: 0.85,
    },
    sky: {
      colors: ["#9eadba", "#8f9fad", "#7a8c9c", "#647687", "#4f6173"],
      elevationsDeg: [0, 5, 14, 28, 52],
    },
    cloud: {
      lit: "#cfd8e0",
      mid: "#a5b2bf",
      shade: "#738291",
    },
    water: {
      deepColor: "#1d3544",
      shallowColor: "#335464",
      specularTint: "#c8d8e4",
      roughness: 0.24,
    },
    celestial: {
      visible: false,
      kind: "sun",
      coreColor: "#e8eef5",
      haloColor: "#c5d3df",
      haloOpacity: 0.22,
      emissiveBoost: 1.1,
    },
    fxAmbientTint: "#9da8b2",
    practical: {
      color: "#ffb666",
      pointIntensity: 3.0,
      pointDistance: 10,
      emissiveIntensity: 1.35,
    },
    grade: {
      ky: [0.0, 0.085, 0.24, 0.525, 0.79, 0.925, 1.0],
      sat: [0.88, 0.94, 0.96],
      tintS: [0.012, -0.003],
      tintM: [0.004, -0.002],
      tintH: [0.002, 0.0],
      vig: [0.18, 0.42],
    },
    gradeAmount: 0.92,
    bloom: {
      intensity: 0.32,
      luminanceThreshold: 1.02,
      luminanceSmoothing: 0.25,
      radius: 0.55,
    },
    antiBandingGrain: 0.0075,
  },

  golden_hour: {
    id: "golden_hour",
    label: "Golden Hour",
    key: {
      color: "#ffbb72",
      intensity: 3.6,
      azimuthDeg: 28,
      elevationDeg: 14,
      shadowBias: -0.0004,
      shadowNormalBias: 0.025,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: "#bfa3be",
      groundColor: "#5e463e",
      intensity: 0.46,
    },
    rim: {
      color: "#ffd093",
      intensity: 0.95,
      azimuthOffsetDeg: -165,
      elevationDeg: 16,
    },
    fog: {
      color: "#d9a47e",
      density: 0.0046,
      inkFadeStart: 24,
      inkFadeEnd: 115,
      inkFogSuppress: 0.78,
    },
    sky: {
      colors: ["#f5ba78", "#eb9e6d", "#d48472", "#9e7285", "#5a5178"],
      elevationsDeg: [0, 4, 11, 22, 44],
    },
    cloud: {
      lit: "#ffd3a1",
      mid: "#de9784",
      shade: "#7c6b94",
    },
    water: {
      deepColor: "#1b2e52",
      shallowColor: "#314d75",
      specularTint: "#ffd39c",
      roughness: 0.14,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffe0b0",
      haloColor: "#ffaa5c",
      haloOpacity: 0.52,
      emissiveBoost: 1.55,
    },
    fxAmbientTint: "#c49b80",
    practical: {
      color: "#ff9d42",
      pointIntensity: 3.4,
      pointDistance: 11,
      emissiveIntensity: 1.4,
    },
    grade: {
      ky: [0.0, 0.086, 0.242, 0.535, 0.8, 0.932, 1.0],
      sat: [0.96, 1.1, 1.12],
      tintS: [0.018, 0.002],
      tintM: [-0.002, 0.003],
      tintH: [-0.014, 0.008],
      vig: [0.22, 0.38],
    },
    gradeAmount: 0.95,
    bloom: {
      intensity: 0.45,
      luminanceThreshold: 1.0,
      luminanceSmoothing: 0.22,
      radius: 0.62,
    },
    antiBandingGrain: 0.007,
  },

  sunset: {
    id: "sunset",
    label: "Dramatic Sunset Dusk",
    key: {
      color: "#ff8c4c",
      intensity: 3.2,
      azimuthDeg: 14,
      elevationDeg: 7,
      shadowBias: -0.0005,
      shadowNormalBias: 0.03,
      shadowMapSize: 2048,
    },
    hemi: {
      skyColor: "#7e6796",
      groundColor: "#3b2a33",
      intensity: 0.36,
    },
    rim: {
      color: "#ffaa6b",
      intensity: 1.15,
      azimuthOffsetDeg: -172,
      elevationDeg: 12,
    },
    fog: {
      color: "#9a6672",
      density: 0.0058,
      inkFadeStart: 20,
      inkFadeEnd: 95,
      inkFogSuppress: 0.84,
    },
    sky: {
      colors: ["#e88554", "#c9625d", "#934e6b", "#543b68", "#262348"],
      elevationsDeg: [0, 4, 10, 21, 42],
    },
    cloud: {
      lit: "#ffa26e",
      mid: "#b35f73",
      shade: "#4b3963",
    },
    water: {
      deepColor: "#141d3a",
      shallowColor: "#2c3156",
      specularTint: "#ff9f68",
      roughness: 0.13,
    },
    celestial: {
      visible: true,
      kind: "sun",
      coreColor: "#ffb87a",
      haloColor: "#f06e44",
      haloOpacity: 0.56,
      emissiveBoost: 1.55,
    },
    fxAmbientTint: "#997078",
    practical: {
      color: "#ff9a3d",
      pointIntensity: 4.5,
      pointDistance: 12,
      emissiveIntensity: 1.48,
    },
    grade: {
      ky: [0.0, 0.075, 0.22, 0.5, 0.785, 0.925, 1.0],
      sat: [0.95, 1.1, 1.15],
      tintS: [0.022, 0.004],
      tintM: [0.004, 0.006],
      tintH: [-0.018, 0.011],
      vig: [0.27, 0.36],
    },
    gradeAmount: 0.96,
    bloom: {
      intensity: 0.52,
      luminanceThreshold: 0.98,
      luminanceSmoothing: 0.24,
      radius: 0.65,
    },
    antiBandingGrain: 0.008,
  },

  night: {
    id: "night",
    label: "Deep Moonlit Night",
    key: {
      color: "#9cbfff",
      intensity: 1.65,
      azimuthDeg: 22,
      elevationDeg: 34,
      shadowBias: -0.00035,
      shadowNormalBias: 0.024,
      shadowMapSize: 2048,
    },
    hemi: {
      // Intentionally low ambient fill so moonlight rim & warm practical pools carve high contrast
      skyColor: "#243660",
      groundColor: "#0e1322",
      intensity: 0.28,
    },
    rim: {
      color: "#b8d6ff",
      intensity: 1.35,
      azimuthOffsetDeg: -162,
      elevationDeg: 38,
    },
    fog: {
      color: "#111a33",
      density: 0.0095,
      inkFadeStart: 16,
      inkFadeEnd: 72,
      inkFogSuppress: 0.92,
    },
    sky: {
      colors: ["#192647", "#131e3b", "#0e1730", "#091024", "#050916"],
      elevationsDeg: [0, 5, 13, 26, 50],
    },
    cloud: {
      lit: "#5c74a6",
      mid: "#2b3b63",
      shade: "#121b33",
    },
    water: {
      deepColor: "#060d1f",
      shallowColor: "#0d1b38",
      specularTint: "#99beff",
      roughness: 0.14,
    },
    celestial: {
      visible: true,
      kind: "moon",
      coreColor: "#d9e6fa",
      haloColor: "#6f96db",
      haloOpacity: 0.48,
      emissiveBoost: 1.35,
    },
    fxAmbientTint: "#3a4c70",
    practical: {
      color: "#ff993b",
      pointIntensity: 6.2,
      pointDistance: 12,
      emissiveIntensity: 1.5,
    },
    grade: {
      ky: [0.0, 0.062, 0.195, 0.465, 0.76, 0.915, 1.0],
      sat: [0.92, 1.04, 1.08],
      tintS: [0.024, -0.004],
      tintM: [0.01, -0.002],
      tintH: [-0.004, 0.004],
      vig: [0.34, 0.34],
    },
    gradeAmount: 0.95,
    bloom: {
      intensity: 0.55,
      luminanceThreshold: 0.95,
      luminanceSmoothing: 0.25,
      radius: 0.65,
    },
    antiBandingGrain: 0.0085,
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
};

/**
 * Builds a 5-stop elevation gradient sky dome tagged on `NOINK_LAYER` (`userData.noInk = true`)
 * so it never receives ink outlines or participates in depth fog.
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
      varying vec3 vDir;
      void main() {
        float el = asin(clamp(normalize(vDir).y, -1.0, 1.0));
        float below = smoothstep(-0.22, 0.0, el);
        vec3 col = mix(c0 * 0.55, c0, below);
        col = mix(col, c1, smoothstep(0.0, elev.x, el));
        col = mix(col, c2, smoothstep(elev.x, elev.y, el));
        col = mix(col, c3, smoothstep(elev.y, elev.z, el));
        col = mix(col, c4, smoothstep(elev.z, elev.w, el));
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
  };

  setMood(mood);
  return { mesh, material, setMood };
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
  /** Reposition lights, shadow frustum, and sky dome around the active subject & camera. */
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
 * Installs a calibrated directional key light (with soft shadows), low-fill hemisphere
 * light, opposing subject rim light, 5-stop sky dome, and smooth `THREE.FogExp2`
 * exponential atmospheric distance fog onto `scene`.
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

  const keyLight = new THREE.DirectionalLight(preset.key.color, preset.key.intensity);
  keyLight.castShadow = true;
  const mapSz = opts.shadowMapSize ?? preset.key.shadowMapSize;
  keyLight.shadow.mapSize.set(mapSz, mapSz);
  keyLight.shadow.bias = preset.key.shadowBias;
  keyLight.shadow.normalBias = preset.key.shadowNormalBias;
  keyLight.shadow.radius = 2.5;

  const hemiLight = new THREE.HemisphereLight(
    preset.hemi.skyColor,
    preset.hemi.groundColor,
    preset.hemi.intensity,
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
      keyLight.intensity = p.key.intensity;
      keyLight.shadow.bias = p.key.shadowBias;
      keyLight.shadow.normalBias = p.key.shadowNormalBias;
      hemiLight.color.set(p.hemi.skyColor);
      hemiLight.groundColor.set(p.hemi.groundColor);
      hemiLight.intensity = p.hemi.intensity;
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

      skyDome.mesh.position.copy(camera.position);
    },
  };

  return rig;
}

// ============================================================================
// HDR-SAFE EMISSIVE & PRACTICAL LIGHT HELPERS
// ============================================================================

/**
 * Clamps emissive intensity to an HDR-safe ceiling (`MAX_EMISSIVE_INTENSITY`) so glowing
 * windows, sconces, instruments, or practical fixtures cast colored bloom without clipping
 * to flat featureless white.
 */
export function applySafeEmissive(
  material: THREE.MeshStandardMaterial,
  emissiveColor: THREE.ColorRepresentation,
  intensity = 1.35,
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
