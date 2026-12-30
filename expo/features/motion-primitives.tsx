import { LinearGradient } from "expo-linear-gradient";
import { SymbolView } from "expo-symbols";
import { type ReactNode, useEffect, useId } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient as SvgLinearGradient, Stop } from "react-native-svg";

import { GlassSheet } from "@/components/ui/LiquidGlass";
import { PairMark } from "@/features/shared";
import { heartbeatHaptic, impact, success, tick } from "@/lib/haptics";
import { motionTiers, useReduceMotion } from "@/lib/motion";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, useAppColorScheme, useThemeColors } from "@/lib/theme";

/**
 * Overlapping luminous rose & marigold rings drawing together smoothly on reveal.
 */
export function TwoCirclesMerge({ merged = false, size = 48 }: { merged?: boolean; size?: number }) {
  const uid = useId();
  const reduce = useReduceMotion();
  const d = size * 0.62;
  const separation = useSharedValue(merged ? d * 0.25 : d * 0.72);

  useEffect(() => {
    const target = merged ? d * 0.24 : d * 0.72;
    separation.value = reduce
      ? target
      : withSpring(target, { dampingRatio: 0.85, duration: motionTiers.expressive.duration });
  }, [d, merged, reduce, separation]);

  const leftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -separation.value / 2 }],
  }));

  const rightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: separation.value / 2 }],
  }));

  return (
    <View
      accessible
      accessibilityLabel="Two overlapping luminous circles"
      style={{ width: size * 1.4, height: d + 6, alignItems: "center", justifyContent: "center" }}
    >
      <Animated.View style={[{ position: "absolute", width: d, height: d }, leftStyle]}>
        <Svg width={d} height={d} viewBox="0 0 40 40">
          <Defs>
            <SvgLinearGradient id={`ringL-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.95} />
              <Stop offset="45%" stopColor="#E86A92" stopOpacity={0.95} />
              <Stop offset="100%" stopColor="#F5A86E" stopOpacity={0.95} />
            </SvgLinearGradient>
          </Defs>
          <Circle
            cx="20"
            cy="20"
            r="17"
            fill="rgba(255, 217, 226, 0.25)"
            stroke={`url(#ringL-${uid})`}
            strokeWidth="2.4"
          />
        </Svg>
      </Animated.View>

      <Animated.View style={[{ position: "absolute", width: d, height: d }, rightStyle]}>
        <Svg width={d} height={d} viewBox="0 0 40 40">
          <Defs>
            <SvgLinearGradient id={`ringR-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#F2A93B" stopOpacity={0.95} />
              <Stop offset="55%" stopColor="#E86A92" stopOpacity={0.95} />
              <Stop offset="100%" stopColor="#FFD9E2" stopOpacity={0.95} />
            </SvgLinearGradient>
          </Defs>
          <Circle
            cx="20"
            cy="20"
            r="17"
            fill="rgba(255, 227, 199, 0.24)"
            stroke={`url(#ringR-${uid})`}
            strokeWidth="2.4"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * One-tap "Thinking of you" ping: sends a warm rose-peach ripple across the frosted glass sheet.
 */
export function ThinkingOfYouPing({
  pinged,
  partnerName,
  onPing,
}: {
  pinged: boolean;
  partnerName: string;
  onPing: () => void;
}) {
  const colors = useThemeColors();
  const reduce = useReduceMotion();
  const rippleScale = useSharedValue(0.6);
  const rippleOpacity = useSharedValue(0);
  const pressScale = useSharedValue(1);

  const trigger = () => {
    if (pinged) {
      tick();
      return;
    }
    heartbeatHaptic();
    playSoundCue("ping");
    if (!reduce) {
      rippleScale.value = 0.65;
      rippleOpacity.value = 0.52;
      rippleScale.value = withTiming(8.5, {
        duration: 850,
        easing: Easing.out(Easing.cubic),
      });
      rippleOpacity.value = withDelay(120, withTiming(0, { duration: 730 }));
      pressScale.value = withSequence(
        withSpring(0.97, { dampingRatio: 0.85, duration: 130 }),
        withSpring(1, { dampingRatio: 0.82, duration: 240 }),
      );
    }
    onPing();
  };

  const rippleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rippleScale.value }],
    opacity: rippleOpacity.value,
  }));

  const cardScale = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <Animated.View style={cardScale}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          pinged ? `Sent softly to ${partnerName}` : `Send thinking of you ping to ${partnerName}`
        }
        onPress={trigger}
      >
        <GlassSheet variant={pinged ? "accent" : "default"} className="px-5 py-4">
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: 28,
                top: 18,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: colors.rose,
              },
              rippleStyle,
            ]}
          />
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 flex-row items-center gap-3.5">
              <View style={{ width: 44, height: 32, alignItems: "center", justifyContent: "center" }}>
                <PairMark size={40} />
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="text-[16px] font-semibold text-foreground">
                  {pinged ? `Sent softly to ${partnerName}` : "Thinking of you"}
                </Text>
                <Text className="text-[13px] leading-[18px] text-muted-foreground">
                  {pinged
                    ? "One quiet ripple delivered gently — no count, no pressure"
                    : "One warm tap when you want to reach across quietly"}
                </Text>
              </View>
            </View>
            <SymbolView
              {...symbolProps(pinged ? "checkmark.circle.fill" : "heart.fill")}
              size={19}
              tintColor={pinged ? colors.marigold : colors.rose}
            />
          </View>
        </GlassSheet>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Choreographed wax-seal dissolve for opening a ready letter.
 */
export function WaxSealUnlock({
  unlocked,
  onUnlock,
}: {
  unlocked: boolean;
  onUnlock: () => void;
}) {
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const opacity = useSharedValue(unlocked ? 0 : 1);
  const scale = useSharedValue(unlocked ? 1.15 : 1);

  useEffect(() => {
    if (!unlocked) return;
    if (reduce) {
      opacity.value = 0;
      return;
    }
    opacity.value = withTiming(0, { duration: motionTiers.expressive.duration, easing: Easing.out(Easing.cubic) });
    scale.value = withSpring(1.18, { dampingRatio: 0.85, duration: motionTiers.expressive.duration });
  }, [opacity, reduce, scale, unlocked]);

  const sealStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (unlocked) return null;

  return (
    <Animated.View style={sealStyle}>
      <GlassSheet hero variant="accent" className="items-center px-6 py-9">
        <View
          className="mb-5 h-20 w-20 items-center justify-center rounded-full"
          style={{
            backgroundColor: dark ? "rgba(232, 106, 146, 0.20)" : "rgba(255, 217, 226, 0.65)",
            borderWidth: 1.5,
            borderColor: dark ? "rgba(232, 106, 146, 0.48)" : "rgba(255, 255, 255, 0.96)",
            ...(Platform.OS === "web"
              ? ({ boxShadow: "0 10px 26px rgba(232, 106, 146, 0.24)" } as object)
              : null),
          }}
        >
          <PairMark size={46} />
        </View>
        <Text className="mb-2 text-center font-display text-[24px] leading-8 text-foreground">
          Sealed until you open it
        </Text>
        <Text className="mb-6 max-w-[280px] text-center text-[15px] leading-6 text-muted-foreground">
          Tap below to break the wax seal gently and unfold the letter inside.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            success();
            playSoundCue("seal");
            onUnlock();
          }}
          className="min-h-[50px] items-center justify-center overflow-hidden rounded-full px-8 active:scale-[0.96]"
        >
          <LinearGradient
            colors={[...gradients.rosePeach]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text className="text-[16px] font-semibold text-white">
            Break seal & read
          </Text>
        </Pressable>
      </GlassSheet>
    </Animated.View>
  );
}

/**
 * 3D perspective card/paper unfold with a subtle blush light sweep on reveal.
 */
export function RevealFlip3D({ children }: { children: ReactNode }) {
  const reduce = useReduceMotion();
  const progress = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      progress.value = 1;
      return;
    }
    playSoundCue("reveal");
    progress.value = withSpring(1, { dampingRatio: 0.84, duration: 580 });
  }, [progress, reduce]);

  const cardStyle = useAnimatedStyle(() => {
    if (reduce) return {};
    return {
      opacity: progress.value,
      transform: [
        { perspective: 1000 },
        { rotateX: `${(1 - progress.value) * -14}deg` },
        { translateY: (1 - progress.value) * 18 },
        { scale: 0.96 + 0.04 * progress.value },
      ],
    };
  });

  return <Animated.View style={cardStyle}>{children}</Animated.View>;
}

const PETAL_SEEDS = [
  { x: -110, delay: 0, rot: -28, size: 10, color: "#E86A92" },
  { x: -64, delay: 80, rot: 20, size: 8, color: "#F2A93B" },
  { x: -22, delay: 40, rot: -15, size: 11, color: "#FF9E7A" },
  { x: 26, delay: 110, rot: 32, size: 9, color: "#E86A92" },
  { x: 72, delay: 60, rot: -24, size: 10, color: "#F2A93B" },
  { x: 114, delay: 140, rot: 18, size: 8, color: "#FF9E7A" },
];

function FloatingPetal({
  seed,
}: {
  seed: (typeof PETAL_SEEDS)[number];
}) {
  const fall = useSharedValue(0);
  useEffect(() => {
    fall.value = withDelay(
      seed.delay,
      withTiming(1, { duration: 1500, easing: Easing.out(Easing.cubic) }),
    );
  }, [fall, seed.delay]);

  const style = useAnimatedStyle(() => ({
    opacity: fall.value < 0.75 ? 0.9 : Math.max(0, (1 - fall.value) * 3.6),
    transform: [
      { translateX: seed.x * (0.4 + 0.6 * fall.value) },
      { translateY: -12 + fall.value * 96 },
      { rotate: `${seed.rot + fall.value * 85}deg` },
      { scale: 0.6 + 0.5 * fall.value },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          top: 12,
          alignSelf: "center",
          width: seed.size,
          height: seed.size * 1.45,
          borderRadius: seed.size,
          backgroundColor: seed.color,
        },
        style,
      ]}
    />
  );
}

export function PetalConfetti({ active }: { active: boolean }) {
  const reduce = useReduceMotion();
  if (!active || reduce) return null;
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: "hidden", alignItems: "center" }]}
    >
      {PETAL_SEEDS.map((seed, idx) => (
        <FloatingPetal key={idx} seed={seed} />
      ))}
    </View>
  );
}
