import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DuskBackdrop, GlassIconButton } from "@/components/ui/LiquidGlass";
import { PairMark } from "@/features/shared";
import { tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { gradients, useAppColorScheme, useThemeColors } from "@/lib/theme";

const PETAL_ACTIONS: {
  title: string;
  caption: string;
  icon: Parameters<typeof symbolProps>[0];
  route: string;
  angleDeg: number;
}[] = [
  { title: "Photo", caption: "Add moment", icon: "photo.on.rectangle", route: "/memories/add?mode=photo", angleDeg: -90 },
  { title: "Reel", caption: "Short clip", icon: "play.rectangle.fill", route: "/memories/add?mode=clip", angleDeg: -30 },
  { title: "Diary", caption: "Write a page", icon: "book", route: "/us/diary", angleDeg: 30 },
  { title: "Letter", caption: "Seal a note", icon: "envelope.fill", route: "/letters/compose", angleDeg: 90 },
  { title: "Doodle", caption: "Draw together", icon: "pencil.tip", route: "/us/doodle", angleDeg: 150 },
  { title: "Window", caption: "Snap for her", icon: "camera.fill", route: "/little-window?focus=mine&openCompose=1", angleDeg: -150 },
];

function PetalOrb({
  item,
  index,
  onSelect,
}: {
  item: (typeof PETAL_ACTIONS)[number];
  index: number;
  onSelect: () => void;
}) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const rad = (item.angleDeg * Math.PI) / 180;
  const tx = Math.cos(rad) * 124;
  const ty = Math.sin(rad) * 150;

  const progress = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      progress.value = 1;
      return;
    }
    progress.value = withDelay(
      index * 42,
      withSpring(1, { dampingRatio: 0.78, duration: 480 }),
    );
  }, [index, progress, reduce]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateX: tx * progress.value },
      { translateY: ty * progress.value },
      { scale: 0.4 + 0.6 * progress.value },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: 82,
          alignItems: "center",
        },
        animStyle,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.title} — ${item.caption}`}
        onPress={() => {
          tick();
          onSelect();
        }}
        className="items-center gap-1.5 active:scale-95"
      >
        <View
          className="h-14 w-14 items-center justify-center overflow-hidden rounded-full"
          style={{
            borderWidth: 1.2,
            borderColor: dark ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.96)",
            ...(Platform.OS === "web"
              ? ({
                  backdropFilter: "blur(20px) saturate(165%)",
                  WebkitBackdropFilter: "blur(20px) saturate(165%)",
                  boxShadow: dark
                    ? "0 10px 26px rgba(9,3,14,0.48)"
                    : "0 10px 24px rgba(180,110,130,0.20), inset 0 1px 0 #FFFFFF",
                } as object)
              : null),
          }}
        >
          <LinearGradient
            colors={
              dark
                ? ["rgba(232, 106, 146, 0.34)", "rgba(255, 158, 122, 0.20)"]
                : ["rgba(255, 255, 255, 0.90)", "rgba(255, 217, 226, 0.72)"]
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <SymbolView {...symbolProps(item.icon)} size={22} tintColor={colors.rose} />
        </View>
        <View
          className="items-center rounded-full px-2.5 py-0.5"
          style={{
            backgroundColor: dark ? "rgba(28, 12, 36, 0.72)" : "rgba(255, 255, 255, 0.78)",
            borderWidth: 1,
            borderColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.92)",
          }}
        >
          <Text numberOfLines={1} className="text-[11.5px] font-semibold text-foreground">
            {item.title}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default function PetalCreateScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dark = useAppColorScheme() === "dark";

  return (
    <View className="flex-1 overflow-hidden bg-background">
      <DuskBackdrop tone="dawn" />
      {Platform.OS !== "web" ? (
        <BlurView intensity={45} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backdropFilter: "blur(24px) saturate(160%)",
              WebkitBackdropFilter: "blur(24px) saturate(160%)",
            } as object,
          ]}
        />
      )}

      <View
        className="mx-auto w-full max-w-[560px] flex-1 justify-between px-5"
        style={{ paddingTop: insets.top + 18, paddingBottom: insets.bottom + 28 }}
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <PairMark size={24} />
            <Text className="font-display text-[22px] text-foreground">Add to Us</Text>
          </View>
          <GlassIconButton
            icon="xmark"
            size={44}
            accessibilityLabel="Close create menu"
            onPress={() => router.back()}
          />
        </View>

        {/* Radial Petal-Bloom Constellation */}
        <View className="flex-1 items-center justify-center">
          <View
            style={{
              width: 340,
              height: 360,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* Soft luminous orbital aura ring connecting all 8 petals */}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                width: 248,
                height: 296,
                borderRadius: 148,
                borderWidth: 1,
                borderColor: dark ? "rgba(255,255,255,0.12)" : "rgba(232,106,146,0.18)",
                backgroundColor: dark ? "rgba(232,106,146,0.04)" : "rgba(255,255,255,0.22)",
              }}
            />
            {PETAL_ACTIONS.map((item, idx) => (
              <PetalOrb
                key={item.title}
                item={item}
                index={idx}
                onSelect={() => router.replace(item.route as never)}
              />
            ))}

            {/* Glowing Center Rose-Peach Orb */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => {
                tick();
                router.back();
              }}
              className="h-16 w-16 items-center justify-center overflow-hidden rounded-full active:scale-95"
              style={{
                borderWidth: 1.5,
                borderColor: "rgba(255,255,255,0.85)",
                ...(Platform.OS === "web"
                  ? ({
                      boxShadow: "0 12px 32px rgba(232, 106, 146, 0.38)",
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
              <SymbolView {...symbolProps("heart.fill")} size={24} tintColor="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        <Text className="text-center text-[13px] font-medium text-muted-foreground">
          Tap any petal to add softly to your world together
        </Text>
      </View>
    </View>
  );
}
