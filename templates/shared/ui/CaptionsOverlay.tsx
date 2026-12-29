/**
 * Universal Word-Boundary Captions & Documentary Title Card Overlay
 * (`templates/shared/ui/CaptionsOverlay.tsx`)
 * -----------------------------------------------------------------
 * Provides BOTH:
 *  1. `<CaptionsOverlay />`: Zero-dependency Remotion React overlay rendering:
 *     - Bold centered 1–3 word captions (crisp white fill, thick dark outline, positioned
 *       strictly in the lower safe area above mobile UI controls: `bottom: 19%`, inner 80% width)
 *     - Optional chapter / location documentary title cards positioned cleanly above captions
 *  2. `drawSafeZoneCaption2D(...)`: Matching Canvas2D renderer for direct headless WebGL2 pipelines.
 */
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import {
  buildWordBoundaryCaptionChunks,
  CaptionChunk,
  CaptionChunkOptions,
  getActiveCaptionChunk,
  WordTiming,
} from "../audio/voicePacing";

export type DocumentaryTitleCard = {
  startSec: number;
  endSec: number;
  eyebrow?: string;
  primary: string;
  secondary?: string;
  /** Vertical placement avoiding collision with lower-safe captions (default `"upper_band"`). */
  position?: "upper_band" | "mid_lower";
};

export type CaptionsOverlayProps = {
  /** Word-level timestamps (`words.json`) synced at native 1.0x speech speed. */
  words?: WordTiming[];
  /** Composition constant FPS (must match Remotion & ffmpeg CFR FPS). */
  fps: number;
  /** Optional pre-built chunks (if omitted, generated automatically from `words`). */
  chunks?: CaptionChunk[];
  /** Optional chunking overrides (strictly clamped to 1–3 words). */
  chunkOptions?: CaptionChunkOptions;
  /** Optional chapter/location intro title cards. */
  titleCards?: DocumentaryTitleCard[];
  /** Highlight accent color for the currently spoken word inside the 1–3 word chunk (default `"#ffffff"` — pure white with bold pop). */
  activeWordColor?: string;
  /** Safe bottom offset as percentage of viewport height to clear mobile Shorts/Reels UI (default `19`). */
  bottomSafePercent?: number;
};

const CRISP_OUTLINE_SHADOW = [
  "-3px -3px 0 #0b0d14",
  "3px -3px 0 #0b0d14",
  "-3px 3px 0 #0b0d14",
  "3px 3px 0 #0b0d14",
  "0 -4px 0 #0b0d14",
  "0 4px 0 #0b0d14",
  "-4px 0 0 #0b0d14",
  "4px 0 0 #0b0d14",
  "0 8px 18px rgba(0, 0, 0, 0.58)",
].join(", ");

/**
 * Reusable Remotion overlay combining optional documentary chapter/location title cards with
 * clean 1–3 word bold centered word-boundary captions in the mobile lower safe area.
 */
export const CaptionsOverlay: React.FC<CaptionsOverlayProps> = ({
  words,
  fps,
  chunks,
  chunkOptions,
  titleCards,
  activeWordColor = "#ffffff",
  bottomSafePercent = 19,
}) => {
  const frame = useCurrentFrame();
  const timeSec = frame / Math.max(1, fps);

  const resolvedChunks = useMemo(() => {
    if (chunks && chunks.length > 0) return chunks;
    if (!words || words.length === 0) return [];
    return buildWordBoundaryCaptionChunks(words, chunkOptions);
  }, [chunks, words, chunkOptions]);

  const activeCaption = getActiveCaptionChunk(resolvedChunks, timeSec);
  const activeCard = (titleCards ?? []).find((c) => timeSec >= c.startSec && timeSec <= c.endSec);

  let cardOpacity = 0;
  if (activeCard) {
    const fadeIn = Math.min(1, (timeSec - activeCard.startSec) / 0.35);
    const fadeOut = Math.min(1, (activeCard.endSec - timeSec) / 0.35);
    cardOpacity = Math.max(0, Math.min(fadeIn, fadeOut));
  }

  const safeBottom = Math.max(15, Math.min(30, bottomSafePercent));

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Optional Documentary Chapter / Location Title Card */}
      {activeCard && cardOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: "10%",
            right: "10%",
            ...(activeCard.position === "mid_lower"
              ? { bottom: `${safeBottom + 11}%` }
              : { top: "9.5%" }),
            textAlign: "center",
            opacity: cardOpacity,
            fontFamily: "Georgia, 'Times New Roman', serif",
            color: "#f7f3ea",
            textShadow: "0 3px 14px rgba(0, 0, 0, 0.85)",
          }}
        >
          {activeCard.eyebrow && (
            <div
              style={{
                fontSize: 24,
                fontFamily: "system-ui, -apple-system, sans-serif",
                fontWeight: 700,
                letterSpacing: "0.24em",
                color: "#f2c57c",
                marginBottom: 8,
                textTransform: "uppercase",
              }}
            >
              {activeCard.eyebrow}
            </div>
          )}
          <div
            style={{
              fontSize: 48,
              fontWeight: 700,
              letterSpacing: "0.08em",
              lineHeight: 1.12,
              textTransform: "uppercase",
            }}
          >
            {activeCard.primary}
          </div>
          {activeCard.secondary && (
            <div
              style={{
                fontSize: 28,
                fontFamily: "system-ui, -apple-system, sans-serif",
                fontWeight: 600,
                letterSpacing: "0.10em",
                marginTop: 8,
                color: "#e6dfd3",
              }}
            >
              {activeCard.secondary}
            </div>
          )}
        </div>
      )}

      {/* Word-Boundary 1–3 Word Bold Centered Captions (Lower Safe Area Above Mobile UI) */}
      {activeCaption && (
        <div
          style={{
            position: "absolute",
            left: "10%",
            right: "10%",
            bottom: `${safeBottom}%`,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.26em",
            textAlign: "center",
            fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
            fontWeight: 900,
            fontSize: 74,
            lineHeight: 1.08,
            letterSpacing: "0.02em",
            textTransform: "uppercase",
          }}
        >
          {activeCaption.chunk.words.map((w, idx) => {
            const isSpoken = idx === activeCaption.activeWordIndex;
            const popScale = isSpoken ? 1.05 : 1.0;
            return (
              <span
                key={`${activeCaption.chunk.index}_${idx}`}
                style={{
                  display: "inline-block",
                  color: isSpoken ? activeWordColor : "#f4f6fb",
                  transform: `scale(${popScale})`,
                  WebkitTextStroke: "3px #0b0d14",
                  paintOrder: "stroke fill",
                  textShadow: CRISP_OUTLINE_SHADOW,
                }}
              >
                {chunkOptions?.uppercase === false ? w.text : w.text.toUpperCase()}
              </span>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Pure Canvas2D companion renderer for direct WebGL2 render scripts (matches `<CaptionsOverlay />`
 * pixel-for-pixel: crisp white bold 1–3 word centered text, dark stroke outline, lower safe zone).
 */
export function drawSafeZoneCaption2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  active: { chunk: CaptionChunk; activeWordIndex: number } | null,
  opts: { bottomSafeRatio?: number; outlineColor?: string; fillColor?: string } = {},
): void {
  if (!active) return;
  const bottomSafe = Math.max(0.15, Math.min(0.30, opts.bottomSafeRatio ?? 0.19));
  const cx = width * 0.5;
  const cy = height * (1 - bottomSafe);
  const fontSize = Math.round(height * 0.039); // ~75px at 1920h
  const maxWidth = width * 0.80;

  ctx.save();
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  const text = active.chunk.text;
  ctx.shadowColor = "rgba(0, 0, 0, 0.62)";
  ctx.shadowBlur = Math.max(6, fontSize * 0.22);
  ctx.shadowOffsetY = Math.max(3, fontSize * 0.08);
  ctx.strokeStyle = opts.outlineColor ?? "#0b0d14";
  ctx.lineWidth = Math.max(6, Math.round(fontSize * 0.16));
  ctx.strokeText(text, cx, cy, maxWidth);

  ctx.shadowColor = "transparent";
  ctx.fillStyle = opts.fillColor ?? "#ffffff";
  ctx.fillText(text, cx, cy, maxWidth);
  ctx.restore();
}
