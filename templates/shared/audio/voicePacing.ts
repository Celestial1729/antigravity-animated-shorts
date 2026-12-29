/**
 * Universal Voice-First 1.0x Pacing Guard & Word-Boundary Caption Chunker
 * (`templates/shared/audio/voicePacing.ts`)
 * -----------------------------------------------------------------------
 * Enforces voice-first timing integrity across ALL Shorts:
 *  1. Native 1.0x Voiceover Lock (`validateNativeVoicePacing`, `assertNoAudioSpeedRamp`):
 *     - Video shot timing and total composition frames MUST lock to native 1.0x narration
 *       duration — strictly bans post-render `atempo`/`rubberband`/`asetrate` speed-ramping
 *       that garbles openings, distorts voice timbre, or clips final syllables.
 *     - Verifies clean leading/trailing audio pads and flags mid-word / mid-sentence cuts.
 *
 *  2. Word-Boundary 1–3 Word Caption Chunker (`buildWordBoundaryCaptionChunks`, `getActiveCaptionChunk`):
 *     - Groups word-timestamp JSON (`words.json`) into punchy 1–3 word bold centered chunks
 *       respecting punctuation pauses and natural clause breaks, ready for `CaptionsOverlay`.
 */

export type WordTiming = {
  /** Spoken token text (`word` or compact `w` alias used by alignment scripts). */
  word?: string;
  w?: string;
  /** Start timestamp in seconds (`start` or compact `s` alias). */
  start?: number;
  s?: number;
  /** End timestamp in seconds (`end` or compact `e` alias). */
  end?: number;
  e?: number;
};

export type NormalizedWord = {
  text: string;
  startSec: number;
  endSec: number;
};

export function normalizeWordTimings(words: WordTiming[]): NormalizedWord[] {
  return words
    .map((item) => {
      const text = String(item.word ?? item.w ?? "").trim();
      const startSec = Number(item.start ?? item.s ?? 0);
      const endSec = Number(item.end ?? item.e ?? startSec);
      return {
        text,
        startSec: Number.isFinite(startSec) ? Math.max(0, startSec) : 0,
        endSec: Number.isFinite(endSec) ? Math.max(startSec, endSec) : startSec,
      };
    })
    .filter((w) => w.text.length > 0)
    .sort((a, b) => a.startSec - b.startSec);
}

// ============================================================================
// 1. NATIVE 1.0x VOICEOVER LOCK & NO-SPEED-RAMP GUARD
// ============================================================================

export type VoicePacingValidationOptions = {
  /** Measured native 1.0x voiceover audio duration in seconds (from ffprobe/wav header). */
  nativeVoiceDurationSec: number;
  /** Total video composition frame count. */
  compositionFrames: number;
  /** Composition constant frame rate (e.g., 24 or 30). */
  fps: number;
  /** Optional word-level timestamps (`words.json`) to audit openings, endings, and cut alignment. */
  words?: WordTiming[];
  /** Optional shot cut frame numbers to detect abrupt mid-word / mid-sentence cuts. */
  shotCutFrames?: number[];
  /** Optional ffmpeg audio filter string / args to audit for forbidden speed-ramping. */
  audioFilterArgs?: string | string[];
  /** Minimum trailing visual pad after last spoken word (seconds, default 0.12 s). */
  minTrailingPadSec?: number;
};

export type VoicePacingReport = {
  ok: boolean;
  compositionDurationSec: number;
  nativeVoiceDurationSec: number;
  /** Ratio `nativeVoiceDuration / compositionDuration` — must remain <= 1.0 (no voice speed-up!). */
  effectiveSpeedRatio: number;
  midWordCutFrames: number[];
  errors: string[];
  warnings: string[];
};

const FORBIDDEN_TEMPO_FILTER_RE = /\b(atempo|rubberband|asetrate|setpts\s*=\s*[^)]*audio)\b/i;

/**
 * Throws immediately if any `ffmpeg` filter graph attempts to time-stretch or speed-ramp
 * narration (`atempo`, `rubberband`, `asetrate`). Lock picture length to 1.0x voice instead!
 */
export function assertNoAudioSpeedRamp(ffmpegArgsOrFilter: string | string[]): void {
  const joined = Array.isArray(ffmpegArgsOrFilter)
    ? ffmpegArgsOrFilter.join(" ")
    : ffmpegArgsOrFilter;
  const match = joined.match(FORBIDDEN_TEMPO_FILTER_RE);
  if (match) {
    throw new Error(
      `Forbidden voice speed-ramp filter "${match[0]}" detected. Lock video shot timing to native 1.0x voiceover duration instead of time-stretching narration.`,
    );
  }
}

/**
 * Computes the exact composition frame count locked to native 1.0x voiceover duration plus
 * an optional clean tail breath (`tailPadSec`, default 0.35 s) so the final word never clips.
 */
export function computeVoiceLockedFrameCount(
  nativeVoiceDurationSec: number,
  fps: number,
  tailPadSec = 0.35,
): number {
  const safeFps = Math.max(1, Math.round(fps));
  return Math.ceil((Math.max(0.1, nativeVoiceDurationSec) + Math.max(0, tailPadSec)) * safeFps);
}

/**
 * Validates voice-first 1.0x pacing integrity:
 *  - Rejects compositions shorter than the native 1.0x voiceover (prevents clipped final words
 *    or tempting post-render speed-ups)
 *  - Rejects forbidden `atempo`/`rubberband` speed-ramp filters
 *  - Flags mid-word cuts and abrupt openings where the first word starts at `t = 0.000s` with
 *    zero leading breath (prone to AAC encoder priming/garbled opening syllables)
 */
export function validateNativeVoicePacing(opts: VoicePacingValidationOptions): VoicePacingReport {
  const fps = Math.max(1, opts.fps);
  const compDur = opts.compositionFrames / fps;
  const voiceDur = Math.max(0.001, opts.nativeVoiceDurationSec);
  const minTail = opts.minTrailingPadSec ?? 0.12;
  const errors: string[] = [];
  const warnings: string[] = [];
  const midWordCutFrames: number[] = [];

  if (opts.audioFilterArgs) {
    try {
      assertNoAudioSpeedRamp(opts.audioFilterArgs);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  if (compDur + 1e-3 < voiceDur) {
    errors.push(
      `Composition duration (${compDur.toFixed(2)}s) is shorter than native 1.0x voiceover (${voiceDur.toFixed(2)}s). Extend video timeline to match 1.0x voice instead of clipping or speeding up speech.`,
    );
  }

  const normalized = opts.words ? normalizeWordTimings(opts.words) : [];
  if (normalized.length > 0) {
    const first = normalized[0];
    const last = normalized[normalized.length - 1];
    if (first.startSec < 0.03) {
      warnings.push(
        `Opening word "${first.text}" begins at ${first.startSec.toFixed(3)}s (< 0.03s pad). Add a 50–120ms leading silence pad before AAC muxing to prevent garbled opening syllables.`,
      );
    }
    if (last.endSec + minTail > compDur + 1e-3) {
      errors.push(
        `Final spoken word "${last.text}" ends at ${last.endSec.toFixed(2)}s with < ${(minTail * 1000).toFixed(0)}ms tail before composition end (${compDur.toFixed(2)}s). Add trailing frames so the final word never clips.`,
      );
    }

    for (const cutF of opts.shotCutFrames ?? []) {
      const cutT = cutF / fps;
      // Flag hard cut slicing straight through the middle of a spoken word (> 45ms inside word interior)
      const sliced = normalized.find((w) => cutT > w.startSec + 0.045 && cutT < w.endSec - 0.045);
      if (sliced) {
        midWordCutFrames.push(cutF);
        warnings.push(
          `Shot cut at frame ${cutF} (${cutT.toFixed(2)}s) slices mid-word "${sliced.text}" (${sliced.startSec.toFixed(2)}s–${sliced.endSec.toFixed(2)}s). Anchor cut to nearest word/clause boundary.`,
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    compositionDurationSec: Number(compDur.toFixed(3)),
    nativeVoiceDurationSec: Number(voiceDur.toFixed(3)),
    effectiveSpeedRatio: Number((voiceDur / Math.max(0.001, compDur)).toFixed(4)),
    midWordCutFrames,
    errors,
    warnings,
  };
}

// ============================================================================
// 2. WORD-BOUNDARY 1–3 WORD BOLD CAPTION CHUNKER
// ============================================================================

export type CaptionChunk = {
  index: number;
  text: string;
  words: NormalizedWord[];
  startSec: number;
  endSec: number;
};

export type CaptionChunkOptions = {
  /** Maximum words per bold centered caption chunk (clamped to `[1..3]`, default 3). */
  maxWordsPerChunk?: 1 | 2 | 3;
  /** Maximum character width per chunk before breaking early for mobile readability (default 18). */
  maxCharsPerChunk?: number;
  /** Silence gap (seconds) that forces a new caption chunk cleanly at pauses (default 0.24 s). */
  pauseBreakSec?: number;
  /** Uppercase caption display (default true for punchy vertical short readability). */
  uppercase?: boolean;
};

const SENTENCE_END_RE = /[.!?;:—–]$/;
const CLAUSE_BREAK_RE = /[,]$/;

/**
 * Groups exact word-level timestamps (`words.json`) into clean, punchy **1–3 word** caption
 * chunks aligned strictly to word boundaries and natural speech pauses.
 */
export function buildWordBoundaryCaptionChunks(
  rawWords: WordTiming[],
  opts: CaptionChunkOptions = {},
): CaptionChunk[] {
  const words = normalizeWordTimings(rawWords);
  if (words.length === 0) return [];

  const maxWords = Math.max(1, Math.min(3, opts.maxWordsPerChunk ?? 3));
  const maxChars = Math.max(8, opts.maxCharsPerChunk ?? 18);
  const pauseBreak = Math.max(0.08, opts.pauseBreakSec ?? 0.24);
  const uppercase = opts.uppercase !== false;

  const chunks: CaptionChunk[] = [];
  let bucket: NormalizedWord[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const rawText = bucket.map((w) => w.text).join(" ");
    chunks.push({
      index: chunks.length,
      text: uppercase ? rawText.toUpperCase() : rawText,
      words: bucket,
      startSec: bucket[0].startSec,
      endSec: bucket[bucket.length - 1].endSec,
    });
    bucket = [];
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (bucket.length > 0) {
      const prev = bucket[bucket.length - 1];
      const gap = w.startSec - prev.endSec;
      const nextLen = bucket.map((b) => b.text).join(" ").length + 1 + w.text.length;
      if (
        bucket.length >= maxWords ||
        gap >= pauseBreak ||
        nextLen > maxChars ||
        SENTENCE_END_RE.test(prev.text) ||
        (CLAUSE_BREAK_RE.test(prev.text) && bucket.length >= 2)
      ) {
        flush();
      }
    }
    bucket.push(w);
  }
  flush();

  // Ensure strictly non-overlapping continuous handoff between adjacent chunks
  for (let i = 0; i < chunks.length - 1; i++) {
    const cur = chunks[i];
    const next = chunks[i + 1];
    if (cur.endSec > next.startSec) {
      cur.endSec = next.startSec;
    }
  }

  return chunks;
}

/**
 * Returns the active word-boundary caption chunk (and active word index within that chunk)
 * for any exact playback timestamp `timeSec = frame / fps`.
 */
export function getActiveCaptionChunk(
  chunks: CaptionChunk[],
  timeSec: number,
  tailHoldSec = 0.08,
): { chunk: CaptionChunk; activeWordIndex: number; localProgress01: number } | null {
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const nextStart = i + 1 < chunks.length ? chunks[i + 1].startSec : Infinity;
    const effectiveEnd = Math.min(nextStart, c.endSec + tailHoldSec);
    if (timeSec >= c.startSec && timeSec < effectiveEnd) {
      let activeWordIndex = 0;
      for (let wi = 0; wi < c.words.length; wi++) {
        if (timeSec >= c.words[wi].startSec) activeWordIndex = wi;
      }
      const dur = Math.max(0.05, c.endSec - c.startSec);
      const localProgress01 = Math.max(0, Math.min(1, (timeSec - c.startSec) / dur));
      return { chunk: c, activeWordIndex, localProgress01 };
    }
  }
  return null;
}
