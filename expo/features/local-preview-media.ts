import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform } from "react-native";

export interface LocalPreviewPhoto {
  id: string;
  title: string;
  caption: string;
  collection: string;
  photoRel: string;
  thumbRel: string;
  capturedAt: number;
  width: number;
  height: number;
  blurDataUrl?: string;
}

export interface LocalPreviewClip {
  id: string;
  caption: string;
  collection: string;
  clipRel: string;
  posterRel: string;
  capturedAt: number;
  durationSec: number;
  width: number;
  height: number;
  blurDataUrl?: string;
}

export interface LocalPreviewManifest {
  version: number;
  heroPhotos: string[];
  avatars: { saee: string | null; manthan: string | null };
  littleWindows: { saee: string | null; manthan: string | null };
  photos: LocalPreviewPhoto[];
  clips: LocalPreviewClip[];
}

export type PhotoFilterPreset =
  | "natural"
  | "dusk_warm"
  | "golden_hour"
  | "soft_film"
  | "plum_night";

export const PHOTO_FILTER_PRESETS: {
  key: PhotoFilterPreset;
  label: string;
  tint: string;
  tintOpacity: number;
}[] = [
  { key: "natural", label: "Natural", tint: "transparent", tintOpacity: 0 },
  { key: "dusk_warm", label: "Blush Glow", tint: "#FFD9E2", tintOpacity: 0.16 },
  { key: "golden_hour", label: "Golden Peach", tint: "#FFE3C7", tintOpacity: 0.18 },
  { key: "soft_film", label: "Ivory Film", tint: "#FFF4E6", tintOpacity: 0.12 },
  { key: "plum_night", label: "Midnight Rose", tint: "#3D1E3A", tintOpacity: 0.16 },
];

const LOCAL_PREFIX = "/__local_us_media/";

let cachedManifest: LocalPreviewManifest | null = null;
let loadAttempted = false;
const listeners = new Set<() => void>();

function notify() {
  for (const cb of listeners) cb();
}

function isLocalHostname(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as { location?: { hostname?: string } };
  const host = g.location?.hostname ?? "";
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function triggerLoad() {
  if (loadAttempted || !isLocalHostname()) return;
  loadAttempted = true;
  fetch(`${LOCAL_PREFIX}manifest.json`)
    .then((res) => (res.ok ? res.json() : null))
    .then((data: LocalPreviewManifest | null) => {
      if (data && Array.isArray(data.photos)) {
        cachedManifest = data;
        notify();
      }
    })
    .catch(() => {
      // Quietly fall back to dusk gradient art when no local preview archive is mounted.
    });
}

export function useLocalPreviewManifest(): LocalPreviewManifest | null {
  useEffect(() => {
    triggerLoad();
  }, []);
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => cachedManifest,
    () => null,
  );
}

export function localMediaUrl(relPath: string | null | undefined): string | null {
  if (!relPath || !cachedManifest) return null;
  return `${LOCAL_PREFIX}${relPath.replace(/^\/+/, "")}`;
}

export function usePreviewPhotoUri(
  key: "saee" | "manthan" | "memory" | "hero",
  index = 0,
): { uri: string | null; blurDataUrl?: string } {
  const manifest = useLocalPreviewManifest();
  if (!manifest) return { uri: null };

  if (key === "saee") {
    const rel = manifest.littleWindows.saee ?? manifest.avatars.saee ?? manifest.photos[0]?.photoRel;
    const match = manifest.photos.find((p) => p.photoRel === rel || p.thumbRel === rel);
    return { uri: localMediaUrl(rel), blurDataUrl: match?.blurDataUrl };
  }
  if (key === "manthan") {
    const rel =
      manifest.littleWindows.manthan ?? manifest.avatars.manthan ?? manifest.photos[1]?.photoRel;
    const match = manifest.photos.find((p) => p.photoRel === rel || p.thumbRel === rel);
    return { uri: localMediaUrl(rel), blurDataUrl: match?.blurDataUrl };
  }
  if (key === "hero") {
    const list = manifest.heroPhotos.length ? manifest.heroPhotos : manifest.photos.map((p) => p.photoRel);
    const rel = list[index % Math.max(1, list.length)];
    const match = manifest.photos.find((p) => p.photoRel === rel);
    return { uri: localMediaUrl(rel), blurDataUrl: match?.blurDataUrl };
  }
  const photo = manifest.photos[index % Math.max(1, manifest.photos.length)];
  return {
    uri: localMediaUrl(photo?.photoRel ?? photo?.thumbRel),
    blurDataUrl: photo?.blurDataUrl,
  };
}

export function usePreviewClipMedia(index = 0): {
  videoUrl: string | null;
  posterUrl: string | null;
  blurDataUrl?: string;
  durationSec: number;
} {
  const manifest = useLocalPreviewManifest();
  const [idx] = useState(index);
  if (!manifest || manifest.clips.length === 0) {
    return { videoUrl: null, posterUrl: null, durationSec: 12 };
  }
  const clip = manifest.clips[idx % manifest.clips.length];
  return {
    videoUrl: localMediaUrl(clip.clipRel),
    posterUrl: localMediaUrl(clip.posterRel),
    blurDataUrl: clip.blurDataUrl,
    durationSec: clip.durationSec,
  };
}
