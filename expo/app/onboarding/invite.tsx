import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  AppBack,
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

function LiveInviteSection({ spaceId }: { spaceId: Id<"spaces"> }) {
  const createInvite = useMutation(api.spaces.createInvitation);
  const revokeInvite = useMutation(api.spaces.revokeInvitation);
  const invites = useQuery(api.spaces.listInvitations, { spaceId });

  const [freshCode, setFreshCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreate = async () => {
    setErrorMsg(null);
    try {
      const res = await createInvite({ spaceId });
      setFreshCode(res.rawCode);
      success();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not create invite.");
    }
  };

  return (
    <UsCard className="mb-5 gap-3">
      <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
        LIVE SINGLE-USE INVITE (HASHED ON SERVER)
      </Text>

      {freshCode ? (
        <View className="rounded-control bg-secondary px-4 py-3">
          <Text className="font-display text-[20px] tracking-[1.5px] text-foreground">
            {freshCode}
          </Text>
          <Text className="mt-1 text-[12px] text-muted-foreground">
            Shown once — share privately with Saee. Only the SHA-256 hash is stored.
          </Text>
        </View>
      ) : null}

      {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}

      <PrimaryAction label="Generate single-use invite" onPress={handleCreate} />

      {(invites ?? []).map((inv) => (
        <View
          key={inv._id}
          className="flex-row items-center justify-between rounded-control bg-muted px-3.5 py-2.5"
        >
          <Text className="text-[13px] text-foreground">
            Status: <Text className="font-semibold capitalize">{inv.status}</Text>
          </Text>
          {inv.status === "pending" ? (
            <QuietAction
              label="Revoke"
              onPress={() => void revokeInvite({ spaceId, invitationId: inv._id })}
            />
          ) : null}
        </View>
      ))}
    </UsCard>
  );
}

export default function InviteAndPersonalizeScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const { state, updatePersonalization } = useDemo();

  const [inviteCode, setInviteCode] = useState("US-7K9P-2912");
  const [inviteRevoked, setInviteRevoked] = useState(false);
  const [sharedSong, setSharedSong] = useState(state.personalization.sharedSong);
  const [dateLabel, setDateLabel] = useState(state.personalization.importantDateLabel);
  const [insideJoke, setInsideJoke] = useState(state.personalization.insideJokePrompt);

  const liveSpaceId = live.spaceData?.space?._id;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Two-member boundary"
        title="Invite & co-design"
        detail="Two people only, enforced on the server. Invites are random, SHA-256 hashed, single-use, expiring, and revocable."
      />

      {liveSpaceId ? (
        <LiveInviteSection spaceId={liveSpaceId} />
      ) : (
        <UsCard className="mb-5 gap-3">
          <Text className="text-[12px] font-semibold tracking-[1.2px] text-muted-foreground">
            SINGLE-USE INVITE TOKEN (PREVIEW)
          </Text>
          <View className="rounded-control bg-muted px-4 py-3">
            <Text className="font-display text-[22px] tracking-[2px] text-foreground">
              {inviteRevoked ? "Revoked" : inviteCode}
            </Text>
            <Text className="mt-1 text-[13px] text-muted-foreground">
              {inviteRevoked
                ? "This token can no longer be redeemed."
                : "Expires in 7 days · 1 of 2 seats remaining · Server-checked"}
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <QuietAction
              label="Generate fresh token"
              icon="arrow.clockwise"
              onPress={() => {
                tick();
                setInviteRevoked(false);
                setInviteCode(`US-${Math.random().toString(36).slice(2, 6).toUpperCase()}-2912`);
              }}
            />
            <QuietAction
              label={inviteRevoked ? "Token revoked" : "Revoke"}
              icon="xmark.circle"
              onPress={() => {
                tick();
                setInviteRevoked(true);
              }}
            />
          </View>
        </UsCard>
      )}

      <SectionHeading title="Personalize together (Master Plan p. 19)" />
      <UsCard className="gap-4">
        <Text className="text-[13px] text-muted-foreground">
          Her favourite accent option
        </Text>
        <View className="flex-row gap-2">
          {(["marigold", "rose"] as const).map((accent) => {
            const active = state.personalization.accentPreference === accent;
            return (
              <Pressable
                key={accent}
                onPress={() => {
                  tick();
                  updatePersonalization({ accentPreference: accent });
                }}
                className={`flex-1 items-center rounded-control py-2.5 ${
                  active ? "bg-primary" : "bg-muted"
                }`}
              >
                <Text
                  className={`text-[14px] font-semibold capitalize ${
                    active ? "text-primary-foreground" : "text-foreground"
                  }`}
                >
                  {accent === "marigold" ? "Warm Marigold" : "Soft Rose"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="gap-1.5">
          <Text className="text-[13px] text-muted-foreground">A song that is “theirs”</Text>
          <SoftInput value={sharedSong} onChangeText={setSharedSong} />
        </View>

        <View className="gap-1.5">
          <Text className="text-[13px] text-muted-foreground">An important date for your first countdown</Text>
          <SoftInput value={dateLabel} onChangeText={setDateLabel} />
        </View>

        <View className="gap-1.5">
          <Text className="text-[13px] text-muted-foreground">An inside-joke prompt for the library</Text>
          <SoftInput
            multiline
            value={insideJoke}
            onChangeText={setInsideJoke}
            style={{ minHeight: 72, textAlignVertical: "top" }}
          />
        </View>

        <PrimaryAction
          label="Save co-design notes"
          onPress={() => {
            updatePersonalization({
              sharedSong,
              importantDateLabel: dateLabel,
              insideJokePrompt: insideJoke,
            });
            success();
            router.back();
          }}
        />
      </UsCard>
    </PaperPage>
  );
}
