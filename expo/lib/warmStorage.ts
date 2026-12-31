import AsyncStorage from "@react-native-async-storage/async-storage";

const memoryCache = new Map<string, string>();
const hydratedKeys = new Set<string>();
const pendingKeys = new Set<string>();

/** Reads a cached warm string synchronously from memory (populated via AsyncStorage on native). */
export function getWarmItemSync(key: string): string | null {
  return memoryCache.get(key) ?? null;
}

/** Writes or removes a warm cache entry in memory and persists asynchronously to AsyncStorage. */
export function setWarmItem(key: string, value: string | null): void {
  if (value === null) {
    memoryCache.delete(key);
    void AsyncStorage.removeItem(key).catch(() => {});
    return;
  }
  memoryCache.set(key, value);
  void AsyncStorage.setItem(key, value).catch(() => {});
}

/** Hydrates native AsyncStorage keys into memory once so warm snapshots & signed URLs resolve fast. */
export function hydrateWarmStorage(keys: string[], onReady?: () => void): void {
  const missing = keys.filter((k) => !hydratedKeys.has(k) && !pendingKeys.has(k));
  if (missing.length === 0) return;
  for (const k of missing) pendingKeys.add(k);

  void AsyncStorage.multiGet(missing)
    .then((pairs) => {
      let changed = false;
      for (const [k, v] of pairs) {
        hydratedKeys.add(k);
        pendingKeys.delete(k);
        if (typeof v === "string" && !memoryCache.has(k)) {
          memoryCache.set(k, v);
          changed = true;
        }
      }
      if (changed) onReady?.();
    })
    .catch(() => {
      for (const k of missing) pendingKeys.delete(k);
    });
}
