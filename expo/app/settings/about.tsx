import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { GlassPill, GlassSheet, HeartBurstOverlay } from "@/components/ui/LiquidGlass";
import {
  AppBack,
  PageTitle,
  PaperDivider,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

export default function AboutAndPoliciesScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const [deleteJokeOpen, setDeleteJokeOpen] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  return (
    <PaperPage tone="rose">
      <AppBack />
      <View className="mb-3 items-center">
        <HeartBurstOverlay triggerKey={burstKey} />
      </View>
      <PageTitle
        eyebrow="About US"
        title="Made by Manthan. Only for us."
        detail="One quiet, private home for Manthan and Saee — never shared with anyone else."
      />

      {/* Cute Message from Manthan to Saee */}
      <UsCard hero variant="accent" className="mb-6 gap-3 p-5">
        <View className="flex-row items-center gap-2">
          <SymbolView {...symbolProps("heart.fill")} size={16} tintColor={colors.rose} />
          <Text className="text-[11px] font-semibold tracking-[1.4px] text-rose">
            A NOTE FOR SAEE
          </Text>
        </View>
        <Text className="font-display-italic text-[21px] leading-8 text-foreground">
          “I made US only for us — so our little mornings, silly selfies, late-night calls, and quiet dreams always have a soft room that belongs to nobody else.”
        </Text>
        <Text className="text-[13px] font-medium text-muted-foreground">
          Since 29 June 2026 · Anniversary 12 August 2026
        </Text>
      </UsCard>

      <SectionHeading title="Rules, Terms & Care" />
      <UsCard className="mb-6 gap-3 p-5">
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            tick();
            router.push("/settings/terms");
          }}
          className="flex-row items-center justify-between py-1"
        >
          <View className="flex-1 pr-3">
            <Text className="text-[15.5px] font-semibold text-foreground">
              Terms & Conditions (Our House Rules)
            </Text>
            <Text className="text-[13px] text-muted-foreground">
              Cute promises from Manthan for Saee + plain real safety terms below
            </Text>
          </View>
          <SymbolView {...symbolProps("chevron.right")} size={15} tintColor={colors.mutedForeground} />
        </Pressable>

        <PaperDivider />

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            tick();
            router.push("/settings/privacy");
          }}
          className="flex-row items-center justify-between py-1"
        >
          <View className="flex-1 pr-3">
            <Text className="text-[15.5px] font-semibold text-foreground">
              Privacy, App Lock & Devices
            </Text>
            <Text className="text-[13px] text-muted-foreground">
              Secret date lock (29 · 06), compression settings, active sessions
            </Text>
          </View>
          <SymbolView {...symbolProps("chevron.right")} size={15} tintColor={colors.mutedForeground} />
        </Pressable>
      </UsCard>

      <SectionHeading title="Honest commitments & help" />
      <UsCard className="mb-6 gap-3 p-5">
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Two people only: </Text>
          A hard maximum of two active members is enforced in Convex. No public profiles, discovery, ads, or follower counts exist anywhere.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Private media & storage: </Text>
          Photos and clips are compressed cleanly on-device before upload to our private Cloudflare R2 bucket and opened only via short-lived signed URLs.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-foreground">
          <Text className="font-semibold">Honest encryption & screenshots: </Text>
          Traffic uses TLS in transit and provider encryption at rest. Us never claims fake end-to-end encryption, and no software can stop a partner from taking a screenshot.
        </Text>
        <PaperDivider />
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Version 1.0 · Built with Expo, React Native, Convex & Cloudflare R2 · Open-source notices in Terms & Licences.
        </Text>
      </UsCard>

      {/* Playful romantic non-functional button + honest genuine control link */}
      <UsCard variant="subtle" className="gap-3 p-5">
        <Text className="text-[11px] font-semibold tracking-[1.2px] text-muted-foreground">
          ACCOUNT
        </Text>
        <GlassPill
          onPress={() => {
            impact();
            setBurstKey((k) => k + 1);
            setDeleteJokeOpen(true);
          }}
          className="min-h-[48px] justify-center"
        >
          <Text className="text-[14.5px] font-semibold text-rose">Delete US account</Text>
        </GlassPill>
        <Text className="text-center text-[12px] text-muted-foreground">
          Need genuine unilateral controls (quiet pause, export ZIP, or real space leave)?
        </Text>
        <View className="items-center">
          <QuietAction
            label="Open genuine Pause & Safety controls ›"
            onPress={() => router.push("/settings/leave")}
          />
        </View>
      </UsCard>

      <Modal
        visible={deleteJokeOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteJokeOpen(false)}
      >
        <View
          className="flex-1 items-center justify-center px-6"
          style={{ backgroundColor: "rgba(27,12,32,0.45)" }}
        >
          <GlassSheet hero variant="accent" className="w-full max-w-[360px] items-center gap-4 p-6">
            <HeartBurstOverlay triggerKey={burstKey} />
            <View className="h-14 w-14 items-center justify-center rounded-full bg-white/80">
              <SymbolView {...symbolProps("heart.fill")} size={26} tintColor={colors.rose} />
            </View>
            <Text className="text-center font-display text-[25px] leading-8 text-foreground">
              Delete US? Nooo.
            </Text>
            <Text className="text-center text-[15px] leading-6 text-muted-foreground">
              This account is forever. Nice try though — Manthan &amp; Saee are staying right here.
            </Text>
            <View className="w-full pt-1">
              <PrimaryAction label="Okay, staying ♡" onPress={() => setDeleteJokeOpen(false)} />
            </View>
          </GlassSheet>
        </View>
      </Modal>
    </PaperPage>
  );
}
