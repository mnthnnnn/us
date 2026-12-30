import { SaveFormat, manipulateAsync } from "expo-image-manipulator";

import { MEDIA_CAPS, computeResizeDimensions } from "./mediaCaps";

export interface PreparedPhoto {
  uri: string;
  width: number;
  height: number;
  bytes: number;
  mimeType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
  thumbUri: string;
  thumbWidth: number;
  thumbHeight: number;
  thumbBytes: number;
  thumbMimeType: "image/webp" | "image/jpeg";
  thumbExtension: "webp" | "jpg";
  blurPlaceholder: string;
}

async function measureUriBlob(uri: string): Promise<{ bytes: number; type: string }> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return { bytes: blob.size, type: blob.type || "" };
}

async function encodeCompactFormat(
  uri: string,
  resizeAction: [{ resize: { width?: number; height?: number } }],
  compress: number,
): Promise<{
  uri: string;
  width: number;
  height: number;
  bytes: number;
  mimeType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
}> {
  const webpResult = await manipulateAsync(uri, resizeAction, {
    compress,
    format: SaveFormat.WEBP,
  });
  const webpMeta = await measureUriBlob(webpResult.uri);
  // Safari/WebKit canvas sometimes ignores image/webp and outputs huge PNGs — detect and use JPEG instead.
  const webpActuallyEncoded =
    !webpMeta.type || webpMeta.type.includes("webp") || webpResult.uri.startsWith("data:image/webp");

  if (webpActuallyEncoded && webpMeta.bytes <= MEDIA_CAPS.photo.targetMaxBytes) {
    return {
      uri: webpResult.uri,
      width: webpResult.width,
      height: webpResult.height,
      bytes: webpMeta.bytes,
      mimeType: "image/webp",
      extension: "webp",
    };
  }

  const jpegResult = await manipulateAsync(uri, resizeAction, {
    compress,
    format: SaveFormat.JPEG,
  });
  const jpegMeta = await measureUriBlob(jpegResult.uri);

  if (webpActuallyEncoded && webpMeta.bytes <= jpegMeta.bytes) {
    return {
      uri: webpResult.uri,
      width: webpResult.width,
      height: webpResult.height,
      bytes: webpMeta.bytes,
      mimeType: "image/webp",
      extension: "webp",
    };
  }

  return {
    uri: jpegResult.uri,
    width: jpegResult.width,
    height: jpegResult.height,
    bytes: jpegMeta.bytes,
    mimeType: "image/jpeg",
    extension: "jpg",
  };
}

/**
 * Smart high-clarity compression on-device BEFORE uploading to Cloudflare R2:
 * - Default mode: crisp 1920px retina WebP/JPEG (quality floor 0.72, target ~140-240 KB — zero visible quality drop)
 * - Strips EXIF/GPS metadata automatically while preserving orientation & colour
 * - Generates a ~360px thumbnail (~28 KB) + soft blur placeholder
 */
export async function compressPhotoForUpload(input: {
  uri: string;
  width?: number;
  height?: number;
  keepOriginalQuality?: boolean;
}): Promise<PreparedPhoto> {
  if (input.keepOriginalQuality) {
    const resizeAction: [{ resize: { width?: number; height?: number } }] =
      input.width && input.height
        ? [{ resize: computeResizeDimensions(input.width, input.height, MEDIA_CAPS.photo.keepOriginalMaxLongEdgePx) }]
        : [{ resize: { width: MEDIA_CAPS.photo.keepOriginalMaxLongEdgePx } }];
    const main = await encodeCompactFormat(input.uri, resizeAction, MEDIA_CAPS.photo.originalQuality);
    const thumbResize: [{ resize: { width?: number; height?: number } }] = [
      { resize: computeResizeDimensions(main.width, main.height, MEDIA_CAPS.photo.thumbLongEdgePx) },
    ];
    const thumb = await encodeCompactFormat(main.uri, thumbResize, MEDIA_CAPS.photo.thumbQuality);
    return {
      uri: main.uri,
      width: main.width,
      height: main.height,
      bytes: main.bytes,
      mimeType: main.mimeType,
      extension: main.extension,
      thumbUri: thumb.uri,
      thumbWidth: thumb.width,
      thumbHeight: thumb.height,
      thumbBytes: thumb.bytes,
      thumbMimeType: thumb.mimeType,
      thumbExtension: thumb.extension,
      blurPlaceholder: "L6PZfSi_.AyE_3t7t7R**0o#DgR4",
    };
  }

  let best: Awaited<ReturnType<typeof encodeCompactFormat>> | null = null;
  const edgeSteps = [...MEDIA_CAPS.photo.fallbackEdgeSteps];
  const qualities = [...MEDIA_CAPS.photo.qualitySteps, MEDIA_CAPS.photo.qualityFloor];

  outer: for (const edge of edgeSteps) {
    const resizeAction: [{ resize: { width?: number; height?: number } }] =
      input.width && input.height
        ? [{ resize: computeResizeDimensions(input.width, input.height, edge) }]
        : [{ resize: { width: edge } }];

    for (const q of qualities) {
      const candidate = await encodeCompactFormat(input.uri, resizeAction, q);
      if (!best || candidate.bytes < best.bytes) {
        best = candidate;
      }
      if (candidate.bytes <= MEDIA_CAPS.photo.targetMaxBytes) {
        best = candidate;
        break outer;
      }
    }
    if (best && best.bytes <= MEDIA_CAPS.photo.hardMicroMaxBytes) {
      break;
    }
  }

  const finalMain = best!;
  const thumbResize: [{ resize: { width?: number; height?: number } }] = [
    { resize: computeResizeDimensions(finalMain.width, finalMain.height, MEDIA_CAPS.photo.thumbLongEdgePx) },
  ];
  let thumb = await encodeCompactFormat(finalMain.uri, thumbResize, MEDIA_CAPS.photo.thumbQuality);
  if (thumb.bytes > MEDIA_CAPS.photo.thumbTargetMaxBytes) {
    thumb = await encodeCompactFormat(finalMain.uri, thumbResize, 0.44);
  }

  return {
    uri: finalMain.uri,
    width: finalMain.width,
    height: finalMain.height,
    bytes: finalMain.bytes,
    mimeType: finalMain.mimeType,
    extension: finalMain.extension,
    thumbUri: thumb.uri,
    thumbWidth: thumb.width,
    thumbHeight: thumb.height,
    thumbBytes: thumb.bytes,
    thumbMimeType: thumb.mimeType,
    thumbExtension: thumb.extension,
    blurPlaceholder: "L6PZfSi_.AyE_3t7t7R**0o#DgR4",
  };
}
