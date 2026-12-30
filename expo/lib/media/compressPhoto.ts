import { SaveFormat, manipulateAsync } from "expo-image-manipulator";

import { MEDIA_CAPS, computeResizeDimensions } from "./mediaCaps";

export interface PreparedPhoto {
  uri: string;
  width: number;
  height: number;
  bytes: number;
  mimeType: "image/webp";
  thumbUri: string;
  thumbWidth: number;
  thumbHeight: number;
  thumbBytes: number;
  blurPlaceholder: string;
}

async function measureUriBytes(uri: string): Promise<number> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return blob.size;
}

/**
 * Compresses a photo on-device BEFORE uploading to Cloudflare R2:
 * - Max 2048px long edge, WebP format, target ~150-400 KB (unless `keepOriginalQuality` is enabled)
 * - Strips EXIF/GPS metadata automatically by re-encoding, while preserving orientation & colour
 * - Generates a ~400px WebP thumbnail (20-50 KB) + soft blur placeholder
 */
export async function compressPhotoForUpload(input: {
  uri: string;
  width?: number;
  height?: number;
  keepOriginalQuality?: boolean;
}): Promise<PreparedPhoto> {
  const resizeAction =
    input.width && input.height
      ? [{ resize: computeResizeDimensions(input.width, input.height, MEDIA_CAPS.photo.maxLongEdgePx) }]
      : [{ resize: { width: MEDIA_CAPS.photo.maxLongEdgePx } }];

  const qualities = input.keepOriginalQuality
    ? [MEDIA_CAPS.photo.originalQuality]
    : [...MEDIA_CAPS.photo.qualitySteps];

  let mainResult = await manipulateAsync(input.uri, resizeAction, {
    compress: qualities[0],
    format: SaveFormat.WEBP,
  });
  let mainBytes = await measureUriBytes(mainResult.uri);

  if (!input.keepOriginalQuality) {
    for (let i = 1; i < qualities.length && mainBytes > MEDIA_CAPS.photo.targetMaxBytes; i++) {
      const candidate = await manipulateAsync(input.uri, resizeAction, {
        compress: Math.max(MEDIA_CAPS.photo.qualityFloor, qualities[i]),
        format: SaveFormat.WEBP,
      });
      const candidateBytes = await measureUriBytes(candidate.uri);
      mainResult = candidate;
      mainBytes = candidateBytes;
    }
  }

  const thumbResize = computeResizeDimensions(
    mainResult.width,
    mainResult.height,
    MEDIA_CAPS.photo.thumbLongEdgePx,
  );
  const thumbResult = await manipulateAsync(
    mainResult.uri,
    [{ resize: thumbResize }],
    { compress: MEDIA_CAPS.photo.thumbQuality, format: SaveFormat.WEBP },
  );
  const thumbBytes = await measureUriBytes(thumbResult.uri);

  return {
    uri: mainResult.uri,
    width: mainResult.width,
    height: mainResult.height,
    bytes: mainBytes,
    mimeType: "image/webp",
    thumbUri: thumbResult.uri,
    thumbWidth: thumbResult.width,
    thumbHeight: thumbResult.height,
    thumbBytes,
    blurPlaceholder: "L6PZfSi_.AyE_3t7t7R**0o#DgR4",
  };
}
