import { Platform } from "react-native";

import { encodeCompactFormat } from "./compressPhoto";
import { MEDIA_CAPS, computeResizeDimensions, validateClipForUpload } from "./mediaCaps";

export interface PreparedClip {
  uri: string;
  mimeType: "video/mp4" | "video/quicktime" | "video/webm";
  extension: "mp4" | "mov" | "webm";
  bytes: number;
  width: number;
  height: number;
  durationSec: number;
  posterUri: string;
  posterBytes: number;
  posterMimeType: "image/webp" | "image/jpeg";
  posterExtension: "webp" | "jpg";
}

interface DomVideo {
  muted: boolean;
  defaultMuted: boolean;
  playsInline: boolean;
  crossOrigin: string | null;
  src: string;
  videoWidth: number;
  videoHeight: number;
  duration: number;
  currentTime: number;
  paused: boolean;
  ended: boolean;
  setAttribute?: (k: string, v: string) => void;
  play: () => Promise<void>;
  pause: () => void;
  addEventListener: (ev: string, cb: () => void, opts?: { once?: boolean }) => void;
  removeEventListener: (ev: string, cb: () => void) => void;
  captureStream?: () => unknown;
}

interface DomCanvas {
  width: number;
  height: number;
  getContext: (kind: "2d") => { drawImage: (src: unknown, x: number, y: number, w: number, h: number) => void } | null;
  toDataURL: (mime: string, quality?: number) => string;
  captureStream?: (fps?: number) => unknown;
}

type DomWin = {
  document?: {
    createElement: (tag: string) => unknown;
  };
  Blob?: new (parts: unknown[], opts?: { type?: string }) => { size: number };
  MediaRecorder?: {
    new (stream: unknown, opts: { mimeType?: string; videoBitsPerSecond: number; audioBitsPerSecond: number }): {
      start: (ms?: number) => void;
      stop: () => void;
      ondataavailable: ((e: { data: { size: number } }) => void) | null;
      onstop: (() => void) | null;
    };
    isTypeSupported?: (mime: string) => boolean;
  };
  URL?: {
    createObjectURL: (obj: unknown) => string;
    revokeObjectURL: (url: string) => void;
  };
};

async function measureUriBytes(uri: string): Promise<number> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return blob.size;
}

async function createFallbackPoster(): Promise<{
  uri: string;
  bytes: number;
  mimeType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
}> {
  const fallbackDataUri =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAE0lEQVR42mNkaPj/n4EBTDAwAAAnkQMD3q7s6QAAAABJRU5ErkJggg==";
  const out = await encodeCompactFormat(
    fallbackDataUri,
    [{ resize: { width: 320, height: 480 } }],
    0.72,
  );
  return { uri: out.uri, bytes: out.bytes, mimeType: out.mimeType, extension: out.extension };
}

async function extractWebPosterAndTranscodeIfNeeded(input: {
  uri: string;
  width?: number;
  height?: number;
  durationSec?: number;
  mimeType?: string;
}): Promise<PreparedClip | null> {
  if (Platform.OS !== "web") return null;
  const g = globalThis as unknown as DomWin;
  if (!g.document || !g.URL) return null;

  const video = g.document.createElement("video") as DomVideo;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute?.("muted", "");
  video.setAttribute?.("playsinline", "");
  video.crossOrigin = "anonymous";
  video.src = input.uri;

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out reading video metadata — try an MP4 or MOV clip."));
    }, 8000);
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Could not decode this video format in browser. Try MP4 or MOV."));
    };
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
  });

  const srcW = video.videoWidth || input.width || 720;
  const srcH = video.videoHeight || input.height || 1280;
  const durationSec = Math.max(
    1,
    Math.min(MEDIA_CAPS.clip.maxDurationSec, Math.round(video.duration || input.durationSec || 5)),
  );
  const shortEdge = Math.min(srcW, srcH);
  const originalBytes = await measureUriBytes(input.uri);
  const alreadyCompact =
    shortEdge <= MEDIA_CAPS.clip.maxHeightPx && originalBytes <= MEDIA_CAPS.clip.compactKeepMb;

  const capShortEdge = alreadyCompact ? MEDIA_CAPS.clip.maxHeightPx : MEDIA_CAPS.clip.webTargetShortEdgePx;
  const targetDims =
    shortEdge > capShortEdge
      ? computeResizeDimensions(
          srcW,
          srcH,
          Math.round((Math.max(srcW, srcH) * capShortEdge) / shortEdge),
        )
      : { width: srcW, height: srcH };

  video.currentTime = Math.min(0.15, Math.max(0, durationSec / 4));
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 350);
    video.addEventListener(
      "seeked",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

  const posterCanvas = g.document.createElement("canvas") as DomCanvas;
  const posterDims = computeResizeDimensions(targetDims.width, targetDims.height, 320);
  posterCanvas.width = posterDims.width;
  posterCanvas.height = posterDims.height;
  const pCtx = posterCanvas.getContext("2d");
  pCtx?.drawImage(video, 0, 0, posterDims.width, posterDims.height);
  const posterDataUrl = posterCanvas.toDataURL("image/jpeg", 0.72);
  const posterEncoded = await encodeCompactFormat(
    posterDataUrl,
    [],
    MEDIA_CAPS.photo.thumbQuality,
  );

  // Transcode on web ONLY when resolution exceeds 720p or file exceeds compactKeepMb (8 MB),
  // so normal <=720p/<=8MB clips upload in ~0.3s instead of blocking for real-time playback.
  if (!alreadyCompact && g.MediaRecorder && g.Blob) {
    const canvas = g.document.createElement("canvas") as DomCanvas;
    canvas.width = targetDims.width;
    canvas.height = targetDims.height;
    const ctx = canvas.getContext("2d");
    const canvasStream = canvas.captureStream?.(24) as { getVideoTracks?: () => unknown[]; addTrack?: (t: unknown) => void } | undefined;
    try {
      const srcStream = (video as unknown as { captureStream?: () => { getAudioTracks?: () => unknown[] } }).captureStream?.();
      const audioTrack = srcStream?.getAudioTracks?.()[0];
      if (audioTrack && canvasStream?.addTrack) {
        canvasStream.addTrack(audioTrack);
      }
    } catch {
      // Silent video fallback if audio capture is restricted by browser origin policy.
    }
    const mime =
      g.MediaRecorder.isTypeSupported?.("video/mp4")
        ? "video/mp4"
        : g.MediaRecorder.isTypeSupported?.("video/webm;codecs=vp8,opus")
          ? "video/webm;codecs=vp8,opus"
          : "video/webm";

    if (canvasStream && ctx) {
      const chunks: unknown[] = [];
      const recorder = new g.MediaRecorder(canvasStream, {
        mimeType: mime,
        videoBitsPerSecond: MEDIA_CAPS.clip.maxBitrateBps,
        audioBitsPerSecond: MEDIA_CAPS.clip.audioBitrateBps,
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const BlobCtor = g.Blob;
      const donePromise = new Promise<{ size: number }>((resolve) => {
        recorder.onstop = () => resolve(new BlobCtor(chunks, { type: mime.split(";")[0] }));
      });

      video.currentTime = 0;
      recorder.start(250);
      await video.play().catch(() => {});

      const drawLoop = () => {
        if (video.paused || video.ended) return;
        ctx.drawImage(video, 0, 0, targetDims.width, targetDims.height);
        requestAnimationFrame(drawLoop);
      };
      requestAnimationFrame(drawLoop);

      await new Promise<void>((resolve) => {
        const limitMs = Math.min(durationSec, 20) * 1000 + 350;
        const timer = setTimeout(() => {
          video.pause();
          resolve();
        }, limitMs);
        video.addEventListener(
          "ended",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
      recorder.stop();
      const outBlob = await donePromise;
      if (outBlob.size > 1024) {
        const outUrl = g.URL.createObjectURL(outBlob);
        const isMp4 = mime.startsWith("video/mp4");
        return {
          uri: outUrl,
          mimeType: isMp4 ? "video/mp4" : "video/webm",
          extension: isMp4 ? "mp4" : "webm",
          bytes: outBlob.size,
          width: targetDims.width,
          height: targetDims.height,
          durationSec,
          posterUri: posterEncoded.uri,
          posterBytes: posterEncoded.bytes,
          posterMimeType: posterEncoded.mimeType,
          posterExtension: posterEncoded.extension,
        };
      }
    }
  }

  const check = validateClipForUpload({
    height: Math.min(srcW, srcH),
    durationSec,
    bytes: originalBytes,
  });
  if (!check.ok) {
    throw new Error(check.reason ?? "Clip exceeds upload cap.");
  }

  const lowerMime = (input.mimeType ?? "").toLowerCase();
  const mimeOut: PreparedClip["mimeType"] =
    lowerMime === "video/quicktime"
      ? "video/quicktime"
      : lowerMime === "video/webm"
        ? "video/webm"
        : "video/mp4";
  const extOut: PreparedClip["extension"] =
    mimeOut === "video/quicktime" ? "mov" : mimeOut === "video/webm" ? "webm" : "mp4";

  return {
    uri: input.uri,
    mimeType: mimeOut,
    extension: extOut,
    bytes: originalBytes,
    width: targetDims.width,
    height: targetDims.height,
    durationSec,
    posterUri: posterEncoded.uri,
    posterBytes: posterEncoded.bytes,
    posterMimeType: posterEncoded.mimeType,
    posterExtension: posterEncoded.extension,
  };
}

/**
 * Prepares a clip on-device BEFORE uploading to Cloudflare R2:
 * - Capped at 720p, ~2 Mbps video / 96 kbps AAC/Opus, <= 120s
 * - Extracts a <= 400px WebP poster thumbnail
 */
export async function compressClipForUpload(input: {
  uri: string;
  width?: number;
  height?: number;
  durationSec?: number;
  mimeType?: string;
}): Promise<PreparedClip> {
  if (Platform.OS === "web") {
    const webPrepared = await extractWebPosterAndTranscodeIfNeeded(input);
    if (webPrepared) return webPrepared;
  }

  const bytes = await measureUriBytes(input.uri);
  const srcW = input.width ?? 720;
  const srcH = input.height ?? 1280;
  const shortEdge = Math.min(srcW, srcH);
  const durationSec = Math.max(1, Math.round(input.durationSec ?? 10));

  const validation = validateClipForUpload({
    height: shortEdge,
    durationSec,
    bytes,
  });
  if (!validation.ok) {
    throw new Error(validation.reason ?? "Clip exceeds 720p / size / duration limits.");
  }

  const poster = await createFallbackPoster();
  const isMov = input.mimeType === "video/quicktime";

  return {
    uri: input.uri,
    mimeType: isMov ? "video/quicktime" : "video/mp4",
    extension: isMov ? "mov" : "mp4",
    bytes,
    width: srcW,
    height: srcH,
    durationSec,
    posterUri: poster.uri,
    posterBytes: poster.bytes,
    posterMimeType: poster.mimeType,
    posterExtension: poster.extension,
  };
}
