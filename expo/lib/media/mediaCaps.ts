/**
 * Media compression & upload limits shared between on-device preparation and Convex/R2 validation.
 * Default mode uses super-compact micro-KB compression so 10 GB R2 holds tens of thousands of moments.
 */
export const MEDIA_CAPS = {
  photo: {
    maxLongEdgePx: 1440,
    keepOriginalMaxLongEdgePx: 2048,
    fallbackEdgeSteps: [1440, 1120, 880],
    thumbLongEdgePx: 320,
    targetMinBytes: 25 * 1024,
    targetMaxBytes: 90 * 1024,
    hardMicroMaxBytes: 120 * 1024,
    thumbTargetMaxBytes: 22 * 1024,
    qualitySteps: [0.68, 0.56, 0.46],
    qualityFloor: 0.42,
    originalQuality: 0.88,
    thumbQuality: 0.58,
    maxUploadBytes: 2 * 1024 * 1024,
  },
  clip: {
    maxHeightPx: 720,
    webTargetShortEdgePx: 540,
    maxBitrateBps: 900_000,
    audioBitrateBps: 48_000,
    compactKeepMb: 3.5 * 1024 * 1024,
    maxDurationSec: 120,
    maxUploadBytes: 12 * 1024 * 1024,
  },
  voice: {
    bitrateBps: 24_000,
    channels: 1,
    maxDurationSec: 300,
    maxUploadBytes: 3 * 1024 * 1024,
  },
  file: {
    maxUploadBytes: 10 * 1024 * 1024,
  },
} as const;

export function computeResizeDimensions(
  width: number,
  height: number,
  maxLongEdge: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxLongEdge, height: maxLongEdge };
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdge) return { width, height };
  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function validateClipForUpload(meta: {
  height: number;
  durationSec: number;
  bytes: number;
}): { ok: boolean; reason?: string } {
  if (meta.durationSec <= 0 || meta.durationSec > MEDIA_CAPS.clip.maxDurationSec) {
    return { ok: false, reason: `Clips are capped at ${MEDIA_CAPS.clip.maxDurationSec} seconds.` };
  }
  if (meta.height > MEDIA_CAPS.clip.maxHeightPx) {
    return { ok: false, reason: `Transcode clips to ${MEDIA_CAPS.clip.maxHeightPx}p H.264 before upload.` };
  }
  if (meta.bytes > MEDIA_CAPS.clip.maxUploadBytes) {
    return { ok: false, reason: "Compressed clip exceeds 100 MB limit." };
  }
  return { ok: true };
}

export function normalizeWaveform(samples: number[], bars = 24): number[] {
  if (samples.length === 0) {
    return Array.from({ length: bars }, (_, i) => 0.35 + ((i * 7) % 5) * 0.12);
  }
  const step = Math.max(1, Math.floor(samples.length / bars));
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const val = samples[Math.min(samples.length - 1, i * step)] ?? 0.4;
    out.push(Math.max(0.12, Math.min(1, Number(val.toFixed(2)))));
  }
  return out;
}
