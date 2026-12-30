import { useSyncExternalStore } from "react";

let lastY = 0;
let compacted = false;
const hiddenKeys = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

export function reportTabScroll(y: number) {
  const delta = y - lastY;
  lastY = y;
  if (y < 24 && compacted) {
    compacted = false;
    notify();
    return;
  }
  if (delta > 8 && y > 48 && !compacted) {
    compacted = true;
    notify();
  } else if (delta < -10 && compacted) {
    compacted = false;
    notify();
  }
}

export function resetTabScroll() {
  if (!compacted && lastY === 0) return;
  lastY = 0;
  compacted = false;
  notify();
}

export function setTabBarHidden(key: string, hidden: boolean) {
  const prevHidden = hiddenKeys.size > 0;
  if (hidden) {
    hiddenKeys.add(key);
  } else {
    hiddenKeys.delete(key);
  }
  const nextHidden = hiddenKeys.size > 0;
  if (prevHidden !== nextHidden) {
    notify();
  }
}

export function useTabBarCollapsed(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => compacted,
    () => false,
  );
}

export function useTabBarHidden(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => hiddenKeys.size > 0,
    () => false,
  );
}
