import { useMutation, usePaginatedQuery } from "convex/react";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Text, View } from "react-native";

import { GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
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
import { success, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { tabularNums, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

export default function GratitudeJarScreen() {
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addGratitudeNote } = useDemo();

  const liveGratitude = usePaginatedQuery(
    api.us.listGratitude,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 30 },
  );
  const addGratitudeLive = useMutation(api.us.addGratitude);
  const toggleFavLive = useMutation(api.us.toggleGratitudeFavourite);
  const deleteGratitudeLive = useMutation(api.us.deleteGratitude);

  const [text, setText] = useState("");
  const [drawnIndex, setDrawnIndex] = useState<number | null>(null);

  const notes = isLive
    ? liveGratitude.results.map((g) => ({
        id: g._id as string,
        text: g.body,
        from: g.authorId === live.userId ? live.selfName : live.partnerName,
        isMine: g.authorId === live.userId,
        isFavourite: g.isFavourite,
        dateLabel: new Date(g.createdAt).toLocaleDateString([], { month: "short", day: "numeric" }),
      }))
    : state.gratitudeNotes.map((g) => ({
        ...g,
        isMine: false,
        isFavourite: false,
      }));

  const drawnNote =
    drawnIndex !== null && notes[drawnIndex] ? notes[drawnIndex] : null;

  return (
    <PaperPage tone="warm">
      <AppBack />
      <PageTitle
        eyebrow="Gratitude jar"
        title="Small appreciations, kept"
        detail="Drop a quiet thank-you into the glowing glass jar whenever you notice something kind."
      />

      {/* Luminous 3D Crystal Jar Hero */}
      <UsCard hero variant="accent" className="mb-5 items-center gap-3 py-6">
        <View
          className="h-20 w-16 items-center justify-center rounded-card"
          style={{
            backgroundColor: "rgba(255, 217, 226, 0.55)",
            borderWidth: 1.5,
            borderColor: "rgba(232, 106, 146, 0.38)",
          }}
        >
          <SymbolView {...symbolProps("sparkles")} size={26} tintColor="#E86A92" />
        </View>
        <Text className="text-center font-display text-[20px] text-foreground">
          Filled softly with glowing notes
        </Text>

        <View className="mt-2 w-full gap-3">
          <SoftInput
            multiline
            value={text}
            onChangeText={setText}
            placeholder="Thank you for..."
            style={{ minHeight: 84, textAlignVertical: "top" }}
          />
          <PrimaryAction
            label="Drop into the jar"
            disabled={!text.trim()}
            onPress={() => {
              if (isLive && live.spaceId) {
                void addGratitudeLive({ spaceId: live.spaceId, body: text.trim() }).catch(() => {});
              } else {
                addGratitudeNote(text);
              }
              setText("");
              success();
            }}
          />
        </View>
      </UsCard>

      {notes.length > 0 ? (
        <View className="mb-5">
          <QuietAction
            label="Pick a random note from the jar"
            icon="sparkles"
            onPress={() => {
              tick();
              setDrawnIndex(Math.floor(Math.random() * notes.length));
            }}
          />
          {drawnNote ? (
            <GlassSheet variant="elevated" className="mt-3 gap-1">
              <Text className="text-[11px] font-semibold tracking-[1.4px] text-marigold">
                PULLED FROM THE JAR · {drawnNote.from.toUpperCase()}
              </Text>
              <Text className="font-display text-[20px] leading-7 text-foreground">
                “{drawnNote.text}”
              </Text>
            </GlassSheet>
          ) : null}
        </View>
      ) : null}

      <SectionHeading title="Inside the jar" />
      {notes.length === 0 ? (
        <EmptyInvitation
          title="The first thank-you goes here"
          message="Leave one small appreciation for an ordinary thing the other person did."
        />
      ) : (
        <View className="gap-3">
          {notes.map((item) => (
            <UsCard key={item.id} className="gap-2">
              <Text className="text-[16px] leading-6 text-foreground">{item.text}</Text>
              <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                From {item.from} · {item.dateLabel}
              </Text>
              {isLive && live.spaceId ? (
                <View className="flex-row gap-2">
                  <QuietAction
                    label={item.isFavourite ? "Favourited" : "Favourite"}
                    icon={item.isFavourite ? "heart.fill" : "heart"}
                    onPress={() => {
                      if (!live.spaceId) return;
                      tick();
                      void toggleFavLive({
                        spaceId: live.spaceId,
                        gratitudeId: item.id as Id<"gratitude">,
                      }).catch(() => {});
                    }}
                  />
                  {item.isMine ? (
                    <QuietAction
                      label="Delete"
                      icon="trash"
                      onPress={() => {
                        if (!live.spaceId) return;
                        tick();
                        void deleteGratitudeLive({
                          spaceId: live.spaceId,
                          gratitudeId: item.id as Id<"gratitude">,
                        }).catch(() => {});
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
            </UsCard>
          ))}
        </View>
      )}
    </PaperPage>
  );
}
