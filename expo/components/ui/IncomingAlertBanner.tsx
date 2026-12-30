import { LinearGradient } from "expo-linear-gradient";
import { usePathname, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useSyncExternalStore } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeInUp,
  FadeOutUp,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PairMark } from "@/features/shared";
import { tick } from "@/lib/haptics";
import { playNotificationChime } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, useAppColorScheme, useThemeColors } from "@/lib/theme";

export interface TopAlertPayload {
  id: number;
  title: string;
  body: string;
  route: string;
  kind: "message" | "ping" | "call" | "general";
}

type AlertState = TopAlertPayload | null;

let currentAlert: AlertState = null;
let alertCounter = 1;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
const alertListeners = new Set<() => void>();

function notifyAlertListeners() {
  for (const fn of alertListeners) fn();
}

function subscribeAlert(fn: () => void) {
  alertListeners.add(fn);
  return () => {
    alertListeners.delete(fn);
  };
}

function getAlertSnapshot(): AlertState {
  return currentAlert;
}

export function showIncomingTopAlert(input: {
  title: string;
  body: string;
  route: string;
  kind?: TopAlertPayload["kind"];
  playSound?: boolean;
}) {
  if (hideTimer) clearTimeout(hideTimer);
  const kind = input.kind ?? "general";
  currentAlert = {
    id: alertCounter++,
    title: input.title,
    body: input.body,
    route: input.route,
    kind,
  };
  notifyAlertListeners();

  if (input.playSound !== false) {
    playNotificationChime(kind);
  }

  // Also send an OS-level browser notification if permission is already granted & tab hidden
  if (Platform.OS === "web") {
    const g = globalThis as unknown as {
      document?: { hidden?: boolean };
      Notification?: {
        permission: string;
        new (title: string, opts?: { body?: string; tag?: string }): {
          onclick?: (() => void) | null;
        };
      };
    };
    if (g.Notification && g.Notification.permission === "granted" && g.document?.hidden) {
      try {
        const n = new g.Notification(input.title, {
          body: input.body,
          tag: `us-top-${kind}`,
        });
        n.onclick = () => {
          clearTopAlert();
        };
      } catch {}
    }
  }

  hideTimer = setTimeout(() => {
    currentAlert = null;
    notifyAlertListeners();
  }, kind === "call" ? 8000 : 4800);
}

export function clearTopAlert() {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = null;
  if (currentAlert !== null) {
    currentAlert = null;
    notifyAlertListeners();
  }
}

/**
 * Floating iOS-style top notification banner rendered above all tabs/screens.
 * Auto-clears message banners the moment the user enters Chat.
 */
export function IncomingAlertBannerHost() {
  const alert = useSyncExternalStore(subscribeAlert, getAlertSnapshot, getAlertSnapshot);
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";

  useEffect(() => {
    if (alert?.kind === "message" && (pathname === "/chat" || pathname === "/(tabs)/chat")) {
      clearTopAlert();
    }
  }, [alert?.kind, pathname]);

  if (!alert) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: Math.max(12, insets.top + 8),
        left: 14,
        right: 14,
        zIndex: 9999,
        alignItems: "center",
      }}
    >
      <Animated.View
        key={alert.id}
        entering={FadeInUp.springify().damping(18)}
        exiting={FadeOutUp.duration(180)}
        style={{ width: "100%", maxWidth: 440 }}
      >
        <View
          className="flex-row items-center gap-2 overflow-hidden rounded-[24px] px-4 py-3"
          style={{
            backgroundColor: dark ? "rgba(38, 15, 50, 0.94)" : "rgba(255, 250, 245, 0.95)",
            borderWidth: 1,
            borderColor: dark ? "rgba(232, 106, 146, 0.42)" : "#FFFFFF",
            shadowColor: "#E86A92",
            shadowOpacity: 0.28,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 10 },
            elevation: 12,
            ...(Platform.OS === "web"
              ? ({
                  backdropFilter: "blur(24px) saturate(165%)",
                  WebkitBackdropFilter: "blur(24px) saturate(165%)",
                } as object)
              : null),
          }}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              const target = alert.route;
              clearTopAlert();
              router.push(target as never);
            }}
            className="flex-1 flex-row items-center gap-3 active:opacity-80"
          >
            <View
              className="h-10 w-10 items-center justify-center rounded-full"
              style={{
                backgroundColor: dark ? "rgba(232, 106, 146, 0.22)" : "rgba(255, 217, 226, 0.65)",
              }}
            >
              {alert.kind === "call" ? (
                <SymbolView {...symbolProps("phone.fill")} size={18} tintColor={colors.rose} />
              ) : alert.kind === "message" ? (
                <SymbolView {...symbolProps("bubble.fill")} size={17} tintColor={colors.rose} />
              ) : (
                <PairMark size={26} />
              )}
            </View>

            <View className="flex-1 pr-1">
              <Text className="text-[12.5px] font-semibold text-rose" numberOfLines={1}>
                {alert.title}
              </Text>
              <Text className="text-[14px] font-medium text-foreground" numberOfLines={2}>
                {alert.body}
              </Text>
            </View>

            <View className="overflow-hidden rounded-full px-3 py-1.5">
              <LinearGradient
                colors={[...gradients.rosePeach]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Text className="text-[12px] font-semibold text-white">Open</Text>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
            onPress={clearTopAlert}
            className="h-7 w-7 items-center justify-center rounded-full bg-black/5 dark:bg-white/10"
          >
            <SymbolView {...symbolProps("xmark")} size={11} tintColor={colors.mutedForeground} />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}
