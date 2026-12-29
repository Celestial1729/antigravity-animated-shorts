/**
 * Universal Multi-Hue 5-Slot Palette Engine & Anti-Mud Albedo Sanitizer
 * (`templates/shared/lighting/palettes.ts`)
 * ---------------------------------------------------------------------
 * Strictly bans monochromatic earth-tone palettes (brown/tan/khaki/olive/charcoal
 * dominance) across ALL animated Shorts — including historical, architectural,
 * outdoor, and serious stories.
 *
 * Enforces a balanced 5-slot color architecture on every scene:
 *   (a) Clean High-Value Canvas (35-45%): bright neutral stone, crisp off-white,
 *       light plaster, sky-blue, aqua water, or cool blue-slate walls (never mud).
 *   (b) Saturated Hero Primary (15-25%): HSV saturation >= 0.50 (royal blue,
 *       crimson, emerald, cobalt, teal, sapphire, etc.).
 *   (c) Contrasting Hero Secondary / Trim (8-15%): complementary or triadic accent.
 *   (d) Luminous Natural Layer (15-25%): multi-tone foliage (sunlit lime tips over
 *       deep emerald recesses — never flat olive cones), vivid sky gradients, or
 *       layered turquoise-to-sapphire water.
 *   (e) Crisp Value Anchors (5-10%): clean whites/creams + gold/amber hardware pops.
 *
 * Four universal reusable palette themes:
 *   - `crisp_daylight_vivid`      (DEFAULT for outdoor scenes)
 *   - `pastel_warm_cool`
 *   - `vibrant_coastal_tropical`
 *   - `electric_night_contrast`
 */
import * as THREE from "three";

export type PaletteThemeId =
  | "crisp_daylight_vivid"
  | "pastel_warm_cool"
  | "vibrant_coastal_tropical"
  | "electric_night_contrast";

/** Default palette theme for all outdoor & daytime Shorts. */
export const DEFAULT_OUTDOOR_PALETTE: PaletteThemeId = "crisp_daylight_vivid";

/** Minimum HSV saturation required for slot (b) Hero Primary color. */
export const HERO_PRIMARY_MIN_HSV_SATURATION = 0.50;

/** Minimum HSV value for slot (a) High-Value Canvas (outdoor/daylight themes). */
export const CANVAS_MIN_HSV_VALUE = 0.62;

/** Four contrasting accent categories required on every architectural/outdoor background (pick 2-3). */
export type BackgroundAccentCategory =
  | "painted_frames_doors_banners"
  | "metallic_trim_fixtures"
  | "multitone_foliage_flowers"
  | "sky_water_reflections";

export const BACKGROUND_ACCENT_CATEGORIES: readonly BackgroundAccentCategory[] = [
  "painted_frames_doors_banners",
  "metallic_trim_fixtures",
  "multitone_foliage_flowers",
  "sky_water_reflections",
] as const;

export type HsvColor = {
  /** Hue in degrees [0..360). */
  h: number;
  /** Saturation in [0..1]. */
  s: number;
  /** Value (brightness) in [0..1]. */
  v: number;
};

export type Palette5Slot = {
  id: PaletteThemeId;
  label: string;
  /** Suggested companion lighting mood ID from `lighting/moods.ts`. */
  recommendedMood: "daylight" | "bright_coastal" | "golden_hour" | "sunset" | "overcast" | "night";
  /** Slot (a) Clean High-Value Canvas (35-45% frame area). */
  canvas: {
    sharePct: [number, number];
    primary: string;
    secondary: string;
    stoneLight: string;
    wallCool: string;
    mortarTint: string;
  };
  /** Slot (b) Saturated Hero Primary (15-25% frame area; HSV S >= 0.50). */
  heroPrimary: {
    sharePct: [number, number];
    main: string;
    alt: string;
    deep: string;
  };
  /** Slot (c) Contrasting Hero Secondary / Trim (8-15% frame area; complementary/triadic). */
  heroSecondary: {
    sharePct: [number, number];
    main: string;
    trim: string;
    banner: string;
  };
  /** Slot (d) Luminous Natural Layer (15-25% frame area). */
  naturalLayer: {
    sharePct: [number, number];
    foliageLitTip: string;
    foliageMid: string;
    foliageShade: string;
    skyZenith: string;
    skyHorizon: string;
    waterShallow: string;
    waterMid: string;
    waterDeep: string;
  };
  /** Slot (e) Crisp Value Anchors (5-10% frame area). */
  valueAnchors: {
    sharePct: [number, number];
    cleanWhite: string;
    warmCream: string;
    goldHardware: string;
    amberPop: string;
  };
  /** Recommended 2-3 contrasting architectural/outdoor background accents. */
  defaultAccentCategories: BackgroundAccentCategory[];
};

// ============================================================================
// 1. FOUR UNIVERSAL MULTI-HUE 5-SLOT PALETTE THEMES
// ============================================================================

export const PALETTE_THEMES: Record<PaletteThemeId, Palette5Slot> = {
  crisp_daylight_vivid: {
    id: "crisp_daylight_vivid",
    label: "Crisp Daylight Vivid (Default Outdoor)",
    recommendedMood: "daylight",
    canvas: {
      sharePct: [35, 45],
      primary: "#e8edf4",      // crisp off-white limestone / plaster
      secondary: "#d2dce8",    // cool blue-slate architectural face
      stoneLight: "#dedad0",   // bright clean dressed stone (never muddy brown)
      wallCool: "#b9cde0",     // airy slate-blue shadow wall
      mortarTint: "#8c96a6",   // cool mid-light mortar (zero pure-black grime)
    },
    heroPrimary: {
      sharePct: [15, 25],
      main: "#1e5bd6",         // saturated royal cobalt (S=0.86, V=0.84)
      alt: "#d42b3c",          // vivid heritage crimson (S=0.80, V=0.83)
      deep: "#153d96",         // deep royal shadow fold
    },
    heroSecondary: {
      sharePct: [8, 15],
      main: "#f08c24",         // complementary warm tangerine-amber (S=0.85)
      trim: "#1aa39a",         // crisp triadic teal trim
      banner: "#e03546",       // vivid crimson signal banner
    },
    naturalLayer: {
      sharePct: [15, 25],
      foliageLitTip: "#8fd944", // sunlit lime-emerald leaf tips
      foliageMid: "#2fa356",    // lush saturated emerald canopy
      foliageShade: "#145940",  // deep blue-emerald recesses (never flat olive)
      skyZenith: "#1c6ee8",     // cerulean zenith
      skyHorizon: "#a8dcff",    // airy light-blue horizon
      waterShallow: "#32d4db",  // luminous aqua shallows
      waterMid: "#198bd4",      // vivid cerulean mid-depth
      waterDeep: "#14489e",     // rich sapphire deep water
    },
    valueAnchors: {
      sharePct: [5, 10],
      cleanWhite: "#f8fafd",
      warmCream: "#f6eedc",
      goldHardware: "#f5c23b",
      amberPop: "#ff9b2e",
    },
    defaultAccentCategories: [
      "painted_frames_doors_banners",
      "metallic_trim_fixtures",
      "multitone_foliage_flowers",
    ],
  },

  pastel_warm_cool: {
    id: "pastel_warm_cool",
    label: "Pastel Warm-Cool Storybook",
    recommendedMood: "golden_hour",
    canvas: {
      sharePct: [35, 45],
      primary: "#f4ede2",      // warm sunlit ivory plaster
      secondary: "#d8e3f2",    // crisp periwinkle-slate stone
      stoneLight: "#ebe2d4",   // clean cream limestone
      wallCool: "#c5d4eb",     // cool lavender-blue shade wall
      mortarTint: "#9aa2b2",   // soft cool mortar
    },
    heroPrimary: {
      sharePct: [15, 25],
      main: "#e0485e",         // vibrant coral-crimson (S=0.68, V=0.88)
      alt: "#2c6fe0",          // bright cornflower cobalt (S=0.80, V=0.88)
      deep: "#9c2840",
    },
    heroSecondary: {
      sharePct: [8, 15],
      main: "#26b5a8",         // crisp mint-teal complementary trim
      trim: "#f2a93b",         // warm honey-gold molding
      banner: "#3a78e6",       // cobalt accent cloth
    },
    naturalLayer: {
      sharePct: [15, 25],
      foliageLitTip: "#a2e05a", // sunlit yellow-lime tips
      foliageMid: "#43ad6c",    // bright spring green
      foliageShade: "#1e6654",  // cool teal-emerald recess
      skyZenith: "#2c5cc5",     // royal-blue upper sky
      skyHorizon: "#ffd29e",    // luminous peach-gold horizon
      waterShallow: "#48dcd6",  // pastel aqua shallows
      waterMid: "#2c95d6",      // luminous sky-cerulean
      waterDeep: "#1e4b94",     // deep cobalt water
    },
    valueAnchors: {
      sharePct: [5, 10],
      cleanWhite: "#fcfaf6",
      warmCream: "#faefd7",
      goldHardware: "#f7c948",
      amberPop: "#ffa447",
    },
    defaultAccentCategories: [
      "painted_frames_doors_banners",
      "multitone_foliage_flowers",
      "sky_water_reflections",
    ],
  },

  vibrant_coastal_tropical: {
    id: "vibrant_coastal_tropical",
    label: "Vibrant Coastal & Tropical",
    recommendedMood: "bright_coastal",
    canvas: {
      sharePct: [35, 45],
      primary: "#f2f6fa",      // bright sun-bleached coral stone / whitewash
      secondary: "#d2eff5",    // pale aqua-tinted stone
      stoneLight: "#e8e3d5",   // warm bright coral limestone
      wallCool: "#a8d8eb",     // breezy azure shadow wall
      mortarTint: "#8caab8",   // cool sea-salt mortar
    },
    heroPrimary: {
      sharePct: [15, 25],
      main: "#0099c8",         // vivid marine turquoise-azure (S=1.0, V=0.78)
      alt: "#e84135",          // crisp vermilion-coral pop (S=0.77, V=0.91)
      deep: "#0c5c8a",
    },
    heroSecondary: {
      sharePct: [8, 15],
      main: "#ff7a29",         // vivid sunset orange-coral complement
      trim: "#f5c82e",         // sunlit maritime gold trim
      banner: "#e63946",       // signal scarlet cloth
    },
    naturalLayer: {
      sharePct: [15, 25],
      foliageLitTip: "#9ce843", // electric sunlit palm-lime tips
      foliageMid: "#22b05b",    // rich tropical emerald
      foliageShade: "#0e5c47",  // deep blue-green canopy shadow
      skyZenith: "#0f78e8",     // vivid azure sky
      skyHorizon: "#99f0ff",    // luminous cyan-aqua coastal horizon
      waterShallow: "#2ef0df",  // crystal shallow aqua-cyan
      waterMid: "#0fa8db",      // vibrant tropical turquoise-cerulean
      waterDeep: "#104ca8",     // deep oceanic sapphire
    },
    valueAnchors: {
      sharePct: [5, 10],
      cleanWhite: "#ffffff",
      warmCream: "#fff5dc",
      goldHardware: "#ffca3a",
      amberPop: "#ff922b",
    },
    defaultAccentCategories: [
      "sky_water_reflections",
      "multitone_foliage_flowers",
      "painted_frames_doors_banners",
    ],
  },

  electric_night_contrast: {
    id: "electric_night_contrast",
    label: "Electric Night Contrast",
    recommendedMood: "night",
    canvas: {
      sharePct: [35, 45],
      primary: "#385282",      // luminous moonlit slate-cobalt stone (never flat charcoal mud)
      secondary: "#2b4270",    // cool indigo architectural wall
      stoneLight: "#5571a6",   // moonlight-catching bright stone bevel
      wallCool: "#20335e",     // deep electric indigo shadow face
      mortarTint: "#1c2a4d",   // indigo-tinted mortar (never pure black #000)
    },
    heroPrimary: {
      sharePct: [15, 25],
      main: "#2d7eff",         // electric royal sapphire (S=0.82, V=1.0)
      alt: "#e83b54",          // vivid ruby-crimson (S=0.75, V=0.91)
      deep: "#184299",
    },
    heroSecondary: {
      sharePct: [8, 15],
      main: "#ff9f24",         // vivid warm lantern amber-gold complement
      trim: "#2ad1c9",         // electric cyan-teal rim accent
      banner: "#ff5442",       // warm vermilion accent
    },
    naturalLayer: {
      sharePct: [15, 25],
      foliageLitTip: "#4ac29a", // moonlit teal-jade tips
      foliageMid: "#1e7a6e",    // luminous night emerald-teal
      foliageShade: "#103b4a",  // deep oceanic shadow recess
      skyZenith: "#10205c",     // electric deep indigo zenith
      skyHorizon: "#2c509e",    // glowing cobalt-blue night horizon
      waterShallow: "#2486b8",  // moonlit cyan-blue shallows
      waterMid: "#17549e",      // vivid indigo-cerulean water
      waterDeep: "#0e2b6b",     // electric deep sapphire sea
    },
    valueAnchors: {
      sharePct: [5, 10],
      cleanWhite: "#edf4ff",
      warmCream: "#fff0c4",
      goldHardware: "#ffc23d",
      amberPop: "#ff991f",
    },
    defaultAccentCategories: [
      "metallic_trim_fixtures",
      "sky_water_reflections",
      "painted_frames_doors_banners",
    ],
  },
};

export function getPaletteTheme(theme: PaletteThemeId = DEFAULT_OUTDOOR_PALETTE): Palette5Slot {
  return PALETTE_THEMES[theme] ?? PALETTE_THEMES[DEFAULT_OUTDOOR_PALETTE];
}

// ============================================================================
// 2. RGB <-> HSV CONVERSION & ANTI-MUD ALBEDO SANITIZER (`sanitizeAlbedoHex`)
// ============================================================================

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function hexToRgb01(color: THREE.ColorRepresentation): [number, number, number] {
  const c = new THREE.Color(color);
  // Convert linear Three.Color back to sRGB [0..1] for perceptual HSV checks
  const enc = (x: number) =>
    x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
  return [clamp01(enc(c.r)), clamp01(enc(c.g)), clamp01(enc(c.b))];
}

export function rgb01ToHex(r: number, g: number, b: number): string {
  const toByte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(toByte(r))}${hex(toByte(g))}${hex(toByte(b))}`;
}

export function rgb01ToHsv(r: number, g: number, b: number): HsvColor {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max > 1e-6 ? d / max : 0;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h: (h + 360) % 360, s, v };
}

export function hsvToRgb01(h: number, s: number, v: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [clamp01(r + m), clamp01(g + m), clamp01(b + m)];
}

export type AlbedoSlotRole =
  | "canvas"
  | "hero_primary"
  | "hero_secondary"
  | "natural"
  | "anchor"
  | "crevice"
  | "general";

export type SanitizeAlbedoOptions = {
  /** Semantic palette slot to enforce role-specific brightness/saturation floors. */
  role?: AlbedoSlotRole;
  /** Allow deep cool indigo/cobalt bases for explicit night scenes (still lifts brown mud & pure #000). */
  allowDarkNight?: boolean;
  /** Optional theme used as clean cool-slate fallback for crushed muddy browns. */
  theme?: PaletteThemeId;
};

export type SanitizeAlbedoResult = {
  original: string;
  sanitized: string;
  wasMuddy: boolean;
  wasLifted: boolean;
  reason: string;
  hsvBefore: HsvColor;
  hsvAfter: HsvColor;
};

/**
 * Inspects any proposed albedo hex color and flags/lifts muddy brown, khaki, olive,
 * charcoal-mud, or pure-black `#000` grime values so scenes stay bright, multi-hue,
 * and readable under cinematic AgX / ACES Filmic tone mapping.
 *
 * Mud criteria (matched with `templates/scripts/check_color.py`):
 *   - Desaturated dark mud: `S < 0.22 && V < 0.45`
 *   - Brown / khaki / olive mud band: `hue in [15..55 deg] && S < 0.45 && V < 0.55`
 *   - Heavy pure-black crevice/mortar grime: `V < 0.18`
 */
export function sanitizeAlbedoHex(
  input: THREE.ColorRepresentation,
  opts: SanitizeAlbedoOptions = {},
): SanitizeAlbedoResult {
  const role: AlbedoSlotRole = opts.role ?? "general";
  const allowDarkNight = opts.allowDarkNight === true;
  const rgb = hexToRgb01(input);
  const original = rgb01ToHex(rgb[0], rgb[1], rgb[2]);
  const before = rgb01ToHsv(rgb[0], rgb[1], rgb[2]);

  let { h, s, v } = before;
  let wasMuddy = false;
  let wasLifted = false;
  const reasons: string[] = [];

  const isDesatDarkMud = s < 0.22 && v < 0.45;
  const isBrownKhakiOliveMud = h >= 15 && h <= 55 && s < 0.45 && v < 0.55;
  const isPureBlackGrime = v < 0.18;

  if (role === "crevice") {
    // Prevent heavy pure-black #000 mortar/crevice grime inside procedural PBR textures
    const minCreviceV = allowDarkNight ? 0.20 : 0.34;
    if (isPureBlackGrime || v < minCreviceV) {
      v = Math.max(v, minCreviceV);
      // Cool slightly toward slate-blue if stuck in muddy brown band
      if (h >= 15 && h <= 55 && s < 0.45) {
        h = 215;
        s = Math.max(0.12, Math.min(0.24, s + 0.08));
      }
      wasMuddy = isPureBlackGrime || isBrownKhakiOliveMud;
      wasLifted = true;
      reasons.push(`lifted dark/black crevice to clean tinted mortar (V>=${minCreviceV.toFixed(2)})`);
    }
  } else {
    if (isBrownKhakiOliveMud) {
      wasMuddy = true;
      wasLifted = true;
      if (role === "canvas") {
        // Lift muddy brown/khaki canvas into clean bright neutral limestone/plaster
        v = Math.max(v, 0.78);
        s = Math.min(s, 0.14);
        reasons.push("lifted muddy brown/khaki canvas to bright neutral stone/plaster");
      } else if (role === "natural") {
        // Shift flat olive foliage into vibrant sunlit emerald-green
        h = 132;
        s = Math.max(s, 0.52);
        v = Math.max(v, 0.58);
        reasons.push("shifted flat olive natural color to vibrant emerald");
      } else {
        // Lift warm timber/earth prop into luminous warm honey/terracotta instead of mud
        v = Math.max(v, 0.62);
        s = Math.max(s, 0.48);
        reasons.push("lifted muddy brown/olive albedo to vivid warm tone");
      }
    } else if (isDesatDarkMud && !allowDarkNight) {
      wasMuddy = true;
      wasLifted = true;
      if (role === "canvas") {
        h = 214;
        s = Math.max(s, 0.12);
        v = Math.max(v, 0.74);
        reasons.push("lifted charcoal/mud canvas to crisp cool slate-stone");
      } else {
        h = s < 0.08 ? 216 : h;
        s = Math.max(s, 0.20);
        v = Math.max(v, 0.52);
        reasons.push("lifted dark desaturated mud into luminous tinted midtone");
      }
    } else if (isPureBlackGrime) {
      wasMuddy = true;
      wasLifted = true;
      h = s < 0.1 ? 222 : h;
      s = Math.max(s, 0.24);
      v = allowDarkNight ? 0.24 : 0.42;
      reasons.push("lifted near-black albedo to avoid crushed shadows");
    }

    // Enforce slot-specific standards
    if (role === "canvas" && !allowDarkNight && v < CANVAS_MIN_HSV_VALUE) {
      v = Math.max(v, 0.74);
      wasLifted = true;
      reasons.push(`enforced high-value canvas V>=${CANVAS_MIN_HSV_VALUE}`);
    }
    if (role === "hero_primary" && s < HERO_PRIMARY_MIN_HSV_SATURATION) {
      s = Math.max(s, 0.62);
      v = Math.max(v, allowDarkNight ? 0.55 : 0.66);
      wasLifted = true;
      reasons.push(`enforced hero_primary HSV S>=${HERO_PRIMARY_MIN_HSV_SATURATION}`);
    }
    if (role === "hero_secondary" && s < 0.45) {
      s = Math.max(s, 0.56);
      v = Math.max(v, 0.65);
      wasLifted = true;
      reasons.push("enforced contrasting hero_secondary saturation >= 0.45");
    }
    if (role === "anchor" && v < 0.78) {
      v = Math.max(v, 0.88);
      wasLifted = true;
      reasons.push("enforced crisp value anchor brightness >= 0.78");
    }
  }

  const outRgb = hsvToRgb01(h, clamp01(s), clamp01(v));
  const sanitized = rgb01ToHex(outRgb[0], outRgb[1], outRgb[2]);
  const after = rgb01ToHsv(outRgb[0], outRgb[1], outRgb[2]);

  return {
    original,
    sanitized,
    wasMuddy,
    wasLifted,
    reason: reasons.length > 0 ? reasons.join("; ") : "clean",
    hsvBefore: {
      h: Number(before.h.toFixed(1)),
      s: Number(before.s.toFixed(3)),
      v: Number(before.v.toFixed(3)),
    },
    hsvAfter: {
      h: Number(after.h.toFixed(1)),
      s: Number(after.s.toFixed(3)),
      v: Number(after.v.toFixed(3)),
    },
  };
}

/** Convenience wrapper returning the sanitized hex string directly. */
export function sanitizeHex(
  input: THREE.ColorRepresentation,
  opts: SanitizeAlbedoOptions = {},
): string {
  return sanitizeAlbedoHex(input, opts).sanitized;
}

/**
 * Produces a clean, non-muddy mortar/crevice hex color derived from a surface's base color
 * so procedural PBR textures NEVER paint harsh pure-black `#000` grid grime.
 */
export function sanitizeCreviceHex(
  creviceInput: THREE.ColorRepresentation,
  baseInput: THREE.ColorRepresentation,
  minRelativeValue = 0.46,
): string {
  const baseRgb = hexToRgb01(baseInput);
  const baseHsv = rgb01ToHsv(baseRgb[0], baseRgb[1], baseRgb[2]);
  const raw = sanitizeAlbedoHex(creviceInput, { role: "crevice" });
  const cHsv = raw.hsvAfter;
  const targetV = Math.max(cHsv.v, Math.min(0.68, baseHsv.v * THREE.MathUtils.clamp(minRelativeValue, 0.35, 0.72)));
  // Gently shift shadow/crevice hue coolward (+12 deg toward blue-slate) for luminous crevices
  const hue = cHsv.s < 0.14 ? 216 : cHsv.h;
  const sat = Math.max(0.10, Math.min(0.32, cHsv.s));
  const outRgb = hsvToRgb01(hue, sat, targetV);
  return rgb01ToHex(outRgb[0], outRgb[1], outRgb[2]);
}

// ============================================================================
// 3. 5-SLOT PALETTE & BACKGROUND ACCENT VALIDATORS
// ============================================================================

export type PaletteValidationReport = {
  ok: boolean;
  themeId: PaletteThemeId;
  heroPrimarySaturation: number;
  heroHueSeparationDeg: number;
  canvasValue: number;
  warnings: string[];
};

function circularHueDelta(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Audits a 5-slot palette (built-in or custom) against universal anti-mud and
 * multi-hue diversity rules (hero primary HSV S >= 0.50, clean canvas brightness,
 * complementary/triadic hero separation >= 70 deg, and zero muddy brown dominance).
 */
export function validatePalette5Slot(palette: Palette5Slot): PaletteValidationReport {
  const warnings: string[] = [];
  const isNight = palette.id === "electric_night_contrast";

  const canvasHsv = rgb01ToHsv(...hexToRgb01(palette.canvas.primary));
  const primaryHsv = rgb01ToHsv(...hexToRgb01(palette.heroPrimary.main));
  const secondaryHsv = rgb01ToHsv(...hexToRgb01(palette.heroSecondary.main));
  const hueSep = circularHueDelta(primaryHsv.h, secondaryHsv.h);

  if (!isNight && canvasHsv.v < CANVAS_MIN_HSV_VALUE) {
    warnings.push(
      `Slot (a) Canvas "${palette.canvas.primary}" is too dark (V=${canvasHsv.v.toFixed(2)} < ${CANVAS_MIN_HSV_VALUE}). Use bright neutral stone, crisp off-white, light plaster, or cool blue-slate.`,
    );
  }
  if (primaryHsv.s < HERO_PRIMARY_MIN_HSV_SATURATION) {
    warnings.push(
      `Slot (b) Hero Primary "${palette.heroPrimary.main}" saturation ${primaryHsv.s.toFixed(2)} < ${HERO_PRIMARY_MIN_HSV_SATURATION}. Pick a vivid primary (royal blue, crimson, emerald, cobalt, teal).`,
    );
  }
  if (hueSep < 65) {
    warnings.push(
      `Slot (b) vs (c) hero hue separation is only ${hueSep.toFixed(1)} deg (< 65 deg). Use complementary (~180 deg) or triadic (~120 deg) contrast.`,
    );
  }
  const canvasSan = sanitizeAlbedoHex(palette.canvas.primary, { role: "canvas", allowDarkNight: isNight });
  if (canvasSan.wasMuddy) {
    warnings.push(`Slot (a) Canvas "${palette.canvas.primary}" flagged as muddy (${canvasSan.reason}).`);
  }

  return {
    ok: warnings.length === 0,
    themeId: palette.id,
    heroPrimarySaturation: Number(primaryHsv.s.toFixed(3)),
    heroHueSeparationDeg: Number(hueSep.toFixed(1)),
    canvasValue: Number(canvasHsv.v.toFixed(3)),
    warnings,
  };
}

export type BackgroundAccentsReport = {
  ok: boolean;
  uniqueCategories: BackgroundAccentCategory[];
  warnings: string[];
};

/**
 * Verifies every architectural or outdoor background incorporates at least 2-3 distinct
 * contrasting accent categories (`painted_frames_doors_banners`, `metallic_trim_fixtures`,
 * `multitone_foliage_flowers`, `sky_water_reflections`) so environments never read flat.
 */
export function validateBackgroundAccents(
  presentCategories: readonly BackgroundAccentCategory[],
  minRequired = 2,
): BackgroundAccentsReport {
  const unique = Array.from(new Set(presentCategories));
  const req = Math.max(2, Math.min(3, Math.round(minRequired)));
  const warnings: string[] = [];
  if (unique.length < req) {
    warnings.push(
      `Background accent deficit: found ${unique.length} contrasting accent category(ies) [${unique.join(", ")}], require >= ${req} from [${BACKGROUND_ACCENT_CATEGORIES.join(", ")}].`,
    );
  }
  return {
    ok: warnings.length === 0,
    uniqueCategories: unique,
    warnings,
  };
}
