/**
 * Universal Character Rig Integrity & Continuous Acting Module
 * ------------------------------------------------------------
 * Enforces universal character craftsmanship and acting lifelike motion across all Shorts
 * without hardcoding any story-specific character, garment, era, or prop:
 *
 *  1. Rig Integrity & Continuous Connectivity:
 *     - Analytical 2-bone 2D IK (`solveTwoBoneIK2D`) guarantees every arm and leg connects
 *       continuously from shoulder/hip socket -> elbow/knee -> wrist/ankle anchor (zero
 *       detached stubs, noodle gaps, or floating hand/foot dots).
 *     - Structured hand/fist/grip and footwear drawing helpers ban crude bare-circle or
 *       oval placeholder anatomy.
 *     - Runtime rig validator (`validateRigIntegrity`) checks socket-to-anchor continuity
 *       and rejects unattached extremities.
 *
 *  2. Reusable Continuous Life Layers (`sampleCharacterLife`):
 *     - Subtle continuous chest breathing (vertical torso expansion + shoulder micro-lift)
 *     - Wind-driven secondary cloth/sash/hair sway with root-to-tip phase lag
 *     - Natural periodic blinks (never robotic constant-period flashing)
 *     - Subtle close-up head tilts and attentive micro-nods
 *
 *  3. Weightful Physical Impact Motion (`sampleImpactMotion`):
 *     - Four-phase impact arc: anticipation knee/shoulder crouch -> rapid downward drive ->
 *       contact torso bounce & damped recoil -> decaying camera shake over ~0.35s.
 */
import type { CameraShakeOffset } from "../staging/camera";

export type Vec2 = { x: number; y: number };

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => clamp(v, 0, 1);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3 - 2 * t);
};

// ============================================================================
// 1. CONTINUOUS 2-BONE LIMB IK & RIG INTEGRITY VALIDATION
// ============================================================================

export type SolvedLimb2D = {
  socket: Vec2;
  joint: Vec2;
  anchor: Vec2;
  upperAngleRad: number;
  lowerAngleRad: number;
  clamped: boolean;
};

/**
 * Deterministic 2-bone analytical IK solver in 2D canvas coordinates (+Y downward).
 * Guarantees that `socket -> joint -> anchor` forms an unbroken physical chain even if
 * `target` slightly exceeds reach (smoothly clamps to 99.5% max reach, never detaches).
 */
export function solveTwoBoneIK2D(
  socket: Vec2,
  target: Vec2,
  upperLen: number,
  lowerLen: number,
  bendSign: 1 | -1 = 1,
): SolvedLimb2D {
  const l1 = Math.max(1e-3, upperLen);
  const l2 = Math.max(1e-3, lowerLen);
  const dx = target.x - socket.x;
  const dy = target.y - socket.y;
  const rawDist = Math.hypot(dx, dy);

  const minReach = Math.abs(l1 - l2) + 1e-3;
  const maxReach = (l1 + l2) * 0.995;
  const dist = clamp(rawDist, minReach, maxReach);
  const clamped = rawDist > maxReach || rawDist < minReach;

  const baseAngle = Math.atan2(dy, dx);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const angleA = Math.acos(cosA);
  const upperAngleRad = baseAngle + bendSign * angleA;

  const joint: Vec2 = {
    x: socket.x + Math.cos(upperAngleRad) * l1,
    y: socket.y + Math.sin(upperAngleRad) * l1,
  };
  const anchor: Vec2 = clamped
    ? {
        x: socket.x + Math.cos(baseAngle) * dist,
        y: socket.y + Math.sin(baseAngle) * dist,
      }
    : { x: target.x, y: target.y };

  const lowerAngleRad = Math.atan2(anchor.y - joint.y, anchor.x - joint.x);
  return { socket: { ...socket }, joint, anchor, upperAngleRad, lowerAngleRad, clamped };
}

export type LimbChainSpec = {
  name: string;
  socket: Vec2;
  joint: Vec2;
  anchor: Vec2;
  upperLen: number;
  lowerLen: number;
  hasStructuredExtremity: boolean;
};

export type RigValidationResult = {
  ok: boolean;
  errors: string[];
};

/**
 * Validates that every limb chain in a character rig connects continuously from its
 * shoulder/hip socket through its elbow/knee to a structured hand/foot anchor with no
 * detached segments, floating dots, or broken joint lengths.
 */
export function validateRigIntegrity(
  chains: LimbChainSpec[],
  tolerancePx = 3.0,
): RigValidationResult {
  const errors: string[] = [];
  for (const c of chains) {
    const dUpper = Math.hypot(c.joint.x - c.socket.x, c.joint.y - c.socket.y);
    const dLower = Math.hypot(c.anchor.x - c.joint.x, c.anchor.y - c.joint.y);
    if (Math.abs(dUpper - c.upperLen) > tolerancePx) {
      errors.push(
        `Limb "${c.name}" upper segment detached or stretched (actual ${dUpper.toFixed(1)}px vs expected ${c.upperLen.toFixed(1)}px).`,
      );
    }
    if (Math.abs(dLower - c.lowerLen) > tolerancePx) {
      errors.push(
        `Limb "${c.name}" lower segment detached or stretched (actual ${dLower.toFixed(1)}px vs expected ${c.lowerLen.toFixed(1)}px).`,
      );
    }
    if (!c.hasStructuredExtremity) {
      errors.push(
        `Limb "${c.name}" lacks a structured hand/grip or footwear anchor (floating circle/stub placeholder banned).`,
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

// ============================================================================
// 2. CANVAS2D CONNECTED LIMB & STRUCTURED HAND / FOOTWEAR RENDERERS
// ============================================================================

export type HandStyle = "fist" | "grip" | "open" | "hip_rest";

export type DrawConnectedLimbOptions = {
  limb: SolvedLimb2D;
  /** Width of upper limb/sleeve at shoulder/hip socket (px). */
  upperWidth: number;
  /** Width at elbow/knee (px). */
  jointWidth: number;
  /** Width at wrist/ankle (px). */
  anchorWidth: number;
  /** Primary fill color (garment sleeve or skin). */
  fillColor: string;
  /** Optional lower-segment fill override (e.g. exposed forearm below rolled sleeve). */
  lowerFillColor?: string;
  /** Crisp hero ink outline color (default "#120f17"). */
  inkColor?: string;
  /** Ink outline stroke width in canvas px (default 5). */
  inkWidth?: number;
  /** Optional cuff/wristband accent color. */
  cuffColor?: string;
  /** Optional hand rendering attached directly onto `limb.anchor`. */
  hand?: {
    style: HandStyle;
    skinColor: string;
    size: number;
    angleRad?: number;
  };
};

function drawTaperedSegment(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  wA: number,
  wB: number,
  fill: string,
  ink: string,
  inkW: number,
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.max(1e-3, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const rA = wA * 0.5;
  const rB = wB * 0.5;
  const ang = Math.atan2(dy, dx);

  ctx.beginPath();
  ctx.moveTo(a.x + nx * rA, a.y + ny * rA);
  ctx.lineTo(b.x + nx * rB, b.y + ny * rB);
  ctx.arc(b.x, b.y, rB, ang + Math.PI * 0.5, ang - Math.PI * 0.5, true);
  ctx.lineTo(a.x - nx * rA, a.y - ny * rA);
  ctx.arc(a.x, a.y, rA, ang - Math.PI * 0.5, ang + Math.PI * 0.5, true);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = inkW;
  ctx.strokeStyle = ink;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
}

/**
 * Draws a structured stylized hand (palm silhouette + folded thumb/knuckle contour)
 * directly anchored at `anchor` — strictly replacing crude floating dots or bare ovals.
 */
export function drawStructuredHand2D(
  ctx: CanvasRenderingContext2D,
  anchor: Vec2,
  opts: {
    style: HandStyle;
    skinColor: string;
    size: number;
    angleRad: number;
    inkColor?: string;
    inkWidth?: number;
  },
): void {
  const s = opts.size;
  const ink = opts.inkColor ?? "#120f17";
  const inkW = opts.inkWidth ?? Math.max(3, s * 0.18);

  ctx.save();
  ctx.translate(anchor.x, anchor.y);
  ctx.rotate(opts.angleRad);
  ctx.fillStyle = opts.skinColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (opts.style === "fist" || opts.style === "grip" || opts.style === "hip_rest") {
    // Rounded trapezoidal palm + curled finger block + distinct thumb crease
    ctx.beginPath();
    ctx.moveTo(-s * 0.25, -s * 0.44);
    ctx.quadraticCurveTo(s * 0.68, -s * 0.54, s * 0.82, -s * 0.14);
    ctx.quadraticCurveTo(s * 0.88, s * 0.34, s * 0.45, s * 0.48);
    ctx.lineTo(-s * 0.22, s * 0.42);
    ctx.quadraticCurveTo(-s * 0.46, 0, -s * 0.25, -s * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Curled finger ridge creases
    ctx.beginPath();
    ctx.moveTo(s * 0.22, -s * 0.22);
    ctx.lineTo(s * 0.64, -s * 0.18);
    ctx.moveTo(s * 0.24, s * 0.08);
    ctx.lineTo(s * 0.66, s * 0.1);
    ctx.lineWidth = Math.max(2, inkW * 0.62);
    ctx.stroke();

    // Thumb tucking cleanly across palm/grip
    ctx.beginPath();
    ctx.moveTo(-s * 0.08, -s * 0.36);
    ctx.quadraticCurveTo(s * 0.35, -s * 0.42, s * 0.4, -s * 0.05);
    ctx.quadraticCurveTo(s * 0.2, s * 0.06, -s * 0.04, -s * 0.08);
    ctx.fill();
    ctx.lineWidth = Math.max(2.2, inkW * 0.72);
    ctx.stroke();
  } else {
    // Expressive open hand with separated thumb & tapered finger mitt silhouette
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.38);
    ctx.quadraticCurveTo(s * 0.25, -s * 0.78, s * 0.52, -s * 0.58);
    ctx.quadraticCurveTo(s * 0.32, -s * 0.34, s * 0.42, -s * 0.26);
    ctx.lineTo(s * 0.98, -s * 0.2);
    ctx.quadraticCurveTo(s * 1.08, s * 0.05, s * 0.9, s * 0.26);
    ctx.lineTo(s * 0.4, s * 0.44);
    ctx.lineTo(-s * 0.2, s * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws an unbroken 2-segment limb continuously from shoulder/hip socket through
 * elbow/knee to wrist/ankle anchor, with optional cuff band and structured hand.
 */
export function drawConnectedLimb2D(
  ctx: CanvasRenderingContext2D,
  opts: DrawConnectedLimbOptions,
): void {
  const { limb, upperWidth, jointWidth, anchorWidth, fillColor } = opts;
  const ink = opts.inkColor ?? "#120f17";
  const inkW = opts.inkWidth ?? 5;

  // Upper segment (socket -> joint)
  drawTaperedSegment(ctx, limb.socket, limb.joint, upperWidth, jointWidth, fillColor, ink, inkW);

  // Lower segment (joint -> anchor)
  drawTaperedSegment(
    ctx,
    limb.joint,
    limb.anchor,
    jointWidth * 0.96,
    anchorWidth,
    opts.lowerFillColor ?? fillColor,
    ink,
    inkW,
  );

  // Seamless interior fill patch across elbow/knee bend to hide internal seam line
  ctx.beginPath();
  ctx.arc(limb.joint.x, limb.joint.y, Math.max(1, jointWidth * 0.46 - inkW * 0.35), 0, Math.PI * 2);
  ctx.fillStyle = fillColor;
  ctx.fill();

  // Optional cuff band right above wrist/ankle
  if (opts.cuffColor) {
    const cuffLen = Math.max(4, anchorWidth * 0.42);
    const backX = limb.anchor.x - Math.cos(limb.lowerAngleRad) * cuffLen;
    const backY = limb.anchor.y - Math.sin(limb.lowerAngleRad) * cuffLen;
    drawTaperedSegment(
      ctx,
      { x: backX, y: backY },
      limb.anchor,
      anchorWidth * 1.12,
      anchorWidth * 1.06,
      opts.cuffColor,
      ink,
      Math.max(2.5, inkW * 0.78),
    );
  }

  if (opts.hand) {
    drawStructuredHand2D(ctx, limb.anchor, {
      style: opts.hand.style,
      skinColor: opts.hand.skinColor,
      size: opts.hand.size,
      angleRad: opts.hand.angleRad ?? limb.lowerAngleRad,
      inkColor: ink,
      inkWidth: Math.max(2.5, inkW * 0.8),
    });
  }
}

// ============================================================================
// 3. CONTINUOUS LIFE LAYERS (BREATHING, WIND SWAY, BLINKS, HEAD TILTS)
// ============================================================================

export type CharacterLifeOptions = {
  /** Unique character seed so crowds never breathe, sway, or blink in robotic unison. */
  seed?: number;
  /** Breathing cycles per second (default 0.28 Hz = calm ~3.6s breath). */
  breathHz?: number;
  /** Breathing amplitude multiplier (default 1.0; increase to 1.5 for exertion/tension). */
  breathAmp?: number;
  /** Wind strength [0..2] driving cloth/sash/hair sway (default 0.85). */
  windStrength?: number;
  /** Enable subtle attentive/dramatic head tilt micro-motion (default true). */
  enableHeadTilt?: boolean;
  /** Enable natural periodic eye blinks (default true). */
  enableBlinks?: boolean;
};

export type CharacterLifeSample = {
  /** Chest Y scale factor around 1.0 (e.g. 0.992..1.014). */
  breathScaleY: number;
  /** Subtle upward chest/shoulder lift in normalized torso units [0..0.025]. */
  shoulderLift: number;
  /** Primary wind-driven cloth/hair sway angle (radians). */
  clothSwayRad: number;
  /** Phase-lagged tip sway angle (radians) for flowing sashes, ribbons, cloaks, or hair tips. */
  clothTipSwayRad: number;
  /** Subtle head roll tilt (radians) for close-up life & glare intensity. */
  headTiltRad: number;
  /** Subtle head nod pitch (radians). */
  headNodRad: number;
  /** Eye closure ratio [0 = open, 1 = fully blinked]. */
  blinkAmount: number;
};

/**
 * Computes deterministic per-frame continuous life animation channels so characters feel
 * alive during holds, close-ups, and dialogue without any hand-keyed twitching.
 */
export function sampleCharacterLife(
  frame: number,
  fps = 30,
  opts: CharacterLifeOptions = {},
): CharacterLifeSample {
  const t = frame / Math.max(1, fps);
  const seed = opts.seed ?? 11;
  const phase = seed * 1.6180339;

  // 1. Subtle chest breathing (asymmetric inhale/exhale wave)
  const breathHz = opts.breathHz ?? 0.28;
  const breathAmp = opts.breathAmp ?? 1.0;
  const bPhase = t * Math.PI * 2 * breathHz + phase;
  const breathWave = 0.5 + 0.5 * Math.sin(bPhase - 0.22 * Math.sin(bPhase));
  const breathScaleY = 1 + (breathWave - 0.5) * 0.024 * breathAmp;
  const shoulderLift = breathWave * 0.016 * breathAmp;

  // 2. Wind-driven cloth/hair sway with multi-harmonic gust + tip phase lag
  const wind = opts.windStrength ?? 0.85;
  const gust = 0.65 + 0.35 * Math.sin(t * 0.71 + phase * 0.7);
  const clothSwayRad =
    (Math.sin(t * 2.15 + phase) * 0.07 + Math.sin(t * 4.45 + phase * 1.9) * 0.024) * wind * gust;
  const clothTipSwayRad =
    (Math.sin(t * 2.15 + phase - 0.85) * 0.13 + Math.sin(t * 4.45 + phase * 1.9 - 1.1) * 0.048) *
    wind *
    gust;

  // 3. Subtle head tilt & micro-nod (great for close-ups and dramatic holds)
  const headTiltRad =
    opts.enableHeadTilt === false
      ? 0
      : (Math.sin(t * 0.62 + phase * 0.5) * 0.032 + Math.sin(t * 1.37 + phase * 1.3) * 0.012);
  const headNodRad =
    opts.enableHeadTilt === false
      ? 0
      : Math.sin(t * 0.48 + phase * 0.9) * 0.018;

  // 4. Deterministic non-robotic eye blinks (varying 2.6..4.1s cadence, ~0.13s blink)
  let blinkAmount = 0;
  if (opts.enableBlinks !== false) {
    const cycle = 3.15 + ((seed * 37) % 100) / 100;
    const localT = ((t + (seed % 7) * 0.43) % cycle);
    const blinkDur = 0.135;
    if (localT < blinkDur) {
      const u = localT / blinkDur;
      // Quick shut, slightly softer reopen
      blinkAmount = u < 0.42 ? smoothstep(0, 0.42, u) : 1 - smoothstep(0.42, 1.0, u);
    }
  }

  return {
    breathScaleY,
    shoulderLift,
    clothSwayRad,
    clothTipSwayRad,
    headTiltRad,
    headNodRad,
    blinkAmount,
  };
}

// ============================================================================
// 4. WEIGHTFUL PHYSICAL IMPACT MOTION (ANTICIPATION -> CONTACT -> RECOIL -> SHAKE)
// ============================================================================

export type ImpactMotionOptions = {
  /** Anticipation crouch duration before impact (seconds, default 0.24s). */
  anticipationSec?: number;
  /** Recoil & camera shake decay duration after impact (seconds, default 0.36s). */
  decaySec?: number;
  /** Intensity multiplier [0..2] (default 1.0). */
  strength?: number;
  /** Camera shake amplitude in world units (default 0.065). */
  shakeAmplitude?: number;
  /** Camera shake roll amplitude in radians (default 0.011). */
  shakeRollRad?: number;
};

export type ImpactMotionSample = {
  /** Active phase label for driving pose switches or prop motion. */
  phase: "idle" | "anticipation" | "contact" | "recoil";
  /** Vertical pelvis/knee crouch offset (negative = crouched down, normalized to height). */
  crouchOffset: number;
  /** Torso squash/stretch multiplier around 1.0. */
  torsoBounceScaleY: number;
  /** Shoulder/arm anticipation coil [0..1] peaking right before strike. */
  anticipationCoil: number;
  /** Instantaneous contact drive impulse [0..1] peaking at impact frame. */
  contactImpulse: number;
  /** Decaying camera shake vector ready to pass directly into `applyCameraPose`. */
  cameraShake: CameraShakeOffset;
};

/**
 * Generates physically weighty impact choreography around `impactFrame`:
 *  - Pre-impact: smooth knee crouch & shoulder wind-up anticipation
 *  - Impact frame: sharp strike impulse + squash compression
 *  - Post-impact: damped torso bounce/recoil + decaying camera shake (~0.35s)
 */
export function sampleImpactMotion(
  frame: number,
  impactFrame: number,
  fps = 30,
  opts: ImpactMotionOptions = {},
): ImpactMotionSample {
  const dt = (frame - impactFrame) / Math.max(1, fps);
  const antSec = opts.anticipationSec ?? 0.24;
  const decaySec = opts.decaySec ?? 0.36;
  const strength = opts.strength ?? 1.0;
  const shakeAmp = (opts.shakeAmplitude ?? 0.065) * strength;
  const shakeRoll = (opts.shakeRollRad ?? 0.011) * strength;

  const zeroShake: CameraShakeOffset = { offsetX: 0, offsetY: 0, rollRad: 0 };

  if (dt < -antSec || dt > decaySec + 0.25) {
    return {
      phase: "idle",
      crouchOffset: 0,
      torsoBounceScaleY: 1,
      anticipationCoil: 0,
      contactImpulse: 0,
      cameraShake: zeroShake,
    };
  }

  // Phase 1: Anticipation crouch & wind-up before contact
  if (dt < 0) {
    const u = clamp01((dt + antSec) / antSec);
    // Ease into crouch/wind-up around u=0.68, then begin rapid downward commitment
    const coil = smoothstep(0.0, 0.7, u) * (1 - 0.25 * smoothstep(0.75, 1.0, u));
    const crouch = -0.042 * strength * Math.sin(u * Math.PI * 0.85);
    return {
      phase: "anticipation",
      crouchOffset: crouch,
      torsoBounceScaleY: 1 - 0.025 * strength * coil,
      anticipationCoil: coil,
      contactImpulse: smoothstep(0.86, 1.0, u),
      cameraShake: zeroShake,
    };
  }

  // Phase 2 & 3: Contact compression, damped torso bounce recoil, decaying camera shake
  const u = clamp01(dt / decaySec);
  const env = Math.exp(-5.4 * u) * (1 - u);
  const recoilOsc = Math.cos(dt * 34) * env;
  const crouchOffset = (-0.055 * Math.exp(-9.0 * u) + 0.022 * Math.sin(dt * 26) * env) * strength;
  const torsoBounceScaleY = 1 + (-0.06 * Math.exp(-11.0 * u) + 0.038 * recoilOsc) * strength;
  const contactImpulse = Math.exp(-14.0 * u);

  // Subtle decaying camera shake (~0.35s) with alternating polarity and organic frequency
  const shakeEnv = Math.exp(-6.2 * u) * (1 - u);
  const cameraShake: CameraShakeOffset = {
    offsetX: Math.sin(dt * 54 + 0.4) * shakeAmp * 0.72 * shakeEnv,
    offsetY: -Math.cos(dt * 47) * shakeAmp * shakeEnv,
    rollRad: Math.sin(dt * 38 + 1.1) * shakeRoll * shakeEnv,
  };

  return {
    phase: dt < 0.055 ? "contact" : "recoil",
    crouchOffset,
    torsoBounceScaleY,
    anticipationCoil: 0,
    contactImpulse,
    cameraShake,
  };
}
