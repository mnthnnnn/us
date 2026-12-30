import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PairMark,
  PageTitle,
  PaperPage,
  PrimaryAction,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

export default function YearInReviewScreen() {
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();

  const liveReview = useQuery(
    api.us.getYearInReview,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const updateReview = useMutation(api.us.updateYearInReview);

  const [previewOptIn, setPreviewOptIn] = useState(true);
  const [previewExcludedIds, setPreviewExcludedIds] = useState<string[]>([]);

  const optIn = isLive ? liveReview?.optedIn ?? true : previewOptIn;
  const namesHeader = isLive ? `${live.selfName} & ${live.partnerName}` : "Manthan & Saee";

  const memoriesCount = isLive
    ? liveReview?.counts.memories ?? 0
    : state.memories.length - previewExcludedIds.length;
  const openedLettersCount = isLive
    ? liveReview?.counts.openedLetters ?? 0
    : state.letters.filter((l) => l.status === "opened").length;
  const gratitudeCount = isLive
    ? liveReview?.counts.gratitude ?? 0
    : state.gratitudeNotes.length;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow={`Year in review · ${liveReview?.year ?? new Date().getFullYear()}`}
        title="A quiet keepsake book"
        detail="Opt-in, preview-first, exclude anything before finalising. Private by default, never posted outside Us."
      />

      <UsCard className="mb-5 gap-3">
        <Toggle
          label="Include me in Year in Review"
          detail="Never generated or shared automatically"
          value={optIn}
          onChange={(v) => {
            tick();
            if (isLive && live.spaceId) {
              void updateReview({ spaceId: live.spaceId, optIn: v }).catch(() => {});
            } else {
              setPreviewOptIn(v);
            }
          }}
        />
      </UsCard>

      {optIn ? (
        <>
          <UsCard hero className="mb-5 items-center py-7">
            <PairMark size={44} />
            <Text className="mt-4 text-center font-display text-[24px] leading-8 text-foreground">
              {namesHeader}
            </Text>
            {memoriesCount + openedLettersCount + gratitudeCount === 0 ? (
              <Text className="mt-2 text-center text-[15px] leading-6 text-muted-foreground">
                Your story is still being written — add memories, letters, or gratitude notes whenever you like.
              </Text>
            ) : (
              <Text className="mt-2 text-center text-[15px] leading-6 text-muted-foreground">
                {memoriesCount} memories · {openedLettersCount} opened letters · {gratitudeCount} gratitude notes
              </Text>
            )}
          </UsCard>

          <SectionHeading title="Preview & exclude before finalising" />
          <UsCard className="mb-5 gap-3">
            {isLive ? (
              (liveReview?.memories ?? []).length === 0 ? (
                <Text className="text-[14px] text-muted-foreground">
                  No memories yet to include or exclude.
                </Text>
              ) : (
                (liveReview?.memories ?? []).map((m) => (
                  <Toggle
                    key={m._id}
                    label={m.title}
                    detail={new Date(m.takenAt).toLocaleDateString()}
                    value={m.included}
                    onChange={() => {
                      if (!live.spaceId) return;
                      tick();
                      void updateReview({
                        spaceId: live.spaceId,
                        toggleExcludeId: m._id,
                      }).catch(() => {});
                    }}
                  />
                ))
              )
            ) : (
              state.memories.map((m) => {
                const included = !previewExcludedIds.includes(m.id);
                return (
                  <Toggle
                    key={m.id}
                    label={m.title}
                    detail={m.dateLabel}
                    value={included}
                    onChange={() => {
                      tick();
                      setPreviewExcludedIds((prev) =>
                        prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                      );
                    }}
                  />
                );
              })
            )}
          </UsCard>

          {isLive && live.spaceId ? (
            <PrimaryAction
              label={liveReview?.finalisedAt ? "Recap locked as keepsake" : "Finalise Year in Review"}
              disabled={Boolean(liveReview?.finalisedAt)}
              onPress={() => {
                if (!live.spaceId) return;
                success();
                void updateReview({ spaceId: live.spaceId, finalise: true }).catch(() => {});
              }}
            />
          ) : null}
        </>
      ) : (
        <UsCard>
          <Text className="text-[15px] leading-6 text-muted-foreground">
            Year in Review is paused for your view. Your memories remain intact on your shelf.
          </Text>
        </UsCard>
      )}
    </PaperPage>
  );
}
