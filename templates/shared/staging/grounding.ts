/**
 * Universal Grounding Contract, Feathered AO Contact Shadows & Anti-Tangent Staging
 * ---------------------------------------------------------------------------------
 * Enforces three universal physical staging guarantees across every 3D animated short:
 *  1. Single shared `getSurfaceY(x, z)` height contract per scene — every character foot
 *     pivot, prop base, impact FX origin, and ground decal derives its Y coordinate from
 *     the same height function (zero floating/sinking independent magic Y values).
 *  2. Automatic slope-aligned feathered ambient-occlusion contact shadows beneath every
 *     grounded character foot/sole and heavy prop so subjects carry physical weight.
 *  3. Screen-space anti-tangent framing detector that flags bright fixtures, light orbs,
 *     or vertical background poles intersecting directly behind a character's head silhouette.
 */
import * as THREE from "three";
import { NOINK_LAYER } from "../materials/proceduralPBR";

export type SurfaceHeightFn = (x: number, z: number) => number;

export type GroundingSurface = {
  /** Authoritative ground height Y at world (x, z). */
  getY: SurfaceHeightFn;
  /** Outward unit surface normal at world (x, z), derived via central finite differences. */
  getNormal: (x: number, z: number, out?: THREE.Vector3) => THREE.Vector3;
  /** Convenience helper returning world position `(x, getY(x, z) + yOffset, z)`. */
  getPoint: (x: number, z: number, yOffset?: number, out?: THREE.Vector3) => THREE.Vector3;
};

/**
 * Wraps a scene's single shared `getSurfaceY(x, z)` function into a `GroundingSurface`
 * providing exact height queries and slope normals for alignment.
 */
export function createSurfaceSampler(
  getSurfaceY: SurfaceHeightFn,
  sampleEps = 0.08,
): GroundingSurface {
  const eps = Math.max(1e-3, sampleEps);
  return {
    getY: getSurfaceY,
    getNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
      const hL = getSurfaceY(x - eps, z);
      const hR = getSurfaceY(x + eps, z);
      const hD = getSurfaceY(x, z - eps);
      const hU = getSurfaceY(x, z + eps);
      const dYdX = (hR - hL) / (2 * eps);
      const dYdZ = (hU - hD) / (2 * eps);
      return out.set(-dYdX, 1, -dYdZ).normalize();
    },
    getPoint(x: number, z: number, yOffset = 0, out = new THREE.Vector3()): THREE.Vector3 {
      return out.set(x, getSurfaceY(x, z) + yOffset, z);
    },
  };
}

// ============================================================================
// FEATHERED AMBIENT-OCCLUSION CONTACT SHADOW DECALS
// ============================================================================

let cachedContactShadowTex: THREE.CanvasTexture | null = null;

/**
 * Generates a soft feathered elliptical AO contact shadow texture (dark inner core
 * transitioning smoothly to transparent feathered penumbra — never a hard black oval).
 */
export function createContactShadowTexture(size = 256): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CanvasRenderingContext2D unavailable for contact shadow texture");

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x - half) / half, (y - half) / half);
      // Core tight contact occlusion + wider soft ambient penumbra
      const core = Math.exp(-Math.pow(r / 0.34, 2)) * 0.72;
      const penumbra = Math.exp(-Math.pow(r / 0.66, 2)) * 0.42;
      const edge = r >= 1 ? 0 : 1 - Math.pow(Math.max(0, (r - 0.65) / 0.35), 2);
      const alpha = Math.min(1, Math.max(0, (core + penumbra) * edge));
      const idx = (y * size + x) * 4;
      d[idx] = 8;
      d[idx + 1] = 10;
      d[idx + 2] = 18;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cachedContactShadowTex = tex;
  return tex;
}

export type ContactShadowOptions = {
  /** Shadow width along local X (meters). */
  radiusX?: number;
  /** Shadow depth along local Z (meters). */
  radiusZ?: number;
  /** Peak opacity [0..1] (default 0.62 — clearly visible grounding weight without harsh edge). */
  opacity?: number;
  /** Tint color (default deep cool charcoal "#070912"). */
  color?: THREE.ColorRepresentation;
  /** Vertical clearance above surface (meters) to avoid z-fighting (default 0.008). */
  lift?: number;
};

const UP_Z = new THREE.Vector3(0, 0, 1);
const UP_Y = new THREE.Vector3(0, 1, 0);

/**
 * Creates a slope-alignable feathered AO contact shadow mesh placed on `NOINK_LAYER`
 * (`userData.noInk = true`) with polygonOffset enabled so it never z-fights or receives ink.
 */
export function createContactShadowMesh(opts: ContactShadowOptions = {}): THREE.Mesh {
  const rx = opts.radiusX ?? 0.42;
  const rz = opts.radiusZ ?? 0.34;
  const mat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    color: new THREE.Color(opts.color ?? "#070912"),
    transparent: true,
    opacity: opts.opacity ?? 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), mat);
  mesh.name = "ContactShadowAO";
  mesh.renderOrder = 2;
  mesh.layers.set(NOINK_LAYER);
  mesh.userData.noInk = true;
  mesh.userData.contactShadowLift = opts.lift ?? 0.008;
  // Default flat on XZ plane (+Y normal)
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** Positions and aligns a contact shadow decal cleanly to `surface` at `(x, z)`. */
export function alignContactShadowToSurface(
  shadowMesh: THREE.Mesh,
  surface: GroundingSurface,
  x: number,
  z: number,
  yawRad = 0,
): void {
  const lift = (shadowMesh.userData.contactShadowLift as number | undefined) ?? 0.008;
  const normal = surface.getNormal(x, z);
  const y = surface.getY(x, z);

  shadowMesh.position.set(x + normal.x * lift, y + normal.y * lift, z + normal.z * lift);

  // Align plane's +Z face to the surface normal, then twist around normal by yawRad
  const qAlign = new THREE.Quaternion().setFromUnitVectors(UP_Z, normal);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(normal, yawRad);
  shadowMesh.quaternion.copy(qYaw).multiply(qAlign);
}

export type GroundObjectOptions = {
  /** Vertical offset from surface height to the object's local pivot (0 if pivot is at sole/base). */
  pivotOffsetY?: number;
  /** Align object's local +Y axis to the surface slope normal (ideal for wheeled props / crates). */
  alignToSlope?: boolean;
  /** Preserve yaw around world/surface up when aligning. */
  yawRad?: number;
  /** Attach and position a feathered AO contact shadow beneath the grounded object (default true). */
  contactShadow?: boolean | ContactShadowOptions;
  /** Parent container where the contact shadow mesh should be added (defaults to `object.parent`). */
  shadowParent?: THREE.Object3D;
};

/**
 * Grounds any character or prop onto `surface` using the shared `getSurfaceY(x, z)` contract
 * and automatically attaches/updates a slope-aligned feathered AO contact shadow underneath.
 */
export function groundObject(
  object: THREE.Object3D,
  surface: GroundingSurface,
  x: number,
  z: number,
  opts: GroundObjectOptions = {},
): { y: number; normal: THREE.Vector3; shadow: THREE.Mesh | null } {
  const y = surface.getY(x, z);
  const normal = surface.getNormal(x, z);
  const offsetY = opts.pivotOffsetY ?? 0;

  object.position.set(x, y + offsetY, z);

  if (opts.alignToSlope) {
    const qSlope = new THREE.Quaternion().setFromUnitVectors(UP_Y, normal);
    if (opts.yawRad !== undefined) {
      const qYaw = new THREE.Quaternion().setFromAxisAngle(UP_Y, opts.yawRad);
      object.quaternion.copy(qSlope).multiply(qYaw);
    } else {
      object.quaternion.copy(qSlope);
    }
  } else if (opts.yawRad !== undefined) {
    object.rotation.y = opts.yawRad;
  }

  let shadow: THREE.Mesh | null = (object.userData.contactShadowMesh as THREE.Mesh | undefined) ?? null;
  if (opts.contactShadow !== false) {
    const shadowOpts = typeof opts.contactShadow === "object" ? opts.contactShadow : {};
    if (!shadow) {
      shadow = createContactShadowMesh(shadowOpts);
      object.userData.contactShadowMesh = shadow;
      const host = opts.shadowParent ?? object.parent;
      if (host) host.add(shadow);
    }
    alignContactShadowToSurface(shadow, surface, x, z, opts.yawRad ?? object.rotation.y);
  }

  return { y, normal, shadow };
}

export type ContactPointSpec = {
  /** Local XZ offset from the subject's root (rotated by subject yaw). */
  localOffsetX: number;
  localOffsetZ: number;
  radiusX?: number;
  radiusZ?: number;
  opacity?: number;
};

/**
 * Grounds a multi-contact subject (e.g., left foot + right foot + planted tool/prop base)
 * by deriving root height from the shared `surface` and placing individual slope-aligned
 * feathered AO contact decals under every contact point.
 */
export function groundMultiPoint(
  subject: THREE.Object3D,
  surface: GroundingSurface,
  x: number,
  z: number,
  contacts: ContactPointSpec[],
  opts: { yawRad?: number; pivotOffsetY?: number; shadowParent?: THREE.Object3D } = {},
): THREE.Mesh[] {
  const yaw = opts.yawRad ?? subject.rotation.y;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  // Use lowest supporting contact Y so neither foot hovers above a slight slope
  let baseY = surface.getY(x, z);
  const worldContacts = contacts.map((c) => {
    const wx = x + c.localOffsetX * cos + c.localOffsetZ * sin;
    const wz = z - c.localOffsetX * sin + c.localOffsetZ * cos;
    const wy = surface.getY(wx, wz);
    baseY = Math.min(baseY, wy);
    return { wx, wz, spec: c };
  });

  subject.position.set(x, baseY + (opts.pivotOffsetY ?? 0), z);
  if (opts.yawRad !== undefined) subject.rotation.y = opts.yawRad;

  let existing = (subject.userData.multiContactShadows as THREE.Mesh[] | undefined) ?? [];
  const host = opts.shadowParent ?? subject.parent;

  while (existing.length < worldContacts.length) {
    const spec = worldContacts[existing.length].spec;
    const m = createContactShadowMesh({
      radiusX: spec.radiusX ?? 0.24,
      radiusZ: spec.radiusZ ?? 0.2,
      opacity: spec.opacity ?? 0.62,
    });
    if (host) host.add(m);
    existing.push(m);
  }
  subject.userData.multiContactShadows = existing;

  worldContacts.forEach((wc, i) => {
    existing[i].visible = true;
    alignContactShadowToSurface(existing[i], surface, wc.wx, wc.wz, yaw);
  });
  for (let i = worldContacts.length; i < existing.length; i++) {
    existing[i].visible = false;
  }

  return existing.slice(0, worldContacts.length);
}

// ============================================================================
// ANTI-TANGENT HEAD SILHOUETTE STAGING CHECKER
// ============================================================================

export type SubjectHeadSpec = {
  id: string;
  /** World-space center of the character's head. */
  headCenter: THREE.Vector3;
  /** World-space head radius in meters (default 0.24). */
  headRadius?: number;
};

export type BackgroundFixtureSpec = {
  id: string;
  /** World-space center of a bright fixture/light OR base of a vertical pole/column. */
  position: THREE.Vector3;
  /** Optional world-space top of a vertical pole/post/mast (checks entire vertical segment). */
  topPosition?: THREE.Vector3;
  /** Visual clearance radius in meters (default 0.22). */
  radius?: number;
  kind?: "light_fixture" | "vertical_pole" | "landmark";
};

export type TangentViolation = {
  subjectId: string;
  fixtureId: string;
  kind: string;
  /** Normalized screen-space distance (in NDC units) between head center and fixture. */
  ndcDistance: number;
  /** Minimum safe NDC separation required. */
  requiredSeparation: number;
  /** Recommended horizontal NDC nudge direction (+1 right, -1 left) for the fixture or camera. */
  recommendedShiftSign: 1 | -1;
  message: string;
};

function projectToNdc(p: THREE.Vector3, camera: THREE.Camera): THREE.Vector3 {
  return p.clone().project(camera);
}

function pointToSegmentDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { dist: number; closestX: number; closestY: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq)) : 0;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return { dist: Math.hypot(px - cx, py - cy), closestX: cx, closestY: cy };
}

/**
 * Checks whether any bright background fixture or vertical structural pole projects
 * directly behind a character's head silhouette (a classic visual tangent defect).
 *
 * Returns an array of violations (empty array = clean silhouette framing).
 */
export function checkHeadTangents(
  camera: THREE.PerspectiveCamera,
  subjects: SubjectHeadSpec[],
  fixtures: BackgroundFixtureSpec[],
  opts: {
    /** Extra safety margin in NDC units around the head radius (default 0.055). */
    marginNdc?: number;
    /** Aspect ratio (width / height, default 9 / 16 for vertical Shorts). */
    aspect?: number;
  } = {},
): TangentViolation[] {
  camera.updateMatrixWorld();
  const margin = opts.marginNdc ?? 0.055;
  const aspect = opts.aspect ?? camera.aspect ?? 9 / 16;
  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const camPos = camera.position;
  const violations: TangentViolation[] = [];

  for (const subj of subjects) {
    const headNdc = projectToNdc(subj.headCenter, camera);
    // Skip subjects behind camera or outside frame
    if (headNdc.z < -1 || headNdc.z > 1 || Math.abs(headNdc.x) > 1.15 || Math.abs(headNdc.y) > 1.15) {
      continue;
    }
    const headRadWorld = subj.headRadius ?? 0.24;
    const headEdgeNdc = projectToNdc(
      subj.headCenter.clone().addScaledVector(camRight, headRadWorld),
      camera,
    );
    const headRadNdc = Math.max(0.03, Math.hypot((headEdgeNdc.x - headNdc.x) * aspect, headEdgeNdc.y - headNdc.y));
    const headDist = camPos.distanceTo(subj.headCenter);

    for (const fix of fixtures) {
      const fixDist = camPos.distanceTo(fix.position);
      // Only flag fixtures BEHIND the subject's head
      if (fixDist <= headDist + 0.15) continue;

      const fixRadWorld = fix.radius ?? 0.22;
      const fixNdc = projectToNdc(fix.position, camera);
      if (fixNdc.z < -1 || fixNdc.z > 1) continue;

      const fixEdgeNdc = projectToNdc(
        fix.position.clone().addScaledVector(camRight, fixRadWorld),
        camera,
      );
      const fixRadNdc = Math.max(0.015, Math.hypot((fixEdgeNdc.x - fixNdc.x) * aspect, fixEdgeNdc.y - fixNdc.y));

      let distAspect: number;
      let closestX: number;
      if (fix.topPosition) {
        const topNdc = projectToNdc(fix.topPosition, camera);
        const seg = pointToSegmentDist2D(
          headNdc.x * aspect,
          headNdc.y,
          fixNdc.x * aspect,
          fixNdc.y,
          topNdc.x * aspect,
          topNdc.y,
        );
        distAspect = seg.dist;
        closestX = seg.closestX / Math.max(1e-4, aspect);
      } else {
        distAspect = Math.hypot((fixNdc.x - headNdc.x) * aspect, fixNdc.y - headNdc.y);
        closestX = fixNdc.x;
      }

      const required = headRadNdc + fixRadNdc + margin;
      if (distAspect < required) {
        const shiftSign: 1 | -1 = closestX >= headNdc.x ? 1 : -1;
        violations.push({
          subjectId: subj.id,
          fixtureId: fix.id,
          kind: fix.kind ?? (fix.topPosition ? "vertical_pole" : "light_fixture"),
          ndcDistance: Number(distAspect.toFixed(4)),
          requiredSeparation: Number(required.toFixed(4)),
          recommendedShiftSign: shiftSign,
          message: `Head tangent detected: background ${fix.kind ?? "fixture"} "${fix.id}" intersects behind subject "${subj.id}" head silhouette (sep ${distAspect.toFixed(3)} < ${required.toFixed(3)}). Shift fixture or camera ${shiftSign > 0 ? "right" : "left"}.`,
        });
      }
    }
  }

  return violations;
}
