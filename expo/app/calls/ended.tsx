import { useLocalSearchParams, useRouter } from "expo-router";
import { Text, View } from "react-native";

import { PairMark, PaperPage, PrimaryAction, QuietAction, UsCard } from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { useLiveUs } from "@/lib/useLiveUs";

export default function CallEndedScreen() {
  const { mode = "audio", reason = "ended", duration = "" } = useLocalSearchParams<{
    mode?: "audio" | "video";
    reason?: "ended" | "missed" | "declined" | "failed";
    duration?: string;
  }>();
  const router = useRouter();
  const live = useLiveUs();
  const { state } = useDemo();
  const partnerName = live.isLive
    ? live.partnerName
    : state.viewer === "saee"
      ? "Manthan"
      : "Saee";

  const title =
    reason === "failed"
      ? "Connection lost — tap to call back"
      : reason === "missed"
        ? `No answer from ${partnerName}`
        : reason === "declined"
          ? "Call declined"
          : `Call ended${duration ? ` · ${duration}` : ""}`;

  const subtitle =
    reason === "failed"
      ? "The network dropped cleanly without leaving a frozen screen."
      : reason === "missed"
        ? "Recorded softly in Chat history. Leave a quick note if you'd like."
        : "Private call metadata saved; no audio or transcript was kept.";

  return (
    <PaperPage scroll={false}>
      <View className="flex-1 items-center justify-center">
        <UsCard hero className="w-full items-center gap-4 py-8">
          <PairMark size={48} />
          <Text className="text-center font-display text-[26px] leading-8 text-foreground">
            {title}
          </Text>
          <Text className="max-w-[300px] text-center text-[15px] leading-6 text-muted-foreground">
            {subtitle}
          </Text>

          <View className="mt-2 w-full">
            <PrimaryAction
              label="Call back"
              onPress={() => router.replace(`/calls/outgoing?mode=${mode}`)}
            />
          </View>
          <QuietAction
            label="Return to Chat"
            icon="bubble"
            onPress={() => router.replace("/(tabs)/chat")}
          />
        </UsCard>
      </View>
    </PaperPage>
  );
}
