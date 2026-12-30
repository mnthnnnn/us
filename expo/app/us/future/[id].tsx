import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ProgressRing } from "@/components/native/ProgressRing";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PetalConfetti } from "@/features/motion-primitives";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperDivider,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SectionHeading,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const {
    state,
    toggleGoalStep,
    addGoalStep,
    addGoalEncouragement,
    updateGoalSavings,
    setGoalStatus,
    saveGoalToMemories,
    graduateGoalToPlan,
  } = useDemo();

  const liveDetail = useQuery(
    api.us.getFutureGoal,
    isLive && live.spaceId && id ? { spaceId: live.spaceId, goalId: id as Id<"futureGoals"> } : "skip",
  );
  const toggleStepLive = useMutation(api.us.toggleGoalStep);
  const addStepLive = useMutation(api.us.addGoalStep);
  const addEncLive = useMutation(api.us.addGoalEncouragement);
  const updateSavingsLive = useMutation(api.us.updateGoalSavings);
  const setStatusLive = useMutation(api.us.setGoalStatus);
  const saveToMemoriesLive = useMutation(api.us.saveGoalToMemories);
  const graduateToPlanLive = useMutation(api.us.graduateGoalToPlan);

  const sampleGoal = !isLive ? state.futureGoals.find((g) => g.id === id) : undefined;
  const [newStep, setNewStep] = useState("");
  const [encText, setEncText] = useState("");
  const [manualSavedInput, setManualSavedInput] = useState(
    sampleGoal?.savingsSavedManual !== undefined ? String(sampleGoal.savingsSavedManual) : "",
  );

  useEffect(() => {
    if (isLive && liveDetail?.goal.savingsSavedManual !== undefined && !manualSavedInput) {
      setManualSavedInput(String(liveDetail.goal.savingsSavedManual));
    }
  }, [isLive, liveDetail?.goal.savingsSavedManual, manualSavedInput]);

  if (isLive) {
    if (liveDetail === undefined) {
      return (
        <PaperPage>
          <AppBack />
          <PageTitle eyebrow="Our future" title="Opening goal..." />
        </PaperPage>
      );
    }
    if (!liveDetail) {
      return (
        <PaperPage>
          <AppBack />
          <EmptyInvitation
            title="Goal not found"
            message="This goal may have been removed."
            actionLabel="Back to Our Future"
            onAction={() => router.replace("/us/future")}
          />
        </PaperPage>
      );
    }

    const { goal, steps, encouragements } = liveDetail;
    const ownerName = goal.ownerId === live.userId ? live.selfName : live.partnerName;
    const canEditSteps = goal.kind === "shared" || goal.ownerId === live.userId;
    const doneCount = steps.filter((s) => Boolean(s.doneAt)).length;
    const ratio = steps.length ? doneCount / steps.length : 0;

    return (
      <PaperPage>
        <AppBack />
        <PageTitle
          eyebrow={`${goal.horizon} · ${goal.category}`}
          title={goal.title}
          detail={goal.note}
        />

        <UsCard hero className="mb-5 flex-row items-center justify-between gap-4">
          <PetalConfetti active={goal.status === "completed"} />
          <View className="flex-1 gap-1">
            <Text className="text-[12px] font-semibold text-muted-foreground">
              {goal.kind === "shared" ? "SHARED GOAL" : `${ownerName.toUpperCase()}'S GOAL`}
            </Text>
            <Text className="font-display text-[20px] text-foreground">
              {goal.status === "resting"
                ? "Resting quietly"
                : goal.status === "completed"
                  ? "Celebrated together"
                  : `${doneCount} of ${steps.length} steps done`}
            </Text>
            {goal.targetDate ? (
              <Text className="text-[13px] text-muted-foreground">
                Optional horizon: {goal.targetDate} (still there whenever)
              </Text>
            ) : null}
          </View>
          <ProgressRing progress={goal.status === "completed" ? 1 : ratio} size={58} />
        </UsCard>

        <SectionHeading title="Gentle steps" />
        <UsCard className="mb-5 gap-3">
          {steps.map((step, i) => {
            const done = Boolean(step.doneAt);
            return (
              <View key={step._id}>
                {i > 0 ? <PaperDivider /> : null}
                <Pressable
                  disabled={!canEditSteps}
                  onPress={() => {
                    if (!live.spaceId) return;
                    tick();
                    void toggleStepLive({ spaceId: live.spaceId, stepId: step._id }).catch(() => {});
                  }}
                  className="flex-row items-center gap-3 py-1.5"
                >
                  <SymbolView
                    {...symbolProps(done ? "checkmark.circle.fill" : "circle")}
                    size={22}
                    tintColor={done ? colors.marigold : colors.mutedForeground}
                  />
                  <View className="flex-1">
                    <Text
                      className={`text-[15px] leading-6 ${
                        done ? "text-muted-foreground line-through" : "text-foreground"
                      }`}
                    >
                      {step.title}
                    </Text>
                    <Text className="text-[12px] text-muted-foreground">
                      Owner: {step.ownerLabel}
                      {step.optionalDate ? ` · ${step.optionalDate}` : ""}
                    </Text>
                  </View>
                </Pressable>
              </View>
            );
          })}

          {canEditSteps ? (
            <View className="flex-row items-center gap-2 pt-2">
              <SoftInput
                value={newStep}
                onChangeText={setNewStep}
                placeholder="Add a gentle next step..."
                className="flex-1"
              />
              <QuietAction
                label="Add"
                onPress={() => {
                  if (!live.spaceId || !newStep.trim()) return;
                  void addStepLive({
                    spaceId: live.spaceId,
                    goalId: goal._id,
                    title: newStep.trim(),
                    ownerLabel: goal.kind === "shared" ? "Us" : ownerName.toLowerCase().includes("saee") ? "Saee" : "Manthan",
                  }).catch(() => {});
                  setNewStep("");
                  success();
                }}
              />
            </View>
          ) : null}
        </UsCard>

        {goal.savingsTargetManual !== undefined ? (
          <>
            <SectionHeading title="Manual savings target" />
            <UsCard className="mb-5 gap-3">
              <Text className="text-[13px] leading-5 text-muted-foreground">
                Manual numbers typed by hand — no bank connection, no spending tracking.
              </Text>
              <Text className="font-display text-[22px] text-foreground">
                ₹{(goal.savingsSavedManual ?? 0).toLocaleString()} of ₹
                {goal.savingsTargetManual.toLocaleString()}
              </Text>
              {canEditSteps ? (
                <View className="flex-row items-center gap-2">
                  <SoftInput
                    keyboardType="numeric"
                    value={manualSavedInput}
                    onChangeText={setManualSavedInput}
                    placeholder="Update saved amount"
                    className="flex-1"
                  />
                  <QuietAction
                    label="Update"
                    onPress={() => {
                      if (!live.spaceId) return;
                      const val = Number(manualSavedInput.replace(/[^0-9]/g, ""));
                      if (!Number.isNaN(val)) {
                        void updateSavingsLive({
                          spaceId: live.spaceId,
                          goalId: goal._id,
                          savedAmount: val,
                        }).catch(() => {});
                        success();
                      }
                    }}
                  />
                </View>
              ) : null}
            </UsCard>
          </>
        ) : null}

        <SectionHeading title="Encouragement" />
        <UsCard className="mb-5 gap-3">
          {encouragements.length === 0 ? (
            <Text className="text-[14px] text-muted-foreground">
              Leave a gentle note of encouragement whenever you want.
            </Text>
          ) : (
            encouragements.map((e) => (
              <View key={e._id} className="rounded-control bg-muted px-3.5 py-2.5">
                <Text className="text-[12px] font-semibold text-muted-foreground">
                  {e.authorId === live.userId ? live.selfName : live.partnerName} ·{" "}
                  {new Date(e.createdAt).toLocaleDateString()}
                </Text>
                <Text className="mt-0.5 text-[15px] text-foreground">{e.body}</Text>
              </View>
            ))
          )}
          <View className="flex-row items-center gap-2">
            <SoftInput
              value={encText}
              onChangeText={setEncText}
              placeholder="Write a note of encouragement..."
              className="flex-1"
            />
            <QuietAction
              label="Send"
              onPress={() => {
                if (!live.spaceId || !encText.trim()) return;
                void addEncLive({
                  spaceId: live.spaceId,
                  goalId: goal._id,
                  body: encText.trim(),
                }).catch(() => {});
                setEncText("");
                success();
              }}
            />
          </View>
        </UsCard>

        <UsCard className="gap-3">
          <PrimaryAction
            label={goal.savedMemoryId ? "Saved in Memories" : "Celebrate & save to Memories"}
            disabled={Boolean(goal.savedMemoryId)}
            onPress={() => {
              if (!live.spaceId) return;
              success();
              void saveToMemoriesLive({ spaceId: live.spaceId, goalId: goal._id }).catch(() => {});
            }}
          />
          <View className="flex-row flex-wrap justify-between gap-2">
            <QuietAction
              label={goal.graduatedPlanId ? "Moved into Plans" : "Turn into a Plan"}
              icon="calendar"
              onPress={() => {
                if (!live.spaceId || goal.graduatedPlanId) return;
                success();
                void graduateToPlanLive({ spaceId: live.spaceId, goalId: goal._id }).catch(() => {});
              }}
            />
            {canEditSteps ? (
              <QuietAction
                label={goal.status === "resting" ? "Resume gently" : "Rest this goal"}
                icon="moon"
                onPress={() => {
                  if (!live.spaceId) return;
                  tick();
                  void setStatusLive({
                    spaceId: live.spaceId,
                    goalId: goal._id,
                    status: goal.status === "resting" ? "active" : "resting",
                  }).catch(() => {});
                }}
              />
            ) : null}
          </View>
        </UsCard>
      </PaperPage>
    );
  }

  if (!sampleGoal) {
    return (
      <PaperPage>
        <AppBack />
        <EmptyInvitation
          title="Goal not found"
          message="This goal may have been removed or cleared with sample data."
          actionLabel="Back to Our Future"
          onAction={() => router.replace("/us/future")}
        />
      </PaperPage>
    );
  }

  const doneCount = sampleGoal.steps.filter((s) => s.done).length;
  const ratio = sampleGoal.steps.length ? doneCount / sampleGoal.steps.length : 0;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow={`${sampleGoal.horizon} · ${sampleGoal.category}`}
        title={sampleGoal.title}
        detail={sampleGoal.note}
      />

      <UsCard hero className="mb-5 flex-row items-center justify-between gap-4">
        <View className="flex-1 gap-1">
          <Text className="text-[12px] font-semibold text-muted-foreground">
            {sampleGoal.kind === "shared"
              ? "SHARED GOAL"
              : `${sampleGoal.owner.toUpperCase()}'S GOAL (SUPPORTED)`}
          </Text>
          <Text className="font-display text-[20px] text-foreground">
            {sampleGoal.status === "resting"
              ? "Resting quietly"
              : sampleGoal.status === "completed"
                ? "Celebrated together"
                : `${doneCount} of ${sampleGoal.steps.length} steps done`}
          </Text>
        </View>
        <ProgressRing progress={sampleGoal.status === "completed" ? 1 : ratio} size={58} />
      </UsCard>

      <SectionHeading title="Gentle steps" />
      <UsCard className="mb-5 gap-3">
        {sampleGoal.steps.map((step, i) => (
          <View key={step.id}>
            {i > 0 ? <PaperDivider /> : null}
            <Pressable
              onPress={() => {
                tick();
                toggleGoalStep(sampleGoal.id, step.id);
              }}
              className="flex-row items-center gap-3 py-1.5"
            >
              <SymbolView
                {...symbolProps(step.done ? "checkmark.circle.fill" : "circle")}
                size={22}
                tintColor={step.done ? colors.marigold : colors.mutedForeground}
              />
              <View className="flex-1">
                <Text
                  className={`text-[15px] leading-6 ${
                    step.done ? "text-muted-foreground line-through" : "text-foreground"
                  }`}
                >
                  {step.title}
                </Text>
                <Text className="text-[12px] text-muted-foreground">Owner: {step.owner}</Text>
              </View>
            </Pressable>
          </View>
        ))}

        <View className="flex-row items-center gap-2 pt-2">
          <SoftInput
            value={newStep}
            onChangeText={setNewStep}
            placeholder="Add a gentle next step..."
            className="flex-1"
          />
          <QuietAction
            label="Add"
            onPress={() => {
              if (!newStep.trim()) return;
              addGoalStep(sampleGoal.id, newStep, sampleGoal.owner);
              setNewStep("");
              success();
            }}
          />
        </View>
      </UsCard>

      {sampleGoal.savingsTargetManual !== undefined ? (
        <>
          <SectionHeading title="Manual savings target" />
          <UsCard className="mb-5 gap-3">
            <Text className="font-display text-[22px] text-foreground">
              ₹{(sampleGoal.savingsSavedManual ?? 0).toLocaleString()} of ₹
              {sampleGoal.savingsTargetManual.toLocaleString()}
            </Text>
            <View className="flex-row items-center gap-2">
              <SoftInput
                keyboardType="numeric"
                value={manualSavedInput}
                onChangeText={setManualSavedInput}
                placeholder="Update saved amount"
                className="flex-1"
              />
              <QuietAction
                label="Update"
                onPress={() => {
                  const val = Number(manualSavedInput.replace(/[^0-9]/g, ""));
                  if (!Number.isNaN(val)) {
                    updateGoalSavings(sampleGoal.id, val);
                    success();
                  }
                }}
              />
            </View>
          </UsCard>
        </>
      ) : null}

      <SectionHeading title="Encouragement" />
      <UsCard className="mb-5 gap-3">
        {sampleGoal.encouragements.map((e) => (
          <View key={e.id} className="rounded-control bg-muted px-3.5 py-2.5">
            <Text className="text-[12px] font-semibold text-muted-foreground">
              {e.author} · {e.timeLabel}
            </Text>
            <Text className="mt-0.5 text-[15px] text-foreground">{e.text}</Text>
          </View>
        ))}
        <View className="flex-row items-center gap-2">
          <SoftInput
            value={encText}
            onChangeText={setEncText}
            placeholder="Write a note of encouragement..."
            className="flex-1"
          />
          <QuietAction
            label="Send"
            onPress={() => {
              if (!encText.trim()) return;
              addGoalEncouragement(sampleGoal.id, encText);
              setEncText("");
              success();
            }}
          />
        </View>
      </UsCard>

      <UsCard className="gap-3">
        <PrimaryAction
          label={sampleGoal.savedToMemory ? "Saved in Memories" : "Celebrate & save to Memories"}
          disabled={Boolean(sampleGoal.savedToMemory)}
          onPress={() => {
            success();
            saveGoalToMemories(sampleGoal.id);
          }}
        />
        <View className="flex-row flex-wrap justify-between gap-2">
          <QuietAction
            label={sampleGoal.graduatedPlanId ? "Moved into Plans" : "Turn into a Plan"}
            icon="calendar"
            onPress={() => {
              if (sampleGoal.graduatedPlanId) return;
              success();
              graduateGoalToPlan(sampleGoal.id);
            }}
          />
          <QuietAction
            label={sampleGoal.status === "resting" ? "Resume gently" : "Rest this goal"}
            icon="moon"
            onPress={() => {
              tick();
              setGoalStatus(sampleGoal.id, sampleGoal.status === "resting" ? "active" : "resting");
            }}
          />
        </View>
      </UsCard>
    </PaperPage>
  );
}
