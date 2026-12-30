import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { useLiveUs } from "@/lib/useLiveUs";

export default function ChatSearchScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const { state } = useDemo();
  const [query, setQuery] = useState("");

  const liveHits = useQuery(
    api.chat.searchMessages,
    live.spaceId && query.trim() ? { spaceId: live.spaceId, queryText: query.trim() } : "skip",
  );

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    if (live.isLive) {
      return (liveHits ?? []).map((m) => ({
        id: m._id,
        author: m.authorId === live.userId ? live.selfName : live.partnerName,
        dateGroup: new Date(m.createdAt).toLocaleDateString([], { month: "short", day: "numeric" }),
        timeLabel: new Date(m.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
        text: m.cardRef ? `${m.cardRef.title} — ${m.body}` : m.body,
      }));
    }
    return state.messages
      .filter(
        (m) =>
          !m.deletedForMe &&
          !m.deletedForBoth &&
          (m.body.toLowerCase().includes(q) ||
            (m.richCard?.title.toLowerCase().includes(q) ?? false)),
      )
      .map((m) => ({
        id: m.id,
        author: m.author,
        dateGroup: m.dateGroup,
        timeLabel: m.timeLabel,
        text: m.richCard ? `${m.richCard.title} — ${m.body}` : m.body,
      }));
  }, [live.isLive, live.partnerName, live.selfName, live.userId, liveHits, query, state.messages]);

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Chat search"
        title="Search your thread"
        detail="Finds text messages, voice-note labels, files, and rich cards in your conversation."
      />

      <SoftInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search messages or shared cards..."
        autoFocus
      />

      <View className="mt-5 gap-3">
        {!query.trim() ? (
          <EmptyInvitation
            title="Find a line or shared card"
            message="Search stays private to the two of you."
          />
        ) : hits.length === 0 ? (
          <EmptyInvitation
            title={`Nothing with “${query.trim()}” yet`}
            message="Try another word from your conversation."
          />
        ) : (
          hits.map((m) => (
            <Pressable key={m.id} onPress={() => router.back()}>
              <UsCard className="gap-1">
                <Text className="text-[12px] font-semibold text-muted-foreground">
                  {m.author.toUpperCase()} · {m.dateGroup} · {m.timeLabel}
                </Text>
                <Text className="text-[15px] leading-6 text-foreground">{m.text}</Text>
              </UsCard>
            </Pressable>
          ))
        )}
      </View>
    </PaperPage>
  );
}
