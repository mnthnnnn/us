import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { isAppLockSessionUnlocked, resetAppLockSession } from "@/lib/appLockSession";
import { useLiveUs } from "@/lib/useLiveUs";

const TIMING_MS: Record<"immediately" | "1m" | "1h", number> = {
  immediately: 0,
  "1m": 60_000,
  "1h": 3_600_000,
};

/**
 * Enforces user-configured on-device App Lock both on cold start and when returning from background.
 */
export function AppLockGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const live = useLiveUs();
  const backgroundedAt = useRef<number | null>(null);

  const lockEnabled = live.isLive
    ? Boolean(live.spaceData?.preferences?.appLockEnabled)
    : false;
  const timingKey = live.spaceData?.preferences?.appLockTiming ?? "1m";

  // Cold-start enforcement when App Lock is enabled and current session has not yet unlocked.
  useEffect(() => {
    if (!lockEnabled) return;
    if (
      !isAppLockSessionUnlocked() &&
      pathname !== "/lock" &&
      !pathname.startsWith("/onboarding") &&
      !pathname.startsWith("/calls")
    ) {
      router.replace("/lock");
    }
  }, [lockEnabled, pathname, router]);

  useEffect(() => {
    if (!lockEnabled) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") {
        backgroundedAt.current = Date.now();
        return;
      }
      if (backgroundedAt.current === null) return;
      const elapsed = Date.now() - backgroundedAt.current;
      backgroundedAt.current = null;
      const threshold = TIMING_MS[timingKey] ?? 60_000;
      if (
        elapsed >= threshold &&
        pathname !== "/lock" &&
        !pathname.startsWith("/onboarding") &&
        !pathname.startsWith("/calls")
      ) {
        resetAppLockSession();
        router.push("/lock");
      }
    });
    return () => sub.remove();
  }, [lockEnabled, pathname, router, timingKey]);

  return null;
}
