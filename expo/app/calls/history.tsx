import { usePaginatedQuery, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, Text, View } from "react-native";

import { SkeletonShimmer } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  QuietAction,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

export default function CallHistoryScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state } = useDemo();

  const liveCalls = usePaginatedQuery(
    api.calls.listCallHistory,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 25 },
  );
  const netStatus = useQuery(
    api.calls.getCallNetworkStatus,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const items = live.isLive
    ? liveCalls.results.map((c) => ({
        id: c._id as string,
        kind: c.kind,
        caller: c.callerId === live.userId ? live.selfName : live.partnerName,
        outcome: c.status,
        durationLabel: c.durationSec ? `${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s` : undefined,
        timeLabel: new Date(c.startedAt).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }),
      }))
    : state.callHistory;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Calls"
        title="Call history"
        detail="Metadata only (time, duration, outcome). No recording and no call transcripts exist anywhere in Us."
      />

      {live.isLive && netStatus ? (
        <UsCard className="mb-4 flex-row items-center justify-between py-3">
          <View className="flex-1 pr-3">
            <Text className="text-[13.5px] font-semibold text-foreground">{netStatus.provider}</Text>
            <Text className="text-[12.5px] text-muted-foreground">
              {netStatus.hasTurnRelay
                ? "Direct STUN + automatic TURN fallback active across Wi-Fi & 4G/5G."
                : "Direct STUN active. Add TURN keys in Convex env for strict mobile-data relay."}
            </Text>
          </View>
          <View
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: netStatus.hasTurnRelay ? colors.sage : colors.marigold }}
          />
        </UsCard>
      ) : null}

      {items.length === 0 ? (
        live.isLive && liveCalls.status === "LoadingFirstPage" ? (
          <View className="gap-3">
            <SkeletonShimmer height={80} borderRadius={20} />
            <SkeletonShimmer height={80} borderRadius={20} />
          </View>
        ) : (
          <EmptyInvitation
            title="No calls yet"
            message="Start a private audio or video call from the Chat header anytime."
            actionLabel="Open Chat"
            onAction={() => router.replace("/(tabs)/chat")}
          />
        )
      ) : (
        <View className="gap-3">
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push(`/calls/outgoing?mode=${item.kind}`)}
            >
              <UsCard className="flex-row items-center justify-between">
                <View className="gap-0.5">
                  <Text className="font-display text-[19px] text-foreground">
                    {item.kind === "video" ? "Video call" : "Audio call"} · {item.caller}
                  </Text>
                  <Text className="text-[13px] text-muted-foreground">
                    {item.outcome === "connected" || item.outcome === "ended"
                      ? `Completed${item.durationLabel ? ` · ${item.durationLabel}` : ""}`
                      : item.outcome === "missed"
                        ? "Missed call"
                        : item.outcome}
                    {" · "}
                    {item.timeLabel}
                  </Text>
                </View>
                <SymbolView
                  {...symbolProps(item.kind === "video" ? "video" : "phone")}
                  size={19}
                  tintColor={colors.foreground}
                />
              </UsCard>
            </Pressable>
          ))}
          {live.isLive && liveCalls.status === "CanLoadMore" ? (
            <QuietAction label="Load earlier calls" onPress={() => liveCalls.loadMore(25)} />
          ) : null}
        </View>
      )}
    </PaperPage>
  );
}
