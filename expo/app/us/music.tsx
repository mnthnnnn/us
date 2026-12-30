import { useMutation, usePaginatedQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GlassPill } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { type MusicCardItem } from "@/features/sample-data";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useLiveUs } from "@/lib/useLiveUs";
import { useThemeColors } from "@/lib/theme";

const PLATFORMS: MusicCardItem["platform"][] = ["Spotify", "Apple Music", "YouTube Music"];

const ALBUM_GLOWS = [
  ["#E86A92", "#F5A86E"],
  ["#C25E7A", "#E8B4B8"],
  ["#8E4468", "#F2A93B"],
] as const;

export default function MusicCardsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addMusicCard, sendChatMessage } = useDemo();

  const liveMusic = usePaginatedQuery(
    api.us.listMusic,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 30 },
  );
  const addMusicLive = useMutation(api.us.addMusicItem);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("https://open.spotify.com");
  const [platform, setPlatform] = useState<MusicCardItem["platform"]>("Spotify");
  const [listName, setListName] = useState("Late evening drives");

  const songs = isLive
    ? liveMusic.results.map((s) => ({
        id: s._id as string,
        title: s.title,
        artist: s.artist,
        platform: s.platform,
        url: s.url,
        note: s.note,
        listName: s.listName,
        addedBy: s.addedBy === live.userId ? live.selfName : live.partnerName,
      }))
    : state.musicCards;

  return (
    <PaperPage tone="rose">
      <AppBack />
      <PageTitle
        eyebrow="Our music"
        title="Song cards & shared lists"
        detail="Official links and notes about why a song belongs to the two of you."
      />

      <QuietAction
        label={showForm ? "Close" : "Add a song card"}
        icon="plus.circle"
        onPress={() => setShowForm((v) => !v)}
      />

      {showForm ? (
        <UsCard className="mt-3 gap-3">
          <SoftInput value={title} onChangeText={setTitle} placeholder="Song title" />
          <SoftInput value={artist} onChangeText={setArtist} placeholder="Artist" />
          <SoftInput
            value={url}
            onChangeText={setUrl}
            placeholder="Official Spotify / Apple Music / YouTube Music link"
            autoCapitalize="none"
          />
          <SoftInput value={note} onChangeText={setNote} placeholder="Why it reminds you of us..." />
          <SoftInput value={listName} onChangeText={setListName} placeholder="Shared list name" />
          <View className="flex-row flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <GlassPill
                key={p}
                active={platform === p}
                accent={platform === p}
                onPress={() => setPlatform(p)}
                className="flex-1 min-h-[38px]"
              >
                <Text className="text-[12px] font-medium text-foreground">{p}</Text>
              </GlassPill>
            ))}
          </View>
          <PrimaryAction
            label="Save song card"
            disabled={!title.trim()}
            onPress={() => {
              if (isLive && live.spaceId) {
                void addMusicLive({
                  spaceId: live.spaceId,
                  title: title.trim(),
                  artist: artist.trim() || "Shared track",
                  note: note.trim() || "Saved to our shared list.",
                  platform,
                  url: url.trim() || "https://open.spotify.com",
                  listName: listName.trim() || "Shared songs",
                }).catch(() => {});
              } else {
                addMusicCard({
                  title,
                  artist: artist || "Shared track",
                  note: note || "Saved to our shared list.",
                  platform,
                  url: url.trim() || "https://open.spotify.com",
                  listName,
                });
              }
              setTitle("");
              setArtist("");
              setNote("");
              setShowForm(false);
              success();
            }}
          />
        </UsCard>
      ) : null}

      <SectionHeading title="Saved songs" />
      {songs.length === 0 ? (
        <EmptyInvitation
          title="No song cards yet"
          message="Keep the songs that mark a drive, a rainy evening, or a Sunday morning."
          actionLabel="Add your first song"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <View className="gap-4">
          {songs.map((song, idx) => {
            const glow = ALBUM_GLOWS[idx % ALBUM_GLOWS.length];
            return (
              <UsCard key={song.id} className="gap-3">
                <View className="flex-row items-center gap-3.5">
                  <View
                    className="h-16 w-16 items-center justify-center overflow-hidden rounded-control"
                    style={{
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.22)",
                    }}
                  >
                    <LinearGradient
                      colors={[...glow]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <SymbolView {...symbolProps("music.note")} size={24} tintColor="#FFF8F0" />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-[11px] font-semibold tracking-[1.3px] text-marigold">
                      {song.listName.toUpperCase()} · {song.platform.toUpperCase()}
                    </Text>
                    <Text className="font-display text-[21px] text-foreground">{song.title}</Text>
                    <Text className="text-[13.5px] text-muted-foreground">
                      {song.artist} · added by {song.addedBy}
                    </Text>
                  </View>
                </View>

                <Text className="text-[15px] leading-6 text-foreground">{song.note}</Text>
                <View className="flex-row flex-wrap gap-2">
                  <QuietAction
                    label={`Open in ${song.platform}`}
                    icon="arrow.up.right"
                    onPress={() => Linking.openURL(song.url).catch(() => {})}
                  />
                  <QuietAction
                    label="Send to Chat"
                    icon="paperplane"
                    onPress={() => {
                      success();
                      if (isLive && live.spaceId && live.actions.sendMessage) {
                        void live.actions
                          .sendMessage({
                            spaceId: live.spaceId,
                            clientId: `song-${song.id}-${Date.now()}`,
                            type: "rich_card",
                            body: song.note,
                            cardRef: {
                              kind: "song",
                              title: song.title,
                              subtitle: `${song.artist} · ${song.platform}`,
                              route: "/us/music",
                            },
                          })
                          .catch(() => {});
                      } else {
                        sendChatMessage({
                          type: "rich_card",
                          body: song.note,
                          richCard: {
                            kind: "song",
                            title: song.title,
                            subtitle: `${song.artist} · ${song.platform}`,
                            route: "/us/music",
                          },
                        });
                      }
                      router.push("/(tabs)/chat");
                    }}
                  />
                </View>
              </UsCard>
            );
          })}
        </View>
      )}
    </PaperPage>
  );
}
