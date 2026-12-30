import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { LinearGradient } from "expo-linear-gradient";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { useTabBarCollapsed, useTabBarHidden } from "@/lib/tab-scroll";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useToastClearance } from "@/lib/toast-clearance";

import type { TabAction } from "./tab-action-shared";

const BAR_HEIGHT = 72;
const BAR_GAP = 18;

function TabBadgeIndicator({
  badge,
  dark,
}: {
  badge?: string | number | boolean | null;
  dark: boolean;
}) {
  const reduce = useReduceMotion();
  const pulse = useSharedValue(1);
  const prevRef = useRef<number | boolean>(false);
  const activeVal =
    typeof badge === "number"
      ? badge > 0
        ? badge
        : false
      : badge === "dot" || badge === true || (typeof badge === "string" && badge.length > 0);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = activeVal;
    const increased =
      (typeof activeVal === "number" && (typeof prev !== "number" || activeVal > prev)) ||
      (activeVal === true && prev === false);
    if (increased && !reduce) {
      pulse.value = withSequence(
        withSpring(1.26, { dampingRatio: 0.65, duration: 200 }),
        withSpring(1, { dampingRatio: 0.85, duration: 240 }),
      );
    }
  }, [activeVal, pulse, reduce]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  if (!activeVal) return null;

  const borderColor = dark ? "#22102C" : "#FFF8F0";

  if (typeof activeVal === "number") {
    const label = activeVal > 9 ? "9+" : String(activeVal);
    return (
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: -5,
            right: -11,
            minWidth: 17,
            height: 17,
            borderRadius: 9,
            paddingHorizontal: 4,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            borderWidth: 1.5,
            borderColor,
            ...(Platform.OS === "web"
              ? ({ boxShadow: "0 3px 10px rgba(232, 106, 146, 0.42)" } as object)
              : null),
          },
          pulseStyle,
        ]}
      >
        <LinearGradient
          colors={[...gradients.rosePeach]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Text
          style={[
            {
              color: "#FFFFFF",
              fontSize: 9.5,
              fontWeight: "700",
              lineHeight: 11,
            },
            tabularNums,
          ]}
        >
          {label}
        </Text>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          top: -2,
          right: -6,
          width: 8,
          height: 8,
          borderRadius: 4,
          overflow: "hidden",
          borderWidth: 1.5,
          borderColor,
          ...(Platform.OS === "web"
            ? ({ boxShadow: "0 2px 6px rgba(232, 106, 146, 0.42)" } as object)
            : null),
        },
        pulseStyle,
      ]}
    >
      <LinearGradient
        colors={[...gradients.rosePeach]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

/** Bottom space a tab screen's scroll content needs to clear the floating tab bar in Quick view. */
export function useTabBarClearance(): number {
  return BAR_HEIGHT + BAR_GAP * 2 + useSafeAreaInsets().bottom;
}

/**
 * Floating White Frosted Glass Tab Bar (Blush Ivory UI Boards) + Midnight Rose dark pair:
 * frosted capsule pill with active blush-rose pill indicator and rose->peach Create orb.
 */
export function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  action,
}: BottomTabBarProps & { action?: TabAction }) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const collapsed = useTabBarCollapsed();
  const storeHidden = useTabBarHidden();
  const [viewportKeyboardOpen, setViewportKeyboardOpen] = useState(false);
  const [barWidth, setBarWidth] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () => setViewportKeyboardOpen(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setViewportKeyboardOpen(false));

    let cleanVv: (() => void) | undefined;
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const checkViewport = () => {
        const vv = window.visualViewport;
        if (!vv) return;
        const shrunk = window.innerHeight - vv.height > 120;
        const activeTag = document.activeElement?.tagName?.toLowerCase();
        const inputActive = activeTag === "input" || activeTag === "textarea";
        setViewportKeyboardOpen(shrunk && inputActive);
      };
      const vv = window.visualViewport;
      vv?.addEventListener("resize", checkViewport);
      window.addEventListener("focusout", checkViewport);
      cleanVv = () => {
        vv?.removeEventListener("resize", checkViewport);
        window.removeEventListener("focusout", checkViewport);
      };
    }
    return () => {
      showSub.remove();
      hideSub.remove();
      cleanVv?.();
    };
  }, []);

  const barHidden = storeHidden || viewportKeyboardOpen;

  useToastClearance(barHidden ? 0 : BAR_HEIGHT + BAR_GAP);

  const routes = state.routes.filter((r) => {
    const o = descriptors[r.key].options as {
      href?: string | null;
      tabBarItemStyle?: { display?: string };
    };
    return o.href !== null && o.tabBarItemStyle?.display !== "none";
  });

  const activeRouteKey = state.routes[state.index]?.key;
  const activePos = Math.max(
    0,
    routes.findIndex((r) => r.key === activeRouteKey),
  );
  const slotWidth = barWidth > 12 ? (barWidth - 12) / Math.max(1, routes.length) : 0;

  const pillX = useSharedValue(0);
  const barScale = useSharedValue(1);
  const barTranslateY = useSharedValue(0);
  const barOpacity = useSharedValue(1);

  useEffect(() => {
    if (slotWidth <= 0) return;
    const target = activePos * slotWidth;
    pillX.value = reduce ? target : withSpring(target, { dampingRatio: 0.85, duration: 360 });
  }, [activePos, pillX, reduce, slotWidth]);

  useEffect(() => {
    const targetScale = barHidden ? 0.94 : collapsed ? 0.94 : 1;
    const targetY = barHidden ? 110 : 0;
    const targetOpacity = barHidden ? 0 : collapsed ? 0.94 : 1;
    barScale.value = reduce ? targetScale : withTiming(targetScale, { duration: 220 });
    barTranslateY.value = reduce ? targetY : withTiming(targetY, { duration: 230 });
    barOpacity.value = reduce ? targetOpacity : withTiming(targetOpacity, { duration: 200 });
  }, [barHidden, barOpacity, barScale, barTranslateY, collapsed, reduce]);

  const slidingPillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  const barScrimStyle = useAnimatedStyle(() => ({
    opacity: barOpacity.value,
  }));

  const barWrapStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: barTranslateY.value }, { scale: barScale.value }],
    opacity: barOpacity.value,
  }));

  const glass = {
    backgroundColor: dark ? "rgba(38, 15, 49, 0.78)" : "rgba(255, 255, 255, 0.68)",
    borderWidth: 1,
    borderColor: dark ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.78)",
    borderTopColor: dark ? "rgba(255, 224, 236, 0.28)" : "#FFFFFF",
    ...(Platform.OS === "web"
      ? ({
          backdropFilter: "blur(24px) saturate(165%)",
          WebkitBackdropFilter: "blur(24px) saturate(165%)",
          boxShadow: dark
            ? "0 14px 36px rgba(9, 3, 14, 0.56), inset 0 1px 0 rgba(255,224,236,0.2)"
            : "0 8px 24px rgba(180, 110, 130, 0.16), inset 0 1px 0 rgba(255,255,255,0.92)",
        } as object)
      : null),
  };

  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: BAR_HEIGHT + BAR_GAP * 2 + insets.bottom + 24,
            backgroundImage: dark
              ? "linear-gradient(to bottom, transparent, rgba(22, 10, 30, 0.88) 72%)"
              : "linear-gradient(to bottom, transparent, rgba(250, 240, 228, 0.88) 72%)",
          } as object,
          barScrimStyle,
        ]}
      />
      <View
        pointerEvents={barHidden ? "none" : "box-none"}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: BAR_GAP + insets.bottom,
          alignItems: "center",
          paddingHorizontal: 16,
        }}
      >
        <Animated.View
          style={[
            {
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              width: "100%",
              maxWidth: 440,
            },
            barWrapStyle,
          ]}
        >
          <View
            accessibilityRole="tablist"
            onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
              style={[
                glass,
                {
                  flex: 1,
                  flexDirection: "row",
                  height: BAR_HEIGHT,
                  padding: 6,
                  borderRadius: 36,
                  position: "relative",
                  overflow: "hidden",
                },
              ]}
            >
            {slotWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: "absolute",
                    top: 6,
                    left: 6,
                    width: slotWidth,
                    height: BAR_HEIGHT - 12,
                    borderRadius: (BAR_HEIGHT - 12) / 2,
                    overflow: "hidden",
                    borderWidth: 1,
                    borderColor: "rgba(255, 255, 255, 0.45)",
                    ...(Platform.OS === "web"
                      ? ({
                          boxShadow:
                            "0 6px 18px rgba(232, 106, 146, 0.34), inset 0 1px 0 rgba(255,255,255,0.55)",
                        } as object)
                      : null),
                  },
                  slidingPillStyle,
                ]}
              >
                <LinearGradient
                  colors={[...gradients.rosePeach]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            ) : null}

            {routes.map((route) => {
              const { options } = descriptors[route.key];
              const focused = activeRouteKey === route.key;
              const tint = focused
                ? "#FFFFFF"
                : dark
                  ? "rgba(255, 248, 240, 0.68)"
                  : "#9A7387";
              const label =
                typeof options.tabBarLabel === "string"
                  ? options.tabBarLabel
                  : (options.title ?? route.name);
              const badge = options.tabBarBadge;
              const onPress = () => {
                tick();
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              };
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  onPress={onPress}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 44,
                    paddingHorizontal: 2,
                    borderRadius: (BAR_HEIGHT - 8) / 2,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2,
                  }}
                >
                  <View>
                    {options.tabBarIcon?.({ focused, color: tint, size: 19 })}
                    <TabBadgeIndicator badge={badge} dark={dark} />
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 10,
                      fontWeight: focused ? "700" : "500",
                      letterSpacing: 0.1,
                      color: tint,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {action ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={action.title}
              onPress={() => {
                tick();
                router.push(action.href);
              }}
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                borderWidth: 1.5,
                borderColor: "rgba(255,255,255,0.75)",
                ...(Platform.OS === "web"
                  ? ({
                      boxShadow: "0 8px 22px rgba(232, 106, 146, 0.34)",
                    } as object)
                  : null),
              }}
            >
              <LinearGradient
                colors={[...gradients.rosePeach]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <SymbolView
                {...symbolProps(action.sf)}
                tintColor="#FFFFFF"
                size={21}
              />
            </Pressable>
          ) : null}
        </Animated.View>
      </View>
    </>
  );
}
