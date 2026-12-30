import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { DuskPhotoFrame } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { useLocalPreviewManifest } from "@/features/local-preview-media";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  SectionHeading,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

interface SearchHit {
  id: string;
  kind: string;
  title: string;
  snippet: string;
  route: string;
}

export default function SearchScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const { state } = useDemo();
  const localManifest = useLocalPreviewManifest();
  const [query, setQuery] = useState("");

  const liveHits = useQuery(
    api.us.searchSpace,
    live.isLive && live.spaceId && query.trim()
      ? { spaceId: live.spaceId, queryText: query.trim() }
      : "skip",
  );

  const sampleResults = useMemo<SearchHit[]>(() => {
    if (live.isLive) return [];
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: SearchHit[] = [];

    for (const msg of state.messages) {
      if (msg.deletedForMe || msg.deletedForBoth) continue;
      if (
        msg.body.toLowerCase().includes(q) ||
        (msg.richCard?.title.toLowerCase().includes(q) ?? false)
      ) {
        hits.push({
          id: msg.id,
          kind: `Chat · ${msg.author}`,
          title: msg.richCard?.title ?? msg.body,
          snippet: `${msg.dateGroup} · ${msg.timeLabel}`,
          route: "/(tabs)/chat",
        });
      }
    }

    for (const m of state.memories) {
      if (
        m.title.toLowerCase().includes(q) ||
        m.caption.toLowerCase().includes(q) ||
        (m.placeLabel ?? "").toLowerCase().includes(q)
      ) {
        hits.push({
          id: m.id,
          kind: "Memory",
          title: m.title,
          snippet: m.caption,
          route: "/(tabs)/memories",
        });
      }
    }

    for (const l of state.letters) {
      if (l.status === "sealed") continue;
      if (l.title.toLowerCase().includes(q) || l.body.toLowerCase().includes(q)) {
        hits.push({
          id: l.id,
          kind: "Unlocked letter",
          title: l.title,
          snippet: l.body,
          route: `/letters/${l.id}`,
        });
      }
    }

    for (const d of state.pastDays) {
      if (
        d.prompt.toLowerCase().includes(q) ||
        (d.saeeAnswer ?? "").toLowerCase().includes(q) ||
        (d.manthanAnswer ?? "").toLowerCase().includes(q)
      ) {
        hits.push({
          id: d.id,
          kind: `Day · ${d.dateLabel}`,
          title: d.prompt,
          snippet: d.saeeAnswer ?? d.manthanAnswer ?? "Skipped day",
          route: "/(tabs)/days",
        });
      }
    }

    for (const p of state.plans) {
      if (p.title.toLowerCase().includes(q) || p.note.toLowerCase().includes(q)) {
        hits.push({
          id: p.id,
          kind: "Plan",
          title: p.title,
          snippet: `${p.dateLabel} · ${p.note}`,
          route: "/us/plans",
        });
      }
    }

    for (const s of state.musicCards) {
      if (
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.note.toLowerCase().includes(q)
      ) {
        hits.push({
          id: s.id,
          kind: "Song",
          title: `${s.title} — ${s.artist}`,
          snippet: s.note,
          route: "/us/music",
        });
      }
    }

    for (const g of state.futureGoals) {
      if (g.title.toLowerCase().includes(q) || g.note.toLowerCase().includes(q)) {
        hits.push({
          id: g.id,
          kind: `Our Future · ${g.horizon}`,
          title: g.title,
          snippet: g.note,
          route: `/us/future/${g.id}`,
        });
      }
    }

    return hits;
  }, [live.isLive, query, state]);

  const results = live.isLive ? liveHits ?? [] : sampleResults;
  const recentTiles = Math.min(9, localManifest?.photos.length ?? 6);

  return (
    <PaperPage tone="dusk">
      <AppBack />
      <PageTitle
        eyebrow="Search"
        title="Search across Us"
        detail="Memories, chats, unlocked letters, past answers, plans, songs, and goals. Sealed notes stay invisible until unlock."
      />

      <SoftInput
        value={query}
        onChangeText={setQuery}
        placeholder="Try 'chai', 'terrace', 'rain', or 'anniversary'..."
        autoFocus
      />

      <View className="mt-5 gap-3">
        {!query.trim() ? (
          <View>
            <SectionHeading title="Recent moments in your world" />
            <View className="flex-row flex-wrap" style={{ marginHorizontal: -3 }}>
              {Array.from({ length: recentTiles }).map((_, idx) => (
                <View key={idx} style={{ width: "33.333%", padding: 3 }}>
                  <Pressable
                    onPress={() => {
                      tick();
                      router.push("/(tabs)/memories");
                    }}
                    className="overflow-hidden active:scale-[0.97]"
                    style={{
                      aspectRatio: 1,
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.14)",
                    }}
                  >
                    <DuskPhotoFrame
                      previewKey="memory"
                      previewIndex={idx}
                      style={{ width: "100%", height: "100%" }}
                    />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        ) : results.length === 0 ? (
          <EmptyInvitation
            title={`Nothing with “${query.trim()}” yet`}
            message="Or it belongs to a sealed letter waiting for its unlock date."
          />
        ) : (
          results.map((hit) => (
            <Pressable key={`${hit.kind}-${hit.id}`} onPress={() => router.push(hit.route as never)}>
              <UsCard className="gap-1">
                <Text className="text-[11px] font-semibold tracking-[1.3px] text-marigold">
                  {hit.kind.toUpperCase()}
                </Text>
                <Text className="font-display text-[19px] text-foreground">{hit.title}</Text>
                <Text numberOfLines={2} className="text-[14px] leading-5 text-muted-foreground">
                  {hit.snippet}
                </Text>
              </UsCard>
            </Pressable>
          ))
        )}
      </View>
    </PaperPage>
  );
}
