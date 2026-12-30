import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Modal, Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
import { GlassPill, GlassSheet, HeartBurstOverlay } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

type JokeKind = "block" | "disconnect" | "delete" | null;

export default function QuietPauseAndForeverScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const setPauseState = useMutation(api.spaces.setPauseState);
  const { state, toggleQuietPause } = useDemo();

  const [jokeOpen, setJokeOpen] = useState<JokeKind>(null);
  const [burstKey, setBurstKey] = useState(0);

  const isPaused = isLive ? live.spaceData?.space?.status === "paused" : state.quietPause;
  const isSaee = isLive
    ? (live.selfName ?? "").toLowerCase().includes("saee")
    : state.viewer === "saee";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const triggerJoke = (kind: Exclude<JokeKind, null>) => {
    impact();
    setBurstKey((k) => k + 1);
    setJokeOpen(kind);
  };

  const jokeCopy =
    jokeOpen === "block"
      ? {
          title: "Nice try 😌",
          body: `${partnerName} cannot be blocked. ${isSaee ? "He" : "She"} is completely permanent.`,
          cta: "Okay, fine ♡",
        }
      : jokeOpen === "disconnect"
        ? {
            title: "Disconnect us? Not allowed.",
            body: `No disconnecting here — you and ${partnerName} are locked in forever.`,
            cta: "Stay together ♡",
          }
        : {
            title: "Delete US? Nooo.",
            body: "This account is forever. Nice try though — Manthan & Saee stay right here.",
            cta: "Okay, staying ♡",
          };

  return (
    <PaperPage tone="rose">
      <AppBack />
      <PageTitle
        eyebrow="Just the two of us"
        title="Quiet pause & keepsakes"
        detail="Silence notifications when you want rest, or keep a copy of your shared memories anytime."
      />

      <SectionHeading title="1. Quiet pause" />
      <UsCard className="mb-5 gap-3 p-5">
        <Toggle
          label="Quiet mode (Pause)"
          detail="Silences all nudges and presence updates softly. All memories and letters stay intact."
          value={isPaused}
          onChange={(v) => {
            tick();
            if (isLive && live.spaceId) {
              void setPauseState({ spaceId: live.spaceId, paused: v }).catch(() => {});
            } else {
              toggleQuietPause();
            }
          }}
        />
        {isPaused ? (
          <View className="rounded-control bg-secondary px-4 py-3">
            <Text className="text-[14px] text-foreground">
              Quiet mode is on. Nothing will nudge you.
            </Text>
          </View>
        ) : null}
      </UsCard>

      <SectionHeading title="2. Backup your memories" />
      <UsCard className="mb-5 gap-3 p-5">
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Download your photos, diary notes, letters, and clips together as a private keepsake ZIP anytime.
        </Text>
        <QuietAction
          label="Export your memories"
          icon="archivebox"
          onPress={() => router.push("/settings/export")}
        />
      </UsCard>

      <SectionHeading title="3. Block, disconnect & delete" />
      <UsCard variant="subtle" className="gap-3 p-5">
        <Text className="text-[13.5px] leading-5 text-muted-foreground">
          Official notice: Manthan &amp; Saee are permanent members.
        </Text>
        <GlassPill onPress={() => triggerJoke("block")} className="min-h-[48px] justify-center">
          <Text className="text-[14.5px] font-semibold text-rose">Block {partnerName}</Text>
        </GlassPill>
        <GlassPill onPress={() => triggerJoke("disconnect")} className="min-h-[48px] justify-center">
          <Text className="text-[14.5px] font-semibold text-foreground">Disconnect space</Text>
        </GlassPill>
        <GlassPill onPress={() => triggerJoke("delete")} className="min-h-[48px] justify-center">
          <Text className="text-[14.5px] font-semibold text-rose">Delete US account</Text>
        </GlassPill>
      </UsCard>

      <Modal
        visible={Boolean(jokeOpen)}
        transparent
        animationType="fade"
        onRequestClose={() => setJokeOpen(null)}
      >
        <View
          className="flex-1 items-center justify-center px-6"
          style={{ backgroundColor: "rgba(27,12,32,0.52)" }}
        >
          <GlassSheet hero variant="accent" className="w-full max-w-[360px] items-center gap-4 p-6">
            <HeartBurstOverlay triggerKey={burstKey} />
            <View className="h-14 w-14 items-center justify-center rounded-full bg-white/85">
              <SymbolView {...symbolProps("heart.fill")} size={26} tintColor={colors.rose} />
            </View>
            <Text className="text-center font-display text-[25px] leading-8 text-foreground">
              {jokeCopy.title}
            </Text>
            <Text className="text-center text-[15px] leading-6 text-muted-foreground">
              {jokeCopy.body}
            </Text>
            <View className="w-full pt-1">
              <PrimaryAction label={jokeCopy.cta} onPress={() => setJokeOpen(null)} />
            </View>
          </GlassSheet>
        </View>
      </Modal>
    </PaperPage>
  );
}
