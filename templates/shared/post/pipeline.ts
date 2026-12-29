/**
 * Locked Universal Post-Processing Pipeline, Anti-Aliasing & Selective Ink Separation Contract
 * --------------------------------------------------------------------------------------------
 * Enforces the exact shared composer pass order for every 2D-in-3D animated short:
 *
 *   1. 3D Scene Render (lit PBR materials + split-toned mood lighting: ambient <= 0.18, key 2.0–3.1)
 *   2. Selective Ink Outlines (`InkPass` — hero foreground crisp; depth-attenuated + dark-surface soften)
 *   3. Thin-Lens Depth of Field (`LensBlur.pre` -> `LensBlur.main`, pinned dynamically to active subject)
 *   4. Selective HDR Bloom (`BloomEffect`, `mipmapBlur`, threshold `1.08–1.20`, smoothing `0.08`,
 *      intensity `0.24–0.48`, radius `0.45–0.60`, `BlendFunction.ADD`)
 *   5. Vignette & Subtle Anti-Banding Film Grain (`VignetteEffect` -> `GrainEffect`, HDR-safe linear)
 *   6. Cinematic Tone Mapping (`ToneMappingEffect`, `ToneMappingMode.AGX` or `ToneMappingMode.ACES_FILMIC`)
 *   7. Optional Display-Referred Color Grade (`GradeEffect`) & Morphological AA (`SMAAEffect`)
 *
 * Version Pinning Note (`@react-three/postprocessing`):
 *   - On React 19 / `@react-three/fiber@9`: pin `@react-three/postprocessing@3.0.4` to prevent
 *     blank-frame regressions seen in unpinned `3.0.0–3.0.3` releases.
 *   - On React 18 / `@react-three/fiber@8`: pin `@react-three/postprocessing@2.19.1` with
 *     `postprocessing@6.37.4`.
 *
 * Every pixel-sized parameter scales by `outputHeight / 1920`, keeping preview stills,
 * supersampled captures, and 2K vertical finals visually identical.
 */
import * as THREE from "three";
import {
  BlendFunction,
  BloomEffect,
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
  getMoodPreset,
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
  "3D Scene",
  "Selective Ink Outlines (InkPass — depth-attenuated + rapid crease fade + dark-surface soften)",
  "Thin-Lens Depth of Field (LensBlur pre -> main)",
  "Selective HDR Bloom (BloomEffect ADD, mipmapBlur, threshold 1.08-1.20, smoothing 0.08)",
  "Vignette & Subtle Anti-Banding Film Grain (VignetteEffect -> GrainEffect)",
  "Cinematic Tone Mapping (ToneMappingEffect: AgX / ACES_FILMIC)",
  "Optional Split-Toned Display Grade & Morphological AA (GradeEffect / SMAAEffect)",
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
    intensity: THREE.MathUtils.clamp(opts.intensity ?? 0.36, BLOOM_MIN_INTENSITY, BLOOM_MAX_INTENSITY),
    luminanceThreshold: THREE.MathUtils.clamp(
      opts.luminanceThreshold ?? 1.12,
      BLOOM_MIN_LUMINANCE_THRESHOLD,
      BLOOM_MAX_LUMINANCE_THRESHOLD,
    ),
    luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
    levels: Math.min(6, Math.max(4, Math.round(opts.levels ?? 5))),
    radius: THREE.MathUtils.clamp(opts.radius ?? 0.52, BLOOM_MIN_RADIUS, BLOOM_MAX_RADIUS),
  };
}

/**
 * Resolution-independent HDR-separated selective bloom (`@react-three/postprocessing` / `postprocessing`).
 * Uses `mipmapBlur: true`, `luminanceThreshold` in `1.08–1.20`, `luminanceSmoothing: 0.08`,
 * `intensity` in `0.24–0.48`, and `radius` in `0.45–0.60` (`BlendFunction.ADD`).
 */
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

// ============================================================================
// VANILLA THREE.JS UNREALBLOOMPASS & HALFFLOAT TARGET HELPER
// ============================================================================

export type VanillaUnrealBloomConfig = {
  threshold: number;
  strength: number;
  radius: number;
  targetType: THREE.TextureDataType;
};

/**
 * Returns calibrated, exposure-safe parameters for vanilla Three.js `UnrealBloomPass` on an
 * HDR `THREE.HalfFloatType` render target:
 *  - `threshold`: `1.05` (clamped `>= 1.05`)
 *  - `strength`: `[0.25 .. 0.40]`
 *  - `radius`: `[0.35 .. 0.48]`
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

/**
 * Allocates an HDR `THREE.HalfFloatType` `WebGLRenderTarget` required for vanilla Three.js
 * `EffectComposer` + `UnrealBloomPass` so values > 1.0 from `applyHotEmitter` survive until bloom.
 */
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

export type LockedPostStackOptions = {
  mood?: MoodLike;
  ink?: InkOptions;
  maxCoC?: number;
  nearScale?: number;
  /** Cinematic tone mapping curve (`"agx"` default or `"aces_filmic"`). */
  toneMappingMode?: CinematicToneMappingChoice;
  /** Vignette falloff offset in `[0.1..0.6]` (default `0.32`). */
  vignetteOffset?: number;
  /** Vignette edge darkness in `[0.0..0.75]` (default `0.42`). */
  vignetteDarkness?: number;
  /** Enable post-tonemap SMAA anti-aliasing (recommended for scenes with fine architectural grids/rails). */
  enableSMAA?: boolean;
  /** SMAA preset quality when `enableSMAA` is true (default `"high"`). */
  smaaPreset?: SmaaQualityChoice;
  /** Subtle anti-banding grain amount (defaults to active mood's `antiBandingGrain`, ~0.007). */
  grainAmount?: number;
  grainCellPx?: number;
};

export type LockedPostStack = {
  readonly ink: InkPass;
  readonly lens: LensBlur;
  readonly bloom: BloomEffect;
  readonly vignette: VignetteEffect;
  readonly grain: GrainEffect;
  readonly tone: ToneMappingEffect;
  readonly grade: GradeEffect;
  readonly smaa: SMAAEffect | null;
  /** Synchronizes ink distance/crease attenuation, clamped bloom, grade, and anti-banding grain to a mood. */
  applyMood: (mood: MoodLike) => MoodPreset;
  /** Pins thin-lens DOF focus directly onto `subjectWorldPos` along the camera's forward axis. */
  pinFocusToSubject: (camera: THREE.Camera, subjectWorldPos: THREE.Vector3, cInfPx: number) => number;
  /** Advances deterministic frame seed for subtle anti-banding grain and enforces NOINK safety net. */
  prepareFrame: (frame: number, sceneRoot: THREE.Object3D) => void;
  dispose: () => void;
};

/**
 * Builds the locked universal post-processing stack in one call. Mount the returned
 * objects inside `<EffectComposer multisampling={4}>` in exact order:
 * `ink -> lens.pre -> lens.main -> bloom -> vignette -> grain -> tone (AgX / ACES_FILMIC) -> [grade] -> [smaa]`.
 */
export function createLockedPostStack(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  opts: LockedPostStackOptions = {},
): LockedPostStack {
  const initialMood = getMoodPreset(opts.mood ?? "daylight");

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
  const vignette = new VignetteEffect({
    eskil: false,
    offset: THREE.MathUtils.clamp(opts.vignetteOffset ?? 0.32, 0.1, 0.6),
    darkness: THREE.MathUtils.clamp(opts.vignetteDarkness ?? 0.42, 0.0, 0.75),
  });
  const grain = new GrainEffect({
    amount: opts.grainAmount ?? initialMood.antiBandingGrain,
    cellPx: opts.grainCellPx ?? 1.25,
  });
  const tone = new ToneMappingEffect({ mode: resolveToneMappingMode(opts.toneMappingMode ?? "agx") });
  const grade = new GradeEffect(initialMood.grade, initialMood.gradeAmount);
  const smaa = opts.enableSMAA ? new SMAAEffect({ preset: resolveSmaaPreset(opts.smaaPreset ?? "high") }) : null;

  let activeMoodId = initialMood.id;

  const applyMood = (next: MoodLike): MoodPreset => {
    const preset = getMoodPreset(next);
    if (preset.id !== activeMoodId) {
      activeMoodId = preset.id;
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
    vignette,
    grain,
    tone,
    grade,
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
      vignette.dispose();
      grain.dispose();
      tone.dispose();
      grade.dispose();
      smaa?.dispose();
    },
  };
}
