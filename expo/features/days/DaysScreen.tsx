import { useMutation, usePaginatedQuery } from "convex/react";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { TwoCirclesMerge, RevealFlip3D } from "@/features/motion-primitives";
import {
  SAMPLE_TODAY_QUESTION,
  type MoodTone,
  type PresenceOption,
  type PromptCategory,
  type WarmReaction,
} from "@/features/sample-data";
import {
  EmptyInvitation,
  PairMark,
  PaperDivider,
  PaperPage,
  PhotoMoment,
  PrimaryAction,
  QuietAction,
  SampleToggle,
  SectionHeading,
  SoftDot,
  SoftInput,
  UsCard,
  WarmReactionBar,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { useEntrance } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

const PRESENCE_OPTIONS: PresenceOption[] = [
  "Available",
  "Up for a call",
  "Busy",
  "Sleeping",
  "Hidden",
];

const CATEGORIES: PromptCategory[] = [
  "thoughtful",
  "memory",
  "appreciation",
  "fun",
  "future",
];

const MOODS: MoodTone[] = ["Calm", "Warm", "Quiet", "Grateful", "Tired"];

export function DaysScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const enter = useEntrance("days");
  const live = useLiveUs();
  const {
    state,
    saveAnswer,
    skipToday,
    resetTodaySample,
    reactToToday,
    setPrivateMood,
    toggleDailyPhoto,
    addCustomPrompt,
    setPresence,
  } = useDemo();

  const isLive = live.isLive;
  const isSaee = !isLive && state.viewer === "saee";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";

  const historyPaginated = usePaginatedQuery(
    api.days.listHistory,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 20 },
  );

  const liveQuestion = live.todayState?.question;
  const liveMyPresence = isLive
    ? live.presenceList?.find((p) => p.userId === live.userId) ?? null
    : null;
  const liveMyWin = isLive
    ? live.littleWindows?.find((w) => w.authorId === live.userId) ?? null
    : null;

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(() => [liveMyWin?.thumbR2Key ?? liveMyWin?.r2Key], [liveMyWin]),
  );
  const liveWinImg =
    (liveMyWin?.thumbR2Key && r2Urls[liveMyWin.thumbR2Key]) ||
    (liveMyWin?.r2Key && r2Urls[liveMyWin.r2Key]);

  const [draft, setDraft] = useState(isLive ? "" : state.myAnswer ?? "");
  const [presenceNoteDraft, setPresenceNoteDraft] = useState(
    isLive ? liveMyPresence?.note ?? "" : state.presenceNote,
  );
  const [presenceExpiryLocal, setPresenceExpiryLocal] = useState<"2h" | "tonight" | "none">(
    state.presenceExpiry,
  );
  const [customPromptText, setCustomPromptText] = useState("");
  const [customCategory, setCustomCategory] = useState<PromptCategory>("thoughtful");
  const [showCustomForm, setShowCustomForm] = useState(false);

  useEffect(() => {
    if (isLive && live.todayState?.myAnswer?.body !== undefined && !draft) {
      setDraft(live.todayState.myAnswer.body);
    }
  }, [isLive, live.todayState?.myAnswer?.body, draft]);

  const markTabViewed = useMutation(api.us.markTabViewed);
  useEffect(() => {
    if (!isLive || !live.spaceId) return;
    if (live.homeSummary?.tabBadges?.days) {
      void markTabViewed({ spaceId: live.spaceId, tab: "days" }).catch(() => {});
    }
  }, [isLive, live.homeSummary?.tabBadges?.days, live.spaceId, markTabViewed]);

  const activePrompt = isLive
    ? liveQuestion?.prompt ?? "Today's question is settling in..."
    : SAMPLE_TODAY_QUESTION.prompt;
  const activeCategory = isLive
    ? liveQuestion?.category ?? "thoughtful"
    : SAMPLE_TODAY_QUESTION.category;
  const activeDateLabel = isLive
    ? liveQuestion?.dateKey ?? new Date().toISOString().slice(0, 10)
    : SAMPLE_TODAY_QUESTION.dateLabel;

  const partnerAnswer = isLive
    ? live.todayState?.partnerStatus.body ?? null
    : isSaee
      ? state.myAnswer
      : SAMPLE_TODAY_QUESTION.saeeAnswer;
  const myAnswer = isLive
    ? live.todayState?.myAnswer?.skipped
      ? null
      : live.todayState?.myAnswer?.body ?? null
    : isSaee
      ? SAMPLE_TODAY_QUESTION.saeeAnswer
      : state.myAnswer;
  const iSkipped = isLive
    ? Boolean(live.todayState?.myAnswer?.skipped)
    : state.iSkipped && !isSaee;
  const bothAnswered = isLive
    ? Boolean(live.todayState?.isRevealed)
    : Boolean(myAnswer && partnerAnswer);
  const partnerAlreadyAnswered = isLive
    ? Boolean(live.todayState?.partnerStatus.answered)
    : Boolean(partnerAnswer);

  const myMood: MoodTone | null = isLive
    ? ((live.todayState?.myAnswer?.privateMood as MoodTone | undefined) ?? null)
    : state.privateMood;

  const myReaction: WarmReaction | null = isLive
    ? ((live.todayState?.reactions?.find((r) => r.userId === live.userId)?.reaction as
        | WarmReaction
        | undefined) ?? null)
    : state.todayReaction;

  const currentPresenceStatus: PresenceOption = isLive
    ? ((liveMyPresence?.status as PresenceOption | undefined) ?? "Hidden")
    : state.presenceStatus;

  const handleSubmit = async () => {
    if (!draft.trim()) return;
    success();
    if (isLive && live.spaceId && liveQuestion && live.actions.submitAnswer) {
      await live.actions
        .submitAnswer({
          spaceId: live.spaceId,
          questionId: liveQuestion._id,
          body: draft,
          privateMood: myMood ?? undefined,
        })
        .catch(() => {});
      return;
    }
    saveAnswer(draft);
  };

  const handleSkip = () => {
    tick();
    if (isLive && live.spaceId && liveQuestion && live.actions.skipToday) {
      void live.actions.skipToday({ spaceId: live.spaceId, questionId: liveQuestion._id }).catch(() => {});
      return;
    }
    skipToday();
  };

  return (
    <PaperPage tone="warm">
      <Animated.View entering={enter(0)} style={{ marginBottom: 20 }}>
        <View className="mb-3 flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <PairMark size={22} />
            <Text className="text-[12.5px] font-semibold tracking-[0.4px] text-muted-foreground">
              {partnerName} & {selfName}
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <View
              className="rounded-full px-3 py-1.5"
              style={{
                backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.72)",
                borderWidth: 1,
                borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.92)",
              }}
            >
              <Text className="text-[11.5px] font-semibold text-foreground" style={tabularNums}>
                {activeDateLabel} ♡
              </Text>
            </View>
            <GlassPill
              onPress={() => router.push("/us/plans")}
              className="h-11 w-11 px-0 py-0"
              accessibilityLabel="Calendar and Plans"
            >
              <SymbolView {...symbolProps("calendar")} size={17} tintColor={colors.foreground} />
            </GlassPill>
          </View>
        </View>
        <Text className="font-display text-[34px] leading-[40px] tracking-[-0.6px] text-foreground">
          Today’s question{"\n"}is here
        </Text>
        <Text className="mt-1 text-[14.5px] leading-5 text-muted-foreground">
          Your answers are sealed on the server until you both reply.
        </Text>
      </Animated.View>

      <SampleToggle />

      {/* Hero Blush-Peach Question Card */}
      <Animated.View entering={enter(1)} style={{ marginBottom: 22 }}>
        <UsCard hero variant="accent">
          <View className="mb-4 flex-row items-center justify-between">
            <View
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{
                backgroundColor: dark ? "rgba(232,106,146,0.22)" : "rgba(255,217,226,0.8)",
                borderWidth: 1,
                borderColor: dark ? "rgba(232,106,146,0.4)" : "rgba(255,255,255,0.96)",
              }}
            >
              <SymbolView {...symbolProps("envelope.fill")} size={17} tintColor={colors.rose} />
            </View>
            <TwoCirclesMerge merged={bothAnswered} size={34} />
          </View>

          <Text className="mb-1 text-[11px] font-semibold tracking-[1.5px] text-rose">
            {activeCategory.toUpperCase()} · A QUESTION FOR TWO HEARTS
          </Text>
          <Text className="mb-5 font-display text-[25px] leading-[34px] tracking-[-0.4px] text-foreground">
            {activePrompt}
          </Text>

          {iSkipped ? (
            <GlassSheet variant="subtle" className="gap-4 p-4" style={{ borderRadius: 20 }}>
              <Text className="text-[15px] leading-6 text-foreground">
                Skipped. Some days are just days.
              </Text>
              <QuietAction
                label="Answer after all"
                icon="pencil"
                onPress={() => {
                  tick();
                  if (!isLive) resetTodaySample();
                }}
              />
            </GlassSheet>
          ) : bothAnswered ? (
            <RevealFlip3D>
              <View className="gap-3.5">
                {/* Side-by-side Revealed Answer Cards */}
              <View className="flex-row gap-3">
                <GlassSheet variant="elevated" className="flex-1 p-4" style={{ borderRadius: 20 }}>
                  <Text className="mb-1 text-[11px] font-semibold tracking-[1.4px] text-rose">
                    {selfName.toUpperCase()}
                  </Text>
                  <Text className="text-[15px] leading-6 text-foreground">{myAnswer}</Text>
                </GlassSheet>

                <GlassSheet variant="elevated" className="flex-1 p-4" style={{ borderRadius: 20 }}>
                  <Text className="mb-1 text-[11px] font-semibold tracking-[1.4px] text-marigold">
                    {partnerName.toUpperCase()}
                  </Text>
                  <Text className="text-[15px] leading-6 text-foreground">{partnerAnswer}</Text>
                </GlassSheet>
              </View>

              <View className="gap-2 pt-1">
                <Text className="text-[13px] text-muted-foreground">Leave a quiet feeling</Text>
                <WarmReactionBar
                  selected={myReaction}
                  onSelect={(reaction) => {
                    if (isLive && live.spaceId && liveQuestion && live.actions.reactToTodayAnswer) {
                      void live.actions
                        .reactToTodayAnswer({
                          spaceId: live.spaceId,
                          questionId: liveQuestion._id,
                          reaction,
                        })
                        .catch(() => {});
                    } else {
                      reactToToday(reaction);
                    }
                  }}
                />
              </View>

              <View className="flex-row flex-wrap items-center justify-between gap-2 pt-1">
                <QuietAction
                  label="Talk about this in Chat"
                  icon="bubble"
                  onPress={() => router.push("/(tabs)/chat")}
                />
                {!isLive && !isSaee ? (
                  <QuietAction
                    label="Edit answer"
                    onPress={() => {
                      setDraft(myAnswer ?? "");
                      resetTodaySample();
                    }}
                  />
                ) : null}
              </View>
            </View>
            </RevealFlip3D>
          ) : (
            <View className="gap-4">
              {/* Side-by-side Sealed Status Cards (Board 04) */}
              <View className="flex-row gap-3">
                <GlassSheet variant="subtle" className="flex-1 items-center gap-1.5 p-3.5" style={{ borderRadius: 20 }}>
                  <SymbolView
                    {...symbolProps(myAnswer ? "checkmark.circle.fill" : "lock.fill")}
                    size={18}
                    tintColor={myAnswer ? colors.marigold : colors.rose}
                  />
                  <Text className="text-[12.5px] font-semibold text-foreground">{selfName}</Text>
                  <Text className="text-center text-[11.5px] text-muted-foreground">
                    {myAnswer ? "Answered" : "Write yours to unlock"}
                  </Text>
                </GlassSheet>

                <GlassSheet variant="subtle" className="flex-1 items-center gap-1.5 p-3.5" style={{ borderRadius: 20 }}>
                  <SymbolView
                    {...symbolProps(partnerAlreadyAnswered ? "checkmark.circle.fill" : "lock.fill")}
                    size={18}
                    tintColor={partnerAlreadyAnswered ? colors.marigold : colors.rose}
                  />
                  <Text className="text-[12.5px] font-semibold text-foreground">{partnerName}</Text>
                  <Text className="text-center text-[11.5px] text-muted-foreground">
                    {partnerAlreadyAnswered ? "Sealed · Ready" : `Waiting for ${partnerName}`}
                  </Text>
                </GlassSheet>
              </View>

              <SoftInput
                multiline
                numberOfLines={4}
                value={draft}
                onChangeText={setDraft}
                placeholder="Write gently for the two of you..."
                style={{ minHeight: 108, textAlignVertical: "top" }}
              />
              <PrimaryAction
                label={myAnswer ? "Update answer" : "Save & unlock reveal"}
                disabled={!draft.trim()}
                onPress={() => void handleSubmit()}
              />
              <View className="items-center">
                <QuietAction label="Skip today — no guilt" onPress={handleSkip} />
              </View>
            </View>
          )}
        </UsCard>
      </Animated.View>

      {/* Private mood check-in pills */}
      <Animated.View entering={enter(2)} style={{ gap: 16 }}>
        <UsCard className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-[14px] font-semibold text-foreground">Mood check-in</Text>
            <Text className="text-[12px] text-muted-foreground">Private to you</Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {MOODS.map((m) => {
              const active = myMood === m;
              return (
                <GlassPill
                  key={m}
                  active={active}
                  accent={active}
                  onPress={() => {
                    if (isLive && live.spaceId && liveQuestion && live.actions.savePrivateMood) {
                      void live.actions
                        .savePrivateMood({
                          spaceId: live.spaceId,
                          questionId: liveQuestion._id,
                          privateMood: active ? undefined : m,
                        })
                        .catch(() => {});
                    } else {
                      setPrivateMood(active ? null : m);
                    }
                  }}
                  style={
                    active
                      ? { backgroundColor: "#E86A92", borderColor: "#E86A92" }
                      : undefined
                  }
                  className="min-h-[36px] px-3.5 py-1.5"
                >
                  <Text
                    className={`text-[13px] ${
                      active ? "font-semibold text-[#FFFFFF]" : "font-medium text-muted-foreground"
                    }`}
                  >
                    {m}
                  </Text>
                </GlassPill>
              );
            })}
          </View>
        </UsCard>

        {!isLive ? (
          <UsCard className="flex-row items-center justify-between gap-3">
            <View className="flex-1 pr-2">
              <Text className="text-[11px] font-semibold tracking-[1.4px] text-muted-foreground">
                OPTIONAL DAILY PHOTO PROMPT
              </Text>
              <Text className="mt-0.5 text-[14px] text-foreground">
                One quiet photo from your surroundings right now
              </Text>
            </View>
            <QuietAction
              label={state.dailyPhotoAdded ? "Attached" : "Add photo"}
              icon={state.dailyPhotoAdded ? "checkmark.circle" : "camera"}
              onPress={toggleDailyPhoto}
            />
          </UsCard>
        ) : null}
      </Animated.View>

      {/* Little Window preview */}
      <Animated.View entering={enter(2)}>
        <SectionHeading
          title="Little Window"
          action={
            <QuietAction
              label="Update"
              icon="camera"
              onPress={() => router.push("/little-window")}
            />
          }
        />
        <PhotoMoment
          previewKey={state.littlePhotoKey}
          title="Your latest window"
          subtitle={
            isLive
              ? liveMyWin?.caption || "Tap to share one quiet frame from today."
              : state.littleNote
                ? `${state.littleNote} · Expires: ${state.littleExpiry === "keep" ? "Kept in Memories" : state.littleExpiry}`
                : "Tap to share one quiet frame from today."
          }
          image={isLive && liveWinImg ? { uri: liveWinImg } : null}
          onPress={() => router.push("/little-window")}
        />
      </Animated.View>

      {/* Voluntary Presence Editor */}
      <Animated.View entering={enter(3)}>
        <SectionHeading title="Presence" />
        <UsCard className="gap-3.5">
          <View className="flex-row items-center gap-2">
            <SoftDot status={currentPresenceStatus} />
            <Text className="text-[15px] font-semibold text-foreground">
              Currently: {currentPresenceStatus}
            </Text>
          </View>
          <Text className="text-[13px] leading-5 text-muted-foreground">
            Voluntary availability you choose to share — never location tracking or inferred activity.
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {PRESENCE_OPTIONS.map((option) => {
              const active = currentPresenceStatus === option;
              return (
                <GlassPill
                  key={option}
                  active={active}
                  accent={active}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    const hours =
                      presenceExpiryLocal === "2h"
                        ? 2
                        : presenceExpiryLocal === "tonight"
                          ? 6
                          : undefined;
                    if (isLive && live.spaceId && live.actions.updatePresence) {
                      void live.actions
                        .updatePresence({
                          spaceId: live.spaceId,
                          status: option,
                          note: presenceNoteDraft,
                          expiresInHours: hours,
                        })
                        .catch(() => {});
                    } else {
                      setPresence(option, presenceNoteDraft, presenceExpiryLocal);
                    }
                  }}
                  className="min-h-[38px] px-3.5 py-1.5"
                >
                  <Text
                    className={`text-[13px] ${
                      active ? "font-semibold text-foreground" : "text-foreground"
                    }`}
                  >
                    {option}
                  </Text>
                </GlassPill>
              );
            })}
          </View>

          <SoftInput
            value={presenceNoteDraft}
            onChangeText={(val) => {
              setPresenceNoteDraft(val);
              if (!isLive) setPresence(state.presenceStatus, val, presenceExpiryLocal);
            }}
            placeholder="Optional soft note (e.g. Free after 7 pm)"
          />

          <View className="flex-row flex-wrap gap-2">
            {(["2h", "tonight", "none"] as const).map((exp) => (
              <GlassPill
                key={exp}
                active={presenceExpiryLocal === exp}
                onPress={() => {
                  setPresenceExpiryLocal(exp);
                  if (!isLive) setPresence(state.presenceStatus, presenceNoteDraft, exp);
                }}
                className="min-h-[34px] px-3 py-1"
              >
                <Text className="text-[12px] text-foreground">
                  {exp === "2h" ? "Expires in 2h" : exp === "tonight" ? "Until tonight" : "No auto-expiry"}
                </Text>
              </GlassPill>
            ))}
          </View>

          {currentPresenceStatus === "Up for a call" ? (
            <GlassSheet variant="accent" className="mt-1 flex-row items-center justify-between px-4 py-3" style={{ borderRadius: 18 }}>
              <Text className="flex-1 pr-2 text-[13px] text-foreground">
                Start a private audio or video call directly inside Us.
              </Text>
              <QuietAction
                label="Call"
                icon="phone"
                onPress={() => router.push("/calls/outgoing?mode=audio")}
              />
            </GlassSheet>
          ) : null}
        </UsCard>
      </Animated.View>

      {/* Custom prompt + Answer history */}
      <Animated.View entering={enter(4)}>
        <SectionHeading
          title="Question library"
          action={
            <QuietAction
              label={showCustomForm ? "Close" : "Add prompt"}
              icon="plus.circle"
              onPress={() => setShowCustomForm((v) => !v)}
            />
          }
        />
        {showCustomForm ? (
          <UsCard className="mb-4 gap-3">
            <Text className="text-[14px] text-muted-foreground">
              Write a question for today or a future morning (English, Hindi, or Hinglish).
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <GlassPill
                  key={cat}
                  active={customCategory === cat}
                  accent={customCategory === cat}
                  onPress={() => setCustomCategory(cat)}
                  className="min-h-[34px] px-3 py-1"
                >
                  <Text className="text-[12px] font-medium capitalize text-foreground">{cat}</Text>
                </GlassPill>
              ))}
            </View>
            <SoftInput
              value={customPromptText}
              onChangeText={setCustomPromptText}
              placeholder="Ask something only the two of you would think of..."
            />
            <PrimaryAction
              label="Save to queue"
              disabled={!customPromptText.trim()}
              onPress={() => {
                if (isLive && live.spaceId && live.actions.addCustomPrompt) {
                  void live.actions
                    .addCustomPrompt({
                      spaceId: live.spaceId,
                      prompt: customPromptText,
                      category: customCategory,
                      dateKey: new Date().toISOString().slice(0, 10),
                    })
                    .catch(() => {});
                } else {
                  addCustomPrompt(customPromptText, customCategory);
                }
                setCustomPromptText("");
                setShowCustomForm(false);
                success();
              }}
            />
          </UsCard>
        ) : null}

        <SectionHeading title="Answer history" />
        {isLive ? (
          historyPaginated.results.length === 0 ? (
            <EmptyInvitation
              title="No past questions yet"
              message="Each day you answer together settles gently into your shared history."
            />
          ) : (
            <View className="gap-3">
              {historyPaginated.results.map((row) => (
                <UsCard key={row.question._id}>
                  <View className="mb-2 flex-row items-center justify-between">
                    <Text className="text-[11px] font-semibold tracking-[1.4px] text-rose" style={tabularNums}>
                      {row.question.dateKey.toUpperCase()} · {row.question.category.toUpperCase()}
                    </Text>
                    <SymbolView
                      {...symbolProps(row.revealed ? "checkmark.circle.fill" : "moon")}
                      size={16}
                      tintColor={row.revealed ? colors.marigold : colors.mutedForeground}
                    />
                  </View>
                  <Text className="mb-3 font-display text-[19px] leading-6 text-foreground">
                    {row.question.prompt}
                  </Text>
                  {!row.revealed ? (
                    <Text className="text-[14px] italic text-muted-foreground">
                      Waiting for both answers or skipped gently.
                    </Text>
                  ) : (
                    <View className="gap-2">
                      {row.answers.map((ans, idx) => (
                        <View key={ans.authorId}>
                          {idx > 0 ? <PaperDivider /> : null}
                          <Text className="text-[14px] leading-5 text-foreground">
                            <Text className="font-semibold">
                              {ans.authorId === live.userId ? live.selfName : live.partnerName}:{" "}
                            </Text>
                            {ans.skipped ? "Skipped" : ans.body}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </UsCard>
              ))}
              {historyPaginated.status === "CanLoadMore" ? (
                <QuietAction label="Load earlier days" onPress={() => historyPaginated.loadMore(20)} />
              ) : null}
            </View>
          )
        ) : state.pastDays.length === 0 ? (
          <EmptyInvitation
            title="No past questions yet"
            message="Each day you answer together settles gently into your shared history."
          />
        ) : (
          <View className="gap-3">
            {state.pastDays.map((day) => (
              <UsCard key={day.id}>
                <View className="mb-2 flex-row items-center justify-between">
                  <Text className="text-[11px] font-semibold tracking-[1.4px] text-rose" style={tabularNums}>
                    {day.dateLabel.toUpperCase()} · {day.category.toUpperCase()}
                  </Text>
                  <SymbolView
                    {...symbolProps(day.skipped ? "moon" : "checkmark.circle.fill")}
                    size={16}
                    tintColor={day.skipped ? colors.mutedForeground : colors.marigold}
                  />
                </View>
                <Text className="mb-3 font-display text-[19px] leading-6 text-foreground">
                  {day.prompt}
                </Text>
                {day.skipped ? (
                  <Text className="text-[14px] italic text-muted-foreground">
                    Skipped. Some days are just days.
                  </Text>
                ) : (
                  <View className="gap-2">
                    <Text className="text-[14px] leading-5 text-foreground">
                      <Text className="font-semibold">Saee: </Text>
                      {day.saeeAnswer}
                    </Text>
                    <PaperDivider />
                    <Text className="text-[14px] leading-5 text-foreground">
                      <Text className="font-semibold">Manthan: </Text>
                      {day.manthanAnswer}
                    </Text>
                  </View>
                )}
              </UsCard>
            ))}
          </View>
        )}
      </Animated.View>
    </PaperPage>
  );
}
