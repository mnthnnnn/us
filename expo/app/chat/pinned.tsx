import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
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
import { tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

export default function PinnedMessagesScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const { state, togglePinMessage } = useDemo();

  const livePinned = useQuery(
    api.chat.listPinned,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const pinned = live.isLive
    ? (livePinned ?? []).map((m) => ({
        id: m._id,
        author: m.authorId === live.userId ? live.selfName : live.partnerName,
        dateLabel: new Date(m.createdAt).toLocaleDateString([], { month: "short", day: "numeric" }),
        timeLabel: new Date(m.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
        text: m.cardRef ? `${m.cardRef.title} — ${m.body}` : m.body,
        route: m.cardRef?.route ?? null,
        isLiveItem: true,
      }))
    : state.messages
        .filter((m) => m.pinned && !m.deletedForMe && !m.deletedForBoth)
        .map((m) => ({
          id: m.id,
          author: m.author,
          dateLabel: m.dateGroup,
          timeLabel: m.timeLabel,
          text: m.richCard ? `${m.richCard.title} — ${m.body}` : m.body,
          route: m.richCard?.route ?? null,
          isLiveItem: false,
        }));

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Chat"
        title="Pinned messages"
        detail="Moments, songs, and notes worth keeping near the top of your thread."
      />

      {pinned.length === 0 ? (
        live.isLive && livePinned === undefined ? (
          <View className="gap-3">
            <SkeletonShimmer height={88} borderRadius={20} />
            <SkeletonShimmer height={88} borderRadius={20} />
          </View>
        ) : (
          <EmptyInvitation
            title="Nothing pinned yet"
            message="Long-press any message or card in Chat to pin it here."
            actionLabel="Back to Chat"
            onAction={() => router.back()}
          />
        )
      ) : (
        <View className="gap-3">
          {pinned.map((msg) => (
            <Pressable
              key={msg.id}
              onPress={() => (msg.route ? router.push(msg.route as never) : router.back())}
            >
              <UsCard className="gap-1.5">
                <Text className="text-[12px] font-semibold text-muted-foreground">
                  {msg.author.toUpperCase()} · {msg.dateLabel.toUpperCase()} · {msg.timeLabel}
                </Text>
                <Text className="text-[16px] leading-6 text-foreground">{msg.text}</Text>
                <QuietAction
                  label="Unpin"
                  onPress={() => {
                    tick();
                    if (msg.isLiveItem && live.spaceId && live.actions.pinMessage) {
                      void live.actions
                        .pinMessage({
                          spaceId: live.spaceId,
                          messageId: msg.id as never,
                          pinned: false,
                        })
                        .catch(() => {});
                    } else {
                      togglePinMessage(msg.id);
                    }
                  }}
                />
              </UsCard>
            </Pressable>
          ))}
        </View>
      )}
    </PaperPage>
  );
}
