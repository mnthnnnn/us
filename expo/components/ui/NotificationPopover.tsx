import { useMutation, usePaginatedQuery } from "convex/react";
import { BlurView } from "expo-blur";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/convex/_generated/api";
import { useDemo } from "@/lib/demo-store";
import { tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { hairline, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

interface PopoverNotificationItem {
  id: string;
  title: string;
  body: string;
  route: string;
  timeLabel: string;
  isNew: boolean;
}

/**
 * Floating Blush Ivory / Midnight Rose notification popover anchored smoothly under the bell icon.
 * Opens in place with spring physics instead of replacing the current tab/screen.
 */
export function NotificationPopover({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const live = useLiveUs();
  const { state } = useDemo();

  const [mounted, setMounted] = useState(visible);
  const [readIdsLocal, setReadIdsLocal] = useState<Record<string, boolean>>({});
  const progress = useSharedValue(0);

  const liveNotifications = usePaginatedQuery(
    api.notifications.listNotifications,
    live.isLive && live.spaceId && visible ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 20 },
  );
  const markRead = useMutation(api.notifications.markNotificationsRead);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduce) {
        progress.value = 1;
      } else {
        progress.value = 0;
        progress.value = withSpring(1, { dampingRatio: 0.82, duration: 360 });
      }
    } else if (mounted) {
      if (reduce) {
        progress.value = 0;
        setMounted(false);
      } else {
        progress.value = withTiming(0, { duration: 190, easing: Easing.out(Easing.cubic) });
        const t = setTimeout(() => setMounted(false), 195);
        return () => clearTimeout(t);
      }
    }
    return undefined;
  }, [mounted, progress, reduce, visible]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const cardStyle = useAnimatedStyle(() => {
    if (reduce) return { opacity: progress.value };
    return {
      opacity: progress.value,
      transform: [
        { translateY: (1 - progress.value) * -14 },
        { scale: 0.88 + progress.value * 0.12 },
      ],
    };
  });

  if (!mounted) return null;

  const items: PopoverNotificationItem[] = live.isLive
    ? liveNotifications.results.map((n) => ({
        id: n._id as string,
        title: n.genericTitle,
        body: n.genericBody,
        route: n.targetRoute,
        timeLabel: new Date(n.createdAt).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
        isNew: !n.readAt && !readIdsLocal[n._id as string],
      }))
    : state.notificationFeed.map((n) => ({
        ...n,
        isNew: n.isNew && !readIdsLocal[n.id],
      }));

  const unreadCount = items.filter((i) => i.isNew).length;

  const handleMarkAllRead = () => {
    tick();
    const map: Record<string, boolean> = {};
    for (const item of items) map[item.id] = true;
    setReadIdsLocal((prev) => ({ ...prev, ...map }));
    if (live.isLive && live.spaceId) {
      void markRead({ spaceId: live.spaceId }).catch(() => {});
    }
  };

  const navigateItem = (item: PopoverNotificationItem) => {
    tick();
    setReadIdsLocal((prev) => ({ ...prev, [item.id]: true }));
    if (live.isLive && live.spaceId && item.isNew) {
      void markRead({ spaceId: live.spaceId }).catch(() => {});
    }
    onClose();
    setTimeout(() => {
      router.push(item.route as never);
    }, 120);
  };

  const topOffset = Math.max(66, insets.top + 58);

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={StyleSheet.absoluteFill}>
        {/* Smooth backdrop dim */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: dark ? "rgba(8, 2, 14, 0.44)" : "rgba(61, 30, 58, 0.14)" },
            backdropStyle,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close notifications"
            style={StyleSheet.absoluteFill}
            onPress={() => {
              tick();
              onClose();
            }}
          />
        </Animated.View>

        {/* Anchored Liquid Glass Popover Card */}
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            top: topOffset,
            left: 16,
            right: 16,
            alignItems: "flex-end",
          }}
        >
          <Animated.View
            style={[
              {
                width: "100%",
                maxWidth: 358,
                maxHeight: 440,
                borderRadius: 26,
                overflow: "hidden",
                backgroundColor: dark ? "rgba(38, 15, 49, 0.90)" : "rgba(255, 251, 246, 0.88)",
                borderWidth: 1,
                borderColor: dark ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.96)",
                shadowColor: dark ? "#07020A" : "#3D1E3A",
                shadowOpacity: dark ? 0.5 : 0.16,
                shadowRadius: 28,
                shadowOffset: { width: 0, height: 14 },
                elevation: 10,
                ...(Platform.OS === "web"
                  ? ({
                      transformOrigin: "top right",
                      backdropFilter: "blur(28px) saturate(180%)",
                      WebkitBackdropFilter: "blur(28px) saturate(180%)",
                      boxShadow: dark
                        ? "0 20px 44px rgba(8, 2, 14, 0.58), inset 0 1px 0 rgba(255,224,236,0.24)"
                        : "0 18px 40px rgba(61, 30, 58, 0.14), inset 0 1.5px 0 #FFFFFF",
                    } as object)
                  : null),
              },
              cardStyle,
            ]}
          >
            {Platform.OS !== "web" ? (
              <BlurView
                intensity={46}
                tint={dark ? "dark" : "light"}
                style={StyleSheet.absoluteFill}
              />
            ) : null}

            {/* Header */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 18,
                paddingTop: 15,
                paddingBottom: 12,
                borderBottomWidth: hairline,
                borderBottomColor: dark ? "rgba(255,255,255,0.10)" : "rgba(180,110,130,0.16)",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text
                  style={{
                    fontFamily: "Fraunces_500Medium",
                    fontSize: 20,
                    color: colors.foreground,
                  }}
                >
                  Activity
                </Text>
                {unreadCount > 0 ? (
                  <View
                    style={{
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      backgroundColor: dark ? "rgba(232,106,146,0.24)" : "rgba(255,217,226,0.75)",
                    }}
                  >
                    <Text
                      style={[
                        { fontSize: 10.5, fontWeight: "600", color: colors.rose },
                        tabularNums,
                      ]}
                    >
                      {unreadCount} new
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {unreadCount > 0 ? (
                  <Pressable onPress={handleMarkAllRead}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: colors.rose }}>
                      Mark read
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close notifications popup"
                  onPress={() => {
                    tick();
                    onClose();
                  }}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(61,30,58,0.06)",
                  }}
                >
                  <SymbolView {...symbolProps("xmark")} size={12} tintColor={colors.mutedForeground} />
                </Pressable>
              </View>
            </View>

            {/* Notification List */}
            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 286 }}
              contentContainerStyle={{ padding: 10, gap: 6 }}
            >
              {items.length === 0 ? (
                <View style={{ alignItems: "center", paddingVertical: 28, paddingHorizontal: 16 }}>
                  <SymbolView {...symbolProps("bell")} size={22} tintColor={colors.mutedForeground} />
                  <Text
                    style={{
                      marginTop: 8,
                      fontFamily: "Fraunces_500Medium",
                      fontSize: 17,
                      color: colors.foreground,
                    }}
                  >
                    All quiet
                  </Text>
                  <Text
                    style={{
                      marginTop: 3,
                      fontSize: 12.5,
                      textAlign: "center",
                      color: colors.mutedForeground,
                    }}
                  >
                    Gentle moments from your space appear here.
                  </Text>
                </View>
              ) : (
                items.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => navigateItem(item)}
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 10,
                      borderRadius: 18,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      backgroundColor: item.isNew
                        ? dark
                          ? "rgba(232,106,146,0.14)"
                          : "rgba(255, 217, 226, 0.36)"
                        : dark
                          ? "rgba(255,255,255,0.035)"
                          : "rgba(255,255,255,0.48)",
                      borderWidth: 1,
                      borderColor: item.isNew
                        ? dark
                          ? "rgba(232,106,146,0.28)"
                          : "rgba(255,255,255,0.9)"
                        : dark
                          ? "rgba(255,255,255,0.06)"
                          : "rgba(255,255,255,0.7)",
                    }}
                  >
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        marginTop: 5,
                        backgroundColor: item.isNew
                          ? colors.rose
                          : dark
                            ? "rgba(255,255,255,0.18)"
                            : "rgba(154,115,135,0.25)",
                      }}
                    />
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: 2,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "600",
                            letterSpacing: 1.1,
                            color: item.isNew ? colors.rose : colors.mutedForeground,
                          }}
                        >
                          {item.title.toUpperCase()}
                        </Text>
                        <Text
                          style={[
                            { fontSize: 11, color: colors.mutedForeground },
                            tabularNums,
                          ]}
                        >
                          {item.timeLabel}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={2}
                        style={{
                          fontSize: 13.5,
                          lineHeight: 18,
                          color: colors.foreground,
                        }}
                      >
                        {item.body}
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>

            {/* Footer Actions */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 16,
                paddingVertical: 11,
                borderTopWidth: hairline,
                borderTopColor: dark ? "rgba(255,255,255,0.10)" : "rgba(180,110,130,0.16)",
              }}
            >
              <Pressable
                onPress={() => {
                  tick();
                  onClose();
                  setTimeout(() => router.push("/settings/notifications"), 120);
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: colors.mutedForeground }}>
                  Preferences ›
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  tick();
                  onClose();
                  setTimeout(() => router.push("/notifications"), 120);
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: colors.rose }}>
                  See all ›
                </Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}
