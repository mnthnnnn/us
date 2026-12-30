import { useMutation } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

const DESTINATIONS = ["Chat", "Music", "Memories"] as const;

export default function ShareImportScreen() {
  const params = useLocalSearchParams<{ url?: string; title?: string }>();
  const router = useRouter();
  const live = useLiveUs();
  const addShareImport = useMutation(api.us.addShareImport);
  const { addMemory, addMusicCard, sendChatMessage } = useDemo();

  const [destination, setDestination] = useState<(typeof DESTINATIONS)[number]>("Chat");
  const [url, setUrl] = useState(params.url ?? "https://www.instagram.com/reel/example");
  const [title, setTitle] = useState(params.title ?? "Golden hour train ride");
  const [note, setNote] = useState("Saw this, thought of you.");
  const [busy, setBusy] = useState(false);

  const handleImport = async () => {
    if (!url.trim() || !title.trim()) return;
    if (live.isLive && live.spaceId) {
      setBusy(true);
      try {
        await addShareImport({
          spaceId: live.spaceId,
          url: url.trim(),
          title: title.trim(),
          note: note.trim(),
          destination: destination.toLowerCase() as "chat" | "music" | "memories",
        });
        success();
        router.back();
      } finally {
        setBusy(false);
      }
      return;
    }

    if (destination === "Chat") {
      sendChatMessage({
        type: "rich_card",
        body: note.trim() || "Saw this, thought of you.",
        richCard: {
          kind: "clip",
          title: title.trim(),
          subtitle: `Shared link · ${url.trim()}`,
          route: "/(tabs)/memories",
        },
      });
    } else if (destination === "Music") {
      addMusicCard({
        title,
        artist: "Shared via import",
        note,
        platform: "Spotify",
        url,
        listName: "Shared songs",
      });
    } else {
      addMemory({
        title,
        caption: note,
        collection: "Shared links & clips",
        imageKey: "memory",
        sourceLink: { platform: "Shared link", url: url.trim(), note: note.trim() },
      });
    }
    success();
    router.back();
  };

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Share-sheet import"
        title="Save a link with a note"
        detail="Share an Instagram reel, song, or link into Us as a link card — never scraped or re-hosted."
      />

      <UsCard className="gap-4">
        <Text className="text-[13px] text-muted-foreground">Destination inside Us</Text>
        <View className="flex-row gap-2">
          {DESTINATIONS.map((item) => {
            const active = destination === item;
            return (
              <Pressable
                key={item}
                onPress={() => {
                  tick();
                  setDestination(item);
                }}
                className={`flex-1 items-center rounded-control py-2.5 ${
                  active ? "bg-primary" : "bg-muted"
                }`}
              >
                <Text
                  className={`text-[13px] font-medium ${
                    active ? "text-primary-foreground" : "text-foreground"
                  }`}
                >
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <SoftInput
          value={url}
          onChangeText={setUrl}
          placeholder="Paste link from share sheet..."
          autoCapitalize="none"
        />
        <SoftInput value={title} onChangeText={setTitle} placeholder="Title for this card" />
        <SoftInput
          multiline
          value={note}
          onChangeText={setNote}
          placeholder="Saw this, thought of you..."
          style={{ minHeight: 80, textAlignVertical: "top" }}
        />

        <PrimaryAction
          label={busy ? "Saving card..." : `Send card to ${destination}`}
          disabled={busy || !url.trim() || !title.trim()}
          onPress={() => void handleImport()}
        />
      </UsCard>
    </PaperPage>
  );
}
