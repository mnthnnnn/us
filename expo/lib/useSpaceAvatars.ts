import { useEffect, useMemo, useState } from "react";

import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { useDemo } from "@/lib/demo-store";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";
import { getWarmItemSync, hydrateWarmStorage, setWarmItem } from "@/lib/warmStorage";

export interface AvatarImageSource {
  uri: string;
}

const AVATAR_DATA_CACHE_KEY = "us.avatarDataUri.v1";
const MAX_CACHED_AVATAR_BYTES = 160_000;
const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const avatarDataMemory = new Map<string, string>();
const avatarListeners = new Set<() => void>();
const avatarFetchingKeys = new Set<string>();
let avatarStorageHydrated = false;

function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += BASE64_CHARS[(n >>> 18) & 63];
    out += BASE64_CHARS[(n >>> 12) & 63];
    out += b === undefined ? "=" : BASE64_CHARS[(n >>> 6) & 63];
    out += c === undefined ? "=" : BASE64_CHARS[n & 63];
  }
  return out;
}

function ingestAvatarCache(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    let changed = false;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.startsWith("data:image/") && avatarDataMemory.get(k) !== v) {
        avatarDataMemory.set(k, v);
        changed = true;
      }
    }
    return changed;
  } catch {
    return false;
  }
}

function persistAvatarCache(): void {
  const entries = [...avatarDataMemory.entries()].slice(-4);
  const obj: Record<string, string> = {};
  for (const [k, v] of entries) obj[k] = v;
  setWarmItem(AVATAR_DATA_CACHE_KEY, JSON.stringify(obj));
}

function ensureAvatarCacheHydrated(): void {
  if (avatarStorageHydrated) return;
  avatarStorageHydrated = true;
  ingestAvatarCache(getWarmItemSync(AVATAR_DATA_CACHE_KEY));
  hydrateWarmStorage([AVATAR_DATA_CACHE_KEY], () => {
    if (ingestAvatarCache(getWarmItemSync(AVATAR_DATA_CACHE_KEY))) {
      for (const cb of avatarListeners) cb();
    }
  });
}

ensureAvatarCacheHydrated();

function cacheAvatarThumbnail(objectKey: string | undefined, signedUrl: string | undefined): void {
  if (!objectKey || !signedUrl || !signedUrl.startsWith("http")) return;
  if (avatarDataMemory.has(objectKey) || avatarFetchingKeys.has(objectKey)) return;
  avatarFetchingKeys.add(objectKey);

  void fetch(signedUrl)
    .then(async (res) => {
      if (!res.ok) return;
      const mime = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/webp";
      if (!mime.startsWith("image/")) return;
      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > MAX_CACHED_AVATAR_BYTES) return;
      const dataUrl = `data:${mime};base64,${bytesToBase64(new Uint8Array(buf))}`;
      avatarDataMemory.set(objectKey, dataUrl);
      persistAvatarCache();
      for (const cb of avatarListeners) cb();
    })
    .catch(() => {})
    .finally(() => {
      avatarFetchingKeys.delete(objectKey);
    });
}

/**
 * Resolves live signed R2 avatar URLs (with synchronous device Data-URI cache so PFPs paint in 0ms
 * on repeat opens even before signed URLs refresh) across Home, Chat, Calls, Widgets, Diary, and Us.
 */
export function useSpaceAvatars(localSelfPreviewUri?: string) {
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();
  const [, setAvatarTick] = useState(0);

  useEffect(() => {
    const notify = () => setAvatarTick((n) => n + 1);
    avatarListeners.add(notify);
    return () => {
      avatarListeners.delete(notify);
    };
  }, []);

  const isSaee = isLive
    ? (live.selfName ?? "").toLowerCase().includes("saee")
    : state.viewer === "saee";
  const selfRole = isSaee ? "saee" : "manthan";
  const partnerRole = isSaee ? "manthan" : "saee";

  const selfLocal = state.profiles[selfRole];
  const partnerLocal = state.profiles[partnerRole];
  const previewSelf = usePreviewPhotoUri(selfRole);
  const previewPartner = usePreviewPhotoUri(partnerRole);

  const selfKey = live.spaceData?.profile?.avatarR2Key ?? live.warmSelfAvatarKey;
  const partnerKey =
    live.spaceData?.partner?.avatarR2Key ??
    live.spaceData?.partnerPreset?.avatarR2Key ??
    live.warmPartnerAvatarKey;

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(() => [selfKey, partnerKey], [selfKey, partnerKey]),
  );

  const selfSignedUrl = selfKey ? r2Urls[selfKey] : undefined;
  const partnerSignedUrl = partnerKey ? r2Urls[partnerKey] : undefined;

  useEffect(() => {
    if (!isLive) return;
    cacheAvatarThumbnail(selfKey, selfSignedUrl);
    cacheAvatarThumbnail(partnerKey, partnerSignedUrl);
  }, [isLive, partnerKey, partnerSignedUrl, selfKey, selfSignedUrl]);

  const selfCachedData = selfKey ? avatarDataMemory.get(selfKey) : undefined;
  const partnerCachedData = partnerKey ? avatarDataMemory.get(partnerKey) : undefined;

  const selfAvatarUrl = selfCachedData ?? selfSignedUrl;
  const partnerAvatarUrl = partnerCachedData ?? partnerSignedUrl;

  const selfAvatarSrc: AvatarImageSource | null = useMemo(() => {
    if (localSelfPreviewUri) return { uri: localSelfPreviewUri };
    if (isLive && selfAvatarUrl) return { uri: selfAvatarUrl };
    if (selfLocal.localAvatarUri) return { uri: selfLocal.localAvatarUri };
    if (!isLive && previewSelf.uri) return { uri: previewSelf.uri };
    return null;
  }, [isLive, localSelfPreviewUri, previewSelf.uri, selfAvatarUrl, selfLocal.localAvatarUri]);

  const partnerAvatarSrc: AvatarImageSource | null = useMemo(() => {
    if (isLive && partnerAvatarUrl) return { uri: partnerAvatarUrl };
    if (!isLive && partnerLocal.localAvatarUri) return { uri: partnerLocal.localAvatarUri };
    if (!isLive && previewPartner.uri) return { uri: previewPartner.uri };
    return null;
  }, [isLive, partnerAvatarUrl, partnerLocal.localAvatarUri, previewPartner.uri]);

  return {
    isLive,
    isSaee,
    selfAvatarSrc,
    partnerAvatarSrc,
    selfAvatarUrl,
    partnerAvatarUrl,
  };
}
