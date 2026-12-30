import { useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

import { DuskPhotoFrame, GlassSheet } from "@/components/ui/LiquidGlass";
import { type MemoryImageKey } from "@/features/sample-data";
import { AppBack, PaperPage } from "@/features/shared";

export default function ChatMediaViewerScreen() {
  const { image = "memory", url = "", caption = "" } = useLocalSearchParams<{
    image?: MemoryImageKey;
    url?: string;
    caption?: string;
  }>();
  const safeKey: MemoryImageKey =
    image === "saee" || image === "manthan" ? image : "memory";

  return (
    <PaperPage tone="midnight">
      <AppBack />
      <GlassSheet hero className="overflow-hidden p-0" style={{ padding: 0 }}>
        <DuskPhotoFrame
          source={url ? { uri: url } : null}
          previewKey={safeKey}
          style={{ width: "100%", height: 420 }}
        />
        <View className="gap-1.5 p-5">
          {caption ? (
            <Text className="text-[16px] leading-6 text-foreground">{caption}</Text>
          ) : null}
          {!url ? (
            <Text className="text-[13px] text-muted-foreground">
              Preview frame shown — reopen from Chat if the short-lived photo link expired.
            </Text>
          ) : null}
        </View>
      </GlassSheet>
    </PaperPage>
  );
}
