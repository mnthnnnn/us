import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { DateSelectField, formatPrettyIsoDate } from "@/components/ui/DateSelectField";
import { Toggle } from "@/components/native/Toggle";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { type PlanStage } from "@/features/sample-data";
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

const STAGES: { key: PlanStage; label: string }[] = [
  { key: "idea", label: "Idea" },
  { key: "planned", label: "Planned" },
  { key: "done", label: "Done" },
];

function buildIcsContent(title: string, notes: string, startsAt?: number): string {
  const dt = new Date(startsAt ?? Date.now() + 86_400_000);
  const stamp = dt.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const safeTitle = title.replace(/[\r\n]/g, " ");
  const safeNotes = notes.replace(/[\r\n]/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Us//Plans//EN",
    "BEGIN:VEVENT",
    `UID:${Date.now()}@us.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${stamp}`,
    `SUMMARY:${safeTitle}`,
    `DESCRIPTION:${safeNotes}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function downloadIcsIfWeb(title: string, notes: string, startsAt?: number) {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as {
    document?: {
      createElement: (tag: string) => { href: string; download: string; click: () => void };
      body: { appendChild: (el: unknown) => void; removeChild: (el: unknown) => void };
    };
    Blob?: new (parts: string[], opts: { type: string }) => unknown;
    URL?: { createObjectURL: (b: unknown) => string; revokeObjectURL: (u: string) => void };
  };
  if (!g.document || !g.Blob || !g.URL) return;
  const ics = buildIcsContent(title, notes, startsAt);
  const blob = new g.Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = g.URL.createObjectURL(blob);
  const a = g.document.createElement("a");
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "plan"}.ics`;
  g.document.body.appendChild(a);
  a.click();
  g.document.body.removeChild(a);
  g.URL.revokeObjectURL(url);
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortDateFromIso(dateIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!m) return dateIso;
  const monIdx = Number.parseInt(m[2]!, 10) - 1;
  const day = Number.parseInt(m[3]!, 10);
  if (monIdx < 0 || monIdx > 11 || !day) return dateIso;
  return `${day} ${SHORT_MONTHS[monIdx]}`;
}

function daysUntilLabel(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (match) {
    const mon = Number.parseInt(match[2]!, 10);
    const day = Number.parseInt(match[3]!, 10);
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    let targetUtc = Date.UTC(now.getFullYear(), mon - 1, day);
    if (targetUtc < todayUtc) {
      targetUtc = Date.UTC(now.getFullYear() + 1, mon - 1, day);
    }
    const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
    if (diffDays === 0) return "Today";
    return `in ${diffDays} ${diffDays === 1 ? "day" : "days"}`;
  }
  const parsed = Date.parse(dateIso);
  if (Number.isNaN(parsed)) return dateIso;
  const diffDays = Math.ceil((parsed - Date.now()) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays > 0) return `in ${diffDays} ${diffDays === 1 ? "day" : "days"}`;
  return dateIso;
}

export default function PlansScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addPlan, advancePlanStage, togglePlanCalendar, toggleImportantDate } = useDemo();

  const livePlans = usePaginatedQuery(
    api.us.listPlans,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 30 },
  );
  const liveDates = useQuery(
    api.us.listImportantDates,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const addPlanLive = useMutation(api.us.addPlan);
  const updateStageLive = useMutation(api.us.updatePlanStage);
  const addImportantDateLive = useMutation(api.us.addImportantDate);
  const toggleImportantDateLive = useMutation(api.us.toggleImportantDate);

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [dateInput, setDateInput] = useState("");
  const [placeInput, setPlaceInput] = useState("");
  const [note, setNote] = useState("");

  const [showAddDate, setShowAddDate] = useState(false);
  const [impTitle, setImpTitle] = useState("");
  const [impDateIso, setImpDateIso] = useState("");
  const [icsFeedbackId, setIcsFeedbackId] = useState<string | null>(null);

  const plans = isLive
    ? livePlans.results.map((p) => ({
        id: p._id as string,
        title: p.title,
        dateLabel: p.startsAt
          ? new Date(p.startsAt).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })
          : "Someday",
        timeLabel: p.placeLabel ?? "",
        note: p.notes,
        stage: p.stage as PlanStage,
        startsAt: p.startsAt,
        addedToCalendar: icsFeedbackId === p._id,
        isLiveItem: true,
      }))
    : state.plans.map((p) => ({
        ...p,
        startsAt: undefined as number | undefined,
        isLiveItem: false,
      }));

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Plans & calendar"
        title="Idea → planned → done"
        detail="Keep shared outings simple, exportable to Google or Apple Calendar, with zero auto-booking or spending."
      />

      <View className="flex-row flex-wrap gap-2.5">
        <QuietAction
          label={showAdd ? "Close form" : "Add a plan"}
          icon="plus.circle"
          onPress={() => setShowAdd((v) => !v)}
        />
        <QuietAction
          label="Calendar"
          icon="calendar"
          onPress={() => router.push("/us/calendar")}
        />
        <QuietAction
          label="Music"
          icon="music.note"
          onPress={() => router.push("/us/music")}
        />
        <QuietAction
          label="Bucket list"
          icon="sparkles"
          onPress={() => router.push("/us/bucket-list")}
        />
      </View>

      {showAdd ? (
        <UsCard className="mt-3 gap-3">
          <SoftInput value={title} onChangeText={setTitle} placeholder="What should we do?" />
          <DateSelectField
            label="PLAN DATE (OPTIONAL)"
            value={dateInput}
            onChange={setDateInput}
            placeholder="Pick an optional date"
          />
          <SoftInput
            value={placeInput}
            onChangeText={setPlaceInput}
            placeholder="Optional place label (typed by you)"
          />
          <SoftInput value={note} onChangeText={setNote} placeholder="One quiet note..." />
          <PrimaryAction
            label="Save plan"
            disabled={!title.trim()}
            onPress={() => {
              if (isLive && live.spaceId) {
                const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput.trim());
                const parsed = m
                  ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 18, 0, 0).getTime()
                  : dateInput.trim()
                    ? Date.parse(dateInput.trim())
                    : NaN;
                void addPlanLive({
                  spaceId: live.spaceId,
                  title: title.trim(),
                  notes: note.trim(),
                  startsAt: !Number.isNaN(parsed) ? parsed : undefined,
                  placeLabel: placeInput.trim() || undefined,
                }).catch(() => {});
              } else {
                addPlan({
                  title,
                  dateLabel: dateInput.trim() ? formatPrettyIsoDate(dateInput) : "",
                  note,
                });
              }
              setTitle("");
              setDateInput("");
              setPlaceInput("");
              setNote("");
              setShowAdd(false);
              success();
            }}
          />
        </UsCard>
      ) : null}

      <SectionHeading title="Your plans" />
      {plans.length === 0 ? (
        <EmptyInvitation
          title="No plans saved yet"
          message="Turn a casual thought or a Bucket List wish into a gentle plan."
          actionLabel="Add first plan"
          onAction={() => setShowAdd(true)}
        />
      ) : (
        <View className="gap-3.5">
          {plans.map((plan) => (
            <UsCard key={plan.id} className="gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
                  {plan.dateLabel.toUpperCase()}
                  {plan.timeLabel ? ` · ${plan.timeLabel.toUpperCase()}` : ""}
                </Text>
                <Text className="text-[12px] font-medium capitalize text-foreground">{plan.stage}</Text>
              </View>
              <Text className="font-display text-[20px] text-foreground">{plan.title}</Text>
              {plan.note ? (
                <Text className="text-[14px] leading-5 text-muted-foreground">{plan.note}</Text>
              ) : null}

              <View className="flex-row gap-2 pt-1">
                {STAGES.map((st) => {
                  const active = plan.stage === st.key;
                  return (
                    <Pressable
                      key={st.key}
                      onPress={() => {
                        tick();
                        if (plan.isLiveItem && live.spaceId) {
                          void updateStageLive({
                            spaceId: live.spaceId,
                            planId: plan.id as Id<"plans">,
                            stage: st.key,
                          }).catch(() => {});
                        } else {
                          advancePlanStage(plan.id, st.key);
                        }
                      }}
                      className={`flex-1 items-center rounded-control py-2 ${
                        active ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <Text
                        className={`text-[13px] font-medium ${
                          active ? "text-primary-foreground" : "text-foreground"
                        }`}
                      >
                        {st.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {plan.stage === "done" ? (
                <QuietAction
                  label="Add a photo from this?"
                  icon="camera"
                  onPress={() => router.push("/memories/add")}
                />
              ) : null}

              <QuietAction
                label={plan.addedToCalendar ? "Calendar (.ics) exported" : "Export to Calendar (.ics)"}
                icon={plan.addedToCalendar ? "checkmark.circle" : "calendar"}
                onPress={() => {
                  success();
                  downloadIcsIfWeb(plan.title, plan.note, plan.startsAt);
                  setIcsFeedbackId(plan.id);
                  if (!plan.isLiveItem) togglePlanCalendar(plan.id);
                }}
              />
            </UsCard>
          ))}
        </View>
      )}

      <SectionHeading
        title="Important dates"
        action={
          isLive ? (
            <QuietAction
              label={showAddDate ? "Close" : "Add date"}
              icon="plus.circle"
              onPress={() => setShowAddDate((v) => !v)}
            />
          ) : undefined
        }
      />
      {isLive && showAddDate ? (
        <UsCard className="mb-3 gap-3">
          <SoftInput value={impTitle} onChangeText={setImpTitle} placeholder="e.g. Our anniversary" />
          <DateSelectField
            label="IMPORTANT DATE"
            value={impDateIso}
            onChange={setImpDateIso}
            allowClear={false}
            placeholder="Choose anniversary or birthday"
            presets={[
              { label: "12 Aug · Anniversary", iso: "2026-08-12" },
              { label: "12 Jun · Saee’s B’day", iso: "2009-06-12" },
              { label: "22 Oct · Manthan’s B’day", iso: "2006-10-22" },
            ]}
          />
          <PrimaryAction
            label="Save important date"
            disabled={!impTitle.trim() || !impDateIso.trim()}
            onPress={() => {
              if (!live.spaceId) return;
              success();
              void addImportantDateLive({
                spaceId: live.spaceId,
                title: impTitle.trim(),
                dateIso: impDateIso.trim(),
              }).catch(() => {});
              setImpTitle("");
              setImpDateIso("");
              setShowAddDate(false);
            }}
          />
        </UsCard>
      ) : null}

      <UsCard className="gap-3">
        <Text className="text-[13px] leading-5 text-muted-foreground">
          Opt-in and gentle — a soft countdown, never an alarm.
        </Text>
        {isLive ? (
          (liveDates ?? []).length === 0 ? (
            <Text className="text-[14px] text-muted-foreground">
              Add an anniversary or birthday above whenever you want a gentle countdown.
            </Text>
          ) : (
            (liveDates ?? []).map((d) => {
              const displayTitle = d.dateIso === "2026-01-10" ? "Our anniversary" : d.title;
              const effectiveIso =
                /anniversary/i.test(d.title) && d.dateIso === "2026-01-10"
                  ? "2026-08-12"
                  : d.dateIso;
              return (
                <Toggle
                  key={d._id}
                  label={`${displayTitle} (${shortDateFromIso(effectiveIso)})`}
                  detail={d.enabled ? `Gentle countdown: ${daysUntilLabel(effectiveIso)}` : "Hidden"}
                  value={d.enabled}
                  onChange={() => {
                    if (!live.spaceId) return;
                    tick();
                    void toggleImportantDateLive({
                      spaceId: live.spaceId,
                      importantDateId: d._id,
                    }).catch(() => {});
                  }}
                />
              );
            })
          )
        ) : (
          state.importantDates.map((d) => (
            <Toggle
              key={d.id}
              label={`${d.title} (${d.dateLabel})`}
              detail={d.enabled ? `Gentle countdown: ${d.countdownLabel}` : "Hidden"}
              value={d.enabled}
              onChange={() => {
                tick();
                toggleImportantDate(d.id);
              }}
            />
          ))
        )}
      </UsCard>
    </PaperPage>
  );
}
