/**
 * Universal Prop Socket Attachment, Wall/Actor Collision Clearance & Grounded Debris Physics
 * (`templates/shared/physics/propPhysics.ts`)
 * ------------------------------------------------------------------------------------------
 * Enforces universal physical integrity for held props, wall/ledge interactions, and spawned
 * debris/rubble across ALL Shorts — zero story-specific objects hardcoded:
 *
 *  1. Wrist/Hand Socket Attachment (`attachPropToHandSocket`, `validatePropClearance`):
 *     - Attaches held props strictly to a wrist/hand socket anchor with verified forward
 *       clearance offsets so props never clip through torsos, faces, straps, or nearby actors.
 *
 *  2. Solid Barrier / Parapet Collider Separation (`createBarrierCollider`, `resolveBarrierPropClearance`):
 *     - Keeps solid architectural walls, railings, and ledges distinct from held prop bounds
 *       so held items rest cleanly ON ledges or clear of masonry rather than slicing inside walls.
 *
 *  3. Gravity-Grounded Deterministic Debris & Rubble (`createGroundedDebrisField`, `validateDebrisGrounded`):
 *     - Pure frame-addressed `(frame, fps)` ballistic arcs, surface-normal bounces, friction slide,
 *       and slope-aligned ground rest derived strictly from `surface.getY(x, z)`.
 *     - Bans floating stationary debris disconnected from gravity or ground surfaces.
 */
import * as THREE from "three";
import { seededRng } from "../materials/proceduralPBR";
import type { GroundingSurface } from "../staging/grounding";

// ============================================================================
// 1. WRIST / HAND SOCKET PROP ATTACHMENT & EXCLUSION CAPSULE CLEARANCE
// ============================================================================

export type PropAttachmentOptions = {
  /** Forward clearance offset along socket local +Z (meters, default 0.04). */
  forwardOffset?: number;
  /** Lateral clearance offset along socket local +X (meters, default 0). */
  lateralOffset?: number;
  /** Vertical grip offset along socket local +Y (meters, default 0). */
  upOffset?: number;
  /** Local Euler orientation `[rx, ry, rz]` in radians relative to grip socket. */
  rotationEuler?: [number, number, number];
  /** Optional uniform scale. */
  scale?: number;
  /** Semantic tag recorded for automated clearance auditing. */
  propId?: string;
};

/**
 * Parents a held prop strictly onto a character's wrist/hand `gripSocket` with explicit
 * forward/lateral offsets so props move in exact lockstep with IK hands without clipping.
 */
export function attachPropToHandSocket<T extends THREE.Object3D>(
  prop: T,
  gripSocket: THREE.Object3D,
  opts: PropAttachmentOptions = {},
): T {
  const fwd = opts.forwardOffset ?? 0.04;
  const lat = opts.lateralOffset ?? 0;
  const up = opts.upOffset ?? 0;

  gripSocket.add(prop);
  prop.position.set(lat, up, fwd);
  if (opts.rotationEuler) {
    prop.rotation.set(opts.rotationEuler[0], opts.rotationEuler[1], opts.rotationEuler[2]);
  }
  if (opts.scale !== undefined) {
    prop.scale.setScalar(opts.scale);
  }
  prop.userData.attachedToGripSocket = true;
  prop.userData.propId = opts.propId ?? (prop.name || "HeldProp");
  prop.updateMatrixWorld(true);
  return prop;
}

export type ExclusionCapsule = {
  id: string;
  /** Lower endpoint of the exclusion capsule in world space (e.g., hip/base of torso or neck). */
  start: THREE.Vector3;
  /** Upper endpoint of the exclusion capsule in world space (e.g., shoulder top or crown). */
  end: THREE.Vector3;
  /** Capsule radius in meters (e.g., 0.19 for torso, 0.15 for head, 0.28 for neighbor body). */
  radius: number;
  kind?: "torso" | "head" | "strap" | "neighbor_actor";
};

export type PropClearanceViolation = {
  propId: string;
  capsuleId: string;
  kind: string;
  /** Penetration depth in meters (> 0 means prop intersects the exclusion zone). */
  penetrationMeters: number;
  /** Minimum world-space displacement vector to push the prop cleanly outside the exclusion zone. */
  recommendedPushout: THREE.Vector3;
  message: string;
};

const _tmpBox = new THREE.Box3();
const _tmpCenter = new THREE.Vector3();
const _tmpSize = new THREE.Vector3();
const _tmpAb = new THREE.Vector3();
const _tmpAp = new THREE.Vector3();
const _tmpClosest = new THREE.Vector3();
const _tmpDiff = new THREE.Vector3();

function closestPointOnSegment(
  p: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  _tmpAb.subVectors(b, a);
  const lenSq = _tmpAb.lengthSq();
  if (lenSq < 1e-8) return out.copy(a);
  _tmpAp.subVectors(p, a);
  const t = THREE.MathUtils.clamp(_tmpAp.dot(_tmpAb) / lenSq, 0, 1);
  return out.copy(a).addScaledVector(_tmpAb, t);
}

/**
 * Checks whether a held prop's world bounding box (or explicit sample points along its shaft)
 * penetrates any character torso, head/face, strap, or adjacent actor exclusion capsule.
 * Returns an empty array when clearance is clean.
 */
export function validatePropClearance(
  prop: THREE.Object3D,
  exclusionCapsules: ExclusionCapsule[],
  opts: {
    /** Extra safety skin margin (meters, default 0.015). */
    margin?: number;
    /** Optional explicit local sample points along a long prop (e.g. grip, mid, tip). */
    localSamplePoints?: THREE.Vector3[];
    /** Radius around each sample point (meters, default 0.025). */
    sampleRadius?: number;
  } = {},
): PropClearanceViolation[] {
  prop.updateMatrixWorld(true);
  const propId = String(prop.userData.propId ?? (prop.name || "HeldProp"));
  const margin = opts.margin ?? 0.015;
  const violations: PropClearanceViolation[] = [];

  // Build world sample spheres (either explicit shaft samples or 5 corners/center of world Box3)
  const samples: Array<{ pos: THREE.Vector3; rad: number }> = [];
  if (opts.localSamplePoints && opts.localSamplePoints.length > 0) {
    const r = opts.sampleRadius ?? 0.025;
    for (const lp of opts.localSamplePoints) {
      samples.push({ pos: lp.clone().applyMatrix4(prop.matrixWorld), rad: r });
    }
  } else {
    _tmpBox.setFromObject(prop);
    if (_tmpBox.isEmpty()) return violations;
    _tmpBox.getCenter(_tmpCenter);
    _tmpBox.getSize(_tmpSize);
    const r = Math.min(_tmpSize.x, _tmpSize.y, _tmpSize.z) * 0.45;
    samples.push({ pos: _tmpCenter.clone(), rad: Math.max(0.02, r) });
    // Also test axis extremities along the longest dimension (catches long poles/tools)
    if (_tmpSize.z >= _tmpSize.x && _tmpSize.z >= _tmpSize.y) {
      samples.push({ pos: new THREE.Vector3(_tmpCenter.x, _tmpCenter.y, _tmpBox.min.z + r), rad: r });
      samples.push({ pos: new THREE.Vector3(_tmpCenter.x, _tmpCenter.y, _tmpBox.max.z - r), rad: r });
    } else if (_tmpSize.x >= _tmpSize.y) {
      samples.push({ pos: new THREE.Vector3(_tmpBox.min.x + r, _tmpCenter.y, _tmpCenter.z), rad: r });
      samples.push({ pos: new THREE.Vector3(_tmpBox.max.x - r, _tmpCenter.y, _tmpCenter.z), rad: r });
    } else {
      samples.push({ pos: new THREE.Vector3(_tmpCenter.x, _tmpBox.min.y + r, _tmpCenter.z), rad: r });
      samples.push({ pos: new THREE.Vector3(_tmpCenter.x, _tmpBox.max.y - r, _tmpCenter.z), rad: r });
    }
  }

  for (const cap of exclusionCapsules) {
    let worstPen = 0;
    const worstPush = new THREE.Vector3();

    for (const s of samples) {
      closestPointOnSegment(s.pos, cap.start, cap.end, _tmpClosest);
      _tmpDiff.subVectors(s.pos, _tmpClosest);
      const dist = _tmpDiff.length();
      const minDist = cap.radius + s.rad + margin;
      if (dist < minDist) {
        const pen = minDist - dist;
        if (pen > worstPen) {
          worstPen = pen;
          if (dist > 1e-5) {
            worstPush.copy(_tmpDiff).multiplyScalar(pen / dist);
          } else {
            worstPush.set(0, 0, pen);
          }
        }
      }
    }

    if (worstPen > 0) {
      const kind = cap.kind ?? "torso";
      violations.push({
        propId,
        capsuleId: cap.id,
        kind,
        penetrationMeters: Number(worstPen.toFixed(4)),
        recommendedPushout: worstPush,
        message: `Prop "${propId}" clips into ${kind} exclusion capsule "${cap.id}" by ${(worstPen * 100).toFixed(1)} cm. Increase forward/lateral gripSocket offset or adjust IK target.`,
      });
    }
  }

  return violations;
}

// ============================================================================
// 2. SOLID WALL / BARRIER / LEDGE COLLIDER SEPARATION FOR HELD PROPS
// ============================================================================

export type BarrierCollider = {
  id: string;
  /** World-space solid volume of the wall, parapet, railing, or furniture block. */
  bounds: THREE.Box3;
  /** Optional outward normal pointing toward the actor's side (used for pushout clearance). */
  actorSideNormal: THREE.Vector3;
  /** Optional top ledge surface Y (defaults to `bounds.max.y`) where resting props sit cleanly. */
  ledgeTopY: number;
};

/**
 * Registers a solid wall, parapet, railing, or ledge collider from world bounds or a Three.js mesh.
 */
export function createBarrierCollider(
  id: string,
  source: THREE.Box3 | THREE.Object3D,
  actorSideNormal: THREE.Vector3 = new THREE.Vector3(0, 0, 1),
  ledgeTopYOverride?: number,
): BarrierCollider {
  const bounds =
    source instanceof THREE.Box3
      ? source.clone()
      : new THREE.Box3().setFromObject(source);
  return {
    id,
    bounds,
    actorSideNormal: actorSideNormal.clone().normalize(),
    ledgeTopY: ledgeTopYOverride ?? bounds.max.y,
  };
}

export type BarrierClearanceResult = {
  /** True when the prop originally intersected at least one solid barrier collider. */
  clipped: boolean;
  /** World-space correction vector that lifts the prop onto the ledge OR clears it out of the wall. */
  correctionOffset: THREE.Vector3;
  /** Resolution mode chosen (`"rest_on_ledge"` when near top surface, `"push_clear"` against wall face). */
  resolution: "none" | "rest_on_ledge" | "push_clear";
  collidedBarrierIds: string[];
};

/**
 * Tests a held prop's world bounding box against all architectural barrier colliders and
 * returns an exact corrective offset so held items rest cleanly ON top of ledges/parapets
 * or remain CLEAR OF solid masonry rather than slicing inside walls.
 */
export function resolveBarrierPropClearance(
  propOrBox: THREE.Object3D | THREE.Box3,
  colliders: BarrierCollider[],
  opts: {
    /** Extra clearance skin above ledge or off wall face (meters, default 0.025). */
    clearanceMargin?: number;
    /** Max vertical depth below `ledgeTopY` that prefers lifting ONTO the ledge instead of pushing back (default 0.24 m). */
    ledgeSnapThreshold?: number;
    /** If true and `propOrBox` is an Object3D, applies the world-space offset immediately to `prop.position`. */
    applyCorrection?: boolean;
  } = {},
): BarrierClearanceResult {
  const margin = opts.clearanceMargin ?? 0.025;
  const ledgeSnap = opts.ledgeSnapThreshold ?? 0.24;

  const propBox =
    propOrBox instanceof THREE.Box3
      ? propOrBox.clone()
      : new THREE.Box3().setFromObject(propOrBox);

  const totalOffset = new THREE.Vector3();
  const collidedIds: string[] = [];
  let resolution: "none" | "rest_on_ledge" | "push_clear" = "none";

  if (propBox.isEmpty()) {
    return { clipped: false, correctionOffset: totalOffset, resolution, collidedBarrierIds: collidedIds };
  }

  for (const col of colliders) {
    const expanded = col.bounds.clone().expandByScalar(margin * 0.5);
    if (!propBox.intersectsBox(expanded)) continue;

    collidedIds.push(col.id);
    const depthBelowLedge = col.ledgeTopY + margin - propBox.min.y;
    const propCenterY = (propBox.min.y + propBox.max.y) * 0.5;

    if (depthBelowLedge > 0 && depthBelowLedge <= ledgeSnap && propCenterY >= col.ledgeTopY - ledgeSnap * 0.85) {
      // Rest cleanly ON TOP of the parapet/ledge surface
      totalOffset.y = Math.max(totalOffset.y, depthBelowLedge);
      resolution = "rest_on_ledge";
    } else {
      // Push cleanly clear along the barrier's actorSideNormal
      const n = col.actorSideNormal;
      const pushDistX =
        n.x > 0.5
          ? col.bounds.max.x + margin - propBox.min.x
          : n.x < -0.5
            ? propBox.max.x - (col.bounds.min.x - margin)
            : 0;
      const pushDistZ =
        n.z > 0.5
          ? col.bounds.max.z + margin - propBox.min.z
          : n.z < -0.5
            ? propBox.max.z - (col.bounds.min.z - margin)
            : 0;
      const pushDist = Math.max(0.02, Math.abs(pushDistX) + Math.abs(pushDistZ));
      totalOffset.addScaledVector(n, pushDist);
      if (resolution === "none") resolution = "push_clear";
    }
  }

  if (collidedIds.length > 0 && opts.applyCorrection && !(propOrBox instanceof THREE.Box3)) {
    propOrBox.position.add(totalOffset);
    propOrBox.updateMatrixWorld(true);
  }

  return {
    clipped: collidedIds.length > 0,
    correctionOffset: totalOffset,
    resolution,
    collidedBarrierIds: collidedIds,
  };
}

// ============================================================================
// 3. GRAVITY-GROUNDED DETERMINISTIC DEBRIS / RUBBLE PHYSICS CONTROLLER
// ============================================================================

export type GroundedDebrisOptions = {
  /** Number of rubble/debris chunks (default 28). */
  count?: number;
  /** Exact frame when debris burst/collapse begins (set `<= 0` for pre-settled static rubble). */
  triggerFrame: number;
  /** World-space origin of collapse/breach/impact. */
  origin: THREE.Vector3;
  /** Initial scatter radius around origin `[rx, ry, rz]` (meters, default `[1.4, 0.8, 1.4]`). */
  spawnSpread?: [number, number, number];
  /** Initial horizontal burst speed range `[min, max]` m/s (default `[1.2, 4.6]`). */
  horizontalSpeedRange?: [number, number];
  /** Initial upward ejection velocity range `[min, max]` m/s (default `[1.0, 4.2]`). */
  upwardSpeedRange?: [number, number];
  /** Chunk radius range `[min, max]` in meters (default `[0.09, 0.28]`). */
  chunkRadiusRange?: [number, number];
  /** Gravitational acceleration (m/s^2, default 9.81). */
  gravity?: number;
  /** Bounce coefficient of restitution `[0..0.6]` (default 0.28 — heavy rock/timber thud). */
  restitution?: number;
  /** Material applied to the instanced sculpted debris geometry. */
  material: THREE.Material;
  /** Optional custom debris geometry (defaults to faceted organic beveled rock/block geometry). */
  geometry?: THREE.BufferGeometry;
  seed?: number;
};

type DebrisChunkState = {
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  sx: number;
  sy: number;
  sz: number;
  rx0: number;
  ry0: number;
  rz0: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  delaySec: number;
};

export type GroundedDebrisField = {
  mesh: THREE.InstancedMesh;
  /** Deterministically advances every debris chunk under gravity, bounce, and ground rest. */
  update: (frame: number, fps?: number) => void;
  /** Returns current world centers & resting heights for automated grounding validation. */
  sampleWorldStates: (frame: number, fps?: number) => Array<{ position: THREE.Vector3; radius: number; settled: boolean }>;
  dispose: () => void;
};

/** Builds an organic chipped rubble chunk geometry (not a primitive raw cube or smooth sphere). */
function createOrganicRubbleGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1.0, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const rng = seededRng(seed);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Deterministic vertex perturbation keyed by direction so shared vertices stay welded
    const key = Math.sin(v.x * 19.3 + v.y * 31.7 + v.z * 47.1 + seed) * 0.5 + 0.5;
    const scale = 0.78 + key * 0.34 + (rng() - 0.5) * 0.04;
    v.multiplyScalar(scale);
    v.y *= 0.72; // natural flatter rubble resting aspect
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a deterministic, pure frame-addressed instanced debris/rubble field governed by
 * real gravity, surface-normal bounce damping, and exact `surface.getY(x, z)` ground resting.
 * Strictly prevents floating stationary debris hovering above terrain/floors.
 */
export function createGroundedDebrisField(
  surface: GroundingSurface,
  opts: GroundedDebrisOptions,
): GroundedDebrisField {
  const count = Math.max(1, Math.round(opts.count ?? 28));
  const seed = opts.seed ?? 919;
  const rng = seededRng(seed);
  const g = Math.max(1.0, opts.gravity ?? 9.81);
  const e = THREE.MathUtils.clamp(opts.restitution ?? 0.28, 0.05, 0.6);
  const [spX, spY, spZ] = opts.spawnSpread ?? [1.4, 0.8, 1.4];
  const [hMin, hMax] = opts.horizontalSpeedRange ?? [1.2, 4.6];
  const [uMin, uMax] = opts.upwardSpeedRange ?? [1.0, 4.2];
  const [rMin, rMax] = opts.chunkRadiusRange ?? [0.09, 0.28];

  const ownedGeo = !opts.geometry;
  const geometry = opts.geometry ?? createOrganicRubbleGeometry(seed + 17);
  const mesh = new THREE.InstancedMesh(geometry, opts.material, count);
  mesh.name = "GroundedDebrisField";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const chunks: DebrisChunkState[] = [];
  for (let i = 0; i < count; i++) {
    const ang = rng() * Math.PI * 2;
    const hSpd = hMin + rng() * (hMax - hMin);
    const rad = rMin + rng() * (rMax - rMin);
    const x0 = opts.origin.x + (rng() * 2 - 1) * spX;
    const z0 = opts.origin.z + (rng() * 2 - 1) * spZ;
    const groundAtOrigin = surface.getY(x0, z0);
    // Guarantee spawn starts on or above local ground plane
    const y0 = Math.max(groundAtOrigin + rad * 0.68, opts.origin.y + rng() * spY);

    chunks.push({
      x0,
      y0,
      z0,
      vx: Math.cos(ang) * hSpd,
      vy: uMin + rng() * (uMax - uMin),
      vz: Math.sin(ang) * hSpd,
      radius: rad,
      sx: rad * (0.85 + rng() * 0.45),
      sy: rad * (0.65 + rng() * 0.35),
      sz: rad * (0.85 + rng() * 0.45),
      rx0: rng() * Math.PI * 2,
      ry0: rng() * Math.PI * 2,
      rz0: rng() * Math.PI * 2,
      spinX: (rng() * 2 - 1) * 7.5,
      spinY: (rng() * 2 - 1) * 6.5,
      spinZ: (rng() * 2 - 1) * 7.5,
      delaySec: rng() * 0.14,
    });
  }

  const evalChunk = (c: DebrisChunkState, dtRaw: number) => {
    const dt = Math.max(0, dtRaw - c.delaySec);
    // Pre-trigger settled or hidden: clamp cleanly onto ground at origin so nothing floats
    if (dtRaw < 0) {
      const gy = surface.getY(c.x0, c.z0);
      return {
        x: c.x0,
        y: gy + c.sy * 0.62,
        z: c.z0,
        rx: 0,
        ry: c.ry0,
        rz: 0,
        settled: true,
        visible: false,
      };
    }

    // Solve deterministic analytical ballistic flight + up to 2 damped ground bounces + friction slide
    const airDrag = 0.25;
    const horizFactor = (tSec: number) => (1 - Math.exp(-airDrag * tSec)) / airDrag;

    // Estimate first impact time against ground plane along trajectory
    const gStart = surface.getY(c.x0, c.z0) + c.sy * 0.62;
    const h0 = Math.max(0, c.y0 - gStart);
    const tHit1 = (c.vy + Math.sqrt(Math.max(0, c.vy * c.vy + 2 * g * h0))) / g;

    let x: number;
    let y: number;
    let z: number;
    let settled = false;
    let rotScale = 1.0;

    if (dt < tHit1) {
      const hf = horizFactor(dt);
      x = c.x0 + c.vx * hf;
      z = c.z0 + c.vz * hf;
      const gy = surface.getY(x, z) + c.sy * 0.62;
      y = Math.max(gy, c.y0 + c.vy * dt - 0.5 * g * dt * dt);
    } else {
      // Bounce 1
      const hf1 = horizFactor(tHit1);
      const x1 = c.x0 + c.vx * hf1;
      const z1 = c.z0 + c.vz * hf1;
      const vx1 = c.vx * Math.exp(-airDrag * tHit1) * 0.58;
      const vz1 = c.vz * Math.exp(-airDrag * tHit1) * 0.58;
      const vyImpact = Math.sqrt(c.vy * c.vy + 2 * g * h0);
      const vy1 = vyImpact * e;
      const tBounce1 = (2 * vy1) / g;
      const dt1 = dt - tHit1;

      if (dt1 < tBounce1 && vy1 > 0.35) {
        x = x1 + vx1 * dt1;
        z = z1 + vz1 * dt1;
        const gy = surface.getY(x, z) + c.sy * 0.62;
        y = Math.max(gy, gy + vy1 * dt1 - 0.5 * g * dt1 * dt1);
        rotScale = 0.45;
      } else {
        // Post-bounce ground friction slide coming cleanly to rest ON `surface.getY(x, z)`
        const dtSlide = Math.max(0, dt1 - (vy1 > 0.35 ? tBounce1 : 0));
        const slideDrag = 4.2;
        const sf = (1 - Math.exp(-slideDrag * dtSlide)) / slideDrag;
        const x2 = x1 + vx1 * (vy1 > 0.35 ? tBounce1 : 0);
        const z2 = z1 + vz1 * (vy1 > 0.35 ? tBounce1 : 0);
        x = x2 + vx1 * 0.35 * sf;
        z = z2 + vz1 * 0.35 * sf;
        y = surface.getY(x, z) + c.sy * 0.62;
        settled = true;
        rotScale = 0.0;
      }
    }

    const spinT = settled ? tHit1 * 1.15 : dt * rotScale + tHit1 * (1 - rotScale);
    return {
      x,
      y,
      z,
      rx: settled ? 0 : c.rx0 + c.spinX * spinT,
      ry: c.ry0 + c.spinY * spinT,
      rz: settled ? 0 : c.rz0 + c.spinZ * spinT,
      settled,
      visible: true,
    };
  };

  const dummy = new THREE.Object3D();
  const upY = new THREE.Vector3(0, 1, 0);
  const qSlope = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const eSpin = new THREE.Euler();

  const update = (frame: number, fps = 30) => {
    const dtRaw = (frame - opts.triggerFrame) / Math.max(1, fps);
    for (let i = 0; i < count; i++) {
      const c = chunks[i];
      const st = evalChunk(c, dtRaw);
      if (!st.visible) {
        dummy.position.set(st.x, st.y, st.z);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      dummy.position.set(st.x, st.y, st.z);
      if (st.settled) {
        // Align resting rubble flush with local ground slope
        const n = surface.getNormal(st.x, st.z);
        qSlope.setFromUnitVectors(upY, n);
        qSpin.setFromAxisAngle(upY, st.ry);
        dummy.quaternion.copy(qSlope).multiply(qSpin);
      } else {
        eSpin.set(st.rx, st.ry, st.rz);
        dummy.quaternion.setFromEuler(eSpin);
      }
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    mesh,
    update,
    sampleWorldStates(frame: number, fps = 30) {
      const dtRaw = (frame - opts.triggerFrame) / Math.max(1, fps);
      return chunks.map((c) => {
        const st = evalChunk(c, dtRaw);
        return {
          position: new THREE.Vector3(st.x, st.y, st.z),
          radius: c.sy * 0.62,
          settled: st.settled,
        };
      });
    },
    dispose() {
      if (ownedGeo) geometry.dispose();
    },
  };
}

export type DebrisGroundingReport = {
  ok: boolean;
  floatingIndices: number[];
  maxGapMeters: number;
  warnings: string[];
};

/**
 * Audits static or settled debris/rubble items against `surface.getY(x, z)` and flags any
 * chunk hovering stationary above the ground plane (banned floating debris defect).
 */
export function validateDebrisGrounded(
  items: Array<{ position: THREE.Vector3; radius: number; settled?: boolean }>,
  surface: GroundingSurface,
  maxAllowedGapMeters = 0.06,
): DebrisGroundingReport {
  const floatingIndices: number[] = [];
  let maxGap = 0;

  items.forEach((item, idx) => {
    if (item.settled === false) return; // actively flying ballistic debris allowed
    const groundY = surface.getY(item.position.x, item.position.z);
    const bottomY = item.position.y - item.radius;
    const gap = bottomY - groundY;
    if (gap > maxGap) maxGap = gap;
    if (gap > maxAllowedGapMeters) {
      floatingIndices.push(idx);
    }
  });

  const warnings: string[] = [];
  if (floatingIndices.length > 0) {
    warnings.push(
      `Detected ${floatingIndices.length} floating stationary debris chunk(s) up to ${(maxGap * 100).toFixed(1)} cm above surface.getY(x, z). Route all debris through createGroundedDebrisField.`,
    );
  }

  return {
    ok: floatingIndices.length === 0,
    floatingIndices,
    maxGapMeters: Number(maxGap.toFixed(4)),
    warnings,
  };
}
