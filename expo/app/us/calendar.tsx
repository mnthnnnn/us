import { usePaginatedQuery, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PageTitle,
  PaperPage,
  QuietAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { useLiveUs } from "@/lib/useLiveUs";

export default function SharedCalendarScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();

  const livePlans = usePaginatedQuery(
    api.us.listPlans,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 30 },
  );
  const liveDates = useQuery(
    api.us.listImportantDates,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const monthTitle = now.toLocaleDateString([], { month: "long", year: "numeric" });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekdayMon0 = (new Date(year, month, 1).getDay() + 6) % 7;

  const markedDayMap = useMemo(() => {
    const map = new Map<number, string>();
    if (isLive) {
      for (const p of livePlans.results) {
        if (!p.startsAt) continue;
        const d = new Date(p.startsAt);
        if (d.getFullYear() === year && d.getMonth() === month) {
          map.set(d.getDate(), p.title);
        }
      }
      for (const imp of liveDates ?? []) {
        if (!imp.enabled) continue;
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(imp.dateIso.trim());
        if (m) {
          const impMonth0 = Number(m[2]) - 1;
          const impDay = Number(m[3]);
          if (impMonth0 === month) map.set(impDay, imp.title);
        }
      }
      if ((liveDates ?? []).length === 0) {
        if (month === 7) map.set(12, "Our anniversary");
        if (month === 5) map.set(12, "Saee's birthday");
        if (month === 9) map.set(22, "Manthan's birthday");
      }
    } else {
      map.set(2, "Chai & slow sunset walk");
      map.set(4, "Cook pasta from scratch");
      if (month === 7) map.set(12, "Our anniversary");
      if (month === 5) map.set(12, "Saee's birthday");
      if (month === 9) map.set(22, "Manthan's birthday");
    }
    return map;
  }, [isLive, liveDates, livePlans.results, month, year]);

  const plans = isLive
    ? livePlans.results.map((p) => ({
        id: p._id as string,
        title: p.title,
        dateLabel: p.startsAt
          ? new Date(p.startsAt).toLocaleDateString([], { month: "short", day: "numeric" })
          : p.stage,
        timeLabel: p.placeLabel ?? "",
        note: p.notes,
      }))
    : state.plans;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Shared calendar"
        title={monthTitle}
        detail="Plans and important dates together. Tap any plan in Plans to adjust or export to Google/Apple Calendar."
      />

      <UsCard className="mb-5 gap-3">
        <View className="flex-row justify-between">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <Text key={i} className="w-[13%] text-center text-[12px] font-semibold text-muted-foreground">
              {d}
            </Text>
          ))}
        </View>

        <View className="flex-row flex-wrap gap-y-2">
          {Array.from({ length: firstWeekdayMon0 }).map((_, slot) => (
            <View key={`b-${slot}`} className="w-[14.28%] py-2" />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
            const eventTitle = markedDayMap.get(day);
            return (
              <View
                key={day}
                className={`w-[14.28%] items-center rounded-control py-2 ${
                  eventTitle ? "bg-secondary" : ""
                }`}
              >
                <Text
                  className={`text-[14px] ${
                    eventTitle ? "font-semibold text-foreground" : "text-foreground"
                  }`}
                >
                  {day}
                </Text>
              </View>
            );
          })}
        </View>
      </UsCard>

      <SectionHeading
        title="Upcoming on this calendar"
        action={<QuietAction label="Plans list" onPress={() => router.back()} />}
      />
      <View className="gap-3">
        {plans.length === 0 ? (
          <UsCard>
            <Text className="text-[14px] text-muted-foreground">No dated plans yet this month.</Text>
          </UsCard>
        ) : (
          plans.map((p) => (
            <UsCard key={p.id}>
              <Text className="text-[12px] font-semibold text-muted-foreground">
                {p.dateLabel.toUpperCase()}
                {p.timeLabel ? ` · ${p.timeLabel.toUpperCase()}` : ""}
              </Text>
              <Text className="mt-1 font-display text-[19px] text-foreground">{p.title}</Text>
              {p.note ? <Text className="mt-0.5 text-[13px] text-muted-foreground">{p.note}</Text> : null}
            </UsCard>
          ))
        )}
      </View>
    </PaperPage>
  );
}
