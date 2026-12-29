/**
 * Locked Universal Post-Processing Pipeline, Luminance-Safe Color Grade & Selective Ink Contract
 * (`templates/shared/post/pipeline.ts`)
 * ----------------------------------------------------------------------------------------------
 * Enforces the exact shared composer pass order for every animated Short:
 *
 *   1. 3D Scene Render (bright lit PBR + procedural PMREM sky IBL + toneMappingExposure 1.15-1.30)
 *   2. Selective Ink Outlines (`InkPass` — hero foreground crisp; depth-attenuated + dark-surface soften)
 *   3. Thin-Lens Depth of Field (`LensBlur.pre` -> `LensBlur.main`, pinned dynamically to active subject)
 *   4. Selective HDR Bloom (`BloomEffect`, `mipmapBlur`, threshold `1.08–1.20`, smoothing `0.08`,
 *      intensity `0.24–0.48`, radius `0.45–0.60`, `BlendFunction.ADD`)
 *   5. Cinematic Tone Mapping (`ToneMappingEffect`, `ToneMappingMode.AGX` or `ToneMappingMode.ACES_FILMIC`)
 *   6. Luminance-Safe Color Grade (`VividColorGradeEffect`: vibrance/saturation boost `+0.20..+0.28`
 *      protecting warm skin tones + clean non-crushing S-curve contrast lift `+0.08..+0.14`, OR
 *      standard postprocessing `HueSaturationEffect` + `BrightnessContrastEffect`, plus optional `GradeEffect`)
 *   7. Vignette & Subtle Anti-Banding Film Grain (`VignetteEffect` -> `GrainEffect`) + [Optional SMAA]
 *
 * Pass-Ordering Verification (`postprocessing@6.37.4`):
 *   - `HueSaturationEffect` clamps `min(color, 1.0)` in GLSL, so Color Grade MUST run AFTER
 *     `ToneMappingEffect` (never before, which would clip HDR > 1.0 and kill bloom/rolloff).
 *   - `ToneMappingEffect` honors `renderer.toneMappingExposure` (`1.15–1.30`) cleanly in linear HDR
 *     space and outputs display-bounded `[0..1]` values straight into Color Grade -> Vignette -> Grain
 *     without double-tonemapping or stripping saturation.
 *
 * Version Pinning Note (`@react-three/postprocessing`):
 *   - On React 19 / `@react-three/fiber@9`: pin `@react-three/postprocessing@3.0.4`.
 *   - On React 18 / `@react-three/fiber@8`: pin `@react-three/postprocessing@2.19.1` with
 *     `postprocessing@6.37.4`.
 */
import * as THREE from "three";
import {
  BlendFunction,
  BloomEffect,
  BrightnessContrastEffect,
  Effect,
  HueSaturationEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { InkPass, InkOptions, markNoInk, noInkFallback, NOINK } from "../../bridge/ink";
import { LensBlur, GrainEffect } from "../../bridge/lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH } from "../../bridge/grade";
import {
  BLOOM_LUMINANCE_SMOOTHING,
  BLOOM_MAX_INTENSITY,
  BLOOM_MAX_LUMINANCE_THRESHOLD,
  BLOOM_MAX_RADIUS,
  BLOOM_MIN_INTENSITY,
  BLOOM_MIN_LUMINANCE_THRESHOLD,
  BLOOM_MIN_RADIUS,
  DEFAULT_MOOD,
  EXPOSURE_MAX,
  EXPOSURE_MIN,
  getMoodPreset,
  GRADE_CONTRAST_LIFT_MAX,
  GRADE_CONTRAST_LIFT_MIN,
  GRADE_SATURATION_BOOST_MAX,
  GRADE_SATURATION_BOOST_MIN,
  MoodLike,
  MoodPreset,
} from "../lighting/moods";
import { computeSubjectFocusDistance } from "../staging/camera";

export {
  InkPass,
  markNoInk,
  noInkFallback,
  NOINK,
  LensBlur,
  GrainEffect,
  GradeEffect,
  HueSaturationEffect,
  BrightnessContrastEffect,
  VignetteEffect,
  SMAAEffect,
  SMAAPreset,
};

/** Verified blank-frame-free `@react-three/postprocessing` version pins by R3F major line. */
export const RECOMMENDED_R3F_POSTPROCESSING_VERSIONS = {
  r3fV9React19: "3.0.4",
  r3fV8React18: "2.19.1",
  postprocessing: "6.37.4",
} as const;

export const POST_CHAIN_ORDER = [
  "3D Scene (bright PBR + procedural sky PMREM IBL + toneMappingExposure 1.15-1.30)",
  "Selective Ink Outlines (InkPass — depth-attenuated + rapid crease fade + dark-surface soften)",
  "Thin-Lens Depth of Field (LensBlur pre -> main)",
  "Selective HDR Bloom (BloomEffect ADD, mipmapBlur, threshold 1.08-1.20, smoothing 0.08, intensity 0.24-0.48, radius 0.45-0.60)",
  "Cinematic Tone Mapping (ToneMappingEffect: AgX / ACES_FILMIC)",
  "Luminance-Safe Color Grade (VividColorGradeEffect: Saturation/Vibrance +0.20..+0.28 + Non-Crushing Contrast +0.08..+0.14)",
  "Vignette & Subtle Anti-Banding Film Grain (VignetteEffect -> GrainEffect) + [Optional SMAAEffect]",
] as const;

export type CinematicToneMappingChoice = "agx" | "aces_filmic";
export type SmaaQualityChoice = "low" | "medium" | "high" | "ultra";

function resolveToneMappingMode(choice: CinematicToneMappingChoice = "agx"): ToneMappingMode {
  switch (choice) {
    case "aces_filmic":
      return ToneMappingMode.ACES_FILMIC;
    case "agx":
    default:
      return ToneMappingMode.AGX;
  }
}

function resolveSmaaPreset(choice: SmaaQualityChoice = "high"): SMAAPreset {
  switch (choice) {
    case "low":
      return SMAAPreset.LOW;
    case "medium":
      return SMAAPreset.MEDIUM;
    case "ultra":
      return SMAAPreset.ULTRA;
    case "high":
    default:
      return SMAAPreset.HIGH;
  }
}

// ============================================================================
// LUMINANCE-SAFE SKIN-PROTECTING COLOR GRADE EFFECT (+0.20..+0.28 SAT, +0.08..+0.14 CONTRAST)
// ============================================================================

const VIVID_GRADE_FRAG = /* glsl */ `
uniform float uSatBoost;
uniform float uContrastLift;
uniform float uSkinProtect;

vec3 vgLinearToSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec3 vgSrgbToLinear(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  // Operate in perceptual sRGB space right after ToneMappingEffect (never double-tonemaps)
  vec3 srgb = vgLinearToSrgb(inputColor.rgb);

  // 1. Clean luminance-preserving S-curve contrast lift (+0.08..+0.14) with toe guard so blacks never crush
  vec3 smoothS = srgb * srgb * (3.0 - 2.0 * srgb);
  float toeGuard = smoothstep(0.02, 0.14, dot(srgb, vec3(0.2126, 0.7152, 0.0722)));
  vec3 c = mix(srgb, smoothS, uContrastLift * (0.45 + 0.55 * toeGuard) * 1.45);

  // 2. Luminance-safe vibrance / saturation boost (+0.20..+0.28) protecting warm human skin hues
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float curSat = maxC > 1e-4 ? (maxC - minC) / maxC : 0.0;

  // Detect warm skin-tone region (R > G > B with modest saturation) to avoid orange sunburn
  float skinLike = smoothstep(0.02, 0.16, c.r - c.g) * smoothstep(0.02, 0.16, c.g - c.b) * (1.0 - smoothstep(0.45, 0.75, curSat));
  float vibranceWeight = (1.0 - curSat * 0.42) * (1.0 - skinLike * uSkinProtect * 0.55);
  float satScale = 1.0 + uSatBoost * (0.65 + 0.55 * vibranceWeight);

  c = clamp(vec3(luma) + (c - vec3(luma)) * satScale, 0.0, 1.0);
  outputColor = vec4(vgSrgbToLinear(c), inputColor.a);
}
`;

export type VividColorGradeOptions = {
  /** Saturation/vibrance boost clamped to `[0.20 .. 0.28]` (default `0.24`). */
  saturationBoost?: number;
  /** Non-crushing S-curve contrast lift clamped to `[0.08 .. 0.14]` (default `0.11`). */
  contrastLift?: number;
  /** Skin-tone vibrance protection `[0..1]` (default `0.45`). */
  skinProtect?: number;
};

export class VividColorGradeEffect extends Effect {
  constructor(opts: VividColorGradeOptions = {}) {
    super("VividColorGradeEffect", VIVID_GRADE_FRAG, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        [
          "uSatBoost",
          new THREE.Uniform(
            THREE.MathUtils.clamp(
              opts.saturationBoost ?? 0.24,
              GRADE_SATURATION_BOOST_MIN,
              GRADE_SATURATION_BOOST_MAX,
            ),
          ),
        ],
        [
          "uContrastLift",
          new THREE.Uniform(
            THREE.MathUtils.clamp(
              opts.contrastLift ?? 0.11,
              GRADE_CONTRAST_LIFT_MIN,
              GRADE_CONTRAST_LIFT_MAX,
            ),
          ),
        ],
        ["uSkinProtect", new THREE.Uniform(THREE.MathUtils.clamp(opts.skinProtect ?? 0.45, 0, 1))],
      ]),
    });
  }
  set saturationBoost(v: number) {
    this.uniforms.get("uSatBoost")!.value = THREE.MathUtils.clamp(
      v,
      GRADE_SATURATION_BOOST_MIN,
      GRADE_SATURATION_BOOST_MAX,
    );
  }
  get saturationBoost(): number {
    return this.uniforms.get("uSatBoost")!.value as number;
  }
  set contrastLift(v: number) {
    this.uniforms.get("uContrastLift")!.value = THREE.MathUtils.clamp(
      v,
      GRADE_CONTRAST_LIFT_MIN,
      GRADE_CONTRAST_LIFT_MAX,
    );
  }
  get contrastLift(): number {
    return this.uniforms.get("uContrastLift")!.value as number;
  }
  set skinProtect(v: number) {
    this.uniforms.get("uSkinProtect")!.value = THREE.MathUtils.clamp(v, 0, 1);
  }
}

// ============================================================================
// SELECTIVE HDR BLOOM & VANILLA THREE.JS UNREALBLOOMPASS HELPERS
// ============================================================================

export type SelectiveBloomOptions = {
  intensity?: number;
  luminanceThreshold?: number;
  luminanceSmoothing?: number;
  levels?: number;
  radius?: number;
};

/**
 * Clamps selective bloom inputs to exact HDR-separated bands:
 *  - `luminanceThreshold`: `[1.08 .. 1.20]`
 *  - `luminanceSmoothing`: `0.08` (crisp HDR separation)
 *  - `intensity`: `[0.24 .. 0.48]`
 *  - `radius`: `[0.45 .. 0.60]`
 */
export function clampSelectiveBloomOptions(opts: SelectiveBloomOptions = {}): Required<SelectiveBloomOptions> {
  return {
    intensity: THREE.MathUtils.clamp(opts.intensity ?? 0.34, BLOOM_MIN_INTENSITY, BLOOM_MAX_INTENSITY),
    luminanceThreshold: THREE.MathUtils.clamp(
      opts.luminanceThreshold ?? 1.14,
      BLOOM_MIN_LUMINANCE_THRESHOLD,
      BLOOM_MAX_LUMINANCE_THRESHOLD,
    ),
    luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
    levels: Math.min(6, Math.max(4, Math.round(opts.levels ?? 5))),
    radius: THREE.MathUtils.clamp(opts.radius ?? 0.50, BLOOM_MIN_RADIUS, BLOOM_MAX_RADIUS),
  };
}

export function createSelectiveBloom(opts: SelectiveBloomOptions = {}): BloomEffect {
  const safe = clampSelectiveBloomOptions(opts);
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    intensity: safe.intensity,
    luminanceThreshold: safe.luminanceThreshold,
    luminanceSmoothing: safe.luminanceSmoothing,
    mipmapBlur: true,
    levels: safe.levels,
    radius: safe.radius,
  });
  const mip = bloom.mipmapBlurPass;
  const origSetSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) =>
    origSetSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return bloom;
}

export type VanillaUnrealBloomConfig = {
  threshold: number;
  strength: number;
  radius: number;
  targetType: THREE.TextureDataType;
};

/**
 * Calibrated parameters for vanilla Three.js `UnrealBloomPass` on an HDR `THREE.HalfFloatType`
 * render target: `threshold = 1.05`, `strength` in `[0.25 .. 0.40]`, `radius` in `[0.35 .. 0.48]`.
 */
export function createVanillaUnrealBloomConfig(opts: {
  threshold?: number;
  strength?: number;
  radius?: number;
} = {}): VanillaUnrealBloomConfig {
  return {
    threshold: Math.max(1.05, opts.threshold ?? 1.05),
    strength: THREE.MathUtils.clamp(opts.strength ?? 0.32, 0.25, 0.40),
    radius: THREE.MathUtils.clamp(opts.radius ?? 0.42, 0.35, 0.48),
    targetType: THREE.HalfFloatType,
  };
}

export function createHalfFloatComposerTarget(
  width: number,
  height: number,
  samples = 4,
): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    samples: Math.max(0, Math.round(samples)),
  });
}

// ============================================================================
// LOCKED UNIVERSAL COMPOSER STACK
// ============================================================================

export type LockedPostStackOptions = {
  mood?: MoodLike;
  ink?: InkOptions;
  maxCoC?: number;
  nearScale?: number;
  toneMappingMode?: CinematicToneMappingChoice;
  /** Optional luminance-safe saturation/vibrance override (clamped to `[0.20 .. 0.28]`). */
  saturationBoost?: number;
  /** Optional non-crushing S-curve contrast override (clamped to `[0.08 .. 0.14]`). */
  contrastLift?: number;
  /** Optional renderer to automatically sync `toneMappingExposure` (`1.15–1.30`) on mood change. */
  renderer?: THREE.WebGLRenderer;
  vignetteOffset?: number;
  vignetteDarkness?: number;
  enableSMAA?: boolean;
  smaaPreset?: SmaaQualityChoice;
  grainAmount?: number;
  grainCellPx?: number;
};

export type LockedPostStack = {
  readonly ink: InkPass;
  readonly lens: LensBlur;
  readonly bloom: BloomEffect;
  readonly tone: ToneMappingEffect;
  readonly colorGrade: VividColorGradeEffect;
  readonly grade: GradeEffect;
  readonly vignette: VignetteEffect;
  readonly grain: GrainEffect;
  readonly smaa: SMAAEffect | null;
  applyMood: (mood: MoodLike) => MoodPreset;
  pinFocusToSubject: (camera: THREE.Camera, subjectWorldPos: THREE.Vector3, cInfPx: number) => number;
  prepareFrame: (frame: number, sceneRoot: THREE.Object3D) => void;
  dispose: () => void;
};

/**
 * Builds the locked universal post-processing stack in one call. Mount the returned
 * objects inside `<EffectComposer multisampling={4}>` (or vanilla `EffectComposer`) in exact order:
 * `ink -> lens.pre -> lens.main -> bloom -> tone (AgX / ACES_FILMIC) -> colorGrade -> [grade] -> vignette -> grain -> [smaa]`.
 */
export function createLockedPostStack(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  opts: LockedPostStackOptions = {},
): LockedPostStack {
  const initialMood = getMoodPreset(opts.mood ?? DEFAULT_MOOD);
  if (opts.renderer) {
    opts.renderer.toneMappingExposure = THREE.MathUtils.clamp(
      initialMood.toneMappingExposure,
      EXPOSURE_MIN,
      EXPOSURE_MAX,
    );
  }

  const ink = new InkPass(scene, camera, {
    fadeNear: initialMood.fog.inkFadeStart,
    fadeFar: initialMood.fog.inkFadeEnd,
    fogSuppress: initialMood.fog.inkFogSuppress,
    creaseFadeNear: initialMood.fog.creaseFadeStart,
    creaseFadeFar: initialMood.fog.creaseFadeEnd,
    ...(opts.ink ?? {}),
  });
  const lens = new LensBlur({
    maxCoC: opts.maxCoC ?? 24,
    nearScale: opts.nearScale ?? 1.2,
  });
  const bloom = createSelectiveBloom({
    intensity: initialMood.bloom.intensity,
    luminanceThreshold: initialMood.bloom.luminanceThreshold,
    luminanceSmoothing: initialMood.bloom.luminanceSmoothing,
    radius: initialMood.bloom.radius,
  });
  const tone = new ToneMappingEffect({ mode: resolveToneMappingMode(opts.toneMappingMode ?? "agx") });
  const colorGrade = new VividColorGradeEffect({
    saturationBoost: opts.saturationBoost ?? initialMood.colorGrade.saturationBoost,
    contrastLift: opts.contrastLift ?? initialMood.colorGrade.contrastLift,
    skinProtect: initialMood.colorGrade.skinProtect,
  });
  const grade = new GradeEffect(initialMood.grade, initialMood.gradeAmount);
  const vignette = new VignetteEffect({
    eskil: false,
    offset: THREE.MathUtils.clamp(opts.vignetteOffset ?? 0.36, 0.1, 0.6),
    darkness: THREE.MathUtils.clamp(opts.vignetteDarkness ?? 0.28, 0.0, 0.65),
  });
  const grain = new GrainEffect({
    amount: opts.grainAmount ?? initialMood.antiBandingGrain,
    cellPx: opts.grainCellPx ?? 1.25,
  });
  const smaa = opts.enableSMAA ? new SMAAEffect({ preset: resolveSmaaPreset(opts.smaaPreset ?? "high") }) : null;

  let activeMoodId = initialMood.id;

  const applyMood = (next: MoodLike): MoodPreset => {
    const preset = getMoodPreset(next);
    if (preset.id !== activeMoodId) {
      activeMoodId = preset.id;
      if (opts.renderer) {
        opts.renderer.toneMappingExposure = THREE.MathUtils.clamp(
          preset.toneMappingExposure,
          EXPOSURE_MIN,
          EXPOSURE_MAX,
        );
      }
      ink.set({
        fadeNear: preset.fog.inkFadeStart,
        fadeFar: preset.fog.inkFadeEnd,
        fogSuppress: preset.fog.inkFogSuppress,
        creaseFadeNear: preset.fog.creaseFadeStart,
        creaseFadeFar: preset.fog.creaseFadeEnd,
      });
      const safeBloom = clampSelectiveBloomOptions(preset.bloom);
      bloom.intensity = safeBloom.intensity;
      bloom.luminanceMaterial.threshold = safeBloom.luminanceThreshold;
      bloom.luminanceMaterial.smoothing = safeBloom.luminanceSmoothing;
      if (opts.saturationBoost === undefined) {
        colorGrade.saturationBoost = preset.colorGrade.saturationBoost;
      }
      if (opts.contrastLift === undefined) {
        colorGrade.contrastLift = preset.colorGrade.contrastLift;
      }
      colorGrade.skinProtect = preset.colorGrade.skinProtect;
      grade.set(GRADES[preset.id] ?? preset.grade);
      grade.amount = GRADE_STRENGTH[preset.id] ?? preset.gradeAmount;
      if (opts.grainAmount === undefined) {
        grain.amount = preset.antiBandingGrain;
      }
    }
    return preset;
  };

  return {
    ink,
    lens,
    bloom,
    tone,
    colorGrade,
    grade,
    vignette,
    grain,
    smaa,
    applyMood,
    pinFocusToSubject(cam, subjectWorldPos, cInfPx) {
      const dist = computeSubjectFocusDistance(cam, subjectWorldPos);
      lens.focus = dist;
      lens.cInf = Math.max(0, cInfPx);
      return dist;
    },
    prepareFrame(frame, sceneRoot) {
      noInkFallback(sceneRoot);
      grain.seed = frame;
    },
    dispose() {
      ink.dispose();
      lens.dispose();
      bloom.dispose();
      tone.dispose();
      colorGrade.dispose();
      grade.dispose();
      vignette.dispose();
      grain.dispose();
      smaa?.dispose();
    },
  };
}
