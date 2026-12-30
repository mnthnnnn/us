import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { usePathname, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DuskPhotoFrame, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { PetalConfetti, RevealFlip3D, WaxSealUnlock } from "@/features/motion-primitives";
import { PairMark } from "@/features/shared";
import { tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { gradients, useAppColorScheme, useThemeColors } from "@/lib/theme";

export interface WelcomeSurprisePayload {
  kind: "welcome" | "scheduled" | "milestone";
  popupId?: string;
  milestoneKey?: string;
  title: string;
  body: string;
  photoUrl?: string | null;
}

/**
 * Saee's Surprise Welcome & Special Day Envelope Popup:
 * Blurs Home, reveals glass envelope with interactive wax-seal crack + petal confetti,
 * horizontal memory strip, guided first moments, and gradient "Open our world" CTA.
 */
export function SurpriseWelcomeModal({
  payload,
  onDismiss,
}: {
  payload: WelcomeSurprisePayload | null;
  onDismiss: (payload: WelcomeSurprisePayload) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const [sealCracked, setSealCracked] = useState(false);

  if (!payload || pathname.startsWith("/calls/")) return null;

  const handleClose = (route?: string) => {
    tick();
    onDismiss(payload);
    setSealCracked(false);
    if (route) {
      setTimeout(() => router.push(route as never), 160);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => handleClose()}>
      <View className="flex-1 justify-center px-5" style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
        {/* Blurred Home Backdrop */}
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: dark ? "rgba(16, 6, 22, 0.70)" : "rgba(61, 30, 58, 0.24)" },
            Platform.OS === "web"
              ? ({ backdropFilter: "blur(24px)", WebkitBackdropFilter: "blur(24px)" } as object)
              : null,
          ]}
        >
          {Platform.OS !== "web" ? (
            <BlurView intensity={55} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
          ) : null}
        </View>

        <PetalConfetti active={sealCracked} />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
        >
          <View className="mx-auto w-full max-w-[440px]">
            {!sealCracked ? (
              <View className="gap-3">
                <Text className="text-center text-[11px] font-semibold tracking-[1.8px] text-[#FFF8F0]">
                  MADE BY MANTHAN · ONLY FOR US
                </Text>
                <WaxSealUnlock
                  unlocked={false}
                  onUnlock={() => setSealCracked(true)}
                />
              </View>
            ) : (
              <RevealFlip3D>
                <GlassSheet hero variant="elevated" className="gap-4 px-5 py-6">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      <PairMark size={28} />
                      <Text className="text-[10.5px] font-semibold tracking-[1.6px] text-rose">
                        {payload.kind === "welcome"
                          ? "A LETTER WAITING FOR YOU"
                          : payload.kind === "scheduled"
                            ? "SURPRISE FOR TODAY"
                            : "MILESTONE KEEPSAKE"}
                      </Text>
                    </View>
                    <SymbolView {...symbolProps("sparkles")} size={16} tintColor={colors.marigold} />
                  </View>

                  <Text className="font-display text-[28px] leading-[34px] tracking-[-0.5px] text-foreground">
                    {payload.title}
                  </Text>

                  <Text className="text-[15px] leading-[23px] text-foreground/90">
                    {payload.body}
                  </Text>

                  <Text className="font-display-italic text-[16px] text-muted-foreground">
                    — always, Manthan ♡
                  </Text>

                  {/* Memory Photo Strip */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 10, paddingVertical: 4 }}
                  >
                    {[
                      { source: payload.photoUrl ? { uri: payload.photoUrl } : null, key: "hero" as const, idx: 0 },
                      { source: null, key: "saee" as const, idx: 0 },
                      { source: null, key: "manthan" as const, idx: 0 },
                      { source: null, key: "memory" as const, idx: 1 },
                    ].map((item, i) => (
                      <View
                        key={i}
                        className="overflow-hidden rounded-[18px]"
                        style={{
                          width: 96,
                          height: 112,
                          borderWidth: 1,
                          borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.95)",
                        }}
                      >
                        <DuskPhotoFrame
                          source={item.source}
                          previewKey={item.key}
                          previewIndex={item.idx}
                          style={StyleSheet.absoluteFill}
                        />
                      </View>
                    ))}
                  </ScrollView>

                  {/* Guided First Moments */}
                  <View className="gap-2">
                    <Text className="text-[10.5px] font-semibold tracking-[1.4px] text-muted-foreground">
                      FIRST MOMENTS READY INSIDE
                    </Text>
                    <View className="flex-row flex-wrap gap-2">
                      {[
                        { label: "Your Little Window", route: "/little-window" },
                        { label: "Today’s Question", route: "/(tabs)/days" },
                        { label: "Sealed Letter", route: "/letters" },
                        { label: "Memories Shelf", route: "/(tabs)/memories" },
                      ].map((chip) => (
                        <GlassPill
                          key={chip.label}
                          onPress={() => handleClose(chip.route)}
                          className="min-h-[34px] px-3 py-1"
                        >
                          <Text className="text-[12px] font-semibold text-foreground">
                            {chip.label} ›
                          </Text>
                        </GlassPill>
                      ))}
                    </View>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleClose()}
                    className="mt-1 min-h-[54px] flex-row items-center justify-center gap-2 overflow-hidden rounded-full active:scale-[0.97]"
                    style={{
                      shadowColor: "#E86A92",
                      shadowOpacity: 0.34,
                      shadowRadius: 18,
                      shadowOffset: { width: 0, height: 8 },
                    }}
                  >
                    <LinearGradient
                      colors={[...gradients.rosePeach]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text className="text-[16px] font-semibold text-white">
                      Open our world
                    </Text>
                    <SymbolView {...symbolProps("arrow.right")} size={17} tintColor="#FFFFFF" />
                  </Pressable>
                </GlassSheet>
              </RevealFlip3D>
            )}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
