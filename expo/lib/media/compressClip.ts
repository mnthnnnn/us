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
  load?: () => void;
  play: () => Promise<void>;
  pause: () => void;
  addEventListener: (ev: string, cb: () => void, opts?: { once?: boolean }) => void;
  removeEventListener: (ev: string, cb: () => void) => void;
  captureStream?: () => unknown;
}

interface DomCanvas {
  width: number;
  height: number;
  getContext: (kind: "2d") => {
    drawImage: (src: unknown, x: number, y: number, w: number, h: number) => void;
    getImageData?: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray };
  } | null;
  toDataURL: (mime: string, quality?: number) => string;
  captureStream?: (fps?: number) => unknown;
}

type DomWin = {
  document?: {
    createElement: (tag: string) => unknown;
    body?: {
      appendChild: (node: unknown) => void;
      removeChild: (node: unknown) => void;
    };
  };
  Blob?: new (parts: unknown[], opts?: { type?: string }) => { size: number };
  MediaRecorder?: {
    new (
      stream: unknown,
      opts?: { mimeType?: string; videoBitsPerSecond?: number; audioBitsPerSecond?: number },
    ): {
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

async function inspectUriBlob(uri: string): Promise<{ bytes: number; mimeType: string }> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return { bytes: blob.size, mimeType: blob.type || "" };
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

  const { bytes: originalBytes, mimeType: blobMime } = await inspectUriBlob(input.uri);
  const effectiveMime = (input.mimeType || blobMime || "").toLowerCase();
  const isHttpUri = /^https?:/i.test(input.uri);

  const video = g.document.createElement("video") as DomVideo & { style?: Record<string, string> };
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute?.("muted", "");
  video.setAttribute?.("playsinline", "");
  video.setAttribute?.("webkit-playsinline", "true");
  video.setAttribute?.("preload", "auto");
  if (video.style) {
    video.style.position = "fixed";
    video.style.bottom = "0";
    video.style.right = "0";
    video.style.width = "2px";
    video.style.height = "2px";
    video.style.opacity = "0.001";
    video.style.pointerEvents = "none";
  }
  let mountedToBody = false;
  try {
    g.document.body?.appendChild(video);
    mountedToBody = true;
  } catch {
    // Headless DOM without body
  }
  if (isHttpUri) {
    video.crossOrigin = "anonymous";
  }
  video.src = input.uri;
  video.load?.();

  try {
    const metaResult = await new Promise<"ready" | "timeout" | "error">((resolve) => {
      const timeout = setTimeout(() => {
        cleanup();
        resolve("timeout");
      }, 4200);
      const onLoaded = () => {
        cleanup();
        resolve("ready");
      };
      const onError = () => {
        cleanup();
        resolve("error");
      };
      const cleanup = () => {
        clearTimeout(timeout);
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("canplay", onLoaded);
        video.removeEventListener("error", onError);
      };
      video.addEventListener("loadedmetadata", onLoaded);
      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("canplay", onLoaded);
      video.addEventListener("error", onError);
    });

    const fallbackW = input.width && input.width > 0 ? input.width : 720;
    const fallbackH = input.height && input.height > 0 ? input.height : 1280;
    const rawW = metaResult === "ready" && video.videoWidth > 0 ? video.videoWidth : fallbackW;
    const rawH = metaResult === "ready" && video.videoHeight > 0 ? video.videoHeight : fallbackH;
    const hasReliableDuration =
      metaResult === "ready" && Number.isFinite(video.duration) && video.duration > 0;
    const durationSec = Math.max(
      1,
      Math.min(
        MEDIA_CAPS.clip.maxDurationSec,
        Math.round(hasReliableDuration ? video.duration : (input.durationSec ?? 10)),
      ),
    );
    const shortEdge = Math.min(rawW, rawH);
    const alreadyCompact =
      shortEdge <= MEDIA_CAPS.clip.maxHeightPx && originalBytes <= MEDIA_CAPS.clip.maxUploadBytes;

    // On iOS Safari / PWA, off-screen HEVC/MOV metadata probes may time out or skip decode even for valid clips <= 12 MB.
    if (metaResult !== "ready") {
      if (originalBytes <= MEDIA_CAPS.clip.maxUploadBytes) {
        const poster = await createFallbackPoster();
        const cappedDims =
          shortEdge > MEDIA_CAPS.clip.maxHeightPx
            ? computeResizeDimensions(
                rawW,
                rawH,
                Math.round((Math.max(rawW, rawH) * MEDIA_CAPS.clip.maxHeightPx) / shortEdge),
              )
            : { width: rawW, height: rawH };
        const mimeOut: PreparedClip["mimeType"] =
          effectiveMime.includes("quicktime") || effectiveMime.includes("mov")
            ? "video/quicktime"
            : effectiveMime.includes("webm")
              ? "video/webm"
              : "video/mp4";
        const extOut: PreparedClip["extension"] =
          mimeOut === "video/quicktime" ? "mov" : mimeOut === "video/webm" ? "webm" : "mp4";
        return {
          uri: input.uri,
          mimeType: mimeOut,
          extension: extOut,
          bytes: originalBytes,
          width: cappedDims.width,
          height: cappedDims.height,
          durationSec,
          posterUri: poster.uri,
          posterBytes: poster.bytes,
          posterMimeType: poster.mimeType,
          posterExtension: poster.extension,
        };
      }
      throw new Error(
        "This video is over 12 MB and browser couldn't compress it automatically — trim it shorter or pick a clip under 12 MB.",
      );
    }

    const srcW = rawW;
    const srcH = rawH;
    const capShortEdge = alreadyCompact ? MEDIA_CAPS.clip.maxHeightPx : MEDIA_CAPS.clip.webTargetShortEdgePx;
    const targetDims =
      shortEdge > capShortEdge
        ? computeResizeDimensions(
            srcW,
            srcH,
            Math.round((Math.max(srcW, srcH) * capShortEdge) / shortEdge),
          )
        : { width: srcW, height: srcH };

    video.currentTime = Math.min(0.25, Math.max(0.05, durationSec / 4));
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 650);
      video.addEventListener(
        "seeked",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });

    let posterEncoded: Awaited<ReturnType<typeof createFallbackPoster>>;
    try {
      const posterCanvas = g.document.createElement("canvas") as DomCanvas;
      const posterDims = computeResizeDimensions(targetDims.width, targetDims.height, 360);
      posterCanvas.width = posterDims.width;
      posterCanvas.height = posterDims.height;
      const pCtx = posterCanvas.getContext("2d");
      pCtx?.drawImage(video, 0, 0, posterDims.width, posterDims.height);
      const posterDataUrl = posterCanvas.toDataURL("image/jpeg", 0.78);
      if (posterDataUrl && posterDataUrl.length > 220) {
        const out = await encodeCompactFormat(
          posterDataUrl,
          [],
          MEDIA_CAPS.photo.thumbQuality,
        );
        posterEncoded = {
          uri: out.uri,
          bytes: out.bytes,
          mimeType: out.mimeType,
          extension: out.extension,
        };
      } else {
        posterEncoded = await createFallbackPoster();
      }
    } catch {
      posterEncoded = await createFallbackPoster();
    }

    // Transcode on web whenever resolution exceeds 720p or file exceeds 12 MB, AND verify real painted frames.
    if (!alreadyCompact && g.MediaRecorder && g.Blob) {
      const canvas = g.document.createElement("canvas") as DomCanvas;
      canvas.width = targetDims.width;
      canvas.height = targetDims.height;
      const ctx = canvas.getContext("2d");
      const canvasStream = canvas.captureStream?.(24) as
        | { getVideoTracks?: () => unknown[]; addTrack?: (t: unknown) => void }
        | undefined;
      let hasAudioTrack = false;
      try {
        const srcStream = (
          video as unknown as { captureStream?: () => { getAudioTracks?: () => unknown[] } }
        ).captureStream?.();
        const audioTrack = srcStream?.getAudioTracks?.()[0];
        if (audioTrack && canvasStream?.addTrack) {
          canvasStream.addTrack(audioTrack);
          hasAudioTrack = true;
        }
      } catch {
        // Silent video fallback if browser restricts audio capture.
      }

      const candidates = [
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp8",
        "video/webm",
      ];
      const supportedMime =
        candidates.find((c) => g.MediaRecorder?.isTypeSupported?.(c)) ?? "";

      const createSafeRecorder = () => {
        const MediaRecorderCtor = g.MediaRecorder;
        if (!MediaRecorderCtor || !canvasStream) return null;
        try {
          return new MediaRecorderCtor(canvasStream, {
            ...(supportedMime ? { mimeType: supportedMime } : {}),
            videoBitsPerSecond: MEDIA_CAPS.clip.maxBitrateBps,
            ...(hasAudioTrack ? { audioBitsPerSecond: MEDIA_CAPS.clip.audioBitrateBps } : {}),
          });
        } catch {
          try {
            return new MediaRecorderCtor(canvasStream, {
              videoBitsPerSecond: MEDIA_CAPS.clip.maxBitrateBps,
            });
          } catch {
            try {
              return new MediaRecorderCtor(canvasStream);
            } catch {
              return null;
            }
          }
        }
      };

      const recorder = createSafeRecorder();
      if (canvasStream && ctx && recorder) {
        const chunks: unknown[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        const mimeOutType = supportedMime.startsWith("video/mp4")
          ? "video/mp4"
          : "video/webm";
        const BlobCtor = g.Blob;
        const donePromise = new Promise<{ size: number }>((resolve) => {
          recorder.onstop = () => resolve(new BlobCtor(chunks, { type: mimeOutType }));
        });

        let paintedNonBlank = false;
        const samplePaintedFrame = () => {
          ctx.drawImage(video, 0, 0, targetDims.width, targetDims.height);
          if (paintedNonBlank || !ctx.getImageData) return;
          try {
            const pts = [
              [0.25, 0.25],
              [0.5, 0.5],
              [0.75, 0.75],
            ];
            for (const [fx, fy] of pts) {
              const px = ctx.getImageData(
                Math.floor(targetDims.width * fx),
                Math.floor(targetDims.height * fy),
                1,
                1,
              ).data;
              if ((px[0] || 0) + (px[1] || 0) + (px[2] || 0) > 6) {
                paintedNonBlank = true;
                return;
              }
            }
          } catch {
            paintedNonBlank = true;
          }
        };

        // Seek back to frame 0 cleanly and paint initial frame before recording starts.
        video.currentTime = 0;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 450);
          video.addEventListener(
            "seeked",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        samplePaintedFrame();

        recorder.start(250);
        let playStarted = false;
        try {
          await video.play();
          playStarted = !video.paused;
        } catch {
          playStarted = false;
        }

        if (playStarted) {
          const drawTimer = setInterval(() => {
            if (!video.ended) samplePaintedFrame();
          }, 40);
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
          clearInterval(drawTimer);
        } else {
          // Safari/PWA fallback when video.play() was blocked by expired picker gesture: step-seek frames cleanly.
          const stepSec = 1 / 12;
          const maxStepDur = Math.min(durationSec, 12);
          for (let t = 0; t <= maxStepDur; t += stepSec) {
            video.currentTime = t;
            await new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, 140);
              video.addEventListener(
                "seeked",
                () => {
                  clearTimeout(timer);
                  resolve();
                },
                { once: true },
              );
            });
            samplePaintedFrame();
          }
        }

        try {
          recorder.stop();
        } catch {
          // Ignore if already stopped
        }
        const outBlob = await donePromise;
        if (outBlob.size > 4096 && paintedNonBlank) {
          const outUrl = g.URL.createObjectURL(outBlob);
          const isMp4 = mimeOutType === "video/mp4";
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
      throw new Error(
        "This video is taller than 720p and this browser couldn't resize it automatically — in iPhone picker tap Options > Medium size, or pick a <=720p clip.",
      );
    }

    const lowerMime = effectiveMime;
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
  } finally {
    if (mountedToBody) {
      try {
        g.document.body?.removeChild(video);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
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

  const { bytes } = await inspectUriBlob(input.uri);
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
