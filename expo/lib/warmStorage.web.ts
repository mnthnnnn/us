/** Reads a cached warm string synchronously from browser localStorage on web. */
export function getWarmItemSync(key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Writes or removes a warm cache entry synchronously in browser localStorage on web. */
export function setWarmItem(key: string, value: string | null): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota / private mode restrictions cleanly.
  }
}

/** No-op on web because localStorage is already read synchronously in getWarmItemSync. */
export function hydrateWarmStorage(_keys: string[], _onReady?: () => void): void {}
