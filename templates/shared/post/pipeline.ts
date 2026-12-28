/**
 * Locked Universal Post-Processing Pipeline & Selective Ink Separation Contract
 * -----------------------------------------------------------------------------
 * Enforces the exact shared composer pass order for every 2D-in-3D animated short:
 *
 *   1. 3D Scene Render (lit PBR materials + mood lighting + FogExp2)
 *   2. Selective Ink Outlines (`InkPass` — hero foreground only; distant terrain/foliage/
 *      water/sky/clouds/particles suppressed via `NOINK_LAYER` + distance-fog attenuation)
 *   3. Thin-Lens Depth of Field (`LensBlur.pre` -> `LensBlur.main`, pinned dynamically to
 *      active subject via `computeSubjectFocusDistance`)
 *   4. Selective HDR Bloom (`BloomEffect`, emissive threshold >= 0.95..1.05, `ADD` blend)
 *   5. Neutral Tone Mapping (`ToneMappingEffect`, `ToneMappingMode.NEUTRAL`)
 *   6. Color Grade / Contrast / Vignette (`GradeEffect`, synchronized to active `MoodPreset`)
 *   7. Subtle Anti-Banding Film Grain (`GrainEffect`, low ~0.0075 amplitude to eliminate
 *      8-bit sky/fog gradient banding without inflating bitrate)
 *
 * Every pixel-sized parameter scales by `outputHeight / 1920`, keeping preview stills and
 * 2K vertical finals visually identical.
 */
import * as THREE from "three";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { InkPass, InkOptions, markNoInk, noInkFallback, NOINK } from "../../bridge/ink";
import { LensBlur, GrainEffect } from "../../bridge/lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH } from "../../bridge/grade";
import { getMoodPreset, MoodLike, MoodPreset } from "../lighting/moods";
import { computeSubjectFocusDistance } from "../staging/camera";

export { InkPass, markNoInk, noInkFallback, NOINK, LensBlur, GrainEffect, GradeEffect };

export const POST_CHAIN_ORDER = [
  "3D Scene",
  "Selective Ink Outlines (InkPass)",
  "Thin-Lens Depth of Field (LensBlur pre -> main)",
  "Selective HDR Bloom (BloomEffect ADD)",
  "Tone Mapping (NEUTRAL)",
  "Color Grade / Contrast / Vignette (GradeEffect)",
  "Subtle Anti-Banding Film Grain (GrainEffect)",
] as const;

export type SelectiveBloomOptions = {
  intensity?: number;
  luminanceThreshold?: number;
  luminanceSmoothing?: number;
  levels?: number;
  radius?: number;
};

/**
 * Resolution-independent HDR-safe selective bloom (emissive sources only).
 * Pins its MIP pyramid base to 1920px height equivalent so glow radii match at 0.5x stills,
 * 1080x1920, and 1440x2560 renders. Uses `BlendFunction.ADD` (HDR-safe).
 */
export function createSelectiveBloom(opts: SelectiveBloomOptions = {}): BloomEffect {
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    intensity: opts.intensity ?? 0.45,
    luminanceThreshold: opts.luminanceThreshold ?? 1.0,
    luminanceSmoothing: opts.luminanceSmoothing ?? 0.22,
    mipmapBlur: true,
    levels: opts.levels ?? 6,
    radius: opts.radius ?? 0.6,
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
  /** Subtle anti-banding grain amount (defaults to active mood's `antiBandingGrain`, ~0.0075). */
  grainAmount?: number;
  grainCellPx?: number;
};

export type LockedPostStack = {
  readonly ink: InkPass;
  readonly lens: LensBlur;
  readonly bloom: BloomEffect;
  readonly tone: ToneMappingEffect;
  readonly grade: GradeEffect;
  readonly grain: GrainEffect;
  /** Synchronizes ink fog suppression, bloom, grade, and anti-banding grain to a lighting mood. */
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
 * `ink -> lens.pre -> lens.main -> bloom -> tone -> grade -> grain`.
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
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
  const grade = new GradeEffect(initialMood.grade, initialMood.gradeAmount);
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
      });
      bloom.intensity = preset.bloom.intensity;
      bloom.luminanceMaterial.threshold = preset.bloom.luminanceThreshold;
      bloom.luminanceMaterial.smoothing = preset.bloom.luminanceSmoothing;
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
      grain.dispose();
    },
  };
}
