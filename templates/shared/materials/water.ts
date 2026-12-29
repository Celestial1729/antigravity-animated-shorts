/**
 * Universal Shadow-Receiving, Layered Animated Water System
 * (`templates/shared/materials/water.ts`)
 * ---------------------------------------------------------
 * Builds physically-lit, shadow-receiving stylized-PBR animated water completely offline
 * with ZERO external texture URLs and 100% pure frame-addressed `(frame, fps)` determinism
 * for Remotion parallel rendering:
 *
 *  1. Genuine Three.js Shadow Reception (`receiveShadow = true`):
 *     - Extends `THREE.MeshStandardMaterial` via `onBeforeCompile` preserving Three.js's
 *       built-in shadowmap, lighting, IBL, and fog chunks so terrain, walls, piers, foliage,
 *       structures, and characters genuinely cast crisp shadows onto moving waves.
 *     - Exports `configureWaterShadowLight(dirLight)` to calibrate `shadow.bias` &
 *       `shadow.normalBias` against wave-crest shadow acne.
 *  2. Pure Frame-Addressed Evaluation (`uTime = frame / fps`):
 *     - Strictly bans `clock.getDelta()`, `Date.now()`, and stateful per-frame scroll offsets.
 *  3. 4 Overlapping Non-Collinear Gerstner Waves (`calm` / `coastal` / `choppy` presets):
 *     - Displaces subdivided plane vertices with analytical recomputed wave normals.
 *  4. Dual Rotated Multi-Scale Procedural Micro-Ripple Normals:
 *     - Offline tileable CanvasTexture normal map (`generateMipmaps`, `LinearMipmapLinearFilter`,
 *       max `anisotropy`, linear `NoColorSpace`) sampled twice with non-collinear rotation,
 *       irrational scale ratio (`1.0 : 1.83`), and distance attenuation so far horizons never shimmer.
 *  5. Depth-Driven Multi-Hue Color + Shallow Voronoi Caustics + Wave-Crest SSS + Fresnel:
 *     - Derives seabed depth cleanly from shared `getSurfaceY(x, z)` (shallow aqua/cyan ->
 *       mid teal/cerulean -> deep sapphire/cobalt), synced with `MOOD_PRESETS` / `PALETTE_THEMES`.
 *     - Animated cellular Voronoi caustic webs in shallow zones, sunlit backlit subsurface scatter
 *       on wave crests, crisp Fresnel sky reflections, and specular glints capped below bloom wash.
 *  6. Noise-Broken Contact Foam & Floating-Object Contact AO + Wake/Ripple Helpers:
 *     - Organic shoreline & obstacle contact foam plus subtle AO darkening beneath floating objects.
 *     - Exports reusable pure-`uTime` `createWakeRibbon` and `createRippleRing` helpers.
 */
import * as THREE from "three";
import {
  fbm2D,
  NOINK_LAYER,
} from "./proceduralPBR";
import {
  DEFAULT_MOOD,
  getMoodPreset,
  lightDirectionFromAngles,
  type MoodLike,
} from "../lighting/moods";
import {
  getPaletteTheme,
  type PaletteThemeId,
} from "../lighting/palettes";
import type { SurfaceHeightFn } from "../staging/grounding";

export type WaterSeaState = "calm" | "coastal" | "choppy";

export type GerstnerWaveSpec = {
  /** Normalized 2D horizontal propagation direction `[dx, dz]`. */
  dir: [number, number];
  /** Steepness Q in `[0.04 .. 0.32]` (sum across 4 waves stays < 0.72 so crests never self-loop). */
  steepness: number;
  /** Wavelength in meters. */
  wavelength: number;
  /** Phase speed multiplier. */
  speed: number;
};

export const WATER_WAVE_PRESETS: Record<WaterSeaState, [GerstnerWaveSpec, GerstnerWaveSpec, GerstnerWaveSpec, GerstnerWaveSpec]> = {
  calm: [
    { dir: [0.92, 0.39], steepness: 0.055, wavelength: 14.0, speed: 0.85 },
    { dir: [-0.45, 0.89], steepness: 0.045, wavelength: 9.2, speed: 0.95 },
    { dir: [0.31, -0.95], steepness: 0.035, wavelength: 5.8, speed: 1.05 },
    { dir: [-0.84, -0.54], steepness: 0.025, wavelength: 3.4, speed: 1.15 },
  ],
  coastal: [
    { dir: [0.88, 0.47], steepness: 0.095, wavelength: 16.5, speed: 1.05 },
    { dir: [-0.38, 0.92], steepness: 0.075, wavelength: 10.4, speed: 1.15 },
    { dir: [0.42, -0.91], steepness: 0.055, wavelength: 6.2, speed: 1.25 },
    { dir: [-0.82, -0.57], steepness: 0.040, wavelength: 3.7, speed: 1.35 },
  ],
  choppy: [
    { dir: [0.85, 0.52], steepness: 0.21, wavelength: 15.0, speed: 1.32 },
    { dir: [-0.48, 0.88], steepness: 0.17, wavelength: 9.4, speed: 1.42 },
    { dir: [0.36, -0.93], steepness: 0.13, wavelength: 5.6, speed: 1.52 },
    { dir: [-0.79, -0.61], steepness: 0.10, wavelength: 3.3, speed: 1.65 },
  ],
};

export type WaterContactZone = {
  /** World X center of floating object, pier piling, or shoreline rock. */
  x: number;
  /** World Z center. */
  z: number;
  /** Contact collar radius in meters. */
  radius: number;
  /** Contact AO darkening strength under floating object `[0..0.75]` (default 0.45). */
  aoStrength?: number;
};

export type AnimatedWaterOptions = {
  /** Plane width (X) in meters (default 240). */
  width?: number;
  /** Plane depth (Z) in meters (default 240). */
  depth?: number;
  /** Mesh grid subdivisions `[segX, segZ]` for smooth Gerstner waves (default `[128, 128]`). */
  segments?: [number, number];
  /** World Y level of calm water surface (default `0.0`). */
  waterLevelY?: number;
  /** World center `[x, z]` of the water plane (default `[0, 0]`). */
  center?: [number, number];
  /** Wave energy preset (`"calm"`, `"coastal"`, `"choppy"`, default `"coastal"`). */
  seaState?: WaterSeaState;
  /** Lighting mood syncing multi-hue water colors & sky Fresnel reflection (default `"daylight"`). */
  mood?: MoodLike;
  /** Optional 5-slot palette theme overriding shallow/mid/deep water hues. */
  palette?: PaletteThemeId;
  /** Explicit multi-hue color overrides. */
  shallowColor?: THREE.ColorRepresentation;
  midColor?: THREE.ColorRepresentation;
  deepColor?: THREE.ColorRepresentation;
  foamColor?: THREE.ColorRepresentation;
  /** Scene shared `getSurfaceY(x, z)` function driving depth gradients, shallow caustics & shoreline foam. */
  getSurfaceY?: SurfaceHeightFn;
  /** Depth (m) where shallow aqua finishes blending to mid cerulean (default 2.4 m). */
  shallowDepthMeters?: number;
  /** Depth (m) where mid cerulean reaches full deep sapphire (default 9.5 m). */
  deepDepthMeters?: number;
  /** Depth threshold (m) for shoreline contact foam (default 0.85 m). */
  foamDepthMeters?: number;
  /** Optional list of up to 8 floating/pier contact zones for local foam + contact AO darkening. */
  contactZones?: WaterContactZone[];
  /** Micro-ripple world tile size in meters (default 7.5 m). */
  rippleTileMeters?: number;
  /** Micro-ripple normal relief strength (default 0.65). */
  rippleStrength?: number;
  /** Distance range `[startM, endM]` where micro-ripples attenuate to kill horizon shimmer (default `[42, 165]`). */
  shimmerFadeRange?: [number, number];
  /** Specular glint soft cap keeping sun/moon glints crisp below bloom wash (default 0.92). */
  maxSpecularGlint?: number;
  /** Renderer used to query max texture anisotropy (capped safely at `>= 4`). */
  renderer?: THREE.WebGLRenderer;
  /** Procedural ripple canvas size (default 512). */
  textureSize?: 256 | 512;
  seed?: number;
};

export type ShadowReceivingWaterHandle = {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  normalMap: THREE.CanvasTexture;
  /** Pure deterministic frame-addressed update: `uTime = frame / fps`. */
  update: (frame: number, fps?: number) => void;
  /** Synchronizes water shallow/mid/deep/sky/sun colors with a new mood preset. */
  setMood: (mood: MoodLike) => void;
  /** Updates floating/pier contact zones dynamically (up to 8 entries). */
  setContactZones: (zones: WaterContactZone[]) => void;
  /** Re-samples `aWaterDepth` vertex attribute if terrain or water level changes. */
  rebakeDepthFromSurface: (getSurfaceY: SurfaceHeightFn, waterLevelY?: number) => void;
  dispose: () => void;
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Calibrates a shadow-casting directional light to cast crisp, acne-free shadows onto
 * animated Gerstner water surfaces (`receiveShadow = true`).
 */
export function configureWaterShadowLight(
  light: THREE.DirectionalLight,
  opts: { bias?: number; normalBias?: number; radius?: number } = {},
): THREE.DirectionalLight {
  light.castShadow = true;
  light.shadow.bias = opts.bias ?? -0.00035;
  light.shadow.normalBias = opts.normalBias ?? 0.032;
  light.shadow.radius = opts.radius ?? 2.4;
  return light;
}

// ============================================================================
// OFFLINE SEAMLESS MICRO-RIPPLE NORMAL MAP GENERATOR (LINEAR NoColorSpace)
// ============================================================================

const rippleNormalCache = new Map<string, THREE.CanvasTexture>();

function createProceduralRippleNormalMap(size: number, seed: number, anisotropy: number): THREE.CanvasTexture {
  const key = `waterRippleN:${size}:${seed}`;
  const cached = rippleNormalCache.get(key);
  if (cached) {
    cached.anisotropy = Math.max(cached.anisotropy, anisotropy);
    return cached;
  }

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Multi-octave periodic directional capillary ripples (100% seamless across [0, 1))
      const r1 = fbm2D(u, v, 6, 10, 4, seed);
      const r2 = fbm2D((u + 0.41) % 1, (v + 0.67) % 1, 12, 8, 3, seed + 53);
      const r3 = Math.sin((u * 7 + v * 5 + r1 * 1.1) * Math.PI * 2) * 0.5 + 0.5;
      height[y * size + x] = clamp01(r1 * 0.46 + r2 * 0.36 + r3 * 0.18);
    }
  }

  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const strength = 2.6;

  const hAt = (ix: number, iy: number) => height[((iy + size) % size) * size + ((ix + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = hAt(x - 1, y - 1);
      const t = hAt(x, y - 1);
      const tr = hAt(x + 1, y - 1);
      const l = hAt(x - 1, y);
      const r = hAt(x + 1, y);
      const bl = hAt(x - 1, y + 1);
      const b = hAt(x, y + 1);
      const br = hAt(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      const k = (y * size + x) * 4;
      px[k] = Math.round((nx * 0.5 + 0.5) * 255);
      px[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      px[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace; // Linear tangent-space normals!
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(4, anisotropy);
  tex.needsUpdate = true;

  rippleNormalCache.set(key, tex);
  return tex;
}

// ============================================================================
// MAIN SHADOW-RECEIVING LAYERED ANIMATED WATER BUILDER
// ============================================================================

const MAX_CONTACT_ZONES = 8;

/**
 * Builds a complete shadow-receiving (`receiveShadow = true`) animated water mesh & material
 * driven purely by `uTime = frame / fps`. Automatically placed on `NOINK_LAYER` so water
 * ripples never acquire noisy black ink outlines.
 */
export function createAnimatedWaterSurface(
  opts: AnimatedWaterOptions = {},
): ShadowReceivingWaterHandle {
  const width = opts.width ?? 240;
  const depth = opts.depth ?? 240;
  const [segX, segZ] = opts.segments ?? [128, 128];
  const waterLevelY = opts.waterLevelY ?? 0.0;
  const [cx, cz] = opts.center ?? [0, 0];
  const seaState: WaterSeaState = opts.seaState ?? "coastal";
  const moodPreset = getMoodPreset(opts.mood ?? DEFAULT_MOOD);
  const pal = opts.palette ? getPaletteTheme(opts.palette) : null;

  const maxAniso = opts.renderer ? Math.min(16, opts.renderer.capabilities.getMaxAnisotropy()) : 8;
  const normalMap = createProceduralRippleNormalMap(opts.textureSize ?? 512, opts.seed ?? 709, maxAniso);

  // Build subdivided horizontal XZ plane with baked `aWaterDepth` vertex attribute
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);
  const vertCount = geo.attributes.position.count;
  const depthArr = new Float32Array(vertCount);
  const depthAttr = new THREE.BufferAttribute(depthArr, 1);
  geo.setAttribute("aWaterDepth", depthAttr);

  const bakeDepth = (fn?: SurfaceHeightFn, levelY = waterLevelY) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      if (fn) {
        const bedY = fn(wx, wz);
        depthArr[i] = Math.max(0.0, levelY - bedY);
      } else {
        depthArr[i] = 12.0;
      }
    }
    depthAttr.needsUpdate = true;
  };
  bakeDepth(opts.getSurfaceY, waterLevelY);

  const waves = WATER_WAVE_PRESETS[seaState];
  const waveVecs = waves.map((w) => {
    const len = Math.hypot(w.dir[0], w.dir[1]) || 1;
    return new THREE.Vector4(w.dir[0] / len, w.dir[1] / len, w.steepness, w.wavelength);
  });
  const waveSpeeds = new THREE.Vector4(waves[0].speed, waves[1].speed, waves[2].speed, waves[3].speed);

  const contactUniforms: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_CONTACT_ZONES; i++) {
    contactUniforms.push(new THREE.Vector4(99999, 99999, 0, 0));
  }

  const shallowCol = new THREE.Color(
    opts.shallowColor ?? pal?.naturalLayer.waterShallow ?? moodPreset.water.shallowColor,
  );
  const midCol = new THREE.Color(
    opts.midColor ?? pal?.naturalLayer.waterMid ?? moodPreset.water.midColor,
  );
  const deepCol = new THREE.Color(
    opts.deepColor ?? pal?.naturalLayer.waterDeep ?? moodPreset.water.deepColor,
  );
  const foamCol = new THREE.Color(opts.foamColor ?? moodPreset.water.foamColor);
  const skyHorizCol = new THREE.Color(moodPreset.sky.colors[0]);
  const skyZenithCol = new THREE.Color(moodPreset.sky.colors[3]);
  const sunDir = lightDirectionFromAngles(moodPreset.key.azimuthDeg, moodPreset.key.elevationDeg);

  const uniforms = {
    uTime: { value: 0 },
    uWave0: { value: waveVecs[0] },
    uWave1: { value: waveVecs[1] },
    uWave2: { value: waveVecs[2] },
    uWave3: { value: waveVecs[3] },
    uWaveSpeeds: { value: waveSpeeds },
    uShallowCol: { value: shallowCol },
    uMidCol: { value: midCol },
    uDeepCol: { value: deepCol },
    uFoamCol: { value: foamCol },
    uSkyHorizon: { value: skyHorizCol },
    uSkyZenith: { value: skyZenithCol },
    uSunDir: { value: sunDir },
    uRippleMap: { value: normalMap },
    uRippleTileInv: { value: 1.0 / Math.max(1.0, opts.rippleTileMeters ?? 7.5) },
    uRippleStrength: { value: THREE.MathUtils.clamp(opts.rippleStrength ?? 0.36, 0.05, 1.4) },
    uShimmerFade: {
      value: new THREE.Vector2(
        opts.shimmerFadeRange?.[0] ?? 42,
        opts.shimmerFadeRange?.[1] ?? 165,
      ),
    },
    uDepthParams: {
      value: new THREE.Vector3(
        Math.max(0.2, opts.shallowDepthMeters ?? 2.4),
        Math.max(1.5, opts.deepDepthMeters ?? 9.5),
        Math.max(0.15, opts.foamDepthMeters ?? 0.65),
      ),
    },
    uMaxSpecGlint: { value: THREE.MathUtils.clamp(opts.maxSpecularGlint ?? 0.55, 0.25, 1.05) },
    uContactZones: { value: contactUniforms },
    uContactCount: { value: 0 },
  };

  const setContactZones = (zones: WaterContactZone[]) => {
    const n = Math.min(MAX_CONTACT_ZONES, zones.length);
    uniforms.uContactCount.value = n;
    for (let i = 0; i < MAX_CONTACT_ZONES; i++) {
      if (i < n) {
        const z = zones[i];
        contactUniforms[i].set(z.x, z.z, Math.max(0.1, z.radius), THREE.MathUtils.clamp(z.aoStrength ?? 0.45, 0, 0.75));
      } else {
        contactUniforms[i].set(99999, 99999, 0, 0);
      }
    }
  };
  if (opts.contactZones) setContactZones(opts.contactZones);

  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: THREE.MathUtils.clamp(moodPreset.water.roughness, 0.16, 0.36),
    metalness: 0.08,
    envMapIntensity: 0.42,
  });

  material.customProgramCacheKey = () => `universal_shadow_water_v5_${seaState}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    // VERTEX SHADER: 4-Wave Gerstner displacement + analytical tangent/bitangent wave normals
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `
        #include <common>
        attribute float aWaterDepth;
        uniform float uTime;
        uniform vec4 uWave0;
        uniform vec4 uWave1;
        uniform vec4 uWave2;
        uniform vec4 uWave3;
        uniform vec4 uWaveSpeeds;
        varying vec3 vWaterWorldPos;
        varying float vWaterDepth;
        varying float vWaterCrest;

        vec3 evalGerstner(vec4 wave, float speedMul, vec3 p, inout vec3 tangentX, inout vec3 bitangentZ) {
          float k = 6.2831853 / max(0.5, wave.w);
          float c = sqrt(9.8 / k) * speedMul;
          vec2 d = normalize(wave.xy);
          float f = k * (dot(d, p.xz) - c * uTime);
          float a = wave.z / k;
          float cosF = cos(f);
          float sinF = sin(f);

          tangentX += vec3(
            -d.x * d.x * (wave.z * sinF),
             d.x * (wave.z * cosF),
            -d.x * d.y * (wave.z * sinF)
          );
          bitangentZ += vec3(
            -d.x * d.y * (wave.z * sinF),
             d.y * (wave.z * cosF),
            -d.y * d.y * (wave.z * sinF)
          );
          return vec3(d.x * (a * cosF), a * sinF, d.y * (a * cosF));
        }
        `,
      )
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        #include <beginnormal_vertex>
        vec3 wWorldPre = (modelMatrix * vec4(position, 1.0)).xyz;
        // Dampen Gerstner wave height smoothly right along shallow shorelines so edges never clip jaggedly
        float shoreWaveDamp = smoothstep(0.15, 2.2, aWaterDepth);
        vec3 gTanX = vec3(1.0, 0.0, 0.0);
        vec3 gBitZ = vec3(0.0, 0.0, 1.0);
        vec3 gDisp = vec3(0.0);
        gDisp += evalGerstner(uWave0, uWaveSpeeds.x, wWorldPre, gTanX, gBitZ);
        gDisp += evalGerstner(uWave1, uWaveSpeeds.y, wWorldPre, gTanX, gBitZ);
        gDisp += evalGerstner(uWave2, uWaveSpeeds.z, wWorldPre, gTanX, gBitZ);
        gDisp += evalGerstner(uWave3, uWaveSpeeds.w, wWorldPre, gTanX, gBitZ);
        gDisp *= shoreWaveDamp;
        vec3 gNorm = normalize(cross(gBitZ, gTanX));
        objectNormal = normalize(mix(vec3(0.0, 1.0, 0.0), gNorm, shoreWaveDamp));
        `,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 transformed = position + gDisp;
        vWaterDepth = aWaterDepth;
        vWaterCrest = gDisp.y;
        `,
      )
      .replace(
        "#include <worldpos_vertex>",
        /* glsl */ `
        #include <worldpos_vertex>
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    // FRAGMENT SHADER: Multi-hue depth, Voronoi caustics, contact foam/AO, dual rotated micro-ripples,
    // backlit wave-crest SSS, Fresnel sky reflections & bloom-capped specular glints
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform vec3 uShallowCol;
        uniform vec3 uMidCol;
        uniform vec3 uDeepCol;
        uniform vec3 uFoamCol;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uSunDir;
        uniform sampler2D uRippleMap;
        uniform float uRippleTileInv;
        uniform float uRippleStrength;
        uniform vec2 uShimmerFade;
        uniform vec3 uDepthParams;
        uniform float uMaxSpecGlint;
        uniform vec4 uContactZones[${MAX_CONTACT_ZONES}];
        uniform int uContactCount;
        varying vec3 vWaterWorldPos;
        varying float vWaterDepth;
        varying float vWaterCrest;

        const mat2 W_ROT = mat2(0.766044, -0.642788, 0.642788, 0.766044);

        vec2 wHash2(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return fract(sin(p) * 43758.5453);
        }

        // Animated procedural cellular Voronoi caustic web for shallow water zones
        float waterCaustics(vec2 p, float t) {
          vec2 n = floor(p);
          vec2 f = fract(p);
          float md1 = 8.0;
          float md2 = 8.0;
          for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
              vec2 g = vec2(float(i), float(j));
              vec2 o = wHash2(n + g);
              o = 0.5 + 0.42 * sin(t * 1.45 + 6.28318 * o);
              vec2 r = g + o - f;
              float d = dot(r, r);
              if (d < md1) { md2 = md1; md1 = d; }
              else if (d < md2) { md2 = d; }
            }
          }
          float edge = sqrt(md2) - sqrt(md1);
          return pow(1.0 - smoothstep(0.0, 0.28, edge), 2.2);
        }

        float waterNoise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
          float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
          float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
          float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }
        `,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        #include <map_fragment>
        {
          vec2 wp = vWaterWorldPos.xz;
          float camDist = distance(cameraPosition, vWaterWorldPos);
          float detailAtten = 1.0 - smoothstep(uShimmerFade.x, uShimmerFade.y, camDist);

          // 1. Depth-driven multi-hue color: shallow aqua/cyan -> mid cerulean -> deep sapphire
          float tMid = smoothstep(0.15, uDepthParams.x, vWaterDepth);
          float tDeep = smoothstep(uDepthParams.x * 0.85, uDepthParams.y, vWaterDepth);
          vec3 waterCol = mix(uShallowCol, uMidCol, tMid);
          waterCol = mix(waterCol, uDeepCol, tDeep);

          // 2. Animated procedural Voronoi caustics projected across shallow basins
          float shallowMask = (1.0 - smoothstep(0.1, uDepthParams.x * 1.45, vWaterDepth)) * detailAtten;
          if (shallowMask > 0.01) {
            float c1 = waterCaustics(wp * 0.72 + vec2(uTime * 0.14, -uTime * 0.11), uTime);
            float c2 = waterCaustics(W_ROT * wp * 1.15 - vec2(uTime * 0.09, uTime * 0.13), uTime * 0.82);
            float caustic = (c1 * 0.65 + c2 * 0.35) * shallowMask;
            waterCol += mix(uShallowCol, vec3(0.88, 0.99, 1.0), 0.55) * caustic * 0.42;
          }

          // 3. Noise-broken shoreline contact foam + floating-object foam collars & contact AO
          float foamNoise = waterNoise2(wp * 1.9 + vec2(uTime * 0.42, -uTime * 0.28)) * 0.62
                          + waterNoise2(W_ROT * wp * 4.3 - vec2(uTime * 0.35, uTime * 0.48)) * 0.38;
          float shoreWave = 0.5 + 0.5 * sin(vWaterDepth * 7.5 - uTime * 2.6 + foamNoise * 3.2);
          float shoreFoam = (1.0 - smoothstep(0.05, uDepthParams.z, vWaterDepth))
                          * smoothstep(0.30, 0.72, foamNoise + (1.0 - vWaterDepth / max(0.1, uDepthParams.z)) * 0.35)
                          * (0.55 + 0.45 * shoreWave);

          float objFoam = 0.0;
          float contactAO = 1.0;
          for (int i = 0; i < ${MAX_CONTACT_ZONES}; i++) {
            if (i >= uContactCount) break;
            vec4 cz = uContactZones[i];
            float distObj = length(wp - cz.xy) - cz.z;
            // Subtle contact AO darkening directly beneath/around floating hull or pier
            float aoBand = 1.0 - smoothstep(-cz.z * 0.35, cz.z * 0.65, distObj);
            contactAO *= (1.0 - aoBand * cz.w);
            // Frothy lace foam collar around waterline
            float ring = exp(-pow(max(0.0, distObj - 0.12) / 0.42, 2.0)) * step(-0.25, distObj);
            objFoam = max(objFoam, ring * smoothstep(0.34, 0.74, foamNoise + 0.18));
          }

          // Subtle breaking whitecap lace strictly on tall choppy wave peaks (never striping normal coastal swells)
          float crestFoam = smoothstep(0.36, 0.72, vWaterCrest + (foamNoise - 0.5) * 0.16) * 0.24 * detailAtten;
          float totalFoam = clamp(max(max(shoreFoam * 0.78, objFoam), crestFoam), 0.0, 0.88);

          waterCol *= contactAO;
          diffuseColor.rgb = mix(waterCol * 0.72, uFoamCol * 0.84, totalFoam);
        }
        `,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        #include <normal_fragment_maps>
        {
          // Two non-collinear rotated multi-scale procedural ripple normal layers with horizon fade
          vec2 wp = vWaterWorldPos.xz;
          float camDist = distance(cameraPosition, vWaterWorldPos);
          float rippleAtten = (1.0 - smoothstep(uShimmerFade.x, uShimmerFade.y, camDist)) * uRippleStrength;

          vec2 uvA = wp * uRippleTileInv + vec2(uTime * 0.065, uTime * 0.032);
          vec2 uvB = (W_ROT * wp) * (uRippleTileInv * 1.83) + vec2(-uTime * 0.048, uTime * 0.054);

          vec3 nA = texture2D(uRippleMap, uvA).xyz * 2.0 - 1.0;
          vec3 nB = texture2D(uRippleMap, uvB).xyz * 2.0 - 1.0;
          vec2 rippleXY = (nA.xy * 0.62 + nB.xy * 0.38) * rippleAtten;

          // Perturb view-space normal cleanly in world-horizontal tangent frame
          vec3 worldRipple = vec3(rippleXY.x, 0.0, rippleXY.y);
          vec3 viewPerturb = (viewMatrix * vec4(worldRipple, 0.0)).xyz;
          normal = normalize(normal + viewPerturb);
        }
        `,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `
        #include <lights_fragment_end>
        {
          // 1. Cap specular sun/moon glints softly below bloom wash threshold (crisp sparkle, zero blowout)
          reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(uMaxSpecGlint));

          // 2. Backlit subsurface scatter on wave crests (respects cast shadows via directDiffuse energy!)
          vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
          float sunLitFactor = clamp(dot(reflectedLight.directDiffuse, vec3(0.3, 0.59, 0.11)) * 2.0, 0.06, 1.0);
          float backLight = pow(clamp(dot(wViewDir, -normalize(uSunDir)), 0.0, 1.0), 3.0);
          float crestThin = smoothstep(0.06, 0.42, vWaterCrest);
          vec3 sssTint = mix(uShallowCol, vec3(0.22, 0.88, 0.88), 0.40);
          reflectedLight.indirectDiffuse += sssTint * (0.24 + 0.76 * backLight) * crestThin * sunLitFactor * 0.18;

          // 3. Controlled Schlick Fresnel reflection toward mood sky gradient (preserves deep sapphire water hues!)
          vec3 wNorm = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float ndv = clamp(dot(wNorm, wViewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 4.5);
          vec3 reflDir = reflect(-wViewDir, wNorm);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, max(0.0, reflDir.y)));
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, skyRefl * 0.48, fresnel * 0.42);
        }
        `,
      );
  };

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `ShadowReceivingWater_${seaState}`;
  mesh.position.set(cx, waterLevelY, cz);
  mesh.receiveShadow = true; // Receives real Three.js shadows from walls, terrain, foliage & actors!
  mesh.castShadow = false;
  mesh.layers.set(NOINK_LAYER);
  mesh.userData.noInk = true;

  const setMood = (nextMood: MoodLike) => {
    const p = getMoodPreset(nextMood);
    if (!opts.shallowColor && !pal) shallowCol.set(p.water.shallowColor);
    if (!opts.midColor && !pal) midCol.set(p.water.midColor);
    if (!opts.deepColor && !pal) deepCol.set(p.water.deepColor);
    if (!opts.foamColor) foamCol.set(p.water.foamColor);
    skyHorizCol.set(p.sky.colors[0]);
    skyZenithCol.set(p.sky.colors[3]);
    sunDir.copy(lightDirectionFromAngles(p.key.azimuthDeg, p.key.elevationDeg));
    material.roughness = THREE.MathUtils.clamp(p.water.roughness, 0.16, 0.36);
  };

  return {
    mesh,
    material,
    normalMap,
    update(frame: number, fps = 30) {
      uniforms.uTime.value = frame / Math.max(1, fps);
    },
    setMood,
    setContactZones,
    rebakeDepthFromSurface(fn: SurfaceHeightFn, levelY = waterLevelY) {
      mesh.position.y = levelY;
      bakeDepth(fn, levelY);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

// ============================================================================
// REUSABLE PURE-`uTime` WAKE RIBBON & RIPPLE RING HELPERS
// ============================================================================

export type WakeRibbonOptions = {
  /** Wake trail length behind moving craft/object (meters, default 14 m). */
  length?: number;
  /** Wake maximum fan width at trailing end (meters, default 5.2 m). */
  maxWidth?: number;
  /** Foam color (default pale cyan-white `"#e6fcff"`). */
  color?: THREE.ColorRepresentation;
  /** Peak opacity `[0..0.85]` (default 0.68). */
  opacity?: number;
  /** Flow speed driving travelling chevron ripples (default 1.6). */
  speed?: number;
  /** Water level Y clearance (default `0.035 m` above water plane to avoid z-fighting). */
  yOffset?: number;
};

export type WakeRibbonHandle = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  /** Pure frame-addressed wake scroll update (`uTime = frame / fps`). */
  update: (frame: number, fps?: number) => void;
  dispose: () => void;
};

/**
 * Creates a reusable Kelvin V-wake frothy ribbon driven purely by `uTime = frame / fps`.
 * Local origin sits at the bow/stern contact point extending along `-Z`.
 */
export function createWakeRibbon(opts: WakeRibbonOptions = {}): WakeRibbonHandle {
  const len = Math.max(1.0, opts.length ?? 14.0);
  const maxW = Math.max(0.5, opts.maxWidth ?? 5.2);
  const geo = new THREE.PlaneGeometry(maxW, len, 16, 36);
  geo.rotateX(-Math.PI * 0.5);
  // Shift so origin sits at leading tip and ribbon trails along -Z
  geo.translate(0, opts.yOffset ?? 0.035, -len * 0.5);

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(opts.color ?? "#e6fcff") },
    uOpacity: { value: THREE.MathUtils.clamp(opts.opacity ?? 0.68, 0.05, 0.85) },
    uSpeed: { value: opts.speed ?? 1.6 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uSpeed;
      varying vec2 vUv;

      float wkNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
        float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
        float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
        float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        // vUv.y = 1 at leading bow/stern tip, 0 at trailing fade end
        float along = 1.0 - vUv.y;
        float x = (vUv.x - 0.5) * 2.0;
        // Expanding V-arm centerline widening linearly downstream
        float armPos = mix(0.14, 0.84, pow(along, 0.82));
        float armDist = abs(abs(x) - armPos);
        float arms = exp(-pow(armDist / mix(0.12, 0.24, along), 2.0));
        // Frothy centerline churn right behind craft
        float coreWash = exp(-pow(x / mix(0.16, 0.36, along), 2.0)) * (1.0 - smoothstep(0.0, 0.72, along)) * 0.65;

        float n = wkNoise(vec2(x * 4.5, along * 9.0 - uTime * uSpeed)) * 0.65
                + wkNoise(vec2(x * 9.0, along * 18.0 - uTime * uSpeed * 1.45)) * 0.35;
        float chevrons = 0.65 + 0.35 * sin((along * 18.0 - abs(x) * 7.0) - uTime * uSpeed * 3.2);
        float env = smoothstep(0.0, 0.08, along) * (1.0 - smoothstep(0.45, 1.0, along));
        float alpha = (arms + coreWash) * smoothstep(0.24, 0.72, n + 0.14) * chevrons * env * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = "WaterWakeRibbon";
  mesh.renderOrder = 3;
  mesh.layers.set(NOINK_LAYER);
  mesh.userData.noInk = true;

  return {
    mesh,
    material,
    update(frame: number, fps = 30) {
      uniforms.uTime.value = frame / Math.max(1, fps);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

export type RippleRingOptions = {
  /** Maximum ring radius in meters (default 3.2 m). */
  maxRadius?: number;
  /** Ring color (default pale cyan-white `"#ddf8ff"`). */
  color?: THREE.ColorRepresentation;
  /** Peak opacity `[0..0.85]` (default 0.62). */
  opacity?: number;
  /** Mode: `"continuous"` (periodic bobbing ripples) or `"oneshot"` (expanding splash from `triggerFrame`). */
  mode?: "continuous" | "oneshot";
  /** For `"oneshot"`: exact frame when splash begins (default 0). */
  triggerFrame?: number;
  /** Ring cycle / lifetime in seconds (default 2.2 s). */
  cycleSec?: number;
  /** Water level Y clearance (default `0.03 m`). */
  yOffset?: number;
};

export type RippleRingHandle = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  /** Pure deterministic frame-addressed ripple update (`uTime = frame / fps`). */
  update: (frame: number, fps?: number) => void;
  dispose: () => void;
};

/**
 * Creates expanding concentric water ripple rings driven strictly by `(frame, fps)` —
 * supports both periodic floating-object ripples and triggered impact splashes.
 */
export function createRippleRing(opts: RippleRingOptions = {}): RippleRingHandle {
  const maxR = Math.max(0.4, opts.maxRadius ?? 3.2);
  const mode = opts.mode ?? "continuous";
  const triggerFrame = opts.triggerFrame ?? 0;
  const cycleSec = Math.max(0.3, opts.cycleSec ?? 2.2);

  const geo = new THREE.PlaneGeometry(maxR * 2, maxR * 2);
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, opts.yOffset ?? 0.03, 0);

  const uniforms = {
    uPhase: { value: 0 },
    uActive: { value: 1 },
    uColor: { value: new THREE.Color(opts.color ?? "#ddf8ff") },
    uOpacity: { value: THREE.MathUtils.clamp(opts.opacity ?? 0.62, 0.05, 0.85) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPhase;
      uniform float uActive;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        if (uActive < 0.5) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float breakup = 0.78 + 0.22 * sin(ang * 7.0 + uPhase * 6.28318) * cos(ang * 4.0 - uPhase * 4.0);

        float r1 = mix(0.14, 0.94, uPhase);
        float r2 = mix(0.08, 0.72, fract(uPhase + 0.5));
        float band1 = exp(-pow((r - r1) / 0.045, 2.0)) * (1.0 - smoothstep(0.65, 1.0, uPhase)) * smoothstep(0.0, 0.12, uPhase);
        float band2 = exp(-pow((r - r2) / 0.055, 2.0)) * (1.0 - smoothstep(0.55, 1.0, fract(uPhase + 0.5))) * 0.55;
        float edgeFade = 1.0 - smoothstep(0.84, 1.0, r);
        float alpha = (band1 + band2) * breakup * edgeFade * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `WaterRippleRing_${mode}`;
  mesh.renderOrder = 3;
  mesh.layers.set(NOINK_LAYER);
  mesh.userData.noInk = true;

  return {
    mesh,
    material,
    update(frame: number, fps = 30) {
      const safeFps = Math.max(1, fps);
      if (mode === "oneshot") {
        const dt = (frame - triggerFrame) / safeFps;
        if (dt < 0 || dt > cycleSec) {
          uniforms.uActive.value = 0;
          mesh.visible = false;
        } else {
          uniforms.uActive.value = 1;
          mesh.visible = true;
          uniforms.uPhase.value = dt / cycleSec;
        }
      } else {
        const t = frame / safeFps;
        uniforms.uActive.value = 1;
        mesh.visible = true;
        uniforms.uPhase.value = ((t / cycleSec) % 1 + 1) % 1;
      }
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
