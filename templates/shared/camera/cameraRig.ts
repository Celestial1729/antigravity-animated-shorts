/**
 * Deterministic, Silky-Smooth Frame-Addressed Camera Rig (`templates/shared/camera/cameraRig.ts`)
 * -----------------------------------------------------------------------------------------------
 * Pure mathematical frame-addressed camera evaluation for Three.js + Remotion Shorts.
 *
 * Hard Determinism Rules (universal across every Short):
 *  1. Every camera position, look-at target, FOV, and roll MUST be a pure function of `(frame, fps)`.
 *  2. STRICTLY BANNED: `clock.getDelta()`, `Date.now()`, `performance.now()`, `Math.random()`,
 *     and stateful per-frame `lerp` / damping accumulation (all break Remotion parallel worker
 *     rendering and introduce irreversible micro-jitter).
 *  3. Multi-point moves MUST evaluate a smooth `THREE.CatmullRomCurve3` (`centripetal` or `chordal`)
 *     for camera position AND a SEPARATE smoothed `THREE.CatmullRomCurve3` for look-at target with
 *     ease-in-out cubic/quintic progress so velocity and rotation never snap at midpoints or cuts.
 *  4. Subtle handheld drift is strictly restricted to deterministic low-frequency layered sines
 *     (<= 0.4 Hz, tiny amplitude, automatically attenuated on wide establishing shots).
 *  5. Impact shakes are driven exclusively by exponentially decaying damped-spring formulas —
 *     never high-frequency random spikes.
 *  6. Export pipelines MUST enforce constant-frame-rate (CFR) parity between Remotion composition
 *     FPS, animation timing, and `ffmpeg` (`-r <fps> -fps_mode cfr`).
 */
import * as THREE from "three";
import type { CameraPose, CameraShakeOffset } from "../staging/camera";

export type CameraEasingName =
  | "linear"
  | "easeInOutSine"
  | "easeInOutCubic"
  | "easeInOutQuint"
  | "smootherstep"
  | "easeOutCubic";

export type SplineCurveType = "centripetal" | "chordal";

/** Hard ceiling for continuous handheld drift frequency (Hz) to prevent micro-jitter on pans. */
export const MAX_HANDHELD_FREQ_HZ = 0.4;

/** Deterministic scalar clamping into [0, 1]. */
export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Pure easing curves with C1/C2 zero-velocity endpoints so multi-point pans never snap. */
export function evaluateEasing(tRaw: number, easing: CameraEasingName = "easeInOutCubic"): number {
  const t = clamp01(tRaw);
  switch (easing) {
    case "linear":
      return t;
    case "easeInOutSine":
      return 0.5 - 0.5 * Math.cos(Math.PI * t);
    case "easeInOutQuint":
      return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
    case "smootherstep":
      return t * t * t * (t * (t * 6 - 15) + 10);
    case "easeOutCubic":
      return 1 - Math.pow(1 - t, 3);
    case "easeInOutCubic":
    default:
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}

export type Vec3Tuple = [number, number, number];

function toVec3(v: THREE.Vector3 | Vec3Tuple): THREE.Vector3 {
  return v instanceof THREE.Vector3 ? v.clone() : new THREE.Vector3(v[0], v[1], v[2]);
}

function buildSpline(points: Array<THREE.Vector3 | Vec3Tuple>, curveType: SplineCurveType): THREE.CatmullRomCurve3 {
  if (points.length === 0) {
    throw new Error("Camera spline requires at least one control point.");
  }
  const vecs = points.map(toVec3);
  if (vecs.length === 1) {
    // Degenerate stationary anchor: duplicate slightly offset? Keep identical so tangent is zeroed cleanly.
    return new THREE.CatmullRomCurve3([vecs[0], vecs[0].clone()], false, curveType);
  }
  return new THREE.CatmullRomCurve3(vecs, false, curveType);
}

/** Evaluates a 1D control track smoothly across normalized progress u in [0, 1]. */
function sampleScalarTrack(values: number[] | number, u: number): number {
  if (typeof values === "number") return values;
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];
  const scaled = clamp01(u) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(scaled));
  const f = scaled - i;
  // Hermite smoothstep between scalar knots so FOV/roll derivatives never kink
  const s = f * f * (3 - 2 * f);
  return values[i] + (values[i + 1] - values[i]) * s;
}

// ============================================================================
// 1. DETERMINISTIC LOW-FREQUENCY HANDHELD DRIFT (<= 0.4 Hz)
// ============================================================================

export type HandheldDriftOptions = {
  /** Enable/disable drift (default true when options passed). */
  enabled?: boolean;
  /** Base horizontal/vertical positional sway in meters (default 0.018 m — subtle, never jittery). */
  posAmplitude?: number;
  /** Base look-target / angular micro-drift amplitude in meters (default 0.014 m). */
  lookAmplitude?: number;
  /** Base camera roll breathe amplitude in radians (default 0.0022 rad ~0.12 deg). */
  rollAmplitudeRad?: number;
  /** Fundamental drift frequency in Hz (strictly clamped to <= 0.4 Hz). */
  baseFreqHz?: number;
  /** Shot scale attenuation in [0..1]: 0.0 = locked wide crane, 0.25 = wide establishing, 1.0 = intimate handheld. */
  handheldWeight?: number;
  /** Optional subject distance (m): automatically tapers drift smoothly down for wide establishing shots. */
  subjectDistance?: number;
  /** Deterministic phase seed so cuts never share identical wave phase. */
  seed?: number;
};

export type HandheldDriftSample = {
  posOffset: THREE.Vector3;
  lookOffset: THREE.Vector3;
  rollRad: number;
};

/**
 * Pure deterministic low-frequency handheld drift generator.
 * All harmonic components are strictly capped at <= `MAX_HANDHELD_FREQ_HZ` (0.4 Hz) so
 * camera motion always reads as calm breathing rather than high-frequency jitter.
 */
export function sampleHandheldDrift(
  frame: number,
  fps = 30,
  opts: HandheldDriftOptions = {},
): HandheldDriftSample {
  if (opts.enabled === false) {
    return {
      posOffset: new THREE.Vector3(),
      lookOffset: new THREE.Vector3(),
      rollRad: 0,
    };
  }
  const safeFps = Math.max(1, fps);
  const t = frame / safeFps;
  const seed = opts.seed ?? 17;

  // Automatically scale down handheld sway on wide establishing shots (distance > 12 m)
  const distFactor =
    opts.subjectDistance !== undefined
      ? THREE.MathUtils.clamp(1.0 - (opts.subjectDistance - 8) / 28, 0.15, 1.0)
      : 1.0;
  const weight = clamp01(opts.handheldWeight ?? 1.0) * distFactor;

  if (weight <= 1e-4) {
    return {
      posOffset: new THREE.Vector3(),
      lookOffset: new THREE.Vector3(),
      rollRad: 0,
    };
  }

  // Clamp highest harmonic strictly <= MAX_HANDHELD_FREQ_HZ (0.4 Hz)
  const fMax = Math.min(MAX_HANDHELD_FREQ_HZ, Math.max(0.08, opts.baseFreqHz ?? 0.36));
  const f1 = fMax * 0.47; // ~0.17 Hz primary breath
  const f2 = fMax * 0.76; // ~0.27 Hz secondary sway
  const f3 = fMax; // <= 0.40 Hz gentle accent
  const TAU = Math.PI * 2;

  const p1 = seed * 1.37;
  const p2 = seed * 2.91 + 1.1;
  const p3 = seed * 4.13 + 2.4;

  const waveX =
    0.58 * Math.sin(TAU * f1 * t + p1) +
    0.28 * Math.sin(TAU * f2 * t + p2) +
    0.14 * Math.sin(TAU * f3 * t + p3);
  const waveY =
    0.52 * Math.sin(TAU * (f1 * 0.91) * t + p2 + 0.7) +
    0.32 * Math.sin(TAU * (f2 * 1.04) * t + p3 + 1.9) +
    0.16 * Math.sin(TAU * (f3 * 0.88) * t + p1 + 0.4);
  const waveRoll =
    0.65 * Math.sin(TAU * (f1 * 0.72) * t + p3) +
    0.35 * Math.sin(TAU * (f2 * 0.85) * t + p1 + 2.2);

  const posAmp = (opts.posAmplitude ?? 0.018) * weight;
  const lookAmp = (opts.lookAmplitude ?? 0.014) * weight;
  const rollAmp = (opts.rollAmplitudeRad ?? 0.0022) * weight;

  return {
    posOffset: new THREE.Vector3(waveX * posAmp, waveY * posAmp * 0.78, 0),
    lookOffset: new THREE.Vector3(waveX * lookAmp * 0.7, waveY * lookAmp * 0.65, 0),
    rollRad: waveRoll * rollAmp,
  };
}

// ============================================================================
// 2. EXPONENTIALLY DECAYING DAMPED-SPRING IMPACT SHAKE (ZERO RANDOM SPIKES)
// ============================================================================

export type DampedSpringShakeEvent = {
  /** Exact frame when physical impact occurs. */
  impactFrame: number;
  /** Peak vertical displacement in camera-local meters (default 0.085 m). */
  amplitudeY?: number;
  /** Peak horizontal displacement in camera-local meters (default 0.032 m). */
  amplitudeX?: number;
  /** Peak camera roll impulse in radians (default 0.009 rad ~0.5 deg). */
  rollAmplitudeRad?: number;
  /** Natural spring angular frequency in Hz (default 4.8 Hz — weighty physical jolt, not 30Hz buzz). */
  frequencyHz?: number;
  /** Viscous damping ratio zeta in [0.15..0.9] (default 0.34 for ~2–3 clean decaying bounces). */
  dampingRatio?: number;
  /** Hard cutoff window in seconds after which residual amplitude snaps cleanly to 0 (default 0.65s). */
  maxDurationSec?: number;
  /** Direction sign (+1 / -1) for horizontal impulse and roll bias. */
  direction?: 1 | -1;
};

/**
 * Evaluates a single physical impact shake using a pure closed-form underdamped spring response:
 *   y(dt) = -A * exp(-zeta * w0 * dt) * sin(wd * dt)
 * Completely deterministic for any `(frame, fps)` — zero random spikes or mutable state.
 */
export function sampleDampedSpringShake(
  frame: number,
  fps: number,
  event: DampedSpringShakeEvent,
): CameraShakeOffset {
  const safeFps = Math.max(1, fps);
  const dt = (frame - event.impactFrame) / safeFps;
  const maxDur = event.maxDurationSec ?? 0.65;
  if (dt < 0 || dt > maxDur) {
    return { offsetX: 0, offsetY: 0, rollRad: 0 };
  }

  const zeta = THREE.MathUtils.clamp(event.dampingRatio ?? 0.34, 0.12, 0.95);
  const freqHz = THREE.MathUtils.clamp(event.frequencyHz ?? 4.8, 1.5, 9.0);
  const w0 = Math.PI * 2 * freqHz;
  const wd = w0 * Math.sqrt(Math.max(1e-4, 1 - zeta * zeta));

  // Smooth fade-out envelope near maxDurationSec so shake never clips at cutoff
  const tailFade = 1 - evaluateEasing((dt - maxDur * 0.72) / Math.max(1e-4, maxDur * 0.28), "easeInOutCubic");
  const env = Math.exp(-zeta * w0 * dt) * tailFade;
  const dir = event.direction ?? 1;

  // Vertical jolt leads cleanly on impact (downward hit then spring rebound)
  const oscY = -Math.sin(wd * dt + 0.25);
  // Horizontal & roll follow at slightly shifted natural harmonic for organic mass
  const oscX = Math.sin(wd * 0.83 * dt + 0.6) * dir;
  const oscRoll = Math.sin(wd * 0.76 * dt + 0.15) * dir;

  return {
    offsetX: (event.amplitudeX ?? 0.032) * env * oscX,
    offsetY: (event.amplitudeY ?? 0.085) * env * oscY,
    rollRad: (event.rollAmplitudeRad ?? 0.009) * env * oscRoll,
  };
}

/** Sums multiple deterministic damped-spring impact events active at `(frame, fps)`. */
export function sumDampedSpringShakes(
  frame: number,
  fps: number,
  events: readonly DampedSpringShakeEvent[],
): CameraShakeOffset {
  let offsetX = 0;
  let offsetY = 0;
  let rollRad = 0;
  for (let i = 0; i < events.length; i++) {
    const s = sampleDampedSpringShake(frame, fps, events[i]);
    offsetX += s.offsetX;
    offsetY += s.offsetY;
    rollRad += s.rollRad;
  }
  return { offsetX, offsetY, rollRad };
}

// ============================================================================
// 3. SMOOTH CATMULL-ROM MULTI-POINT CAMERA TRACKS (SEPARATE POS & LOOK CURVES)
// ============================================================================

export type CameraTrackSpec = {
  /** Unique shot identifier (for debugging/QA reports). */
  id?: string;
  /** Inclusive start frame of this camera move. */
  startFrame: number;
  /** Exclusive end frame of this camera move (duration = endFrame - startFrame). */
  endFrame: number;
  /** 2+ world-space control points for camera position along a smooth Catmull-Rom spline. */
  positionPoints: Array<THREE.Vector3 | Vec3Tuple>;
  /** 2+ world-space control points for a SEPARATE smoothed look-at target spline. */
  lookPoints: Array<THREE.Vector3 | Vec3Tuple>;
  /** Constant FOV (deg) or array of smooth FOV knots across the shot. */
  fov: number | number[];
  /** Constant Dutch roll (rad) or array of smooth roll knots across the shot (default 0). */
  rollRad?: number | number[];
  /** Spline parameterization (`centripetal` avoids cusps/overshoot; `chordal` maximizes smoothness). */
  curveType?: SplineCurveType;
  /** Progress easing curve (default `easeInOutCubic`; use `easeInOutQuint` for grand slow reveals). */
  easing?: CameraEasingName;
  /** Optional low-frequency deterministic handheld drift (<= 0.4 Hz, scaled down on wide shots). */
  handheld?: HandheldDriftOptions;
  /** Optional damped-spring physical impact shake events within this shot. */
  impacts?: DampedSpringShakeEvent[];
  /** Use uniform arc-length parameterization (`getPointAt`) for constant travel speed (default true). */
  uniformArcLength?: boolean;
};

export type CompiledCameraTrack = {
  readonly spec: CameraTrackSpec;
  readonly posCurve: THREE.CatmullRomCurve3;
  readonly lookCurve: THREE.CatmullRomCurve3;
  /** Pure frame-addressed pose evaluation for any `(frame, fps)`. */
  evaluate: (frame: number, fps?: number) => {
    pose: CameraPose;
    shake: CameraShakeOffset;
    progress: number;
  };
};

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

/**
 * Compiles a multi-point camera move into a pure deterministic track with SEPARATE
 * `CatmullRomCurve3` splines for camera position and look-at target.
 *
 * Safe to evaluate in any frame order (parallel Remotion workers, seeking, stills) with
 * zero per-frame accumulation or drift.
 */
export function createCameraTrack(spec: CameraTrackSpec): CompiledCameraTrack {
  const curveType = spec.curveType ?? "centripetal";
  const posCurve = buildSpline(spec.positionPoints, curveType);
  const lookCurve = buildSpline(spec.lookPoints, curveType);
  const uniform = spec.uniformArcLength ?? true;
  const easing = spec.easing ?? "easeInOutCubic";
  const duration = Math.max(1, spec.endFrame - spec.startFrame);

  return {
    spec,
    posCurve,
    lookCurve,
    evaluate(frame: number, fps = 30) {
      const rawU = clamp01((frame - spec.startFrame) / duration);
      const u = evaluateEasing(rawU, easing);

      const pos = uniform ? posCurve.getPointAt(u) : posCurve.getPoint(u);
      const look = uniform ? lookCurve.getPointAt(u) : lookCurve.getPoint(u);
      const fov = sampleScalarTrack(spec.fov, u);
      let rollRad = sampleScalarTrack(spec.rollRad ?? 0, u);

      // Apply deterministic low-frequency handheld breathing in camera-local axes
      if (spec.handheld && spec.handheld.enabled !== false) {
        const subjectDist = spec.handheld.subjectDistance ?? pos.distanceTo(look);
        const drift = sampleHandheldDrift(frame, fps, {
          ...spec.handheld,
          subjectDistance: subjectDist,
        });
        _camFwd.subVectors(look, pos).normalize();
        _camRight.crossVectors(_camFwd, _worldUp);
        if (_camRight.lengthSq() < 1e-6) _camRight.set(1, 0, 0);
        else _camRight.normalize();
        _camUp.crossVectors(_camRight, _camFwd).normalize();

        pos.addScaledVector(_camRight, drift.posOffset.x);
        pos.addScaledVector(_camUp, drift.posOffset.y);
        look.addScaledVector(_camRight, drift.lookOffset.x);
        look.addScaledVector(_camUp, drift.lookOffset.y);
        rollRad += drift.rollRad;
      }

      const shake =
        spec.impacts && spec.impacts.length > 0
          ? sumDampedSpringShakes(frame, fps, spec.impacts)
          : { offsetX: 0, offsetY: 0, rollRad: 0 };

      return {
        pose: { pos, look, fov, rollRad },
        shake,
        progress: u,
      };
    },
  };
}

/**
 * Evaluates a sequence of compiled camera tracks purely from `(frame, fps)`.
 * Picks the track spanning `frame` (clamping cleanly to first/last track outside bounds).
 */
export function evaluateCameraTimeline(
  tracks: readonly CompiledCameraTrack[],
  frame: number,
  fps = 30,
): {
  trackIndex: number;
  pose: CameraPose;
  shake: CameraShakeOffset;
  progress: number;
} {
  if (tracks.length === 0) {
    throw new Error("evaluateCameraTimeline requires at least one CompiledCameraTrack.");
  }
  let idx = 0;
  for (let i = 0; i < tracks.length; i++) {
    const s = tracks[i].spec;
    if (frame >= s.startFrame && frame < s.endFrame) {
      idx = i;
      break;
    }
    if (frame >= s.endFrame) idx = i;
  }
  const res = tracks[idx].evaluate(frame, fps);
  return { trackIndex: idx, ...res };
}

// ============================================================================
// 4. CONSTANT-FRAME-RATE (CFR) CONSISTENCY GUARD & FFMPEG ARGUMENT BUILDER
// ============================================================================

export type CfrExportConfig = {
  /** Composition FPS configured in Remotion `Root.tsx` (e.g., 30). */
  compositionFps: number;
  /** Video input path (or image sequence pattern). */
  videoInput: string;
  /** Optional mixed audio input path (explicitly mapped via `-map 0:v:0 -map 1:a:0`). */
  audioInput?: string;
  /** Output MP4 path. */
  outputPath: string;
  /** H.264 CRF quality (default 16 for broadcast clarity). */
  crf?: number;
  /** Optional output pixel resolution `[width, height]` (e.g. downscale 2K supersampled capture via Lanczos). */
  scaleTo?: [number, number];
};

/**
 * Verifies exact FPS parity across Remotion composition settings, animation clock, and ffmpeg export.
 * Throws loudly if any stage diverges (preventing judder / duplicated or dropped frames).
 */
export function assertCfrConsistency(opts: {
  compositionFps: number;
  animationFps: number;
  exportFps: number;
}): void {
  const { compositionFps, animationFps, exportFps } = opts;
  if (
    !Number.isFinite(compositionFps) ||
    compositionFps <= 0 ||
    Math.abs(compositionFps - animationFps) > 1e-4 ||
    Math.abs(compositionFps - exportFps) > 1e-4
  ) {
    throw new Error(
      `CFR mismatch detected: compositionFps=${compositionFps}, animationFps=${animationFps}, exportFps=${exportFps}. All stages MUST use identical constant FPS.`,
    );
  }
}

/**
 * Generates canonical constant-frame-rate (`-r <fps> -fps_mode cfr`) ffmpeg arguments
 * matching the Remotion composition FPS, with optional Lanczos supersample downscale.
 */
export function buildCfrFfmpegArgs(cfg: CfrExportConfig): string[] {
  const fps = Math.round(cfg.compositionFps * 1000) / 1000;
  const args: string[] = ["-y", "-i", cfg.videoInput];
  if (cfg.audioInput) {
    args.push("-i", cfg.audioInput);
  }
  args.push("-map", "0:v:0");
  if (cfg.audioInput) {
    args.push("-map", "1:a:0");
  }
  if (cfg.scaleTo) {
    args.push("-vf", `scale=${cfg.scaleTo[0]}:${cfg.scaleTo[1]}:flags=lanczos`);
  }
  args.push(
    "-r",
    String(fps),
    "-fps_mode",
    "cfr",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    String(cfg.crf ?? 16),
    "-movflags",
    "+faststart",
  );
  if (cfg.audioInput) {
    args.push("-c:a", "aac", "-b:a", "192k", "-shortest");
  }
  args.push(cfg.outputPath);
  return args;
}
