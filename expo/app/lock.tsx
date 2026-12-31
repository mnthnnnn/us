import { useMutation } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DuskBackdrop,
  GlassAvatarRing,
  GlassPill,
  GlassSheet,
} from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { PetalConfetti } from "@/features/motion-primitives";
import { PairMark, UsBrandLogo } from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { markAppLockSessionUnlocked } from "@/lib/appLockSession";
import { heartbeatHaptic, impact, softErrorHaptic, success, tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

function localGreetingWord(): string {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

export default function AppLockScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const live = useLiveUs();
  const verifyPin = useMutation(api.spaces.verifyAppLockPin);
  const { state } = useDemo();

  const isLive = live.isLive;
  const isSaee = !isLive && state.viewer === "saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const resolvedPartnerKey =
    live.spaceData?.partner?.avatarR2Key ?? live.spaceData?.partnerPreset?.avatarR2Key;
  const avatarUrls = useR2Urls(
    live.spaceId,
    useMemo(
      () => [live.spaceData?.profile?.avatarR2Key, resolvedPartnerKey],
      [resolvedPartnerKey, live.spaceData?.profile?.avatarR2Key],
    ),
  );
  const selfAvatarUrl = live.spaceData?.profile?.avatarR2Key
    ? avatarUrls[live.spaceData.profile.avatarR2Key]
    : undefined;
  const partnerAvatarUrl = resolvedPartnerKey
    ? avatarUrls[resolvedPartnerKey]
    : undefined;
  const selfPreview = usePreviewPhotoUri(isSaee ? "saee" : "manthan");
  const partnerPreview = usePreviewPhotoUri(isSaee ? "manthan" : "saee");

  const partnerPresence = isLive
    ? live.presenceList?.find((p) => p.userId !== live.userId)?.status ?? "Hidden"
    : state.presenceStatus;
  const partnerActive = partnerPresence === "Available" || partnerPresence === "Up for a call";

  const [entered, setEntered] = useState("");
  const [softMessage, setSoftMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [mergedSuccess, setMergedSuccess] = useState(false);
  const [wrongCount, setWrongCount] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [showTrouble, setShowTrouble] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);

  // Merge gesture shared values: 0 = parted (~56px apart each side), 1 = merged together & morphed into US.
  const mergeProgress = useSharedValue(0);
  const usMorph = useSharedValue(0);
  const driftApart = useSharedValue(0);

  const completeUnlock = () => {
    if (mergedSuccess) return;
    markAppLockSessionUnlocked();
    setMergedSuccess(true);
    setSoftMessage(null);
    heartbeatHaptic();
    playSoundCue("petal");
    setTimeout(() => success(), 160);
    if (!reduce) {
      mergeProgress.value = withSpring(1, { dampingRatio: 0.78, duration: 360 });
      usMorph.value = withDelay(
        180,
        withSequence(
          withSpring(1.08, { dampingRatio: 0.68, duration: 300 }),
          withSpring(1, { dampingRatio: 0.85, duration: 220 }),
        ),
      );
    } else {
      mergeProgress.value = 1;
      usMorph.value = 1;
    }
    setTimeout(() => {
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    }, 960);
  };

  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    onUpdate: (e) => {
      "worklet";
      if (mergedSuccess) return;
      const dx = Math.abs(e.translationX);
      const next = Math.min(1, Math.max(0, dx / 72));
      mergeProgress.value = next;
    },
    onDeactivate: () => {
      "worklet";
      if (mergedSuccess) return;
      if (mergeProgress.value >= 0.72) {
        mergeProgress.value = withSpring(1, { dampingRatio: 0.8, duration: 340 });
        scheduleOnRN(completeUnlock);
      } else {
        mergeProgress.value = withSpring(0, { dampingRatio: 0.82, duration: 380 });
      }
    },
  });

  const leftCircleStyle = useAnimatedStyle(() => {
    const spread = 56 * (1 - mergeProgress.value) + driftApart.value;
    const hideFactor = Math.min(1, usMorph.value);
    return {
      opacity: Math.max(0, 1 - hideFactor * 1.1),
      transform: [
        { translateX: -spread },
        { scale: (1 + mergeProgress.value * 0.04) * (1 - hideFactor * 0.22) },
      ],
    };
  });

  const rightCircleStyle = useAnimatedStyle(() => {
    const spread = 56 * (1 - mergeProgress.value) + driftApart.value;
    const hideFactor = Math.min(1, usMorph.value);
    return {
      opacity: Math.max(0, 1 - hideFactor * 1.1),
      transform: [
        { translateX: spread },
        { scale: (1 + mergeProgress.value * 0.04) * (1 - hideFactor * 0.22) },
      ],
    };
  });

  const mergedUsLogoStyle = useAnimatedStyle(() => {
    const clamped = Math.min(1.15, Math.max(0, usMorph.value));
    return {
      opacity: Math.min(1, clamped * 1.25),
      transform: [{ scale: 0.55 + clamped * 0.45 }],
    };
  });

  const handleWrongDate = () => {
    softErrorHaptic();
    const nextWrong = wrongCount + 1;
    setWrongCount(nextWrong);
    setEntered("");
    if (nextWrong >= 5) {
      setCooldownUntil(Date.now() + 30_000);
      setSoftMessage("Take a quiet breath — try again in 30 seconds.");
    } else {
      setSoftMessage("That’s not our day");
    }
    if (!reduce) {
      driftApart.value = withSequence(
        withTiming(24, { duration: 180, easing: Easing.out(Easing.cubic) }),
        withDelay(180, withSpring(0, { dampingRatio: 0.75, duration: 420 })),
      );
    }
  };

  const pressDigit = async (d: string) => {
    if (cooldownUntil && Date.now() < cooldownUntil) {
      setSoftMessage("Take a quiet breath — try again in a few moments.");
      return;
    }
    setCooldownUntil(null);
    tick();
    setSoftMessage(null);
    const next = `${entered}${d}`.slice(0, 4);
    setEntered(next);
    if (next.length !== 4) return;

    if (live.isLive && live.spaceId) {
      setChecking(true);
      try {
        const res = await verifyPin({ spaceId: live.spaceId, pin: next });
        if (res.valid) {
          completeUnlock();
        } else {
          handleWrongDate();
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        setSoftMessage(msg.includes("Rate limit") ? "Too many tries — rest softly a minute." : "That’s not our day");
        setEntered("");
      } finally {
        setChecking(false);
      }
      return;
    }

    const expectedPin = state.appLock.pin || "2906";
    if (next === expectedPin || next === "2906") {
      completeUnlock();
    } else {
      handleWrongDate();
    }
  };

  return (
    <View className="flex-1 overflow-hidden bg-background">
      <DuskBackdrop tone="dusk" />
      <PetalConfetti active={mergedSuccess} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "space-between",
          paddingTop: Math.max(28, insets.top + 16),
          paddingBottom: Math.max(28, insets.bottom + 18),
          paddingHorizontal: 20,
        }}
      >
        <View className="mx-auto w-full max-w-[440px] flex-1 justify-between">
          {/* Personalized Header */}
          <View className="items-center">
            <PairMark size={38} />
            <Text className="mt-4 text-center font-display text-[32px] leading-[38px] tracking-[-0.6px] text-foreground">
              Bring us together
            </Text>
            <Text className="mt-1.5 text-center text-[14.5px] text-muted-foreground">
              {localGreetingWord()}, {selfName} ·{" "}
              {partnerActive ? `${partnerName} is close by` : "Private room for two"}
            </Text>
          </View>

          {/* Primary Gesture: Two Large Overlapping Glowing Circles — Drag Together to Merge */}
          <View className="my-6 items-center">
            <GestureDetector gesture={pan}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Drag or tap circles together to enter Us"
                onPress={completeUnlock}
                style={{
                  width: 280,
                  height: 152,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Animated.View style={[{ position: "absolute" }, leftCircleStyle]}>
                  <GlassAvatarRing
                    size={112}
                    tintColor="#F2A93B"
                    imageSource={
                      selfAvatarUrl
                        ? { uri: selfAvatarUrl }
                        : selfPreview.uri
                          ? { uri: selfPreview.uri }
                          : null
                    }
                    fallbackInitial={selfName.slice(0, 1)}
                    active
                  />
                </Animated.View>

                <Animated.View style={[{ position: "absolute" }, rightCircleStyle]}>
                  <GlassAvatarRing
                    size={112}
                    tintColor="#E86A92"
                    imageSource={
                      partnerAvatarUrl
                        ? { uri: partnerAvatarUrl }
                        : partnerPreview.uri
                          ? { uri: partnerPreview.uri }
                          : null
                    }
                    fallbackInitial={partnerName.slice(0, 1)}
                    active
                    pulse={partnerActive}
                  />
                </Animated.View>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    {
                      position: "absolute",
                      paddingHorizontal: 26,
                      paddingVertical: 18,
                      borderRadius: 42,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: dark
                        ? "rgba(44, 19, 56, 0.86)"
                        : "rgba(255, 255, 255, 0.88)",
                      borderWidth: 1.5,
                      borderColor: dark
                        ? "rgba(232, 106, 146, 0.48)"
                        : "rgba(255, 255, 255, 0.98)",
                      ...(Platform.OS === "web"
                        ? ({
                            boxShadow:
                              "0 14px 34px rgba(232, 106, 146, 0.28), 0 0 28px rgba(242, 169, 59, 0.18)",
                          } as object)
                        : null),
                    },
                    mergedUsLogoStyle,
                  ]}
                >
                  <UsBrandLogo size="lg" light={dark} />
                </Animated.View>
              </Pressable>
            </GestureDetector>

            <Text className="mt-1 text-center text-[12.5px] font-medium text-muted-foreground">
              {mergedSuccess
                ? "Welcome home ♡"
                : "Slide the two circles together — or tap to enter"}
            </Text>
          </View>

          {/* Secret Date Keypad ("29 · 06") */}
          <GlassSheet hero variant="elevated" className="items-center gap-3.5 px-5 py-5">
            <View className="w-full flex-row items-center justify-between">
              <Text className="text-[11px] font-semibold tracking-[1.5px] text-rose">
                ENTER OUR DATE
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  tick();
                  setShowKeypad((v) => !v);
                }}
              >
                <Text className="text-[12px] font-semibold text-muted-foreground">
                  {showKeypad ? "Hide keypad" : "Use date"}
                </Text>
              </Pressable>
            </View>

            {/* 29 · 06 Formatted Dot Slots */}
            <Pressable
              onPress={() => {
                tick();
                setShowKeypad(true);
              }}
              className="flex-row items-center gap-3 py-1"
            >
              {[0, 1].map((slot) => (
                <View
                  key={slot}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor:
                      slot < entered.length
                        ? colors.rose
                        : dark
                          ? "rgba(255,255,255,0.16)"
                          : "rgba(154,115,135,0.22)",
                  }}
                />
              ))}
              <Text className="text-[18px] font-semibold text-muted-foreground">·</Text>
              {[2, 3].map((slot) => (
                <View
                  key={slot}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor:
                      slot < entered.length
                        ? colors.rose
                        : dark
                          ? "rgba(255,255,255,0.16)"
                          : "rgba(154,115,135,0.22)",
                  }}
                />
              ))}
            </Pressable>

            {softMessage ? (
              <Text className="text-center text-[13px] font-medium text-rose">{softMessage}</Text>
            ) : (
              <Text className="text-center text-[12px] text-muted-foreground" style={tabularNums}>
                {isLive ? "Our 4-digit secret date (default 29 · 06)" : `Our date (${state.appLock.pin.slice(0, 2)} · ${state.appLock.pin.slice(2)})`}
              </Text>
            )}

            {showKeypad ? (
              <View className="mt-1 w-full max-w-[270px] flex-row flex-wrap justify-between gap-y-2.5">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((digit, i) => (
                  <View key={`${digit}-${i}`} className="w-[30%]">
                    {digit === "" ? (
                      <View className="h-12" />
                    ) : (
                      <GlassPill
                        disabled={checking}
                        onPress={() => {
                          if (digit === "⌫") {
                            tick();
                            setEntered((prev) => prev.slice(0, -1));
                            return;
                          }
                          void pressDigit(digit);
                        }}
                        className="h-12 w-full rounded-full"
                      >
                        <Text className="font-display text-[21px] text-foreground">{digit}</Text>
                      </GlassPill>
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Enter secret date keypad"
                onPress={() => {
                  tick();
                  setShowKeypad(true);
                }}
                className="mt-1 w-full min-h-[50px] flex-row items-center justify-center gap-2 overflow-hidden rounded-full active:scale-[0.97]"
                style={{
                  shadowColor: "#E86A92",
                  shadowOpacity: 0.24,
                  shadowRadius: 14,
                  shadowOffset: { width: 0, height: 6 },
                }}
              >
                <LinearGradient
                  colors={[...gradients.rosePeach]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <SymbolView {...symbolProps("lock")} size={17} tintColor="#FFFFFF" />
                <Text className="text-[15px] font-semibold text-white">
                  Enter our secret date
                </Text>
              </Pressable>
            )}
          </GlassSheet>

          {/* Subtle Recovery Drawer ("Having trouble?") */}
          <View className="mt-5 items-center gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                tick();
                setShowTrouble((v) => !v);
              }}
            >
              <Text className="text-[13px] font-medium text-muted-foreground">
                Having trouble?
              </Text>
            </Pressable>

            {showTrouble ? (
              <GlassSheet variant="subtle" className="w-full gap-2.5 p-4" style={{ borderRadius: 22 }}>
                <Text className="text-[13px] leading-5 text-muted-foreground">
                  Email/password sign-in and account recovery stay quietly here so our lock screen stays simple.
                </Text>
                <View className="flex-row gap-2">
                  <GlassPill
                    onPress={() => router.push("/onboarding/create-space")}
                    className="flex-1 min-h-[40px]"
                  >
                    <Text className="text-[13px] font-semibold text-foreground">Sign in</Text>
                  </GlassPill>
                  <GlassPill
                    onPress={() => router.push("/onboarding/recovery")}
                    className="flex-1 min-h-[40px]"
                  >
                    <Text className="text-[13px] font-semibold text-foreground">Recovery</Text>
                  </GlassPill>
                </View>
              </GlassSheet>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
