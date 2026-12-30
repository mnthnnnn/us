import { useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ProgressRing } from "@/components/native/ProgressRing";
import {
  DuskPhotoFrame,
  GlassAvatarRing,
  GlassPill,
  GlassSheet,
} from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { type FutureCategory, type FutureHorizon } from "@/features/sample-data";
import {
  AppBack,
  EmptyInvitation,
  PaperPage,
  QuietAction,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { symbolProps } from "@/lib/symbols";
import { tabularNums, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

function categoryIcon(category: string): Parameters<typeof symbolProps>[0] {
  switch (category.toLowerCase()) {
    case "home":
      return "house.fill";
    case "travel":
      return "airplane";
    case "savings":
      return "heart.circle.fill";
    case "health":
      return "sparkles";
    default:
      return "star.fill";
  }
}

const HORIZONS: ("All" | FutureHorizon)[] = ["All", "This year", "Someday", "5 years", "10 years"];
const CATEGORIES: ("All" | FutureCategory)[] = [
  "All",
  "Travel",
  "Home",
  "Career",
  "Health",
  "Learning",
  "Savings",
  "Relationship",
];

export default function OurFutureHubScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();

  const liveGoals = useQuery(
    api.us.listFutureGoals,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const [horizon, setHorizon] = useState<"All" | FutureHorizon>("All");
  const [category, setCategory] = useState<"All" | FutureCategory>("All");

  const items = useMemo(() => {
    if (isLive) {
      return (liveGoals ?? [])
        .filter(
          (g) =>
            (horizon === "All" || g.horizon === horizon) &&
            (category === "All" || g.category.toLowerCase() === category.toLowerCase()),
        )
        .map((g) => ({
          id: g._id as string,
          title: g.title,
          horizon: g.horizon,
          category: g.category,
          kind: g.kind,
          ownerName: g.ownerId === live.userId ? live.selfName : live.partnerName,
          status: g.status,
          doneSteps: g.stepsDone,
          totalSteps: g.stepsTotal,
        }));
    }

    return state.futureGoals
      .filter(
        (g) =>
          (horizon === "All" || g.horizon === horizon) &&
          (category === "All" || g.category === category),
      )
      .map((g) => ({
        id: g.id,
        title: g.title,
        horizon: g.horizon,
        category: g.category,
        kind: g.kind,
        ownerName: g.owner,
        status: g.status,
        doneSteps: g.steps.filter((s) => s.done).length,
        totalSteps: g.steps.length,
      }));
  }, [category, horizon, isLive, live.partnerName, live.selfName, live.userId, liveGoals, state.futureGoals]);

  return (
    <PaperPage tone="dawn">
      <AppBack />

      {/* Header matching Blush Ivory Board 01 Left */}
      <View className="mb-4 flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <Text className="mb-1 text-[11.5px] font-semibold tracking-[1.2px] text-rose">
            ✦ Our little forever plan
          </Text>
          <Text className="font-display text-[34px] leading-[38px] tracking-[-0.7px] text-foreground">
            Our Future ♡
          </Text>
          <Text className="mt-1.5 text-[14px] leading-5 text-muted-foreground">
            Dreams we’re building, together.
          </Text>
        </View>
        <View className="items-end gap-2.5">
          <GlassAvatarRing
            size={48}
            fallbackInitial="US"
            active
          />
          <Pressable
            onPress={() => router.push("/us/future/board")}
            accessibilityRole="button"
          >
            <Text className="text-[12.5px] font-medium text-muted-foreground">View all ›</Text>
          </Pressable>
          <GlassPill
            onPress={() => router.push("/us/future/board")}
            className="min-h-[32px] gap-1.5 px-3 py-1"
          >
            <SymbolView {...symbolProps("heart")} size={12} tintColor="#E86A92" />
            <Text className="text-[12px] font-medium text-foreground">Edit board ›</Text>
          </GlassPill>
        </View>
      </View>

      {/* Inline 2x2 Dream Board Mosaic Preview (Board 01 Left) */}
      {state.visionBoard.length > 0 ? (
        <View className="mb-6 flex-row gap-2.5">
          <View className="flex-1 gap-2.5">
            {[state.visionBoard[0], state.visionBoard[2] ?? state.visionBoard[0]].map((card, i) => (
              <Pressable
                key={`${card.id}-l-${i}`}
                onPress={() => router.push("/us/future/board")}
                className="overflow-hidden rounded-[20px] active:scale-[0.98]"
                style={{
                  height: i === 0 ? 176 : 112,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.85)",
                }}
              >
                <DuskPhotoFrame
                  previewKey="hero"
                  previewIndex={i === 0 ? 0 : 2}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={["transparent", "rgba(44,20,38,0.45)"]}
                  style={StyleSheet.absoluteFill}
                />
                <View className="mt-auto p-2">
                  <View
                    className="rounded-xl px-2.5 py-1.5"
                    style={{ backgroundColor: "rgba(255,248,240,0.88)" }}
                  >
                    <Text className="text-[12px] font-semibold text-[#3D1E3A]" numberOfLines={1}>
                      {card.title}
                    </Text>
                    <Text className="text-[10.5px] text-[#8A6B7E]" numberOfLines={1}>
                      {card.note}
                    </Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
          <View className="flex-1 gap-2.5">
            {[
              state.visionBoard[1] ?? state.visionBoard[0],
              state.visionBoard[3] ?? state.visionBoard[2] ?? state.visionBoard[0],
            ].map((card, i) => (
              <Pressable
                key={`${card.id}-r-${i}`}
                onPress={() => router.push("/us/future/board")}
                className="overflow-hidden rounded-[20px] active:scale-[0.98]"
                style={{
                  height: i === 0 ? 112 : 176,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.85)",
                }}
              >
                <DuskPhotoFrame
                  previewKey="memory"
                  previewIndex={i === 0 ? 1 : 4}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={["transparent", "rgba(44,20,38,0.45)"]}
                  style={StyleSheet.absoluteFill}
                />
                <View className="mt-auto p-2">
                  <View
                    className="rounded-xl px-2.5 py-1.5"
                    style={{ backgroundColor: "rgba(255,248,240,0.88)" }}
                  >
                    <Text className="text-[12px] font-semibold text-[#3D1E3A]" numberOfLines={1}>
                      {card.title}
                    </Text>
                    <Text className="text-[10.5px] text-[#8A6B7E]" numberOfLines={1}>
                      {card.note}
                    </Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View className="mb-4 flex-row flex-wrap gap-2">
        <QuietAction
          label="Add goal"
          icon="plus.circle"
          onPress={() => router.push("/us/future/add")}
        />
        <QuietAction
          label="Dream board"
          icon="sparkles"
          onPress={() => router.push("/us/future/board")}
        />
        <QuietAction
          label="Yearly review"
          icon="book"
          onPress={() => router.push("/us/future/review")}
        />
      </View>

      <View className="mb-3 flex-row flex-wrap gap-2">
        {HORIZONS.map((h) => {
          const active = horizon === h;
          return (
            <GlassPill
              key={h}
              active={active}
              onPress={() => setHorizon(h)}
              style={active ? { borderColor: "#E86A92" } : undefined}
              className="min-h-[38px] px-3.5 py-1.5"
            >
              {active ? (
                <LinearGradient
                  colors={["#E86A92", "#FF9E7A"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
              <Text
                className={`text-[12.5px] font-semibold ${
                  active ? "text-[#FFF8F0]" : "text-foreground"
                }`}
              >
                {h}
              </Text>
            </GlassPill>
          );
        })}
      </View>

      <View className="mb-5 flex-row flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <GlassPill
            key={c}
            active={category === c}
            onPress={() => setCategory(c)}
            className="min-h-[32px] px-3 py-1"
          >
            <Text className="text-[12px] text-foreground">{c}</Text>
          </GlassPill>
        ))}
      </View>

      <View className="mb-3 flex-row items-center justify-between">
        <Text className="font-display text-[22px] text-foreground">Our Goals ♡</Text>
        <Text className="text-[12.5px] font-medium text-muted-foreground" style={tabularNums}>
          {items.length} active
        </Text>
      </View>
      {items.length === 0 ? (
        <EmptyInvitation
          title="What are we dreaming toward?"
          message="Add a shared milestone, a personal goal the other can support, or an inspiration card on your Dream Board."
          actionLabel="Add first goal"
          onAction={() => router.push("/us/future/add")}
        />
      ) : (
        <View className="gap-3">
          {items.map((goal) => {
            const ratio = goal.totalSteps
              ? goal.doneSteps / goal.totalSteps
              : goal.status === "completed"
                ? 1
                : 0;

            return (
              <Pressable
                key={goal.id}
                onPress={() => router.push(`/us/future/${goal.id}`)}
              >
                <UsCard className="flex-row items-center justify-between gap-3.5 p-3.5">
                  <View
                    className="h-11 w-11 items-center justify-center rounded-2xl"
                    style={{ backgroundColor: "rgba(255, 217, 226, 0.58)" }}
                  >
                    <SymbolView
                      {...symbolProps(categoryIcon(goal.category))}
                      size={18}
                      tintColor="#E86A92"
                    />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="font-display text-[19px] leading-6 text-foreground" numberOfLines={1}>
                      {goal.title}
                    </Text>
                    <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                      {goal.horizon} ·{" "}
                      {goal.status === "resting"
                        ? "Resting gently"
                        : goal.status === "completed"
                          ? "Completed"
                          : `${goal.doneSteps}/${goal.totalSteps} steps`}
                    </Text>
                  </View>
                  <ProgressRing
                    progress={ratio}
                    size={50}
                    label={`${Math.round(ratio * 100)}%`}
                  />
                </UsCard>
              </Pressable>
            );
          })}

          <GlassSheet variant="subtle" className="mt-2 flex-row items-center justify-between gap-3 px-4 py-3.5">
            <Text className="flex-1 font-display-italic text-[14.5px] leading-5 text-muted-foreground">
              Little steps every day, towards our big, beautiful life.
            </Text>
            <GlassPill
              onPress={() => router.push("/us/future/add")}
              className="min-h-[34px] px-3.5 py-1.5"
            >
              <Text className="text-[12.5px] font-semibold text-foreground">Add a goal +</Text>
            </GlassPill>
          </GlassSheet>
        </View>
      )}
    </PaperPage>
  );
}
