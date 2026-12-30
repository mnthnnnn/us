import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";

import { GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { TwoCirclesMerge } from "@/features/motion-primitives";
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
import { success, tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

type GameModeKey =
  | "know_me"
  | "guess_answer"
  | "more_likely"
  | "complete_sentence"
  | "memory_quiz"
  | "custom_prompt";

const GAME_MODES: {
  key: GameModeKey;
  label: string;
  hint: string;
  starterPrompt: string;
  starterOptions?: string[];
}[] = [
  {
    key: "know_me",
    label: "How well do you know me",
    hint: "Small truths without keeping score",
    starterPrompt: "Which small morning ritual immediately settles my mood?",
    starterOptions: ["Warm chai in peace", "Five minutes of quiet music", "Step onto the balcony"],
  },
  {
    key: "guess_answer",
    label: "Guess my answer",
    hint: "Answer separately, reveal together",
    starterPrompt: "If we walked into a bakery at 5 pm, what would we leave with?",
    starterOptions: ["Cardamom chai & butter toast", "Cinnamon bun & coffee", "Almond croissant"],
  },
  {
    key: "more_likely",
    label: "Who is more likely to",
    hint: "Playful and kind, never competitive",
    starterPrompt: "Who is more likely to take a photo of the sky before sitting down to eat?",
    starterOptions: ["Manthan", "Saee", "Both of us at once"],
  },
  {
    key: "complete_sentence",
    label: "Complete the sentence",
    hint: "Finish the line in your own words",
    starterPrompt: "An ordinary Sunday with us is never complete without...",
  },
  {
    key: "memory_quiz",
    label: "Memory quiz",
    hint: "Gentle prompts drawn from your kept memories",
    starterPrompt: "What quiet detail stands out most from our recent shared memory?",
  },
  {
    key: "custom_prompt",
    label: "Custom prompts",
    hint: "Write any prompt for the two of you",
    starterPrompt: "What song or place feels most like us right now?",
  },
];

export default function MiniGamesScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;

  const gameData = useQuery(
    api.us.listGameSessions,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const createPrompt = useMutation(api.us.createGamePrompt);
  const submitAnswer = useMutation(api.us.submitGameAnswer);
  const updateState = useMutation(api.us.updateGameSessionState);

  const [selectedMode, setSelectedMode] = useState<GameModeKey>("know_me");
  const [customPromptDraft, setCustomPromptDraft] = useState("");
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [previewAnswer, setPreviewAnswer] = useState("");

  const activeModeMeta = useMemo(
    () => GAME_MODES.find((m) => m.key === selectedMode) ?? GAME_MODES[0]!,
    [selectedMode],
  );

  const dynamicMemoryPrompt = useMemo(() => {
    const seed = gameData?.memoryQuizSeed?.[0];
    if (!seed) return activeModeMeta.starterPrompt;
    return `Remember “${seed.title}”${seed.placeLabel ? ` (${seed.placeLabel})` : ""}? What small moment from that day still makes you smile?`;
  }, [activeModeMeta.starterPrompt, gameData?.memoryQuizSeed]);

  const handleStartLiveGame = async () => {
    if (!live.spaceId) return;
    const promptToUse =
      selectedMode === "custom_prompt" && customPromptDraft.trim()
        ? customPromptDraft.trim()
        : selectedMode === "memory_quiz"
          ? dynamicMemoryPrompt
          : activeModeMeta.starterPrompt;

    await createPrompt({
      spaceId: live.spaceId,
      kind: selectedMode,
      prompt: promptToUse,
      options: activeModeMeta.starterOptions,
    });
    if (selectedMode === "custom_prompt") setCustomPromptDraft("");
    success();
  };

  return (
    <PaperPage tone="dawn">
      <AppBack />
      <PageTitle
        eyebrow="Mini games for two · all 6 modes"
        title="Playful, never competitive"
        detail="One prompt at a time. Answers stay sealed on the server until both answer — no leaderboards, no scores."
      />

      <View className="mb-3 flex-row flex-wrap gap-2.5">
        <QuietAction
          label="Open Gratitude Jar"
          icon="sparkles"
          onPress={() => router.push("/us/gratitude")}
        />
      </View>

      <SectionHeading title="Choose a mode" />
      <View className="mb-5 flex-row flex-wrap gap-2">
        {GAME_MODES.map((m) => {
          const active = selectedMode === m.key;
          return (
            <GlassPill
              key={m.key}
              active={active}
              accent={active}
              onPress={() => {
                setSelectedMode(m.key);
                setPreviewAnswer("");
              }}
              className="min-h-[38px] px-3.5 py-2"
            >
              <Text
                className={`text-[13px] ${
                  active ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {m.label}
              </Text>
            </GlassPill>
          );
        })}
      </View>

      <UsCard hero variant="accent" className="mb-6 gap-4">
        <Text className="text-[11px] font-semibold tracking-[1.4px] text-marigold">
          {activeModeMeta.label.toUpperCase()}
        </Text>
        <Text className="text-[14px] leading-5 text-muted-foreground">{activeModeMeta.hint}</Text>

        {selectedMode === "custom_prompt" ? (
          <SoftInput
            value={customPromptDraft}
            onChangeText={setCustomPromptDraft}
            placeholder="Write a prompt for the two of you..."
          />
        ) : (
          <Text className="font-display text-[22px] leading-7 text-foreground">
            {isLive && selectedMode === "memory_quiz"
              ? dynamicMemoryPrompt
              : activeModeMeta.starterPrompt}
          </Text>
        )}

        {isLive ? (
          <PrimaryAction
            label="Start this two-player round"
            disabled={selectedMode === "custom_prompt" && !customPromptDraft.trim()}
            onPress={() => void handleStartLiveGame().catch(() => {})}
          />
        ) : (
          <>
            {activeModeMeta.starterOptions ? (
              <View className="gap-2.5">
                {activeModeMeta.starterOptions.map((opt) => (
                  <GlassPill
                    key={opt}
                    active={previewAnswer === opt}
                    accent={previewAnswer === opt}
                    onPress={() => {
                      success();
                      setPreviewAnswer(opt);
                    }}
                    className="justify-start rounded-control px-4 py-3"
                  >
                    <Text className="text-[15px] font-medium text-foreground">{opt}</Text>
                  </GlassPill>
                ))}
              </View>
            ) : (
              <SoftInput
                value={previewAnswer}
                onChangeText={setPreviewAnswer}
                placeholder="Write your gentle answer..."
              />
            )}
            {previewAnswer ? (
              <Text className="text-[13px] text-muted-foreground">
                Preview answer saved locally. Sign into your live Convex space to play together in real time.
              </Text>
            ) : null}
          </>
        )}
      </UsCard>

      {isLive ? (
        <>
          <SectionHeading title="Your rounds together" />
          {(gameData?.sessions ?? []).length === 0 ? (
            <EmptyInvitation
              title="Start any gentle game above"
              message="Your answers reveal together as soon as you have both responded."
            />
          ) : (
            <View className="gap-4">
              {(gameData?.sessions ?? []).map((session) => {
                const modeTitle =
                  GAME_MODES.find((m) => m.key === session.kind)?.label ?? session.kind;
                const revealed = session.state === "revealed" || session.state === "completed";
                const draft = answerDrafts[session._id] ?? session.myAnswer ?? "";

                return (
                  <UsCard key={session._id} className="gap-3">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-[11px] font-semibold tracking-[1.3px] text-rose">
                        {modeTitle.toUpperCase()} · {session.state.toUpperCase()}
                      </Text>
                      <TwoCirclesMerge merged={revealed} size={30} />
                    </View>

                    <Text className="font-display text-[20px] leading-7 text-foreground">
                      {session.prompt}
                    </Text>

                    {revealed ? (
                      <View className="gap-2">
                        {session.answers.map((ans) => (
                          <GlassSheet key={ans.userId} variant="subtle" className="px-4 py-3" style={{ borderRadius: 16 }}>
                            <Text className="mb-0.5 text-[11px] font-semibold text-marigold">
                              {ans.userId === live.userId
                                ? live.selfName.toUpperCase()
                                : live.partnerName.toUpperCase()}
                            </Text>
                            <Text className="text-[15px] leading-6 text-foreground">{ans.body}</Text>
                          </GlassSheet>
                        ))}
                        {session.state !== "completed" && live.spaceId ? (
                          <QuietAction
                            label="Keep as light keepsake"
                            icon="checkmark.circle"
                            onPress={() => {
                              if (!live.spaceId) return;
                              success();
                              void updateState({
                                spaceId: live.spaceId,
                                sessionId: session._id,
                                state: "completed",
                              }).catch(() => {});
                            }}
                          />
                        ) : null}
                      </View>
                    ) : (
                      <View className="gap-3">
                        <Text className="text-[13px] text-muted-foreground">
                          {session.partnerAnswered
                            ? `${live.partnerName} answered. Yours reveals both.`
                            : session.myAnswer
                              ? `Your answer is sealed gently until ${live.partnerName} replies.`
                              : "Both answers reveal together."}
                        </Text>

                        {session.options.length > 0 ? (
                          <View className="gap-2">
                            {session.options.map((opt) => {
                              const picked = draft === opt;
                              return (
                                <GlassPill
                                  key={opt}
                                  active={picked}
                                  accent={picked}
                                  onPress={() => {
                                    if (!live.spaceId) return;
                                    success();
                                    setAnswerDrafts((p) => ({ ...p, [session._id]: opt }));
                                    void submitAnswer({
                                      spaceId: live.spaceId,
                                      sessionId: session._id,
                                      body: opt,
                                    }).catch(() => {});
                                  }}
                                  className="justify-start rounded-control px-4 py-2.5"
                                >
                                  <Text className="text-[14px] font-medium text-foreground">
                                    {opt}
                                  </Text>
                                </GlassPill>
                              );
                            })}
                          </View>
                        ) : (
                          <View className="gap-2">
                            <SoftInput
                              value={draft}
                              onChangeText={(t) =>
                                setAnswerDrafts((p) => ({ ...p, [session._id]: t }))
                              }
                              placeholder="Write gently..."
                            />
                            <PrimaryAction
                              label={session.myAnswer ? "Update answer" : "Save answer"}
                              disabled={!draft.trim()}
                              onPress={() => {
                                if (!live.spaceId || !draft.trim()) return;
                                success();
                                void submitAnswer({
                                  spaceId: live.spaceId,
                                  sessionId: session._id,
                                  body: draft.trim(),
                                }).catch(() => {});
                              }}
                            />
                          </View>
                        )}

                        {live.spaceId ? (
                          <QuietAction
                            label={
                              session.state === "paused"
                                ? "Resume anytime"
                                : "Rest this game (no nagging)"
                            }
                            onPress={() => {
                              if (!live.spaceId) return;
                              tick();
                              void updateState({
                                spaceId: live.spaceId,
                                sessionId: session._id,
                                state: session.state === "paused" ? "waiting" : "paused",
                              }).catch(() => {});
                            }}
                          />
                        ) : null}
                      </View>
                    )}
                  </UsCard>
                );
              })}
            </View>
          )}
        </>
      ) : null}
    </PaperPage>
  );
}
