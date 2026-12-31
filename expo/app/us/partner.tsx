import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { GlassAvatarRing, GlassPill, GlassSheet, HeartBurstOverlay } from "@/components/ui/LiquidGlass";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import {
  AppBack,
  DaysCounterCard,
  PageTitle,
  PaperPage,
  PrimaryAction,
  SoftDot,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

export default function PartnerProfileScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, sendLocalPing } = useDemo();

  const isSaee = isLive
    ? (live.selfName ?? "").toLowerCase().includes("saee")
    : state.viewer === "saee";
  const partnerRole = isSaee ? "manthan" : "saee";
  const localPartner = state.profiles[partnerRole];
  const partnerPreview = usePreviewPhotoUri(partnerRole);
  const [blockJokeOpen, setBlockJokeOpen] = useState(false);
  const [blockBurstKey, setBlockBurstKey] = useState(0);

  const livePartnerRecord = live.spaceData?.partner ?? live.spaceData?.partnerPreset;
  const partnerName = isLive ? live.partnerName : localPartner.displayName;
  const nickname = isLive ? livePartnerRecord?.nickname : localPartner.nickname;
  const bio = isLive ? livePartnerRecord?.bio : localPartner.bio;
  const birthday = isLive ? livePartnerRecord?.birthday : localPartner.birthday;
  const favoriteColor = isLive
    ? livePartnerRecord?.favoriteColor ?? "#E86A92"
    : localPartner.favoriteColor;
  const moodText = isLive ? live.spaceData?.partner?.moodText : localPartner.moodText;

  const avatarUrls = useR2Urls(
    live.spaceId,
    useMemo(() => [livePartnerRecord?.avatarR2Key], [livePartnerRecord?.avatarR2Key]),
  );
  const avatarUrl =
    livePartnerRecord?.avatarR2Key && avatarUrls[livePartnerRecord.avatarR2Key];

  const livePartnerPresence = isLive
    ? live.presenceList?.find((p) => p.userId !== live.userId)
    : null;
  const presenceStatus = isLive
    ? livePartnerPresence?.status ?? "Available"
    : state.presenceStatus;

  const handlePing = () => {
    tick();
    sendLocalPing();
    if (isLive && live.spaceId && live.actions.sendPing) {
      void live.actions.sendPing({ spaceId: live.spaceId }).catch(() => {});
    }
  };

  return (
    <PaperPage tone="dawn">
      <AppBack />
      <PageTitle
        eyebrow="Only the two of us"
        title={partnerName}
        detail="Read-only partner keepsake card. Only the owner can edit their own profile."
      />

      <UsCard hero variant="accent" className="mb-6 items-center gap-4 px-5 py-7">
        <GlassAvatarRing
          size={104}
          tintColor={favoriteColor}
          imageSource={
            avatarUrl
              ? { uri: avatarUrl }
              : localPartner.localAvatarUri
                ? { uri: localPartner.localAvatarUri }
                : partnerPreview.uri
                  ? { uri: partnerPreview.uri }
                  : null
          }
          fallbackInitial={partnerName.slice(0, 1)}
          active
          pulse
        />

        {isLive && (live.spaceData?.memberCount ?? 1) < 2 ? (
          <GlassPill
            accent
            onPress={() => router.push("/settings/space")}
            className="min-h-[34px] px-3.5 py-1"
          >
            <Text className="text-[12px] font-semibold text-rose">
              {avatarUrl ? "Update Saee’s pre-setup ›" : "Set Saee’s photo & details ›"}
            </Text>
          </GlassPill>
        ) : null}

        <View className="items-center gap-1">
          <Text className="font-display text-[28px] leading-8 text-foreground">{partnerName}</Text>
          {nickname ? (
            <Text className="text-[14px] font-semibold text-rose">“{nickname}”</Text>
          ) : null}
          <View className="mt-1 flex-row items-center gap-2">
            <SoftDot status={presenceStatus} />
            <Text className="text-[13px] text-muted-foreground">
              {moodText || presenceStatus}
            </Text>
          </View>
        </View>

        {bio ? (
          <GlassSheet variant="subtle" className="w-full px-4 py-3.5" style={{ borderRadius: 20 }}>
            <Text className="text-center font-display-italic text-[16px] leading-6 text-foreground">
              “{bio}”
            </Text>
          </GlassSheet>
        ) : null}

        <View className="w-full flex-row gap-3 pt-1">
          <GlassSheet variant="subtle" className="flex-1 items-center gap-1 py-3" style={{ borderRadius: 18 }}>
            <Text className="text-[10.5px] font-semibold tracking-[1px] text-muted-foreground">
              BIRTHDAY
            </Text>
            <Text className="text-[14px] font-semibold text-foreground">
              {birthday || "Quietly kept"}
            </Text>
          </GlassSheet>

          <GlassSheet variant="subtle" className="flex-1 items-center gap-1 py-3" style={{ borderRadius: 18 }}>
            <Text className="text-[10.5px] font-semibold tracking-[1px] text-muted-foreground">
              FAVOURITE TINT
            </Text>
            <View className="flex-row items-center gap-2">
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: favoriteColor,
                  borderWidth: 1.5,
                  borderColor: "#FFFFFF",
                }}
              />
              <Text className="text-[13px] font-semibold text-foreground">{favoriteColor}</Text>
            </View>
          </GlassSheet>
        </View>

        <View className="w-full pt-2">
          <PrimaryAction
            label={state.pinged ? `Sent warmth to ${partnerName} ♡` : `Send “thinking of you” ping`}
            onPress={handlePing}
          />
        </View>

        <View className="flex-row gap-4 pt-1">
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/(tabs)/chat")}
            className="flex-row items-center gap-2 rounded-full bg-white/75 px-4 py-2.5"
          >
            <SymbolView {...symbolProps("bubble.fill")} size={16} tintColor={colors.rose} />
            <Text className="text-[13.5px] font-semibold text-foreground">Message</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/calls/outgoing?mode=audio")}
            className="flex-row items-center gap-2 rounded-full bg-white/75 px-4 py-2.5"
          >
            <SymbolView {...symbolProps("phone.fill")} size={16} tintColor={colors.rose} />
            <Text className="text-[13.5px] font-semibold text-foreground">Call</Text>
          </Pressable>
        </View>
      </UsCard>

      <DaysCounterCard
        startDateIso={isLive ? live.spaceData?.space?.daysStartDate : state.sharedSettings.daysStartDate}
        timezone={isLive ? live.spaceData?.preferences?.timezone : "Asia/Kolkata"}
      />

      {/* Playful romantic non-functional Block button */}
      <UsCard variant="subtle" className="mt-5 items-center gap-2.5 p-5">
        <GlassPill
          onPress={() => {
            impact();
            setBlockBurstKey((k) => k + 1);
            setBlockJokeOpen(true);
          }}
          className="min-h-[46px] w-full justify-center"
        >
          <Text className="text-[14.5px] font-semibold text-rose">
            Block {partnerName}
          </Text>
        </GlassPill>
        <Text className="text-center text-[12px] text-muted-foreground">
          Permanent member of Us ♡
        </Text>
      </UsCard>

      <Modal
        visible={blockJokeOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBlockJokeOpen(false)}
      >
        <View
          className="flex-1 items-center justify-center px-6"
          style={{ backgroundColor: "rgba(27,12,32,0.45)" }}
        >
          <GlassSheet hero variant="accent" className="w-full max-w-[360px] items-center gap-4 p-6">
            <HeartBurstOverlay triggerKey={blockBurstKey} />
            <View className="h-14 w-14 items-center justify-center rounded-full bg-white/80">
              <SymbolView {...symbolProps("heart.fill")} size={26} tintColor={colors.rose} />
            </View>
            <Text className="text-center font-display text-[24px] leading-8 text-foreground">
              Nice try 😌
            </Text>
            <Text className="text-center text-[15px] leading-6 text-muted-foreground">
              {partnerName} cannot be blocked. {partnerRole === "manthan" ? "He" : "She"} is permanent.
            </Text>
            <View className="w-full pt-1">
              <PrimaryAction label="Okay, fine ♡" onPress={() => setBlockJokeOpen(false)} />
            </View>
          </GlassSheet>
        </View>
      </Modal>
    </PaperPage>
  );
}
