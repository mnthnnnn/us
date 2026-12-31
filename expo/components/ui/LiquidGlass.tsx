import { BlurView } from "expo-blur";
import { Image, type ImageProps } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SymbolView } from "expo-symbols";
import { type ReactNode, useEffect, useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import {
  PHOTO_FILTER_PRESETS,
  type PhotoFilterPreset,
  usePreviewPhotoUri,
} from "@/features/local-preview-media";
import { tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { gradients, radius, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export type DuskTone = "dusk" | "warm" | "rose" | "dawn" | "midnight";

const LIGHT_GLOWS: Record<
  DuskTone,
  { topColor: string; bottomColor: string; midColor: string }
> = {
  dusk: { topColor: "#FFD7E2", bottomColor: "#FFE2C4", midColor: "#FCE5EC" },
  warm: { topColor: "#FFE2C4", bottomColor: "#FFD7E2", midColor: "#FFF1DF" },
  rose: { topColor: "#FFD2DF", bottomColor: "#FFE2C4", midColor: "#FDE2EA" },
  dawn: { topColor: "#FFE2C4", bottomColor: "#FFD7E2", midColor: "#FAD8E2" },
  midnight: { topColor: "#FADBE6", bottomColor: "#FFE4CA", midColor: "#F6E2EE" },
};

const DARK_GLOWS: Record<
  DuskTone,
  { topColor: string; bottomColor: string; midColor: string }
> = {
  dusk: {
    topColor: "rgba(238, 116, 154, 0.34)",
    bottomColor: "rgba(246, 180, 76, 0.24)",
    midColor: "rgba(172, 103, 184, 0.24)",
  },
  warm: {
    topColor: "rgba(242, 169, 59, 0.22)",
    bottomColor: "rgba(232, 106, 146, 0.18)",
    midColor: "rgba(140, 72, 146, 0.16)",
  },
  rose: {
    topColor: "rgba(232, 106, 146, 0.28)",
    bottomColor: "rgba(245, 168, 110, 0.16)",
    midColor: "rgba(156, 90, 168, 0.18)",
  },
  dawn: {
    topColor: "rgba(245, 168, 110, 0.24)",
    bottomColor: "rgba(232, 106, 146, 0.22)",
    midColor: "rgba(156, 90, 168, 0.16)",
  },
  midnight: {
    topColor: "rgba(156, 90, 168, 0.24)",
    bottomColor: "rgba(232, 106, 146, 0.16)",
    midColor: "rgba(86, 42, 106, 0.20)",
  },
};

export type SkyPhase = "morning" | "day" | "evening" | "night";
export type MoodWeatherKind = "sunny" | "calm" | "rain" | "sparkles" | "rose";
export type SeasonThemeKind = "auto" | "monsoon" | "winter" | "spring";

let syncedSkyOverride: "auto" | "morning" | "afternoon" | "evening" | "night" = "auto";
let syncedSeasonTheme: SeasonThemeKind = "auto";
let syncedMoodWeather: MoodWeatherKind | null = null;

export function setAtmosphereRuntime(opts: {
  weatherOverride?: "auto" | "morning" | "afternoon" | "evening" | "night";
  seasonTheme?: SeasonThemeKind;
  moodWeather?: MoodWeatherKind | null;
}) {
  if (opts.weatherOverride !== undefined) syncedSkyOverride = opts.weatherOverride;
  if (opts.seasonTheme !== undefined) syncedSeasonTheme = opts.seasonTheme;
  if (opts.moodWeather !== undefined) syncedMoodWeather = opts.moodWeather;
}

function currentSkyPhase(nowMs = Date.now()): SkyPhase {
  if (syncedSkyOverride === "morning") return "morning";
  if (syncedSkyOverride === "afternoon") return "day";
  if (syncedSkyOverride === "evening") return "evening";
  if (syncedSkyOverride === "night") return "night";
  let hour: number;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    const str = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date(nowMs));
    hour = Number.parseInt(str, 10) % 24;
  } catch {
    hour = new Date(nowMs).getHours();
  }
  if (hour >= 4 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "day";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

const SKY_STARS = [
  { x: "14%", y: 34, size: 3.5, opacity: 0.72 },
  { x: "29%", y: 74, size: 2.5, opacity: 0.52 },
  { x: "46%", y: 26, size: 4.0, opacity: 0.78 },
  { x: "68%", y: 52, size: 3.0, opacity: 0.62 },
  { x: "86%", y: 88, size: 3.5, opacity: 0.68 },
  { x: "21%", y: 128, size: 2.5, opacity: 0.45 },
  { x: "59%", y: 108, size: 2.8, opacity: 0.48 },
  { x: "90%", y: 38, size: 2.4, opacity: 0.58 },
] as const;

/**
 * Blush Ivory (default) & Midnight Rose (dark) layered 3D atmospheric sky:
 * - Morning: warm blush-peach sunrise halo & horizon bloom
 * - Day: sunlit ivory warmth with subtle golden solar rays
 * - Evening: romantic dusk gradient
 * - Night: calm crescent moon + gentle twinkling stars above the Blush Ivory / Midnight Rose canvas
 */
export function DuskBackdrop({
  tone = "dusk",
  scrollY,
  phaseOverride,
  moodOverride,
  animated = true,
}: {
  tone?: DuskTone;
  scrollY?: SharedValue<number>;
  phaseOverride?: SkyPhase;
  moodOverride?: MoodWeatherKind | null;
  animated?: boolean;
}) {
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion() || !animated;
  const glows = dark ? DARK_GLOWS[tone] : LIGHT_GLOWS[tone];
  const skyPhase = phaseOverride ?? currentSkyPhase();
  const activeMood = moodOverride !== undefined ? moodOverride : syncedMoodWeather;
  const effectiveDark = dark || (skyPhase === "night" && syncedSkyOverride === "night");

  const parallaxTop = useAnimatedStyle(() => {
    if (!scrollY || reduce) return {};
    return {
      transform: [{ translateY: -Math.min(80, Math.max(-40, scrollY.value * 0.12)) }],
    };
  });

  const parallaxBottom = useAnimatedStyle(() => {
    if (!scrollY || reduce) return {};
    return {
      transform: [{ translateY: Math.min(70, Math.max(-40, scrollY.value * 0.08)) }],
    };
  });

  const breath = useSharedValue(1);
  const twinkle = useSharedValue(0.65);

  useEffect(() => {
    // Only animate gentle night stars when animated + night phase; keep daytime aurora static for 60fps mobile scroll.
    if (reduce || skyPhase !== "night") return;
    twinkle.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.45, { duration: 2400, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [reduce, skyPhase, twinkle]);

  const ambientDrift = useAnimatedStyle(() => ({
    transform: [{ scale: breath.value }],
  }));

  const starTwinkleStyle = useAnimatedStyle(() => ({
    opacity: reduce ? 0.72 : twinkle.value,
  }));

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <LinearGradient
        colors={dark ? [...gradients.duskDark] : [...gradients.duskLight]}
        start={{ x: 0.08, y: 0 }}
        end={{ x: 0.92, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Morning Sunrise or Sunny Day Solar Glow */}
      {skyPhase === "morning" || skyPhase === "day" ? (
        <Animated.View
          style={[
            {
              position: "absolute",
              top: skyPhase === "morning" ? -55 : -90,
              left: skyPhase === "morning" ? "16%" : "42%",
              width: 300,
              height: 300,
            },
            parallaxTop,
          ]}
        >
          <Svg width="100%" height="100%" viewBox="0 0 200 200">
            <Defs>
              <RadialGradient id="solarGlow" cx="50%" cy="50%" r="50%">
                <Stop
                  offset="0%"
                  stopColor={skyPhase === "morning" ? "#FFC49A" : "#FFF2C2"}
                  stopOpacity={dark ? 0.34 : skyPhase === "morning" ? 0.68 : 0.78}
                />
                <Stop
                  offset="48%"
                  stopColor={skyPhase === "morning" ? "#FFD9E2" : "#FFE3C7"}
                  stopOpacity={dark ? 0.16 : 0.42}
                />
                <Stop
                  offset="100%"
                  stopColor={skyPhase === "morning" ? "#FFD9E2" : "#FFE3C7"}
                  stopOpacity={0}
                />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="200" height="200" fill="url(#solarGlow)" />
          </Svg>
        </Animated.View>
      ) : null}

      {/* Top blush pink / rose ambient radial glow */}
      <Animated.View
        style={[
          {
            position: "absolute",
            top: -110,
            right: -90,
            width: 410,
            height: 410,
          },
          parallaxTop,
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id="blushTopGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={glows.topColor} stopOpacity={dark ? 0.95 : 0.92} />
              <Stop offset="58%" stopColor={glows.midColor} stopOpacity={dark ? 0.46 : 0.48} />
              <Stop offset="100%" stopColor={glows.midColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="200" height="200" fill="url(#blushTopGlow)" />
        </Svg>
      </Animated.View>

      {/* Mid-canvas warm rose-peach aurora so central glass cards refract genuine depth */}
      <Animated.View
        style={[
          {
            position: "absolute",
            top: "26%",
            right: -70,
            width: 340,
            height: 340,
            opacity: dark ? 0.56 : 0.72,
          },
          ambientDrift,
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id="auroraCenterGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={glows.bottomColor} stopOpacity={0.85} />
              <Stop offset="55%" stopColor={glows.topColor} stopOpacity={0.44} />
              <Stop offset="100%" stopColor={glows.topColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="200" height="200" fill="url(#auroraCenterGlow)" />
        </Svg>
      </Animated.View>

      {/* Night Starlight & Crescent Moon Layer (tasteful upper twilight shimmer) */}
      {skyPhase === "night" ? (
        <Animated.View
          style={[
            {
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 220,
            },
            starTwinkleStyle,
          ]}
        >
          <LinearGradient
            colors={
              dark
                ? ["rgba(238, 116, 154, 0.14)", "transparent"]
                : ["rgba(255, 224, 234, 0.42)", "transparent"]
            }
            style={StyleSheet.absoluteFill}
          />
          {SKY_STARS.map((star, idx) => (
            <View
              key={idx}
              style={{
                position: "absolute",
                left: star.x,
                top: star.y,
                width: star.size,
                height: star.size,
                borderRadius: star.size,
                backgroundColor: dark ? "#FFE8B8" : "#DF9D66",
                opacity: star.opacity,
                ...(Platform.OS === "web"
                  ? ({
                      boxShadow: dark
                        ? "0 0 8px rgba(255, 227, 199, 0.85)"
                        : "0 0 6px rgba(242, 169, 59, 0.55)",
                    } as object)
                  : null),
              }}
            />
          ))}
          <View style={{ position: "absolute", left: "48%", top: 44, opacity: dark ? 0.65 : 0.42 }}>
            <Svg width={22} height={22} viewBox="0 0 24 24">
              <Path
                d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z"
                fill={dark ? "#FFE3C7" : "#D69468"}
              />
            </Svg>
          </View>
        </Animated.View>
      ) : null}

      {/* Mood Weather & Seasonal Ambient Layer */}
      {activeMood === "rain" ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {/* Warm amber corner lamp glow */}
          <View style={{ position: "absolute", bottom: -30, right: -40, width: 260, height: 260 }}>
            <Svg width="100%" height="100%" viewBox="0 0 200 200">
              <Defs>
                <RadialGradient id="rainLampGlow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#FFD28E" stopOpacity={effectiveDark ? 0.34 : 0.56} />
                  <Stop offset="100%" stopColor="#FFD28E" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="200" height="200" fill="url(#rainLampGlow)" />
            </Svg>
          </View>
          {[
            { left: "16%", top: 76, h: 16 },
            { left: "38%", top: 54, h: 20 },
            { left: "64%", top: 96, h: 14 },
            { left: "82%", top: 68, h: 18 },
            { left: "26%", top: 146, h: 14 },
            { left: "73%", top: 148, h: 16 },
          ].map((drop, i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                left: drop.left as unknown as number,
                top: drop.top,
                width: 1.5,
                height: drop.h,
                borderRadius: 2,
                backgroundColor: effectiveDark ? "rgba(255,248,240,0.22)" : "rgba(154,115,135,0.24)",
                transform: [{ rotate: "14deg" }],
              }}
            />
          ))}
        </View>
      ) : activeMood === "sunny" || activeMood === "rose" || activeMood === "sparkles" || syncedSeasonTheme === "spring" ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {[
            { left: "12%", top: 64, size: 8, rot: "20deg", col: activeMood === "sunny" ? "#F2A93B" : "#E86A92" },
            { left: "76%", top: 92, size: 7, rot: "-18deg", col: activeMood === "sparkles" ? "#FFD28E" : "#FF9E7A" },
            { left: "34%", top: 132, size: 6, rot: "35deg", col: "#E86A92" },
            { left: "86%", top: 162, size: 8, rot: "-24deg", col: "#F2A93B" },
          ].map((p, i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                left: p.left as unknown as number,
                top: p.top,
                width: p.size,
                height: p.size * 1.35,
                borderRadius: p.size,
                backgroundColor: p.col,
                opacity: 0.42,
                transform: [{ rotate: p.rot }],
              }}
            />
          ))}
        </View>
      ) : null}

      {/* Bottom-left peach / marigold ambient radial glow */}
      <Animated.View
        style={[
          {
            position: "absolute",
            bottom: -130,
            left: -100,
            width: 420,
            height: 420,
          },
          parallaxBottom,
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id="peachBottomGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={glows.bottomColor} stopOpacity={dark ? 0.92 : 0.88} />
              <Stop offset="62%" stopColor={glows.midColor} stopOpacity={dark ? 0.34 : 0.36} />
              <Stop offset="100%" stopColor={glows.midColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="200" height="200" fill="url(#peachBottomGlow)" />
        </Svg>
      </Animated.View>

      {/* Subtle mid-left soft blush bloom */}
      <View
        style={{
          position: "absolute",
          top: "38%",
          left: -85,
          width: 280,
          height: 280,
          opacity: dark ? 0.48 : 0.65,
        }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id="blushMidGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={glows.topColor} stopOpacity={0.76} />
              <Stop offset="100%" stopColor={glows.topColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="200" height="200" fill="url(#blushMidGlow)" />
        </Svg>
      </View>
    </View>
  );
}

/**
 * White Frosted Liquid Glass Sheet (Blush Ivory) / Dark Plum Glass Sheet (Midnight Rose):
 * translucent frosted glass with 3D specular rim, luminous edge highlight, and warm rose shadow.
 */
export function GlassSheet({
  children,
  className,
  hero = false,
  variant = "default",
  intensity = 38,
  style,
  ...rest
}: ViewProps & {
  hero?: boolean;
  variant?: "default" | "elevated" | "subtle" | "accent";
  intensity?: number;
}) {
  const dark = useAppColorScheme() === "dark";
  const r = hero ? radius.hero : radius.card;

  const surfaceBg =
    variant === "elevated"
      ? dark
        ? "rgba(48, 25, 64, 0.90)"
        : "rgba(255, 255, 255, 0.90)"
      : variant === "subtle"
        ? dark
          ? "rgba(255, 255, 255, 0.08)"
          : "rgba(255, 255, 255, 0.74)"
        : variant === "accent"
          ? dark
            ? "rgba(54, 24, 65, 0.88)"
            : "rgba(255, 255, 255, 0.88)"
          : dark
            ? "rgba(42, 22, 56, 0.86)"
            : "rgba(255, 255, 255, 0.88)";

  const borderColor =
    variant === "accent"
      ? dark
        ? "rgba(232, 117, 154, 0.34)"
        : "rgba(255, 255, 255, 0.88)"
      : dark
        ? "rgba(255, 224, 236, 0.14)"
        : "rgba(255, 255, 255, 0.80)";

  const topHighlight = dark ? "rgba(255, 224, 236, 0.28)" : "#FFFFFF";

  return (
    <View
      {...rest}
      className={cn("overflow-hidden", className)}
      style={[
        {
          borderRadius: r,
          borderCurve: "continuous",
          backgroundColor: surfaceBg,
          borderWidth: 1,
          borderColor,
          borderTopColor: topHighlight,
          padding: 20,
          shadowColor: dark ? "#07020A" : "#B46E82",
          shadowOpacity: dark ? 0.40 : 0.14,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 10 },
          elevation: 5,
          ...(Platform.OS === "web"
            ? ({
                boxShadow: dark
                  ? "0 14px 34px rgba(10, 4, 16, 0.46), 0 3px 10px rgba(0, 0, 0, 0.22), inset 0 1.5px 0 rgba(255, 224, 236, 0.20), inset 0 -1px 0 rgba(232, 117, 154, 0.10)"
                  : "0 14px 32px rgba(176, 98, 124, 0.14), 0 3px 8px rgba(61, 30, 58, 0.04), inset 0 1.5px 0 rgba(255, 255, 255, 0.96), inset 0 -1px 0 rgba(232, 106, 146, 0.08)",
              } as object)
            : null),
        },
        style,
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={
          variant === "accent"
            ? dark
              ? ["rgba(232, 106, 146, 0.20)", "rgba(242, 169, 59, 0.10)", "rgba(0,0,0,0)"]
              : ["rgba(255, 217, 226, 0.48)", "rgba(255, 227, 199, 0.40)", "rgba(255,255,255,0.18)"]
            : dark
              ? ["rgba(255, 255, 255, 0.11)", "rgba(255, 255, 255, 0.02)", "rgba(0, 0, 0, 0)"]
              : ["rgba(255, 255, 255, 0.65)", "rgba(255, 255, 255, 0.18)", "rgba(255, 255, 255, 0.04)"]
        }
        start={{ x: 0.05, y: 0 }}
        end={{ x: 0.95, y: 0.9 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

/**
 * Instagram-snappy tactile wrapper: UI-thread spring scale + opacity response + optional haptic tick.
 */
export function SpringPressable({
  children,
  onPress,
  onPressIn,
  onPressOut,
  pressScale = 0.955,
  haptic = true,
  disabled,
  className,
  containerStyle,
  style,
  ...rest
}: PressableProps & {
  children: ReactNode;
  pressScale?: number;
  haptic?: boolean;
  className?: string;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const press = useSharedValue(0);

  const animStyle = useAnimatedStyle(() => {
    if (reduce) return {};
    return {
      transform: [{ scale: 1 - press.value * (1 - pressScale) }],
      opacity: 1 - press.value * 0.07,
    };
  });

  return (
    <Animated.View style={[containerStyle, animStyle]}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPressIn={(e) => {
          if (!reduce && !disabled) {
            press.value = withSpring(1, { dampingRatio: 0.78, duration: 110 });
          }
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          if (!reduce) {
            press.value = withSpring(0, { dampingRatio: 0.76, duration: 220 });
          }
          onPressOut?.(e);
        }}
        onPress={(e) => {
          if (haptic && !disabled) tick();
          onPress?.(e);
        }}
        className={className}
        style={style}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Tactile Frosted Glass Pill (white translucent inactive, rose->peach gradient or blush tint when active).
 */
export function GlassPill({
  children,
  onPress,
  active = false,
  accent = false,
  style,
  className,
  ...rest
}: PressableProps & {
  children: ReactNode;
  active?: boolean;
  accent?: boolean;
  style?: StyleProp<ViewStyle>;
  className?: string;
}) {
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  const isFlexFill = Boolean(className && /\bflex-1\b/.test(className));

  return (
    <Animated.View
      style={[
        isFlexFill ? { flex: 1 } : { alignSelf: "flex-start" },
        animStyle,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPressIn={() => {
          if (!reduce) scale.value = withSpring(0.96, { dampingRatio: 0.85, duration: 150 });
        }}
        onPressOut={() => {
          if (!reduce) scale.value = withSpring(1, { dampingRatio: 0.85, duration: 220 });
        }}
        onPress={(e) => {
          tick();
          onPress?.(e);
        }}
        className={cn(
          "min-h-[40px] flex-row items-center justify-center overflow-hidden rounded-full px-4 py-2",
          className,
        )}
        style={[
          {
            backgroundColor: accent
              ? dark
                ? "rgba(232, 106, 146, 0.28)"
                : "rgba(232, 106, 146, 0.16)"
              : active
                ? dark
                  ? "rgba(242, 174, 75, 0.20)"
                  : "rgba(255, 217, 226, 0.68)"
                : dark
                  ? "rgba(255, 255, 255, 0.09)"
                  : "rgba(255, 255, 255, 0.78)",
            borderWidth: 1,
            borderColor: accent
              ? dark
                ? "rgba(232, 117, 154, 0.44)"
                : "rgba(232, 106, 146, 0.34)"
              : active
                ? dark
                  ? "rgba(242, 174, 75, 0.36)"
                  : "rgba(232, 106, 146, 0.28)"
                : dark
                  ? "rgba(255, 224, 236, 0.14)"
                  : "rgba(255, 255, 255, 0.92)",
            ...(Platform.OS === "web"
              ? ({
                  boxShadow: dark
                    ? "0 4px 12px rgba(9, 3, 14, 0.28)"
                    : "0 4px 14px rgba(61, 30, 58, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
                } as object)
              : null),
          },
          style,
        ]}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Circular White Frosted Icon Orb (search, notifications) or Rose->Peach Prominent orb (`+`).
 */
export function GlassIconButton({
  icon,
  onPress,
  accessibilityLabel,
  dotColor,
  size = 44,
  prominent = false,
  keepInputFocus = false,
}: {
  icon: Parameters<typeof symbolProps>[0];
  onPress: () => void;
  accessibilityLabel: string;
  dotColor?: string;
  size?: number;
  prominent?: boolean;
  keepInputFocus?: boolean;
}) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const scale = useSharedValue(1);
  const swing = useSharedValue(0);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { rotateZ: `${swing.value}deg` }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        {...(Platform.OS === "web" && keepInputFocus
          ? ({
              onMouseDown: (e: { preventDefault: () => void }) => {
                e.preventDefault();
              },
            } as object)
          : null)}
        onPressIn={() => {
          if (!reduce) scale.value = withSpring(0.92, { dampingRatio: 0.85, duration: 150 });
        }}
        onPressOut={() => {
          if (!reduce) scale.value = withSpring(1, { dampingRatio: 0.85, duration: 220 });
        }}
        onPress={() => {
          tick();
          if (!reduce && icon === "bell") {
            swing.value = withSequence(
              withTiming(-14, { duration: 75 }),
              withTiming(11, { duration: 85 }),
              withTiming(-6, { duration: 80 }),
              withSpring(0, { dampingRatio: 0.72, duration: 160 }),
            );
          }
          onPress();
        }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          backgroundColor: prominent
            ? undefined
            : dark
              ? "rgba(44, 19, 56, 0.68)"
              : "rgba(255, 255, 255, 0.72)",
          borderWidth: 1,
          borderColor: prominent
            ? "rgba(255, 255, 255, 0.7)"
            : dark
              ? "rgba(255, 255, 255, 0.16)"
              : "rgba(255, 255, 255, 0.94)",
          ...(Platform.OS === "web"
            ? ({
                backdropFilter: "blur(18px) saturate(160%)",
                WebkitBackdropFilter: "blur(18px) saturate(160%)",
                boxShadow: prominent
                  ? "0 8px 22px rgba(232, 106, 146, 0.34), inset 0 1px 0 rgba(255,255,255,0.65)"
                  : dark
                    ? "0 6px 18px rgba(10, 3, 16, 0.36)"
                    : "0 6px 18px rgba(61, 30, 58, 0.08), inset 0 1px 0 #FFFFFF",
              } as object)
            : null),
        }}
      >
        {prominent ? (
          <LinearGradient
            colors={[...gradients.rosePeach]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <SymbolView
          {...symbolProps(icon)}
          size={19}
          tintColor={prominent ? "#FFFFFF" : colors.foreground}
        />
        {dotColor ? (
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: dotColor,
            }}
          />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Rose -> Marigold Stories Avatar Ring (matches Blush Ivory boards).
 */
export function GlassAvatarRing({
  size = 64,
  imageSource,
  fallbackInitial,
  active = true,
  pulse = false,
  badgeDotColor,
  tintColor,
}: {
  size?: number;
  imageSource?: ImageProps["source"] | null;
  fallbackInitial: string;
  active?: boolean;
  pulse?: boolean;
  badgeDotColor?: string;
  tintColor?: string;
}) {
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const ringPulse = useSharedValue(1);
  const stickySourceRef = useRef<ImageProps["source"] | null>(imageSource ?? null);
  if (imageSource) stickySourceRef.current = imageSource;
  const resolvedSource = imageSource ?? stickySourceRef.current;

  useEffect(() => {
    if (!pulse || reduce || Platform.OS === "web") {
      ringPulse.value = 1;
      return;
    }
    ringPulse.value = withRepeat(
      withSequence(
        withTiming(1.05, { duration: 1500, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [pulse, reduce, ringPulse]);

  const outerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringPulse.value }],
  }));

  const innerSize = size - 6;

  return (
    <Animated.View style={[{ width: size, height: size }, outerStyle]}>
      <LinearGradient
        colors={
          active
            ? tintColor
              ? [tintColor, "#FF9E7A"]
              : [...gradients.love]
            : dark
              ? ["rgba(255,255,255,0.22)", "rgba(255,255,255,0.10)"]
              : ["rgba(138,107,126,0.28)", "rgba(138,107,126,0.12)"]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          padding: 2.5,
          alignItems: "center",
          justifyContent: "center",
          ...(Platform.OS === "web" && active
            ? ({ boxShadow: "0 6px 18px rgba(232, 106, 146, 0.24)" } as object)
            : null),
        }}
      >
        <View
          style={{
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
            padding: 2,
            backgroundColor: dark ? "#160A1E" : "#FFF8F0",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: "100%",
              height: "100%",
              borderRadius: innerSize / 2,
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: dark ? "#331742" : "#F8E8EC",
            }}
          >
            {resolvedSource ? (
              <Image
                source={resolvedSource}
                contentFit="cover"
                priority="high"
                cachePolicy="memory-disk"
                transition={0}
                style={{ width: "100%", height: "100%" }}
              />
            ) : (
              <Text className="font-display text-[20px] text-foreground">
                {fallbackInitial}
              </Text>
            )}
          </View>
        </View>
      </LinearGradient>
      {badgeDotColor ? (
        <View
          style={{
            position: "absolute",
            right: 2,
            bottom: 2,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: badgeDotColor,
            borderWidth: 2,
            borderColor: dark ? "#160A1E" : "#FFF8F0",
          }}
        />
      ) : null}
    </Animated.View>
  );
}

/**
 * Renders either a real photo/video poster or a soft Blush Ivory / Midnight Rose scene canvas.
 */
export function DuskPhotoFrame({
  source,
  previewKey,
  previewIndex = 0,
  blurDataUrl,
  filter = "natural",
  style,
  children,
}: {
  source?: ImageProps["source"] | null;
  previewKey?: "saee" | "manthan" | "memory" | "hero";
  previewIndex?: number;
  blurDataUrl?: string;
  filter?: PhotoFilterPreset;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const dark = useAppColorScheme() === "dark";
  const preview = usePreviewPhotoUri(previewKey ?? "memory", previewIndex);
  const resolvedSource = source ?? (previewKey && preview.uri ? { uri: preview.uri } : null);
  const resolvedBlur = blurDataUrl ?? (previewKey && !source ? preview.blurDataUrl : undefined);
  const preset = PHOTO_FILTER_PRESETS.find((f) => f.key === filter) ?? PHOTO_FILTER_PRESETS[0];

  return (
    <View style={[{ overflow: "hidden", backgroundColor: dark ? "#24102E" : "#F6E5DA" }, style]}>
      {resolvedSource ? (
        <Image
          source={resolvedSource}
          placeholder={resolvedBlur ? { uri: resolvedBlur } : undefined}
          placeholderContentFit="cover"
          contentFit="cover"
          transition={220}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <LinearGradient
          colors={
            dark
              ? ["#2D143B", "#522553", "#7F3B5C"]
              : ["#FFE3C7", "#FFD9E2", "#F7C3CE"]
          }
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {preset.tintOpacity > 0 ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: preset.tint, opacity: preset.tintOpacity },
          ]}
        />
      ) : null}
      {children}
    </View>
  );
}

/**
 * Rose-to-peach heart burst micro-interaction on double-tap.
 */
export function HeartBurstOverlay({ triggerKey }: { triggerKey: number }) {
  const reduce = useReduceMotion();
  const colors = useThemeColors();
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);
  const ringScale = useSharedValue(0.4);
  const ringOpacity = useSharedValue(0);

  useEffect(() => {
    if (triggerKey <= 0 || reduce) return;
    scale.value = 0.35;
    opacity.value = 1;
    ringScale.value = 0.5;
    ringOpacity.value = 0.78;

    scale.value = withSequence(
      withSpring(1.18, { dampingRatio: 0.65, duration: 280 }),
      withDelay(240, withTiming(0.88, { duration: 220 })),
    );
    opacity.value = withDelay(420, withTiming(0, { duration: 240 }));
    ringScale.value = withTiming(1.9, { duration: 540, easing: Easing.out(Easing.cubic) });
    ringOpacity.value = withTiming(0, { duration: 540 });
  }, [opacity, reduce, ringOpacity, ringScale, scale, triggerKey]);

  const heartStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));

  if (triggerKey <= 0) return null;

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { alignItems: "center", justifyContent: "center" },
      ]}
    >
      <Animated.View
        style={[
          {
            position: "absolute",
            width: 84,
            height: 84,
            borderRadius: 42,
            borderWidth: 2,
            borderColor: colors.marigold,
          },
          ringStyle,
        ]}
      />
      <Animated.View style={heartStyle}>
        <SymbolView {...symbolProps("heart.fill")} size={66} tintColor={colors.rose} />
      </Animated.View>
    </View>
  );
}

/**
 * Blush-peach skeleton shimmer placeholder.
 */
export function SkeletonShimmer({
  height = 120,
  borderRadius = radius.card,
}: {
  height?: number;
  borderRadius?: number;
}) {
  const dark = useAppColorScheme() === "dark";
  return (
    <View
      className={Platform.OS === "web" ? "us-skeleton-shimmer" : undefined}
      style={{
        height,
        borderRadius,
        backgroundColor: dark ? "rgba(255,255,255,0.06)" : "rgba(232,106,146,0.08)",
      }}
    />
  );
}
