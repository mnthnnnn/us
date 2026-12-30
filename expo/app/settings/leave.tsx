import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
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
import { success, tick } from "@/lib/haptics";
import { useLiveUs } from "@/lib/useLiveUs";

export default function PauseDisconnectDeleteScreen() {
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { signOut } = useAuthActions();
  const setPauseState = useMutation(api.spaces.setPauseState);
  const disconnectSpace = useMutation(api.spaces.disconnectSpace);
  const deleteMembership = useMutation(api.spaces.deleteMyMembership);

  const { state, toggleQuietPause, setDisconnected } = useDemo();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletedPreview, setDeletedPreview] = useState(false);

  const isPaused = isLive ? live.spaceData?.space?.status === "paused" : state.quietPause;
  const isDisconnected = isLive
    ? live.spaceData?.space?.status === "disconnected"
    : state.disconnected;

  return (
    <PaperPage>
      <AppBack />
      <PageTitle
        eyebrow="Dignity for both"
        title="Pause, disconnect or delete"
        detail="Either person can pause or leave unilaterally — no permission needed, no guilt copy, and consequences stated plainly in advance."
      />

      <SectionHeading title="1. Quiet pause" />
      <UsCard className="mb-4 gap-3">
        <Toggle
          label="Quiet mode (Pause)"
          detail="Silences all nudges and presence updates. All memories and letters remain intact."
          value={isPaused}
          onChange={(v) => {
            tick();
            if (isLive && live.spaceId) {
              void setPauseState({ spaceId: live.spaceId, paused: v }).catch(() => {});
            } else {
              toggleQuietPause();
            }
          }}
        />
        {isPaused ? (
          <View className="rounded-control bg-secondary px-4 py-3">
            <Text className="text-[14px] text-foreground">
              Quiet mode is on. Nothing will nudge you.
            </Text>
          </View>
        ) : null}
      </UsCard>

      <SectionHeading title="2. Disconnect space" />
      <UsCard className="mb-4 gap-3">
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Each person keeps an export of the shared memories. Scheduled letters are cancelled. Presence and live access end immediately.
        </Text>
        <QuietAction
          label="Export your memories first"
          icon="archivebox"
          onPress={() => router.push("/settings/export")}
        />
        {isLive ? (
          isDisconnected ? (
            <View className="rounded-control bg-muted px-4 py-3">
              <Text className="text-[14px] text-foreground">
                This space is disconnected. Your export remains downloadable.
              </Text>
            </View>
          ) : !confirmDisconnect ? (
            <QuietAction
              label="Disconnect space"
              icon="rectangle.portrait.and.arrow.right"
              onPress={() => {
                tick();
                setConfirmDisconnect(true);
              }}
            />
          ) : (
            <View className="gap-2 rounded-control bg-muted p-4">
              <Text className="text-[14px] font-medium text-foreground">
                Access ends immediately and sealed capsules cancel. Your export stays open.
              </Text>
              <View className="flex-row gap-4">
                <QuietAction
                  label="Confirm disconnect"
                  onPress={() => {
                    if (!live.spaceId) return;
                    success();
                    void disconnectSpace({ spaceId: live.spaceId }).then(() =>
                      setConfirmDisconnect(false),
                    );
                  }}
                />
                <QuietAction label="Keep connected" onPress={() => setConfirmDisconnect(false)} />
              </View>
            </View>
          )
        ) : (
          <>
            <QuietAction
              label={state.disconnected ? "Restore preview connection" : "Preview disconnect state"}
              icon={state.disconnected ? "arrow.counterclockwise" : "rectangle.portrait.and.arrow.right"}
              onPress={() => {
                tick();
                setDisconnected(!state.disconnected);
              }}
            />
            {state.disconnected ? (
              <View className="rounded-control bg-muted px-4 py-3">
                <Text className="text-[14px] text-foreground">
                  Disconnected. Access ended immediately; your export remains downloadable.
                </Text>
              </View>
            ) : null}
          </>
        )}
      </UsCard>

      <SectionHeading title="3. Delete membership" />
      <UsCard className="gap-3">
        <Text className="text-[14px] leading-6 text-muted-foreground">
          Permanently removes your seat, revokes all devices, and cancels any sealed letters you authored.
        </Text>
        {!confirmDelete ? (
          <QuietAction
            label={isLive ? "Leave & delete my membership" : "Review delete confirmation"}
            icon="trash"
            onPress={() => {
              tick();
              setConfirmDelete(true);
            }}
          />
        ) : deletedPreview ? (
          <View className="gap-2 rounded-control bg-muted px-4 py-3">
            <Text className="text-[14px] text-foreground">
              Preview only: account deletion flow verified cleanly with zero guilt copy.
            </Text>
            <QuietAction
              label="Reset preview"
              onPress={() => {
                setDeletedPreview(false);
                setConfirmDelete(false);
              }}
            />
          </View>
        ) : (
          <View className="gap-2 rounded-control bg-muted p-4">
            <Text className="text-[14px] font-semibold text-destructive">
              {isLive
                ? "Are you sure? Your seat, tokens, and sealed letters will be removed."
                : "Preview confirmation: no data is deleted in preview mode."}
            </Text>
            <View className="flex-row gap-4">
              <QuietAction
                label={isLive ? "Confirm delete" : "Confirm (preview)"}
                onPress={() => {
                  if (isLive && live.spaceId) {
                    void deleteMembership({ spaceId: live.spaceId })
                      .then(() => signOut())
                      .then(() => router.replace("/onboarding"));
                  } else {
                    setDeletedPreview(true);
                  }
                }}
              />
              <QuietAction label="Cancel" onPress={() => setConfirmDelete(false)} />
            </View>
          </View>
        )}
      </UsCard>
    </PaperPage>
  );
}
