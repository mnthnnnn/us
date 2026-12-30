import { type ImageProps } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, forwardRef, type ReactNode, useEffect, useId, useState } from "react";
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputProps,
  type ViewProps,
} from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient as SvgLinearGradient, Path, Stop } from "react-native-svg";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import {
  DuskBackdrop,
  DuskPhotoFrame,
  GlassPill,
  GlassSheet,
  type DuskTone,
} from "@/components/ui/LiquidGlass";
import { type PresenceOption, type WarmReaction } from "@/features/sample-data";
import { useDemo } from "@/lib/demo-store";
import { tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { reportTabScroll } from "@/lib/tab-scroll";
import { gradients, hairline, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { cn } from "@/lib/utils";
import { computeDaysCounter, formatLocalDateIso } from "@/convex/lib/daysCounter";

/**
 * Returns a reactive epoch timestamp that updates on foreground resume and whenever
 * the local calendar day or hour changes (so greeting, date, and days counter stay exact in real time).
 */
export function useCalendarNow(timeZone = "Asia/Kolkata"): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const hourKey = (ms: number) => {
      try {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(new Date(ms));
      } catch {
        return `${formatLocalDateIso(ms, timeZone)}-${new Date(ms).getHours()}`;
      }
    };

    const sync = () => setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs((prev) => {
        const next = Date.now();
        return hourKey(prev) !== hourKey(next) ? next : prev;
      });
    }, 30 * 1000);

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });

    const g = globalThis as unknown as {
      document?: {
        addEventListener?: (t: string, cb: () => void) => void;
        removeEventListener?: (t: string, cb: () => void) => void;
      };
    };
    const onVis = () => sync();
    if (Platform.OS === "web") {
      g.document?.addEventListener?.("visibilitychange", onVis);
    }

    return () => {
      clearInterval(id);
      sub.remove();
      if (Platform.OS === "web") {
        g.document?.removeEventListener?.("visibilitychange", onVis);
      }
    };
  }, [timeZone]);

  return nowMs;
}

/**
 * Blush Ivory signature mark: two delicate overlapping rose-to-marigold rings
 * cradling a soft glowing heart in the center overlap (per Design Board 02).
 */
export function PairMark({ size = 40 }: { size?: number }) {
  const uid = useId();
  const h = Math.round(size * 0.66);
  return (
    <View
      accessible
      accessibilityLabel="Two overlapping circles with a warm heart, the mark for US"
      style={{ width: size, height: h, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={size} height={h} viewBox="0 0 60 40">
        <Defs>
          <SvgLinearGradient id={`ringL-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.9} />
            <Stop offset="45%" stopColor="#E86A92" stopOpacity={0.95} />
            <Stop offset="100%" stopColor="#F5A86E" stopOpacity={0.95} />
          </SvgLinearGradient>
          <SvgLinearGradient id={`ringR-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F2A93B" stopOpacity={0.95} />
            <Stop offset="55%" stopColor="#E86A92" stopOpacity={0.95} />
            <Stop offset="100%" stopColor="#FFD9E2" stopOpacity={0.95} />
          </SvgLinearGradient>
        </Defs>
        <Circle
          cx="22"
          cy="20"
          r="14"
          fill="rgba(255, 217, 226, 0.24)"
          stroke={`url(#ringL-${uid})`}
          strokeWidth="2.1"
        />
        <Circle
          cx="38"
          cy="20"
          r="14"
          fill="rgba(255, 227, 199, 0.22)"
          stroke={`url(#ringR-${uid})`}
          strokeWidth="2.1"
        />
        <Path
          d="M30 25.2 C29.8 25 25.4 21.8 25.4 18.8 C25.4 17.2 26.6 16 28.1 16 C29 16 29.7 16.5 30 17.2 C30.3 16.5 31 16 31.9 16 C33.4 16 34.6 17.2 34.6 18.8 C34.6 21.8 30.2 25 30 25.2 Z"
          fill="#E86A92"
        />
      </Svg>
    </View>
  );
}

/**
 * Custom SVG US Brand Logo Mark (interlocking two-circles emblem + sculpted serif US monogram + heart spark).
 */
export function UsBrandLogo({
  size = "sm",
  light = false,
}: {
  size?: "sm" | "md" | "lg";
  light?: boolean;
}) {
  const uid = useId();
  const dark = useAppColorScheme() === "dark";
  const isLightInk = light || dark;
  const width = size === "lg" ? 186 : size === "md" ? 138 : 112;
  const height = Math.round((width * 44) / 124);

  const inkPrimary = isLightInk ? "#FFF8F0" : "#3D1E3A";
  const inkSecondary = isLightInk ? "#FFE3C7" : "#6B2E4E";

  return (
    <View
      accessible
      accessibilityLabel="US logo mark"
      style={{ width, height, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={width} height={height} viewBox="0 0 124 44" fill="none">
        <Defs>
          <SvgLinearGradient id={`usRingL-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={isLightInk ? "#FFFFFF" : "#E86A92"} stopOpacity={0.95} />
            <Stop offset="100%" stopColor="#FF9E7A" stopOpacity={0.95} />
          </SvgLinearGradient>
          <SvgLinearGradient id={`usRingR-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F2A93B" stopOpacity={0.95} />
            <Stop offset="100%" stopColor="#E86A92" stopOpacity={0.95} />
          </SvgLinearGradient>
          <SvgLinearGradient id={`usMono-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={inkPrimary} />
            <Stop offset="100%" stopColor={inkSecondary} />
          </SvgLinearGradient>
        </Defs>

        {/* Two interlocking circles mark */}
        <Circle
          cx="17"
          cy="22"
          r="12"
          fill={isLightInk ? "rgba(255, 217, 226, 0.22)" : "rgba(255, 217, 226, 0.42)"}
          stroke={`url(#usRingL-${uid})`}
          strokeWidth="2.1"
        />
        <Circle
          cx="29"
          cy="22"
          r="12"
          fill={isLightInk ? "rgba(255, 227, 199, 0.18)" : "rgba(255, 227, 199, 0.38)"}
          stroke={`url(#usRingR-${uid})`}
          strokeWidth="2.1"
        />
        <Path
          d="M23 26.2 C22.8 26 19.3 23.4 19.3 20.9 C19.3 19.5 20.3 18.5 21.6 18.5 C22.3 18.5 22.8 18.9 23 19.5 C23.2 18.9 23.7 18.5 24.4 18.5 C25.7 18.5 26.7 19.5 26.7 20.9 C26.7 23.4 23.2 26 23 26.2 Z"
          fill="#E86A92"
        />

        {/* Sculpted editorial vector U (high-contrast vertical stem + tapered curve + serifs) */}
        <Path
          d="M50 10.5 H57.5 M53.5 10.5 V25.2 C53.5 31.8 57.5 35.8 63.4 35.8 C69.1 35.8 73 31.8 73 25.2 V10.5 M69.6 10.5 H76.2"
          stroke={`url(#usMono-${uid})`}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M54.8 11 V24.5"
          stroke={`url(#usMono-${uid})`}
          strokeWidth="4.2"
          strokeLinecap="round"
        />

        {/* Sculpted editorial vector S (weighted spine + refined top/bottom terminals) */}
        <Path
          d="M101.5 13.6 C100.1 10.6 96.7 9.2 92.6 9.4 C87.3 9.6 83.8 12.4 83.8 16.1 C83.8 19.9 87.6 21.4 93.1 22.6 C98.7 23.8 102.8 25.3 102.8 29.5 C102.8 33.5 98.5 36.1 92.6 35.9 C87.6 35.7 84.1 33.8 82.9 30.8"
          stroke={`url(#usMono-${uid})`}
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M87.4 19.4 C90.6 21.2 96.2 22.6 99.6 24.7"
          stroke={`url(#usMono-${uid})`}
          strokeWidth="4.0"
          strokeLinecap="round"
        />
        <Path
          d="M101.5 10.6 V14.6 M82.9 30 V34"
          stroke={`url(#usMono-${uid})`}
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Floating rose->marigold heart jewel beside S */}
        <Path
          d="M113 15.2 C112.7 14.9 108.5 11.9 108.5 9.1 C108.5 7.5 109.7 6.3 111.2 6.3 C112.1 6.3 112.7 6.8 113 7.5 C113.3 6.8 113.9 6.3 114.8 6.3 C116.3 6.3 117.5 7.5 117.5 9.1 C117.5 11.9 113.3 14.9 113 15.2 Z"
          fill={`url(#usRingR-${uid})`}
        />
      </Svg>
    </View>
  );
}

export function SampleNote({ children }: { children: string }) {
  const colors = useThemeColors();
  return (
    <GlassSheet variant="subtle" className="px-4 py-2.5" style={{ borderRadius: 18 }}>
      <View className="flex-row items-center gap-2.5">
        <View
          accessible={false}
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: colors.marigold,
          }}
        />
        <Text className="flex-1 text-[13px] leading-5 text-muted-foreground">{children}</Text>
      </View>
    </GlassSheet>
  );
}

export function UsCard({
  children,
  className,
  hero = false,
  variant = "default",
  ...rest
}: ViewProps & {
  hero?: boolean;
  variant?: "default" | "elevated" | "subtle" | "accent";
}) {
  const reduce = useReduceMotion();
  const hover = useSharedValue(0);

  const depthStyle = useAnimatedStyle(() => {
    if (reduce) return {};
    return {
      transform: [
        { perspective: 1000 },
        { scale: 1 - hover.value * 0.014 },
        { rotateX: `${hover.value * 1.6}deg` },
      ],
    };
  });

  return (
    <Animated.View
      style={depthStyle}
      onTouchStart={() => {
        if (!reduce) hover.value = withSpring(1, { dampingRatio: 0.86, duration: 140 });
      }}
      onTouchEnd={() => {
        if (!reduce) hover.value = withSpring(0, { dampingRatio: 0.84, duration: 240 });
      }}
      onTouchCancel={() => {
        if (!reduce) hover.value = withSpring(0, { dampingRatio: 0.84, duration: 240 });
      }}
    >
      <GlassSheet hero={hero} variant={variant} className={className} {...rest}>
        {children}
      </GlassSheet>
    </Animated.View>
  );
}

export const SoftInput = forwardRef<
  ComponentRef<typeof TextInput>,
  TextInputProps & { className?: string }
>(function SoftInput({ className, style, ...props }, ref) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={colors.mutedForeground}
      {...props}
      className={cn(
        "min-h-[48px] rounded-control px-4 py-3 text-[16px] leading-6 text-foreground",
        className,
      )}
      style={[
        {
          backgroundColor: dark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.80)",
          borderWidth: 1,
          borderColor: dark ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.96)",
          ...(Platform.OS === "web"
            ? ({
                backdropFilter: "blur(14px)",
                WebkitBackdropFilter: "blur(14px)",
                outlineStyle: "none",
                boxShadow: dark
                  ? "inset 0 1px 4px rgba(0, 0, 0, 0.35)"
                  : "0 4px 12px rgba(61, 30, 58, 0.05), inset 0 1px 0 #FFFFFF",
              } as object)
            : null),
        },
        style,
      ]}
    />
  );
});

export function SoftDot({ status }: { status: PresenceOption }) {
  const colors = useThemeColors();
  if (status === "Hidden") return null;
  const dotColor =
    status === "Up for a call"
      ? colors.marigold
      : status === "Available"
        ? "#4CA873"
        : colors.mutedForeground;
  return (
    <View
      accessible={false}
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: dotColor,
      }}
    />
  );
}

const REACTIONS: WarmReaction[] = ["Warmth", "Smile", "Held close"];

export function WarmReactionBar({
  selected,
  onSelect,
}: {
  selected?: WarmReaction | null;
  onSelect: (reaction: WarmReaction) => void;
}) {
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {REACTIONS.map((item) => {
        const active = selected === item;
        return (
          <GlassPill
            key={item}
            active={active}
            accent={active}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item)}
            className="min-h-[36px] px-3.5 py-1.5"
          >
            <Text
              className={cn(
                "text-[13px]",
                active ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {item}
            </Text>
          </GlassPill>
        );
      })}
    </View>
  );
}

export function EmptyInvitation({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const dark = useAppColorScheme() === "dark";
  return (
    <UsCard hero variant="elevated" className="items-center px-6 py-9">
      <View
        className="mb-4 h-16 w-24 items-center justify-center rounded-full"
        style={{
          backgroundColor: dark ? "rgba(232, 106, 146, 0.14)" : "rgba(255, 217, 226, 0.45)",
          borderWidth: 1,
          borderColor: dark ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.96)",
        }}
      >
        <PairMark size={48} />
      </View>
      <Text className="mb-2 text-center font-display text-[23px] leading-8 tracking-[-0.3px] text-foreground">
        {title}
      </Text>
      <Text className="mb-5 max-w-[300px] text-center text-[15px] leading-6 text-muted-foreground">
        {message}
      </Text>
      {actionLabel && onAction ? (
        <QuietAction label={actionLabel} onPress={onAction} icon="plus.circle" />
      ) : null}
    </UsCard>
  );
}

export function PaperDivider() {
  const dark = useAppColorScheme() === "dark";
  return (
    <View
      style={{
        height: hairline,
        marginVertical: 6,
        marginLeft: 58,
        marginRight: 8,
        backgroundColor: dark ? "rgba(255, 255, 255, 0.08)" : "rgba(180, 110, 130, 0.14)",
      }}
    />
  );
}

export function ListRow({
  title,
  subtitle,
  rightText,
  onPress,
  sfIcon,
  destructive = false,
}: {
  title: string;
  subtitle?: string;
  rightText?: string;
  onPress: () => void;
  sfIcon?: Parameters<typeof symbolProps>[0];
  destructive?: boolean;
}) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tick();
        onPress();
      }}
      className="min-h-[64px] flex-row items-center justify-between gap-3.5 rounded-[20px] px-3 py-3 active:scale-[0.985] active:opacity-80"
      style={{
        backgroundColor: "transparent",
      }}
    >
      <View className="flex-1 flex-row items-center gap-3.5">
        {sfIcon ? (
          <View
            className="h-11 w-11 items-center justify-center overflow-hidden rounded-full"
            style={{
              borderWidth: 1,
              borderColor: destructive
                ? "rgba(201, 82, 94, 0.30)"
                : dark
                  ? "rgba(255, 255, 255, 0.14)"
                  : "rgba(255, 255, 255, 0.96)",
            }}
          >
            <LinearGradient
              colors={
                destructive
                  ? ["rgba(201, 82, 94, 0.22)", "rgba(201, 82, 94, 0.10)"]
                  : dark
                    ? ["rgba(232, 106, 146, 0.26)", "rgba(255, 158, 122, 0.16)"]
                    : ["#FFD9E2", "#FFE3C7"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <SymbolView
              {...symbolProps(sfIcon)}
              size={18}
              tintColor={destructive ? colors.destructive : colors.rose}
            />
          </View>
        ) : null}
        <View className="flex-1 gap-0.5">
          <Text
            className={cn(
              "text-[15.5px] font-semibold tracking-[-0.1px]",
              destructive ? "text-destructive" : "text-foreground",
            )}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text className="text-[12.5px] leading-[18px] text-muted-foreground">{subtitle}</Text>
          ) : null}
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        {rightText ? (
          <Text
            className="text-[13px] font-semibold text-muted-foreground"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {rightText}
          </Text>
        ) : null}
        <View
          className="h-8 w-8 items-center justify-center rounded-full"
          style={{
            backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.78)",
            borderWidth: 1,
            borderColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.96)",
          }}
        >
          <SymbolView
            {...symbolProps("chevron.right")}
            size={13}
            tintColor={colors.mutedForeground}
          />
        </View>
      </View>
    </Pressable>
  );
}

export function PageTitle({ eyebrow, title, detail }: { eyebrow?: string; title: string; detail?: string }) {
  return (
    <View className="mb-6 gap-2">
      {eyebrow ? (
        <Text className="text-[11px] font-semibold tracking-[1.8px] text-rose">
          {eyebrow.toUpperCase()}
        </Text>
      ) : null}
      <Text className="font-display text-[34px] leading-[40px] tracking-[-0.6px] text-foreground">
        {title}
      </Text>
      {detail ? <Text className="text-[15.5px] leading-[23px] text-muted-foreground">{detail}</Text> : null}
    </View>
  );
}

export function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View className="mb-3.5 mt-7 min-h-[40px] flex-row items-center justify-between gap-3">
      <Text className="font-display text-[23px] leading-7 tracking-[-0.3px] text-foreground">
        {title}
      </Text>
      {action}
    </View>
  );
}

/**
 * Auto-calculated daily "Days of Us" card (defaulting to 29 June 2026 in Asia/Kolkata).
 * Gentle, warm serif typography with optional anniversary celebration — zero streak/guilt language.
 */
export function DaysCounterCard({
  startDateIso,
  timezone = "Asia/Kolkata",
  compact = false,
  onPress,
  onPressLetter,
}: {
  startDateIso?: string | null;
  timezone?: string;
  compact?: boolean;
  onPress?: () => void;
  onPressLetter?: () => void;
}) {
  const dark = useAppColorScheme() === "dark";
  const nowMs = useCalendarNow(timezone);
  const info = computeDaysCounter(startDateIso, timezone, nowMs);

  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      disabled={!onPress}
    >
      <UsCard
        hero
        variant="accent"
        className={compact ? "px-5 py-4" : "px-5 py-5"}
        style={{
          shadowColor: "#E86A92",
          shadowOpacity: dark ? 0.22 : 0.16,
          shadowRadius: 24,
        }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-1">
            <View className="flex-row items-center gap-2">
              <View className="h-2 w-2 rounded-full bg-rose" />
              <Text className="text-[11px] font-semibold tracking-[1.4px] text-rose">
                {info.milestoneLabel ? info.milestoneLabel.toUpperCase() : "OUR STORY"}
              </Text>
            </View>
            <Text
              className="font-display text-[28px] leading-[34px] tracking-[-0.5px] text-foreground"
              style={tabularNums}
            >
              {info.headline}
            </Text>
            <Text className="text-[13px] font-medium text-muted-foreground">
              {info.caption}
            </Text>
          </View>
          <View
            className="h-14 w-16 items-center justify-center rounded-full"
            style={{
              backgroundColor: dark ? "rgba(232,106,146,0.18)" : "rgba(255,255,255,0.72)",
              borderWidth: 1,
              borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.96)",
            }}
          >
            <PairMark size={44} />
          </View>
        </View>
        {info.milestoneLabel && onPressLetter ? (
          <View className="mt-3 flex-row items-center justify-between border-t border-white/40 pt-3">
            <Text className="text-[12.5px] font-medium text-muted-foreground">
              Want to keep a note for this milestone?
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={(e) => {
                e.stopPropagation();
                tick();
                onPressLetter();
              }}
              className="rounded-full bg-white/80 px-3 py-1"
            >
              <Text className="text-[12px] font-semibold text-rose">Write a letter ›</Text>
            </Pressable>
          </View>
        ) : null}
      </UsCard>
    </Pressable>
  );
}

export function QuietAction({ label, onPress, icon }: { label: string; onPress: () => void; icon?: string }) {
  const colors = useThemeColors();
  return (
    <GlassPill onPress={onPress} className="min-h-[42px] gap-2 self-start px-4 py-2">
      {icon ? (
        <SymbolView
          {...symbolProps(icon as Parameters<typeof symbolProps>[0])}
          size={17}
          tintColor={colors.rose}
        />
      ) : null}
      <Text className="text-[14px] font-semibold text-foreground">{label}</Text>
    </GlassPill>
  );
}

/**
 * Rose -> Peach signature gradient primary pill button (Blush Ivory UI Boards).
 */
export function PrimaryAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const reduce = useReduceMotion();
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        accessibilityRole="button"
        onPressIn={() => {
          if (!reduce && !disabled) {
            scale.value = withSpring(0.96, { dampingRatio: 0.85, duration: 150 });
          }
        }}
        onPressOut={() => {
          if (!reduce) scale.value = withSpring(1, { dampingRatio: 0.85, duration: 220 });
        }}
        onPress={() => {
          tick();
          onPress();
        }}
        disabled={disabled}
        className={`min-h-[56px] flex-row items-center justify-center gap-2.5 overflow-hidden rounded-full px-6 ${
          disabled ? "opacity-50" : ""
        }`}
        style={{
          borderWidth: 1,
          borderColor: "rgba(255, 255, 255, 0.52)",
          shadowColor: "#E86A92",
          shadowOpacity: 0.32,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 5,
          ...(Platform.OS === "web"
            ? ({
                boxShadow:
                  "0 10px 26px rgba(232, 106, 146, 0.32), inset 0 1px 0 rgba(255,255,255,0.45)",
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
        <Text className="text-center text-[16px] font-semibold tracking-[-0.1px] text-white">
          {label}
        </Text>
        <SymbolView
          {...symbolProps("arrow.right")}
          size={17}
          tintColor="#FFFFFF"
        />
      </Pressable>
    </Animated.View>
  );
}

export function PhotoMoment({
  title,
  subtitle,
  eyebrow,
  image,
  previewKey = "memory",
  previewIndex = 0,
  blurDataUrl,
  onPress,
  compact = false,
  height: heightOverride,
}: {
  title: string;
  subtitle: string;
  eyebrow?: string;
  image?: ImageProps["source"] | null;
  previewKey?: "saee" | "manthan" | "memory" | "hero";
  previewIndex?: number;
  blurDataUrl?: string;
  onPress?: () => void;
  compact?: boolean;
  height?: number;
}) {
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const press = useSharedValue(0);
  const height = heightOverride ?? (compact ? 176 : 234);

  const tiltStyle = useAnimatedStyle(() => {
    if (reduce) return {};
    return {
      transform: [
        { perspective: 900 },
        { scale: 1 - press.value * 0.022 },
        { rotateX: `${press.value * 2.2}deg` },
        { rotateY: `${press.value * -1.4}deg` },
      ],
    };
  });

  return (
    <Animated.View style={[compact ? { flex: 1 } : { width: "100%" }, tiltStyle]}>
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={`${title}. ${subtitle}`}
        onPressIn={() => {
          if (!reduce && onPress) press.value = withSpring(1, { dampingRatio: 0.85, duration: 150 });
        }}
        onPressOut={() => {
          if (!reduce) press.value = withSpring(0, { dampingRatio: 0.85, duration: 240 });
        }}
        onPress={() => {
          if (onPress) {
            tick();
            onPress();
          }
        }}
        disabled={!onPress}
        className="w-full overflow-hidden rounded-card"
        style={{
          height,
          borderRadius: 22,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.94)",
          shadowColor: dark ? "#07020A" : "#3D1E3A",
          shadowOpacity: dark ? 0.35 : 0.12,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: 10 },
        }}
      >
        <DuskPhotoFrame
          source={image}
          previewKey={previewKey}
          previewIndex={previewIndex}
          blurDataUrl={blurDataUrl}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={[...gradients.scrimBottom]}
          locations={[0.32, 0.70, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ marginTop: "auto", justifyContent: "flex-end", padding: 14 }}>
          {eyebrow ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: 9.5,
                fontWeight: "600",
                letterSpacing: 1.3,
                color: "rgba(255, 248, 240, 0.82)",
                marginBottom: 2,
              }}
            >
              {eyebrow.toUpperCase()}
            </Text>
          ) : null}
          <Text
            numberOfLines={2}
            style={{
              fontFamily: "Fraunces_500Medium_Italic",
              fontSize: 16,
              lineHeight: 20,
              color: "#FFF8F0",
            }}
          >
            {title}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              marginTop: 4,
              fontSize: 11,
              lineHeight: 14,
              color: "rgba(255, 248, 240, 0.86)",
            }}
          >
            {subtitle}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function PaperPage({
  children,
  scroll = true,
  extraBottom = 0,
  tone = "dusk",
  onRefresh,
}: {
  children: ReactNode;
  scroll?: boolean;
  extraBottom?: number;
  tone?: DuskTone;
  onRefresh?: () => Promise<void> | void;
}) {
  const insets = useSafeAreaInsets();
  const tabClearance = useTabBarClearance();
  const colors = useThemeColors();
  const scrollY = useSharedValue(0);
  const [refreshing, setRefreshing] = useState(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const handleJsScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    reportTabScroll(e.nativeEvent.contentOffset.y);
  };

  const handleRefresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const top = Platform.OS === "ios" ? Math.max(22, insets.top + 6) : insets.top + 22;
  const bottom = Platform.OS === "web" ? tabClearance + 44 : 48;
  const reduce = useReduceMotion();
  const scrollDepthStyle = useAnimatedStyle(() => {
    if (reduce || !scroll) return {};
    const clamped = Math.max(-24, Math.min(24, scrollY.value * 0.04));
    return {
      transform: [
        { perspective: 1100 },
        { translateY: -clamped * 0.15 },
      ],
    };
  });

  const content = (
    <Animated.View
      className="w-full max-w-[520px] self-center px-5"
      style={[{ paddingTop: top, paddingBottom: bottom + extraBottom }, scrollDepthStyle]}
    >
      {children}
    </Animated.View>
  );

  return (
    <View className="flex-1 overflow-hidden bg-background">
      <DuskBackdrop tone={tone} scrollY={scrollY} />
      {scroll ? (
        <Animated.ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onMomentumScrollEnd={handleJsScroll}
          onScrollEndDrag={handleJsScroll}
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                tintColor={colors.rose}
                colors={[colors.rose, colors.marigold]}
              />
            ) : undefined
          }
        >
          {content}
        </Animated.ScrollView>
      ) : (
        <View className="flex-1">{content}</View>
      )}
    </View>
  );
}

export function SampleToggle({ onPress }: { onPress?: () => void }) {
  const { state } = useDemo();
  const live = useLiveUs();
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  if (live.isLive) return null;
  if (!state.examplesVisible) return null;
  return (
    <View
      className="mb-3.5 gap-2 rounded-[22px] px-4 py-3"
      style={{
        backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.72)",
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.92)",
      }}
    >
      <View className="flex-row items-center gap-2">
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.marigold }} />
        <Text className="flex-1 text-[12px] font-semibold text-foreground" numberOfLines={2}>
          {live.isAuthenticated
            ? "Almost live · Create or join your shared space to sync across browsers & phones"
            : "Sample preview (this browser only) · Sign in on two browsers to call, chat & sync live"}
        </Text>
      </View>
      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={onPress ?? (() => router.push("/onboarding/create-space"))}
          className="flex-1 items-center rounded-full bg-primary py-1.5"
        >
          <Text className="text-[11.5px] font-semibold text-white">
            {live.isAuthenticated ? "Finish Space" : "Create / Sign in"}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/onboarding/accept")}
          className="flex-1 items-center rounded-full py-1.5"
          style={{
            backgroundColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,217,226,0.55)",
          }}
        >
          <Text className="text-[11.5px] font-semibold text-foreground">Join with Invite</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function AppBack({ label = "Back", onPress }: { label?: string; onPress?: () => void }) {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tick();
        if (onPress) onPress();
        else router.back();
      }}
      className="mb-5 min-h-[40px] flex-row items-center gap-1.5 self-start rounded-full px-3.5 py-2 active:opacity-80"
      style={{
        backgroundColor: dark ? "rgba(44, 19, 56, 0.72)" : "rgba(255, 255, 255, 0.74)",
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255, 255, 255, 0.94)",
        ...(Platform.OS === "web"
          ? ({
              backdropFilter: "blur(14px) saturate(155%)",
              WebkitBackdropFilter: "blur(14px) saturate(155%)",
              boxShadow: dark
                ? "0 4px 14px rgba(8, 2, 14, 0.35)"
                : "0 4px 14px rgba(61, 30, 58, 0.06)",
            } as object)
          : null),
      }}
    >
      <SymbolView
        {...symbolProps("chevron.left")}
        size={16}
        tintColor={colors.foreground}
      />
      <Text className="text-[14px] font-semibold text-foreground">{label}</Text>
    </Pressable>
  );
}
