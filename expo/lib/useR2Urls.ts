import { useAction } from "convex/react";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { getWarmItemSync, hydrateWarmStorage, setWarmItem } from "@/lib/warmStorage";

type CachedEntry = { url: string; expiresAt: number };

const CACHE_STORAGE_KEY = "us.r2UrlCache.v1";
const memoryUrlCache = new Map<string, CachedEntry>();
const prefetchedUrls = new Set<string>();
const hydrationListeners = new Set<() => void>();
let storageHydrated = false;

function isPrefetchableImageKey(objectKey: string): boolean {
  const lower = objectKey.toLowerCase();
  if (lower.includes("/voice/") || lower.includes("/clip/") || lower.includes("/file/")) {
    return lower.includes("/thumb/");
  }
  return /\.(webp|jpe?g|png|gif|heic|avif)(\?|$)/i.test(lower) || lower.includes("/thumb/") || lower.includes("/photo/");
}

function prefetchImagesBatch(pairs: [string, string][]): void {
  const urls: string[] = [];
  for (const [key, url] of pairs) {
    if (!url || !url.startsWith("http") || prefetchedUrls.has(url)) continue;
    if (!isPrefetchableImageKey(key)) continue;
    prefetchedUrls.add(url);
    urls.push(url);
  }
  if (urls.length === 0) return;
  try {
    void Image.prefetch(urls, "memory-disk");
  } catch {
    // Ignore prefetch errors in headless/test runtimes.
  }
}

function ingestSerializedCache(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as Record<string, CachedEntry>;
    const now = Date.now();
    let added = false;
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.url === "string" && typeof v.expiresAt === "number" && v.expiresAt > now) {
        if (!memoryUrlCache.has(k)) {
          memoryUrlCache.set(k, v);
          added = true;
        }
      }
    }
    return added;
  } catch {
    return false;
  }
}

function hydrateR2CacheSync(): void {
  if (storageHydrated) return;
  storageHydrated = true;
  ingestSerializedCache(getWarmItemSync(CACHE_STORAGE_KEY));
  hydrateWarmStorage([CACHE_STORAGE_KEY], () => {
    if (ingestSerializedCache(getWarmItemSync(CACHE_STORAGE_KEY))) {
      for (const listener of hydrationListeners) listener();
    }
  });
}

function persistR2Cache(): void {
  const now = Date.now();
  const entries: Record<string, CachedEntry> = {};
  let count = 0;
  for (const [k, v] of memoryUrlCache.entries()) {
    if (v.expiresAt > now) {
      entries[k] = v;
      count += 1;
      if (count >= 120) break;
    }
  }
  setWarmItem(CACHE_STORAGE_KEY, JSON.stringify(entries));
}

hydrateR2CacheSync();

/**
 * Primes a freshly uploaded R2 object key with its local URI so the sender renders the photo/thumb in 0ms
 * without waiting for a signed-GET round-trip.
 */
export function primeR2Url(objectKey: string | undefined | null, localUrl: string | undefined | null): void {
  if (!objectKey || !localUrl || !objectKey.startsWith("spaces/")) return;
  memoryUrlCache.set(objectKey, {
    url: localUrl,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });
  persistR2Cache();
}

/**
 * Resolves private R2 object keys into short-lived signed GET URLs in parallel batches (30/batch),
 * returning memory-cached hits synchronously on first render and prioritizing thumbnails before full images.
 */
function readCachedUrls(keysList: string[]): Record<string, string> {
  hydrateR2CacheSync();
  const now = Date.now();
  const out: Record<string, string> = {};
  for (const key of keysList) {
    const hit = memoryUrlCache.get(key);
    if (hit && hit.expiresAt > now) {
      out[key] = hit.url;
    }
  }
  return out;
}

export function useR2Urls(
  spaceId: Id<"spaces"> | undefined,
  keys: (string | undefined | null)[],
): Record<string, string> {
  const getSignedReadUrls = useAction(api.media.getSignedReadUrls);
  const rawSignature = keys.filter(Boolean).join("|");

  const uniqueKeys = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const k of rawSignature.split("|")) {
      if (!k || !k.startsWith("spaces/")) continue;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(k);
    }
    // Resolve lightweight thumbnails & posters ahead of heavy full-resolution objects.
    out.sort((a, b) => {
      const aThumb = a.includes("/thumb/") ? 0 : 1;
      const bThumb = b.includes("/thumb/") ? 0 : 1;
      return aThumb - bThumb;
    });
    return out;
  }, [rawSignature]);

  const stableSignature = uniqueKeys.join("|");
  const [resolved, setResolved] = useState<Record<string, string>>(() =>
    readCachedUrls(uniqueKeys),
  );
  const [, setHydrateTick] = useState(0);
  const inFlightRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const notify = () => {
      if (mountedRef.current) setHydrateTick((n) => n + 1);
    };
    hydrationListeners.add(notify);
    return () => {
      mountedRef.current = false;
      hydrationListeners.delete(notify);
    };
  }, []);

  useEffect(() => {
    if (!stableSignature) return;
    const pairs: [string, string][] = [];
    const now = Date.now();
    for (const key of stableSignature.split("|")) {
      const hit = memoryUrlCache.get(key);
      if (hit && hit.expiresAt > now) pairs.push([key, hit.url]);
    }
    prefetchImagesBatch(pairs);
  }, [stableSignature]);

  useEffect(() => {
    if (!spaceId || !stableSignature) return;
    const now = Date.now();
    const keysList = stableSignature.split("|");

    const missing: string[] = [];
    for (const key of keysList) {
      const hit = memoryUrlCache.get(key);
      if (hit && hit.expiresAt - 60_000 > now) continue;
      if (!inFlightRef.current.has(key)) {
        missing.push(key);
      }
    }

    if (missing.length === 0) return;

    const batches: string[][] = [];
    for (let i = 0; i < missing.length; i += 30) {
      batches.push(missing.slice(i, i + 30));
    }

    for (const batch of batches) {
      for (const k of batch) inFlightRef.current.add(k);
      getSignedReadUrls({ spaceId, objectKeys: batch })
        .then((map) => {
          const fresh: Record<string, string> = {};
          const cacheNow = Date.now();
          for (const [k, v] of Object.entries(map)) {
            const existing = memoryUrlCache.get(k);
            // Keep existing valid URL string stable (> 60s left) so expo-image never re-downloads & flickers PFPs.
            if (existing && existing.expiresAt - 60_000 > cacheNow) {
              fresh[k] = existing.url;
            } else {
              memoryUrlCache.set(k, v);
              fresh[k] = v.url;
            }
          }
          persistR2Cache();
          prefetchImagesBatch(Object.entries(fresh));
          if (mountedRef.current && Object.keys(fresh).length > 0) {
            setResolved((prev) => ({ ...prev, ...fresh }));
          }
        })
        .catch(() => {})
        .finally(() => {
          for (const k of batch) inFlightRef.current.delete(k);
        });
    }
  }, [getSignedReadUrls, spaceId, stableSignature]);

  return useMemo(() => {
    if (!stableSignature) return resolved;
    const now = Date.now();
    const out: Record<string, string> = { ...resolved };
    for (const key of stableSignature.split("|")) {
      const hit = memoryUrlCache.get(key);
      if (hit && hit.expiresAt > now) {
        out[key] = hit.url;
      }
    }
    return out;
  }, [resolved, stableSignature]);
}
