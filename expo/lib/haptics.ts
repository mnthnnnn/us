import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

let hapticsEnabled = true;
let hapticsQuietSilenced = false;

export function setHapticPreferences(opts: { enabled?: boolean; inQuietHours?: boolean }) {
  if (opts.enabled !== undefined) hapticsEnabled = opts.enabled;
  if (opts.inQuietHours !== undefined) hapticsQuietSilenced = opts.inQuietHours;
}

export function getHapticsEnabled(): boolean {
  return hapticsEnabled && !hapticsQuietSilenced;
}

function pulseWebVibration(pattern: number | number[]) {
  if (Platform.OS !== "web" || !getHapticsEnabled()) return;
  const nav = (
    globalThis as unknown as {
      navigator?: {
        vibrate?: (p: number | number[]) => void;
        userActivation?: { hasBeenActive?: boolean };
      };
    }
  ).navigator;
  if (nav?.userActivation && !nav.userActivation.hasBeenActive) return;
  try {
    nav?.vibrate?.(pattern);
  } catch {}
}

/** A light detent for a scrub step or tab switch. Never harsh. */
export function tick() {
  if (!getHapticsEnabled()) return;
  if (Platform.OS === "web") {
    pulseWebVibration(8);
    return;
  }
  if (Platform.OS !== "android") {
    Haptics.selectionAsync().catch(() => {});
    return;
  }
  Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Frequent_Tick).catch(() =>
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick).catch(() => {}),
  );
}

/** Petal-tick confirmation when saved/completed. */
export function success() {
  if (!getHapticsEnabled()) return;
  if (Platform.OS === "web") {
    pulseWebVibration([14, 45, 22]);
    return;
  }
  if (Platform.OS === "android") {
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm).catch(() => {});
    return;
  }
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** Soft impact for hearts & cards landing. */
export function impact() {
  if (!getHapticsEnabled()) return;
  if (Platform.OS === "web") {
    pulseWebVibration(12);
    return;
  }
  if (Platform.OS === "android") {
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Gesture_End).catch(() =>
      Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Context_Click).catch(() => {}),
    );
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** Matched two-beat heartbeat thump (lub-dub) for pings, merge-circles unlock & Little Window heart. */
export function heartbeatHaptic() {
  if (!getHapticsEnabled()) return;
  if (Platform.OS === "web") {
    pulseWebVibration([35, 90, 26]);
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  setTimeout(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, 130);
}

/**
 * Physiological two-beat lub-dub (~72 BPM cadence) whose warmth/intensity grows gently with hold duration.
 */
export function heartbeatLubDubHaptic(intensity = 0.5) {
  if (!getHapticsEnabled()) return;
  const clamped = Math.max(0.25, Math.min(1, intensity));
  if (Platform.OS === "web") {
    const lub = Math.round(28 + clamped * 30);
    const dub = Math.round(20 + clamped * 22);
    pulseWebVibration([lub, 118, dub]);
    return;
  }
  const firstStyle =
    clamped > 0.7
      ? Haptics.ImpactFeedbackStyle.Heavy
      : Haptics.ImpactFeedbackStyle.Medium;
  const secondStyle =
    clamped > 0.75
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Light;
  Haptics.impactAsync(firstStyle).catch(() => {});
  setTimeout(() => {
    if (getHapticsEnabled()) {
      Haptics.impactAsync(secondStyle).catch(() => {});
    }
  }, 155);
}

/** Gentle petal heart burst haptic. */
export function heartBurstHaptic() {
  if (!getHapticsEnabled()) return;
  if (Platform.OS === "web") {
    pulseWebVibration([12, 40, 16]);
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  setTimeout(() => {
    Haptics.selectionAsync().catch(() => {});
  }, 90);
}

/** Soft double-tap error haptic (never harsh buzzer). */
export function softErrorHaptic() {
  if (!getHapticsEnabled()) return;
  if (Platform.OS === "web") {
    pulseWebVibration([18, 80, 18]);
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  setTimeout(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, 110);
}
