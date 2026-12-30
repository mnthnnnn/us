import type { Id } from "@/convex/_generated/dataModel";
import type { IceServerItem } from "@/lib/calls/webrtcEngine";

export type CachedIceResult = {
  iceServers: IceServerItem[];
  hasTurnRelay: boolean;
  provider: string;
};

type Entry = {
  expiresAt: number;
  promise: Promise<CachedIceResult>;
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const iceCache = new Map<string, Entry>();

/**
 * Pre-fetches and caches combined STUN + ephemeral TURN servers so accepting or placing a call
 * enters WebRTC negotiation with 0 ms credential-fetch wait.
 */
export function getOrPrefetchIceServers(
  spaceId: Id<"spaces">,
  fetcher: (args: { spaceId: Id<"spaces"> }) => Promise<CachedIceResult>,
  forceRefresh = false,
): Promise<CachedIceResult> {
  const key = String(spaceId);
  const now = Date.now();
  const existing = iceCache.get(key);
  if (!forceRefresh && existing && existing.expiresAt > now) {
    return existing.promise;
  }
  const promise = fetcher({ spaceId }).catch((err) => {
    if (iceCache.get(key)?.promise === promise) {
      iceCache.delete(key);
    }
    throw err;
  });
  iceCache.set(key, { expiresAt: now + CACHE_TTL_MS, promise });
  return promise;
}
