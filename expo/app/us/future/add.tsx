import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { DateSelectField } from "@/components/ui/DateSelectField";
import { api } from "@/convex/_generated/api";
import { type FutureCategory, type FutureHorizon } from "@/features/sample-data";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

const HORIZONS: FutureHorizon[] = ["This year", "Someday", "5 years", "10 years"];
const CATEGORIES: FutureCategory[] = [
  "Travel",
  "Home",
  "Career",
  "Health",
  "Learning",
  "Savings",
  "Relationship",
];

export default function AddFutureGoalScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const addFutureGoalLive = useMutation(api.us.addFutureGoal);
  const addGoalStepLive = useMutation(api.us.addGoalStep);
  const { addFutureGoal } = useDemo();

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [horizon, setHorizon] = useState<FutureHorizon>("This year");
  const [category, setCategory] = useState<FutureCategory>("Travel");
  const [kind, setKind] = useState<"shared" | "personal">("shared");
  const [supportVisibility, setSupportVisibility] = useState<"shared" | "private">("shared");
  const [targetDate, setTargetDate] = useState("");
  const [savingsTarget, setSavingsTarget] = useState("");
  const [initialStep, setInitialStep] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    const parsed = Number(savingsTarget.replace(/[^0-9]/g, ""));
    if (live.isLive && live.spaceId) {
      setBusy(true);
      try {
        const res = await addFutureGoalLive({
          spaceId: live.spaceId,
          title: title.trim(),
          category,
          horizon,
          kind,
          supportVisibility: kind === "shared" ? "shared" : supportVisibility,
          targetDate: targetDate.trim() || undefined,
          savingsTargetManual: parsed > 0 ? parsed : undefined,
          note: note.trim(),
        });
        if (initialStep.trim()) {
          const ownerLabel =
            kind === "shared"
              ? "Us"
              : live.selfName.toLowerCase().includes("saee")
                ? "Saee"
                : "Manthan";
          await addGoalStepLive({
            spaceId: live.spaceId,
            goalId: res.id,
            title: initialStep.trim(),
            ownerLabel,
          });
        }
        success();
        router.back();
      } finally {
        setBusy(false);
      }
      return;
    }

    addFutureGoal({
      title,
      category,
      horizon,
      kind,
      targetDate,
      savingsTargetManual: parsed > 0 ? parsed : undefined,
      note,
      initialStep,
    });
    success();
    router.back();
  };

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Our future"
        title="Add a goal or dream"
        detail="Shared milestones or personal goals supported together. Optional dates and manual savings targets only."
      />

      <UsCard className="gap-4">
        <View className="flex-row gap-2">
          {(["shared", "personal"] as const).map((k) => {
            const active = kind === k;
            return (
              <Pressable
                key={k}
                onPress={() => {
                  tick();
                  setKind(k);
                }}
                className={`flex-1 items-center rounded-control py-2.5 ${
                  active ? "bg-primary" : "bg-muted"
                }`}
              >
                <Text
                  className={`text-[13px] font-semibold ${
                    active ? "text-primary-foreground" : "text-foreground"
                  }`}
                >
                  {k === "shared" ? "Shared (Us)" : "Personal"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {kind === "personal" ? (
          <View className="flex-row gap-2">
            {(["shared", "private"] as const).map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  tick();
                  setSupportVisibility(v);
                }}
                className={`flex-1 items-center rounded-control py-2 ${
                  supportVisibility === v ? "bg-secondary" : "bg-muted"
                }`}
              >
                <Text className="text-[12px] font-medium text-foreground">
                  {v === "shared" ? "Partner can cheer" : "Private to me"}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View className="flex-row flex-wrap gap-2">
          {HORIZONS.map((h) => (
            <Pressable
              key={h}
              onPress={() => setHorizon(h)}
              className={`rounded-full px-3 py-1.5 ${horizon === h ? "bg-secondary" : "bg-muted"}`}
            >
              <Text className="text-[12px] font-medium text-foreground">{h}</Text>
            </Pressable>
          ))}
        </View>

        <View className="flex-row flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <Pressable
              key={c}
              onPress={() => setCategory(c)}
              className={`rounded-full px-3 py-1 ${category === c ? "bg-secondary" : "bg-muted/70"}`}
            >
              <Text className="text-[12px] text-foreground">{c}</Text>
            </Pressable>
          ))}
        </View>

        <SoftInput value={title} onChangeText={setTitle} placeholder="What are we dreaming toward?" />
        <SoftInput
          multiline
          value={note}
          onChangeText={setNote}
          placeholder="Why this matters to us..."
          style={{ minHeight: 80, textAlignVertical: "top" }}
        />
        <SoftInput
          value={initialStep}
          onChangeText={setInitialStep}
          placeholder="First gentle step (optional)"
        />
        <DateSelectField
          label="TARGET DATE (OPTIONAL)"
          value={targetDate}
          onChange={setTargetDate}
          placeholder="Pick an optional target date"
        />
        <SoftInput
          keyboardType="numeric"
          value={savingsTarget}
          onChangeText={setSavingsTarget}
          placeholder="Optional manual savings target (₹)"
        />

        <PrimaryAction
          label={busy ? "Saving..." : "Save goal"}
          disabled={busy || !title.trim()}
          onPress={() => void handleSave()}
        />
      </UsCard>
    </PaperPage>
  );
}
