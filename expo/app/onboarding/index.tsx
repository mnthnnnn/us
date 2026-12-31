import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DuskBackdrop,
  DuskPhotoFrame,
  GlassPill,
  GlassSheet,
} from "@/components/ui/LiquidGlass";
import { useLocalPreviewManifest } from "@/features/local-preview-media";
import { AppBack, PrimaryAction, QuietAction, UsBrandLogo } from "@/features/shared";
import { useReduceMotion } from "@/lib/motion";
import { gradients } from "@/lib/theme";

export default function OnboardingWelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const manifest = useLocalPreviewManifest();
  const [heroIdx, setHeroIdx] = useState(0);
  const kenBurns = useSharedValue(1);

  const slideCount = Math.max(1, manifest?.heroPhotos?.length ?? 1);

  useEffect(() => {
    if (reduce) {
      kenBurns.value = 1;
      return;
    }
    kenBurns.value = withRepeat(
      withSequence(
        withTiming(1.09, { duration: 6500, easing: Easing.inOut(Easing.ease) }),
        withTiming(1.0, { duration: 6500, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [kenBurns, reduce]);

  useEffect(() => {
    if (slideCount <= 1) return;
    const id = setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % slideCount);
    }, 5200);
    return () => clearInterval(id);
  }, [slideCount]);

  const kenBurnsStyle = useAnimatedStyle(() => ({
    transform: [{ scale: kenBurns.value }],
  }));

  return (
    <View className="flex-1 bg-[#160A1E]">
      {/* Cinematic Ken Burns background of their own photos */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, kenBurnsStyle]}>
        <DuskPhotoFrame previewKey="hero" previewIndex={heroIdx} style={StyleSheet.absoluteFill} />
      </Animated.View>
      {/* Dreamy Blush Ivory & Midnight Rose atmospheric scrim (Board 01 right) */}
      <LinearGradient
        colors={["rgba(245,214,204,0.46)", "rgba(88,46,66,0.34)", "rgba(44,20,38,0.88)"]}
        locations={[0, 0.42, 0.94]}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.28 }]}>
        <DuskBackdrop tone="dawn" />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: Math.max(20, insets.top),
          paddingBottom: Math.max(40, insets.bottom + 24),
        }}
      >
        <View className="mx-auto w-full max-w-[560px] px-5">
          <AppBack />

          <View className="mb-3 mt-4 items-center gap-3">
            <UsBrandLogo size="lg" light />
            <View className="flex-row items-center gap-3">
              <View className="h-[1px] w-7 bg-[#FFF8F0]/45" />
              <Text className="text-[11px] font-semibold tracking-[2.4px] text-[#FFF8F0]/90">
                TWO HEARTS · ONE STORY
              </Text>
              <View className="h-[1px] w-7 bg-[#FFF8F0]/45" />
            </View>
            <Text className="mt-1 max-w-[300px] text-center text-[14.5px] leading-6 text-[#FFF3EC]">
              A private space for our memories, dreams and forever — just you and me.
            </Text>
          </View>

          <View className="my-5 items-center gap-1">
            <Text className="font-display text-[28px] leading-9 text-[#FFF8F0]">
              Made by Manthan.
            </Text>
            <Text className="font-display-italic text-[19px] text-[#FFE3C7]">
              Only for us.
            </Text>
          </View>

          <View className="mb-4">
            <PrimaryAction
              label="Begin Our Story"
              onPress={() => router.push("/onboarding/create-space")}
            />
          </View>

          <View className="mb-6 flex-row items-center justify-center gap-4">
            <Pressable onPress={() => router.push("/onboarding/accept")} accessibilityRole="button">
              <Text className="text-[13px] font-semibold text-[#FFE3C7]">Accept an invite</Text>
            </Pressable>
            <Text className="text-[#FFF8F0]/50">·</Text>
            <Pressable onPress={() => router.replace("/(tabs)")} accessibilityRole="button">
              <Text className="text-[13px] font-semibold text-[#FFF8F0]/90">Enter Us</Text>
            </Pressable>
          </View>

          <Text className="mb-6 text-center text-[11.5px] tracking-[0.8px] text-[#FFF8F0]/75">
            Only for Manthan & Saee · Private & Personal
          </Text>

          <GlassSheet hero variant="accent" className="mb-5 gap-3.5">
            <Text className="text-[11px] font-semibold tracking-[1.6px] text-rose">
              WELCOME LETTER · FROM MANTHAN
            </Text>
            <Text className="font-display text-[20px] leading-[30px] text-foreground">
              “I wanted a quiet room where it is only ever the two of us — no feed, no strangers, no noise. Before you tap anything else, this world already has a place made for you.”
            </Text>
            <Text className="font-display-italic text-[16px] text-rose">
              US — Made by Manthan. Only for us.
            </Text>
          </GlassSheet>

          {/* Photo preview card cycling through their moments */}
          <Pressable
            onPress={() => setHeroIdx((i) => (i + 1) % slideCount)}
            className="mb-5 overflow-hidden rounded-hero"
            style={{
              height: 165,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.45)",
            }}
          >
            <DuskPhotoFrame
              previewKey="hero"
              previewIndex={(heroIdx + 1) % slideCount}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={[...gradients.scrimBottom]}
              locations={[0.3, 0.7, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View className="mt-auto p-4">
              <Text className="text-[11px] font-semibold tracking-[1.4px] text-[#FFE3C7]">
                OUR WORLD · ALWAYS IN SYNC
              </Text>
              <Text className="font-display text-[19px] text-[#FFF8F0]">
                One world across both of our phones
              </Text>
            </View>
          </Pressable>

          <GlassSheet variant="subtle" className="gap-2.5">
            <Text className="mb-1 text-[11px] font-semibold tracking-[1.5px] text-rose">
              YOUR FIRST TEN MINUTES
            </Text>
            {[
              "1. Unlock your shared space with a single-use invite token.",
              "2. Answer today’s daily question and watch both circles meet.",
              "3. Browse your private Memories shelf in grid, card, or reel view.",
              "4. Set gentle quiet hours and lock-screen privacy.",
            ].map((step) => (
              <Text key={step} className="text-[14.5px] leading-6 text-foreground">
                {step}
              </Text>
            ))}
          </GlassSheet>
        </View>
      </ScrollView>
    </View>
  );
}
