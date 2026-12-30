import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PairMark,
  PageTitle,
  PaperPage,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { useLiveUs } from "@/lib/useLiveUs";

export default function YearlyFutureReviewScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();

  const liveGoals = useQuery(
    api.us.listFutureGoals,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const goals = isLive
    ? (liveGoals ?? []).map((g) => ({ id: g._id as string, title: g.title, horizon: g.horizon, status: g.status }))
    : state.futureGoals.map((g) => ({ id: g.id, title: g.title, horizon: g.horizon, status: g.status }));

  const completed = goals.filter((g) => g.status === "completed");
  const active = goals.filter((g) => g.status === "active");
  const resting = goals.filter((g) => g.status === "resting");

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Annual ritual"
        title="Our future review"
        detail="Once a year, walk your horizons together calmly — celebrate what grew, let resting goals stay gentle, and tie into Year in Review."
      />

      <UsCard hero className="mb-5 items-center py-7">
        <PairMark size={44} />
        <Text className="mt-4 text-center font-display text-[24px] text-foreground">
          Looking ahead together
        </Text>
        <Text className="mt-2 text-center text-[15px] leading-6 text-muted-foreground">
          {completed.length} celebrated · {active.length} growing · {resting.length} resting quietly
        </Text>
      </UsCard>

      <SectionHeading title="Horizons at a glance" />
      <View className="gap-3">
        {(["This year", "Someday", "5 years", "10 years"] as const).map((h) => {
          const items = goals.filter((g) => g.horizon === h);
          return (
            <UsCard key={h} className="gap-1">
              <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
                {h.toUpperCase()}
              </Text>
              {items.length === 0 ? (
                <Text className="text-[14px] text-muted-foreground">
                  Open space whenever something calls to you.
                </Text>
              ) : (
                items.map((g) => (
                  <Text key={g.id} className="font-display text-[17px] text-foreground">
                    · {g.title}
                  </Text>
                ))
              )}
            </UsCard>
          );
        })}
      </View>

      <View className="mt-5 items-center">
        <QuietAction
          label="Open Year in Review"
          icon="book"
          onPress={() => router.push("/us/year-in-review")}
        />
      </View>
    </PaperPage>
  );
}
