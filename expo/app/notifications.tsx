import { useMutation, usePaginatedQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useEffect } from "react";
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
import { tabularNums, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

export default function NotificationCentreScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state } = useDemo();

  const liveNotifications = usePaginatedQuery(
    api.notifications.listNotifications,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 30 },
  );
  const markRead = useMutation(api.notifications.markNotificationsRead);

  useEffect(() => {
    if (!live.isLive || !live.spaceId) return;
    if (liveNotifications.results.some((n) => !n.readAt)) {
      void markRead({ spaceId: live.spaceId }).catch(() => {});
    }
  }, [live.isLive, live.spaceId, liveNotifications.results, markRead]);

  const items = live.isLive
    ? liveNotifications.results.map((n) => ({
        id: n._id as string,
        title: n.genericTitle,
        body: n.genericBody,
        route: n.targetRoute,
        timeLabel: new Date(n.createdAt).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
        isNew: !n.readAt,
      }))
    : state.notificationFeed;

  return (
    <PaperPage tone="rose">
      <AppBack label="Home" />
      <PageTitle
        eyebrow="Activity & gentle arrivals"
        title="Notifications"
        detail="Calm, personal activity from your two-person world. No red badges or anxiety counts."
      />

      <View className="mb-4">
        <QuietAction
          label="Notification budget & settings"
          icon="bell"
          onPress={() => router.push("/settings/notifications")}
        />
      </View>

      {items.length === 0 ? (
        live.isLive && liveNotifications.status === "LoadingFirstPage" ? (
          <View className="gap-3">
            <SkeletonShimmer height={86} borderRadius={20} />
            <SkeletonShimmer height={86} borderRadius={20} />
          </View>
        ) : (
          <EmptyInvitation
            title="All quiet"
            message="Gentle updates from Days, Chat, Letters, and Memories appear here without shouting."
          />
        )
      ) : (
        <View className="gap-3">
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push(item.route as never)}
            >
              <UsCard variant={item.isNew ? "accent" : "default"} className="flex-row items-start gap-3">
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    marginTop: 7,
                    backgroundColor: item.isNew ? colors.marigoldGlow : "rgba(255,255,255,0.2)",
                  }}
                />
                <View className="flex-1 gap-1">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[11px] font-semibold tracking-[1.3px] text-marigold">
                      {item.title.toUpperCase()}
                    </Text>
                    <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                      {item.timeLabel}
                    </Text>
                  </View>
                  <Text className="text-[15px] leading-6 text-foreground">{item.body}</Text>
                </View>
              </UsCard>
            </Pressable>
          ))}
        </View>
      )}
    </PaperPage>
  );
}
