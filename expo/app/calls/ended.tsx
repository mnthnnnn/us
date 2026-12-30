import { useMutation } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { GlassAvatarRing, GlassPill } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { TwoCirclesMerge } from "@/features/motion-primitives";
import { PaperPage, PrimaryAction, UsCard } from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, softErrorHaptic, tick } from "@/lib/haptics";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

const QUICK_NOTES = [
  "Loved hearing your voice",
  "Miss you already",
  "Texting you now",
] as const;

export default function CallEndedScreen() {
  const { mode = "audio", reason = "ended", duration = "" } = useLocalSearchParams<{
    mode?: "audio" | "video";
    reason?: "ended" | "missed" | "declined" | "failed";
    duration?: string;
  }>();
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state, sendChatMessage } = useDemo();
  const sendMessageLive = useMutation(api.chat.sendMessage);
  const { partnerAvatarSrc, selfAvatarSrc } = useSpaceAvatars();

  const [sentNote, setSentNote] = useState<string | null>(null);
  const [sendingNote, setSendingNote] = useState<string | null>(null);

  const isSaee = !live.isLive && state.viewer === "saee";
  const partnerName = live.isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";
  const selfName = live.isLive ? live.selfName : isSaee ? "Saee" : "Manthan";

  useEffect(() => {
    playSoundCue("success");
  }, []);

  const isMissed = reason === "missed" || reason === "declined";
  const isFailed = reason === "failed";

  const eyebrow = isFailed
    ? "SIGNAL INTERRUPTED"
    : isMissed
      ? "QUIET LINE"
      : mode === "video"
        ? "VIDEO MOMENT COMPLETE"
        : "VOICE MOMENT COMPLETE";

  const title = isFailed
    ? "Connection slipped"
    : reason === "missed"
      ? `${partnerName} missed you`
      : reason === "declined"
        ? "Call closed gently"
        : `Just you & ${partnerName}`;

  const subtitle = isFailed
    ? "Nothing froze or lingered — tap below whenever you're ready to reconnect."
    : reason === "missed"
      ? `Saved softly in your chat history. Send a quick hug note while ${partnerName} steps back in.`
      : reason === "declined"
        ? `${partnerName} might be tied up for a moment. Leave a warm note below.`
        : "Private call metadata saved in chat; zero audio or video is ever recorded.";

  const handleQuickNote = async (note: string) => {
    if (sentNote === note || sendingNote) return;
    setSendingNote(note);
    heartBurstHaptic();
    playSoundCue("petal");
    try {
      if (live.isLive && live.spaceId) {
        await sendMessageLive({
          spaceId: live.spaceId,
          clientId: `postcall-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: "text",
          body: note,
        });
      } else {
        sendChatMessage({ type: "text", body: note });
      }
      setSentNote(note);
    } catch {
      softErrorHaptic();
    } finally {
      setSendingNote(null);
    }
  };

  return (
    <PaperPage>
      <View className="flex-1 justify-center py-6">
        <Animated.View entering={FadeInDown.duration(360).springify()}>
          <UsCard hero className="w-full items-center gap-5 px-5 py-8">
            <View className="items-center gap-2">
              <Text className="text-[10.5px] font-semibold uppercase tracking-[1.6px] text-primary">
                {eyebrow}
              </Text>

              {/* Overlapping two-circles portraits */}
              <View className="mt-2 flex-row items-center justify-center">
                <View style={{ marginRight: -16, zIndex: 2 }}>
                  <GlassAvatarRing
                    size={76}
                    imageSource={selfAvatarSrc}
                    fallbackInitial={selfName.slice(0, 1)}
                    active={false}
                  />
                </View>
                <View
                  style={{
                    zIndex: 3,
                    borderRadius: 999,
                    backgroundColor: "rgba(255,248,240,0.92)",
                    padding: 4,
                    shadowColor: colors.primary,
                    shadowOpacity: 0.25,
                    shadowRadius: 12,
                    shadowOffset: { width: 0, height: 4 },
                  }}
                >
                  <TwoCirclesMerge merged size={34} />
                </View>
                <View style={{ marginLeft: -16, zIndex: 1 }}>
                  <GlassAvatarRing
                    size={76}
                    imageSource={partnerAvatarSrc}
                    fallbackInitial={partnerName.slice(0, 1)}
                    active
                  />
                </View>
              </View>
            </View>

            <View className="items-center gap-2">
              <Text className="text-center font-display text-[30px] leading-9 text-foreground">
                {title}
              </Text>

              <View
                className="flex-row items-center gap-2 rounded-full px-3.5 py-1.5"
                style={{
                  backgroundColor: "rgba(232,106,146,0.10)",
                  borderWidth: 1,
                  borderColor: "rgba(232,106,146,0.20)",
                }}
              >
                <SymbolView
                  {...symbolProps(mode === "video" ? "video.fill" : "phone.fill")}
                  size={12}
                  tintColor={colors.primary}
                />
                <Text className="text-[12.5px] font-medium text-foreground">
                  {duration ? `${duration} · ` : ""}
                  {mode === "video" ? "Video call" : "Audio call"} · End-to-end private
                </Text>
              </View>

              <Text className="mt-1 max-w-[300px] text-center text-[14.5px] leading-6 text-muted-foreground">
                {subtitle}
              </Text>
            </View>

            {/* Quick post-call loving note pills */}
            <View className="w-full gap-2">
              <Text className="text-center text-[11px] font-semibold uppercase tracking-[1.2px] text-muted-foreground">
                {sentNote ? "Delivered softly to Chat" : `Leave a note for ${partnerName}`}
              </Text>
              <View className="flex-row flex-wrap justify-center gap-2">
                {QUICK_NOTES.map((note) => {
                  const chosen = sentNote === note;
                  return (
                    <Pressable
                      key={note}
                      accessibilityRole="button"
                      onPress={() => void handleQuickNote(note)}
                      className="min-h-[38px] flex-row items-center gap-1.5 rounded-full px-3.5 py-1.5 active:opacity-80"
                      style={{
                        backgroundColor: chosen
                          ? "rgba(232,106,146,0.18)"
                          : "rgba(255,248,240,0.92)",
                        borderWidth: 1,
                        borderColor: chosen ? colors.primary : "rgba(180,110,130,0.22)",
                      }}
                    >
                      <SymbolView
                        {...symbolProps(chosen ? "checkmark.circle.fill" : "heart.fill")}
                        size={13}
                        tintColor={colors.primary}
                      />
                      <Text className="text-[12.5px] font-medium text-foreground">
                        {chosen ? `${note} · Sent` : note}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Primary CTA + Secondary glass actions */}
            <View className="mt-1 w-full gap-3">
              <PrimaryAction
                label={mode === "video" ? "Video call again" : "Call back"}
                onPress={() => {
                  tick();
                  router.replace(`/calls/outgoing?mode=${mode}`);
                }}
              />

              <View className="flex-row items-center gap-3">
                <GlassPill
                  onPress={() => {
                    tick();
                    router.replace("/(tabs)/chat");
                  }}
                  className="min-h-[48px] flex-1"
                >
                  <SymbolView
                    {...symbolProps("bubble.left.fill")}
                    size={15}
                    tintColor={colors.primary}
                  />
                  <Text className="text-[14px] font-semibold text-foreground">Open Chat</Text>
                </GlassPill>

                <GlassPill
                  onPress={() => {
                    tick();
                    router.replace("/(tabs)/home");
                  }}
                  className="min-h-[48px] flex-1 overflow-hidden"
                >
                  <LinearGradient
                    colors={["rgba(255,217,226,0.22)", "rgba(255,227,199,0.22)"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                  />
                  <SymbolView
                    {...symbolProps("house.fill")}
                    size={15}
                    tintColor={colors.foreground}
                  />
                  <Text className="text-[14px] font-semibold text-foreground">Home</Text>
                </GlassPill>
              </View>
            </View>
          </UsCard>
        </Animated.View>
      </View>
    </PaperPage>
  );
}
