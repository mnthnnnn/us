import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { GlassPill } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { type BucketItem } from "@/features/sample-data";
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
import { useLiveUs } from "@/lib/useLiveUs";

const HORIZONS: BucketItem["horizon"][] = ["Someday", "This year", "Our future"];

export default function BucketListScreen() {
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addBucketItem, graduateBucketToPlan } = useDemo();

  const liveBucket = useQuery(
    api.us.listBucketList,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const addBucketLive = useMutation(api.us.addBucketItem);
  const graduateLive = useMutation(api.us.graduateBucketToPlan);
  const updateBucketStatusLive = useMutation(api.us.updateBucketStatus);

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [horizon, setHorizon] = useState<BucketItem["horizon"]>("Someday");

  const items = isLive
    ? (liveBucket ?? [])
        .filter((b) => b.status !== "let_go")
        .map((b) => ({
          id: b._id as string,
          title: b.title,
          horizon: b.horizon,
          note: b.note,
          status: b.status,
          addedBy: b.addedBy === live.userId ? live.selfName : live.partnerName,
          graduatedToPlanId: b.planId ? String(b.planId) : undefined,
        }))
    : state.bucketList.map((b) => ({ ...b, status: "wish" as const }));

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Bucket list & our future"
        title="Someday, together"
        detail="Shared wishes and future dreams — and whenever the someday arrives, graduate any wish straight into Plans."
      />

      <UsCard className="mb-5 gap-3">
        <View className="flex-row gap-2">
          {HORIZONS.map((h) => (
            <GlassPill
              key={h}
              active={horizon === h}
              accent={horizon === h}
              onPress={() => setHorizon(h)}
              className="flex-1 min-h-[36px]"
            >
              <Text className="text-[12px] font-medium text-foreground">{h}</Text>
            </GlassPill>
          ))}
        </View>
        <SoftInput value={title} onChangeText={setTitle} placeholder="A wish or future dream..." />
        <SoftInput value={note} onChangeText={setNote} placeholder="A quiet detail about it..." />
        <PrimaryAction
          label="Add to our list"
          disabled={!title.trim()}
          onPress={() => {
            if (isLive && live.spaceId) {
              void addBucketLive({
                spaceId: live.spaceId,
                title: title.trim(),
                horizon,
                note: note.trim(),
              }).catch(() => {});
            } else {
              addBucketItem({ title, horizon, note });
            }
            setTitle("");
            setNote("");
            success();
          }}
        />
      </UsCard>

      <SectionHeading title="Wishes & dreams" />
      {items.length === 0 ? (
        <EmptyInvitation
          title="What shall we someday do?"
          message="Keep big dreams and small Saturday ideas side by side."
        />
      ) : (
        <View className="gap-3">
          {items.map((item) => (
            <UsCard key={item.id} className="gap-2">
              <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
                {item.horizon.toUpperCase()} · ADDED BY {item.addedBy.toUpperCase()}
              </Text>
              <Text className="font-display text-[20px] text-foreground">{item.title}</Text>
              {item.note ? (
                <Text className="text-[14px] leading-5 text-muted-foreground">{item.note}</Text>
              ) : null}
              <View className="flex-row flex-wrap gap-2">
                <QuietAction
                  label={item.graduatedToPlanId ? "Moved into Plans" : "Make it a plan"}
                  icon={item.graduatedToPlanId ? "checkmark.circle" : "calendar"}
                  onPress={() => {
                    if (item.graduatedToPlanId) return;
                    success();
                    if (isLive && live.spaceId) {
                      void graduateLive({
                        spaceId: live.spaceId,
                        bucketId: item.id as Id<"bucketList">,
                      }).catch(() => {});
                    } else {
                      graduateBucketToPlan(item.id);
                    }
                  }}
                />
                {isLive && live.spaceId ? (
                  <QuietAction
                    label="Let go gently"
                    onPress={() => {
                      if (!live.spaceId) return;
                      tick();
                      void updateBucketStatusLive({
                        spaceId: live.spaceId,
                        bucketId: item.id as Id<"bucketList">,
                        status: "let_go",
                      }).catch(() => {});
                    }}
                  />
                ) : null}
              </View>
            </UsCard>
          ))}
        </View>
      )}
    </PaperPage>
  );
}
