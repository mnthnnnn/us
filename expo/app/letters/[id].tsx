import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";

import { DuskPhotoFrame } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RevealFlip3D, WaxSealUnlock } from "@/features/motion-primitives";
import { type WarmReaction } from "@/features/sample-data";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  QuietAction,
  UsCard,
  WarmReactionBar,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

export default function LetterDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { state, openLetter } = useDemo();

  const liveLetter = useQuery(
    api.letters.getLetter,
    live.isLive && live.spaceId && id ? { spaceId: live.spaceId, letterId: id as Id<"letters"> } : "skip",
  );
  const cancelLetter = useMutation(api.letters.cancelLetter);
  const openUnlockedLetter = useMutation(api.letters.openUnlockedLetter);

  const sampleLetter = !live.isLive ? state.letters.find((l) => l.id === id) : undefined;
  const [reaction, setReaction] = useState<WarmReaction | null>(null);
  const [justUnlocked, setJustUnlocked] = useState(false);

  const unlockedMediaKeys = useMemo(() => {
    if (!liveLetter || ("sealed" in liveLetter && liveLetter.sealed)) return [];
    return "mediaR2Keys" in liveLetter ? liveLetter.mediaR2Keys ?? [] : [];
  }, [liveLetter]);
  const unlockedMediaUrls = useR2Urls(live.spaceId, unlockedMediaKeys);

  if (live.isLive) {
    if (liveLetter === undefined) {
      return (
        <PaperPage>
          <AppBack />
          <PageTitle eyebrow="Letters" title="Opening envelope..." />
        </PaperPage>
      );
    }

    if (!liveLetter) {
      return (
        <PaperPage>
          <AppBack />
          <EmptyInvitation
            title="Letter not found"
            message="This letter may have been cancelled."
            actionLabel="Back to Letters"
            onAction={() => router.replace("/(tabs)/letters")}
          />
        </PaperPage>
      );
    }

    const fromName = liveLetter.authorId === live.userId ? live.selfName : live.partnerName;
    const isAuthor = liveLetter.authorId === live.userId;
    const isServerSealed = "sealed" in liveLetter ? Boolean(liveLetter.sealed) : false;
    const letterTitle = isServerSealed
      ? "Sealed envelope"
      : ("title" in liveLetter ? liveLetter.title : undefined) ?? "Letter";
    const letterBody = !isServerSealed && "body" in liveLetter ? liveLetter.body : "";
    const isTimeReadyToUnseal =
      liveLetter.status === "sealed" && liveLetter.unlockAt <= Date.now() && !justUnlocked;
    const isSealed = isServerSealed || (liveLetter.status === "sealed" && liveLetter.unlockAt > Date.now());

    return (
      <PaperPage>
        <AppBack />
        <PageTitle
          eyebrow={`From ${fromName} · ${liveLetter.timezone}`}
          title={letterTitle}
        />

        {isSealed ? (
          <UsCard hero className="items-center gap-4 py-8">
            <View className="h-14 w-14 items-center justify-center rounded-full bg-muted">
              <SymbolView {...symbolProps("lock")} size={24} tintColor={colors.foreground} />
            </View>
            <Text className="text-center font-display text-[22px] leading-7 text-foreground">
              Sealed until {new Date(liveLetter.unlockAt).toLocaleString()}
            </Text>
            <Text className="max-w-[300px] text-center text-[15px] leading-6 text-muted-foreground">
              Nothing inside is returned by the server, cached, or indexed in search until unlock time arrives on Convex.
            </Text>
            {isAuthor && live.spaceId ? (
              <QuietAction
                label="Cancel before unlock"
                icon="xmark.circle"
                onPress={() => {
                  if (!live.spaceId) return;
                  success();
                  void cancelLetter({ spaceId: live.spaceId, letterId: liveLetter._id }).then(() =>
                    router.back(),
                  );
                }}
              />
            ) : null}
          </UsCard>
        ) : isTimeReadyToUnseal ? (
          <WaxSealUnlock
            unlocked={justUnlocked}
            onUnlock={() => {
              setJustUnlocked(true);
              if (live.spaceId) {
                void openUnlockedLetter({ spaceId: live.spaceId, letterId: liveLetter._id }).catch(
                  () => {},
                );
              }
            }}
          />
        ) : (
          <RevealFlip3D>
            <UsCard hero className="gap-5 py-7">
              <Text className="font-display text-[20px] leading-[32px] text-foreground">
                {letterBody}
              </Text>
              {unlockedMediaKeys.map((key) => {
                const uri = unlockedMediaUrls[key];
                if (!uri) return null;
                return (
                  <DuskPhotoFrame
                    key={key}
                    source={{ uri }}
                    style={{ height: 220, borderRadius: 20 }}
                  />
                );
              })}
              <Text className="font-display-italic text-[17px] text-muted-foreground">
                — {fromName}
              </Text>

              <View className="gap-2 pt-2">
                <Text className="text-[13px] text-muted-foreground">Leave a gentle feeling</Text>
                <WarmReactionBar selected={reaction} onSelect={setReaction} />
              </View>

              <QuietAction
                label="Reply in Chat"
                icon="bubble"
                onPress={() => router.push("/(tabs)/chat")}
              />
            </UsCard>
          </RevealFlip3D>
        )}
      </PaperPage>
    );
  }

  if (!sampleLetter) {
    return (
      <PaperPage>
        <AppBack />
        <EmptyInvitation
          title="Letter not found"
          message="This note may have been cleared with sample examples."
          actionLabel="Back to Letters"
          onAction={() => router.replace("/(tabs)/letters")}
        />
      </PaperPage>
    );
  }

  const isSealed = sampleLetter.status === "sealed";
  const isReady = sampleLetter.status === "ready" && !justUnlocked;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow={`From ${sampleLetter.from} · ${sampleLetter.unlockLabel}`}
        title={sampleLetter.title}
      />

      {isSealed ? (
        <UsCard hero className="items-center py-8">
          <View className="mb-4 h-14 w-14 items-center justify-center rounded-full bg-muted">
            <SymbolView {...symbolProps("lock")} size={24} tintColor={colors.foreground} />
          </View>
          <Text className="mb-2 text-center font-display text-[22px] leading-7 text-foreground">
            Sealed until unlock
          </Text>
          <Text className="max-w-[300px] text-center text-[15px] leading-6 text-muted-foreground">
            Nothing inside is previewed, cached, or indexed in search until the server unlock time arrives.
          </Text>
        </UsCard>
      ) : isReady ? (
        <WaxSealUnlock
          unlocked={justUnlocked}
          onUnlock={() => {
            setJustUnlocked(true);
            openLetter(sampleLetter.id);
          }}
        />
      ) : (
        <RevealFlip3D>
          <UsCard hero className="gap-5 py-7">
            <Text className="font-display text-[20px] leading-[32px] text-foreground">
              {sampleLetter.body}
            </Text>
            <Text className="font-display-italic text-[17px] text-muted-foreground">
              — {sampleLetter.from}
            </Text>

            <View className="gap-2 pt-2">
              <Text className="text-[13px] text-muted-foreground">Leave a gentle feeling</Text>
              <WarmReactionBar selected={reaction} onSelect={setReaction} />
            </View>

            <QuietAction
              label="Reply in Chat"
              icon="bubble"
              onPress={() => router.push("/(tabs)/chat")}
            />
          </UsCard>
        </RevealFlip3D>
      )}
    </PaperPage>
  );
}
