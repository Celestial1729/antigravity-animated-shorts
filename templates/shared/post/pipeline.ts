/**
 * Locked Universal Post-Processing Pipeline, Anti-Aliasing & Selective Ink Separation Contract
 * --------------------------------------------------------------------------------------------
 * Enforces the exact shared composer pass order for every 2D-in-3D animated short:
 *
 *   1. 3D Scene Render (lit PBR materials + split-toned mood lighting + soft FogExp2)
 *   2. Selective Ink Outlines (`InkPass` — hero foreground crisp; thresholds smoothly relaxed
 *      with depth and interior architectural creases faded rapidly to prevent pan crawl/shimmer)
 *   3. Thin-Lens Depth of Field (`LensBlur.pre` -> `LensBlur.main`, pinned dynamically every
 *      frame to active subject via `computeSubjectFocusDistance`)
 *   4. Selective HDR Bloom (`BloomEffect`, emissive threshold >= 1.12..1.20, `ADD` blend)
 *   5. Cinematic Tone Mapping (`ToneMappingEffect`, `AGX` default or `ACES_FILMIC` / `NEUTRAL`)
 *   6. Split-Toned Color Grade / Contrast / Vignette (`GradeEffect`, synchronized to active mood)
 *   7. Optional Anti-Aliasing (`SMAAEffect` when scenes contain fine architectural grids)
 *   8. Subtle Anti-Banding Film Grain (`GrainEffect`, ~0.006–0.0085 to eliminate 8-bit sky banding)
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
} from "postprocessing";
import { InkPass, InkOptions, markNoInk, noInkFallback, NOINK } from "../../bridge/ink";
import { LensBlur, GrainEffect } from "../../bridge/lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH } from "../../bridge/grade";
import {
  BLOOM_MAX_INTENSITY,
  BLOOM_MAX_RADIUS,
  BLOOM_MIN_LUMINANCE_THRESHOLD,
  getMoodPreset,
  MoodLike,
  MoodPreset,
} from "../lighting/moods";
import { computeSubjectFocusDistance } from "../staging/camera";

export { InkPass, markNoInk, noInkFallback, NOINK, LensBlur, GrainEffect, GradeEffect, SMAAEffect, SMAAPreset };

export const POST_CHAIN_ORDER = [
  "3D Scene",
  "Selective Ink Outlines (InkPass — depth-attenuated + rapid crease fade + dark-surface soften)",
  "Thin-Lens Depth of Field (LensBlur pre -> main)",
  "Selective HDR Bloom (BloomEffect ADD — clamped to true hot cores)",
  "Cinematic Tone Mapping (AgX / ACESFilmic)",
  "Split-Toned Color Grade / Contrast / Vignette (GradeEffect)",
  "Optional Morphological Anti-Aliasing (SMAAEffect)",
  "Subtle Anti-Banding Film Grain (GrainEffect)",
] as const;

export type CinematicToneMappingChoice = "agx" | "aces_filmic" | "neutral";
export type SmaaQualityChoice = "low" | "medium" | "high" | "ultra";

function resolveToneMappingMode(choice: CinematicToneMappingChoice = "agx"): ToneMappingMode {
  switch (choice) {
    case "aces_filmic":
      return ToneMappingMode.ACES_FILMIC;
    case "neutral":
      return ToneMappingMode.NEUTRAL;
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

/** Clamps selective bloom inputs to universal HDR exposure ceilings so bright events never flood the frame. */
export function clampSelectiveBloomOptions(opts: SelectiveBloomOptions = {}): Required<SelectiveBloomOptions> {
  return {
    intensity: THREE.MathUtils.clamp(opts.intensity ?? 0.40, 0, BLOOM_MAX_INTENSITY),
    luminanceThreshold: Math.max(BLOOM_MIN_LUMINANCE_THRESHOLD, opts.luminanceThreshold ?? 1.30),
    luminanceSmoothing: THREE.MathUtils.clamp(opts.luminanceSmoothing ?? 0.22, 0.08, 0.35),
    levels: Math.min(6, Math.max(3, Math.round(opts.levels ?? 5))),
    radius: THREE.MathUtils.clamp(opts.radius ?? 0.46, 0.15, BLOOM_MAX_RADIUS),
  };
}

/**
 * Resolution-independent HDR-safe selective bloom (emissive sources, lamps, embers, & rim pops).
 * Enforces high luminance threshold (>= 1.28), tight radius (<= 0.52), and modest strength (<= 0.55)
 * so bright events stay locked to hot cores instead of washing sky, walls, and faces into mono-hue soup.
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

export type LockedPostStackOptions = {
  mood?: MoodLike;
  ink?: InkOptions;
  maxCoC?: number;
  nearScale?: number;
  /** Cinematic tone mapping curve (default `"agx"`, also supports `"aces_filmic"` and `"neutral"`). */
  toneMappingMode?: CinematicToneMappingChoice;
  /** Enable post-grade SMAA anti-aliasing (recommended for scenes with fine architectural grids/rails). */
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
  readonly tone: ToneMappingEffect;
  readonly grade: GradeEffect;
  readonly smaa: SMAAEffect | null;
  readonly grain: GrainEffect;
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
 * `ink -> lens.pre -> lens.main -> bloom -> tone -> grade -> [smaa] -> grain`.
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
  const tone = new ToneMappingEffect({ mode: resolveToneMappingMode(opts.toneMappingMode ?? "agx") });
  const grade = new GradeEffect(initialMood.grade, initialMood.gradeAmount);
  const smaa = opts.enableSMAA ? new SMAAEffect({ preset: resolveSmaaPreset(opts.smaaPreset ?? "high") }) : null;
  const grain = new GrainEffect({
    amount: opts.grainAmount ?? initialMood.antiBandingGrain,
    cellPx: opts.grainCellPx ?? 1.25,
  });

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
    tone,
    grade,
    smaa,
    grain,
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
      grade.dispose();
      smaa?.dispose();
      grain.dispose();
    },
  };
}
