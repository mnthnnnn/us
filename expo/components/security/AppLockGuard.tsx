import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState, StyleSheet, View } from "react-native";

import { subscribeAppLockVisibility } from "@/components/security/appLockVisibility";

import { DuskBackdrop } from "@/components/ui/LiquidGlass";
import { PairMark } from "@/features/shared";
import { isAppLockSessionUnlocked, resetAppLockSession } from "@/lib/appLockSession";
import { useLiveUs } from "@/lib/useLiveUs";

const TIMING_MS: Record<"immediately" | "1m" | "1h", number> = {
  immediately: 0,
  "1m": 60_000,
  "1h": 3_600_000,
};

/**
 * Enforces user-configured on-device App Lock on cold start and background return
 * (across both native AppState and mobile/PWA web visibilitychange) without Home flicker.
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

  const bypassRoute =
    pathname === "/lock" ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/calls");
  const needsLockNow = lockEnabled && !isAppLockSessionUnlocked() && !bypassRoute;

  // Cold-start enforcement when App Lock is enabled and current session has not yet unlocked.
  useEffect(() => {
    if (needsLockNow) {
      router.replace("/lock");
    }
  }, [needsLockNow, router]);

  useEffect(() => {
    if (!lockEnabled) return;

    const handleStateTransition = (isActive: boolean) => {
      if (!isActive) {
        backgroundedAt.current = Date.now();
        return;
      }
      if (backgroundedAt.current === null) return;
      const elapsed = Date.now() - backgroundedAt.current;
      backgroundedAt.current = null;
      const threshold = TIMING_MS[timingKey] ?? 60_000;
      if (elapsed >= threshold && !bypassRoute) {
        resetAppLockSession();
        router.replace("/lock");
      }
    };

    const sub = AppState.addEventListener("change", (next) => {
      handleStateTransition(next === "active");
    });
    const cleanWeb = subscribeAppLockVisibility(handleStateTransition);

    return () => {
      sub.remove();
      cleanWeb();
    };
  }, [bypassRoute, lockEnabled, router, timingKey]);

  if (!needsLockNow) return null;

  // Blush Ivory protective veil prevents Home/Chat from flashing for 1 frame before /lock mounts.
  return (
    <View
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, { zIndex: 9999, alignItems: "center", justifyContent: "center" }]}
    >
      <DuskBackdrop tone="dusk" />
      <PairMark size={48} />
    </View>
  );
}
