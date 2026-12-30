import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import { GlassAvatarRing, GlassSheet } from "@/components/ui/LiquidGlass";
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
import { tick } from "@/lib/haptics";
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

  const isSaee = !isLive && state.viewer === "saee";
  const partnerRole = isSaee ? "manthan" : "saee";
  const localPartner = state.profiles[partnerRole];
  const partnerPreview = usePreviewPhotoUri(partnerRole);

  const partnerName = isLive ? live.partnerName : localPartner.displayName;
  const nickname = isLive ? live.spaceData?.partner?.nickname : localPartner.nickname;
  const bio = isLive ? live.spaceData?.partner?.bio : localPartner.bio;
  const birthday = isLive ? live.spaceData?.partner?.birthday : localPartner.birthday;
  const favoriteColor = isLive
    ? live.spaceData?.partner?.favoriteColor ?? "#E86A92"
    : localPartner.favoriteColor;
  const moodText = isLive ? live.spaceData?.partner?.moodText : localPartner.moodText;

  const avatarUrls = useR2Urls(
    live.spaceId,
    useMemo(() => [live.spaceData?.partner?.avatarR2Key], [live.spaceData?.partner?.avatarR2Key]),
  );
  const avatarUrl =
    live.spaceData?.partner?.avatarR2Key && avatarUrls[live.spaceData.partner.avatarR2Key];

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
    </PaperPage>
  );
}
