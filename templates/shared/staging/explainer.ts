/**
 * Universal Visual Explainer & Cutaway Beat Standard (`templates/shared/staging/explainer.ts`)
 * --------------------------------------------------------------------------------------------
 * Enforces visual storytelling clarity whenever a Short's narration explains spatial layout,
 * distances, routes, structural mechanics, or unseen concurrent action:
 *
 *  1. Explainer Beat Budget Rule (`validateExplainerBeatBudget`):
 *     - Requires at least 1 dedicated visual explainer / cutaway shot for narratives >= 45 s
 *       and at least 2 for narratives >= 75 s (or whenever narration explains distance, layout,
 *       or mechanical/tactical causality).
 *
 *  2. Offline Procedural Schematic / Cutaway Card Builder (`createSchematicExplainerCard`):
 *     - Generates clean, high-contrast vector schematic textures (`route_map`, `cross_section`,
 *       `mechanical_callout`) completely offline on HTML Canvas with deterministic animated
 *       progress `[0..1]` — zero external URLs and zero hardcoded story assets.
 */
import * as THREE from "three";
import { NOINK_LAYER } from "../materials/proceduralPBR";

export type ExplainerShotKind =
  | "narrative"
  | "explainer_map"
  | "explainer_cross_section"
  | "explainer_mechanical"
  | "cutaway";

export type NarrativeShotMeta = {
  id: string | number;
  startSec: number;
  endSec: number;
  kind?: ExplainerShotKind;
  /** Optional hint noting that this beat's narration describes distance, layout, or mechanics. */
  explainsLayoutOrMechanics?: boolean;
};

export type ExplainerBudgetReport = {
  ok: boolean;
  totalDurationSec: number;
  requiredExplainerShots: number;
  actualExplainerShots: number;
  explainerShotIds: Array<string | number>;
  warnings: string[];
};

const EXPLAINER_KINDS = new Set<ExplainerShotKind>([
  "explainer_map",
  "explainer_cross_section",
  "explainer_mechanical",
  "cutaway",
]);

/**
 * Validates that every 45–90s+ narrative includes dedicated visual explainer / cutaway beats
 * (top-down schematic/route map, cross-section diagram, or mechanical close-up) rather than
 * relying solely on talking-head or repetitive exterior angles while narration explains layout
 * or mechanics.
 */
export function validateExplainerBeatBudget(
  shots: NarrativeShotMeta[],
  totalDurationSec?: number,
): ExplainerBudgetReport {
  const dur =
    totalDurationSec ??
    shots.reduce((acc, s) => Math.max(acc, s.endSec), 0);

  const explainerIds = shots
    .filter((s) => s.kind !== undefined && EXPLAINER_KINDS.has(s.kind))
    .map((s) => s.id);

  const mechanicsBeats = shots.filter((s) => s.explainsLayoutOrMechanics === true).length;

  let required = 0;
  if (dur >= 75) {
    required = 2;
  } else if (dur >= 45 || mechanicsBeats >= 1) {
    required = 1;
  }

  const warnings: string[] = [];
  if (explainerIds.length < required) {
    warnings.push(
      `Visual explainer beat deficit: ${dur.toFixed(1)}s narrative has ${explainerIds.length} explainer/cutaway shot(s), but requires >= ${required} (e.g., top-down route/layout map, architectural cross-section diagram, or mechanical close-up cutaway).`,
    );
  }

  return {
    ok: warnings.length === 0,
    totalDurationSec: Number(dur.toFixed(2)),
    requiredExplainerShots: required,
    actualExplainerShots: explainerIds.length,
    explainerShotIds: explainerIds,
    warnings,
  };
}

// ============================================================================
// UNIVERSAL OFFLINE SCHEMATIC / ROUTE MAP / CROSS-SECTION EXPLAINER RENDERER
// ============================================================================

export type SchematicNode = {
  /** Normalized position [0..1] across schematic canvas width & height. */
  x: number;
  y: number;
  label: string;
  color?: string;
  radiusPx?: number;
  emphasis?: boolean;
};

export type SchematicRoute = {
  points: Array<[number, number]>;
  color?: string;
  dashed?: boolean;
  label?: string;
  arrowAtEnd?: boolean;
};

export type SchematicExplainerSpec = {
  mode: "route_map" | "cross_section" | "mechanical_callout";
  title?: string;
  subtitle?: string;
  nodes: SchematicNode[];
  routes?: SchematicRoute[];
  /** Optional subtle grid/contour palette. */
  theme?: {
    paperBg?: string;
    gridColor?: string;
    inkColor?: string;
    accentColor?: string;
  };
};

export type SchematicCardHandle = {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  /** Redraws schematic deterministically at normalized reveal progress `u in [0..1]`. */
  update: (progress01: number) => void;
  dispose: () => void;
};

/**
 * Draws a crisp, universal vector schematic diagram (top-down route map, cross-section, or
 * mechanical callout) onto Canvas2D at deterministic reveal progress `u in [0..1]`.
 */
export function drawSchematicDiagram2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: SchematicExplainerSpec,
  progress01 = 1,
): void {
  const u = Math.max(0, Math.min(1, progress01));
  const bg = spec.theme?.paperBg ?? "#151b28";
  const grid = spec.theme?.gridColor ?? "rgba(150, 180, 220, 0.14)";
  const ink = spec.theme?.inkColor ?? "#edf2fa";
  const accent = spec.theme?.accentColor ?? "#f4a950";

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural / cartographic grid
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1.25;
  const step = Math.max(32, Math.round(Math.min(width, height) / 14));
  for (let x = step; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = step; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Clean framing border
  const pad = Math.round(Math.min(width, height) * 0.045);
  ctx.strokeStyle = "rgba(237, 242, 250, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  // Header band
  if (spec.title) {
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(width * 0.036)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillText(spec.title.toUpperCase(), pad + 18, pad + Math.round(width * 0.052));
    if (spec.subtitle) {
      ctx.fillStyle = "rgba(237, 242, 250, 0.72)";
      ctx.font = `500 ${Math.round(width * 0.024)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(spec.subtitle, pad + 18, pad + Math.round(width * 0.084));
    }
  }

  // Progressive animated routes / force vectors / cross-section sightlines
  for (const r of spec.routes ?? []) {
    if (r.points.length < 2) continue;
    const pts = r.points.map(([nx, ny]) => [nx * width, ny * height] as [number, number]);
    // Compute cumulative segment length for smooth progressive reveal
    const segLens: number[] = [];
    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) {
      const dl = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      segLens.push(dl);
      totalLen += dl;
    }
    const drawLen = totalLen * u;
    if (drawLen <= 1) continue;

    ctx.save();
    ctx.strokeStyle = r.color ?? accent;
    ctx.lineWidth = Math.max(3, width * 0.007);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (r.dashed) ctx.setLineDash([12, 8]);

    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    let rem = drawLen;
    let tipX = pts[0][0];
    let tipY = pts[0][1];
    let prevX = pts[0][0];
    let prevY = pts[0][1];

    for (let i = 1; i < pts.length; i++) {
      const dl = segLens[i - 1];
      if (rem >= dl) {
        ctx.lineTo(pts[i][0], pts[i][1]);
        prevX = pts[i - 1][0];
        prevY = pts[i - 1][1];
        tipX = pts[i][0];
        tipY = pts[i][1];
        rem -= dl;
      } else {
        const frac = dl > 1e-4 ? rem / dl : 0;
        prevX = pts[i - 1][0];
        prevY = pts[i - 1][1];
        tipX = prevX + (pts[i][0] - prevX) * frac;
        tipY = prevY + (pts[i][1] - prevY) * frac;
        ctx.lineTo(tipX, tipY);
        break;
      }
    }
    ctx.stroke();

    // Directional arrowhead at active tip
    if (r.arrowAtEnd !== false) {
      const ang = Math.atan2(tipY - prevY, tipX - prevX);
      const aLen = Math.max(12, width * 0.022);
      ctx.setLineDash([]);
      ctx.fillStyle = r.color ?? accent;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - Math.cos(ang - 0.42) * aLen, tipY - Math.sin(ang - 0.42) * aLen);
      ctx.lineTo(tipX - Math.cos(ang + 0.42) * aLen, tipY - Math.sin(ang + 0.42) * aLen);
      ctx.closePath();
      ctx.fill();
    }

    if (r.label && u > 0.35) {
      const mid = pts[Math.floor(pts.length / 2)];
      ctx.fillStyle = ink;
      ctx.font = `700 ${Math.round(width * 0.024)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(r.label, mid[0], mid[1] - 12);
    }
    ctx.restore();
  }

  // Crisp labeled nodes / landmarks / mechanical components
  spec.nodes.forEach((n, idx) => {
    const appear = Math.max(0, Math.min(1, u * (spec.nodes.length + 1) - idx * 0.45));
    if (appear <= 0.02) return;
    const px = n.x * width;
    const py = n.y * height;
    const rad = (n.radiusPx ?? (n.emphasis ? width * 0.02 : width * 0.014)) * appear;
    const col = n.color ?? (n.emphasis ? accent : ink);

    ctx.save();
    ctx.globalAlpha = appear;
    if (n.emphasis) {
      ctx.beginPath();
      ctx.arc(px, py, rad * 1.9, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = bg;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.font = `700 ${Math.round(width * 0.027)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(n.label, px, py + rad + Math.round(width * 0.036));
    ctx.restore();
  });

  ctx.restore();
}

/**
 * Builds a self-contained 3D schematic explainer plane backed by an animated offline
 * `CanvasTexture` (automatically placed on `NOINK_LAYER`) for instant cutaway/map shots.
 */
export function createSchematicExplainerCard(
  spec: SchematicExplainerSpec,
  opts: { widthMeters?: number; heightMeters?: number; resolution?: [number, number] } = {},
): SchematicCardHandle {
  const [resW, resH] = opts.resolution ?? [768, 960];
  const canvas = document.createElement("canvas");
  canvas.width = resW;
  canvas.height = resH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CanvasRenderingContext2D unavailable for schematic explainer");

  drawSchematicDiagram2D(ctx, resW, resH, spec, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const mat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const geo = new THREE.PlaneGeometry(opts.widthMeters ?? 4.0, opts.heightMeters ?? 5.0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `SchematicExplainer_${spec.mode}`;
  mesh.layers.set(NOINK_LAYER);
  mesh.userData.noInk = true;

  let lastQ = -1;
  return {
    canvas,
    texture,
    mesh,
    update(progress01: number) {
      const q = Math.round(Math.max(0, Math.min(1, progress01)) * 120);
      if (q === lastQ) return;
      lastQ = q;
      drawSchematicDiagram2D(ctx, resW, resH, spec, q / 120);
      texture.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      texture.dispose();
    },
  };
}
