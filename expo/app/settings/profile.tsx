import { useMutation } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { colorScheme } from "nativewind";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";

import { Toggle } from "@/components/native/Toggle";
import { CircleAvatarCropModal } from "@/components/ui/CircleAvatarCropModal";
import { DateSelectField } from "@/components/ui/DateSelectField";
import { GlassAvatarRing, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import {
  AppBack,
  ListRow,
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
import type { PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickRawPhotoAsset, type RawPickedPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";
import { setWarmItem } from "@/lib/warmStorage";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

const FAVOURITE_COLOURS = [
  { label: "Blush Rose", hex: "#E86A92" },
  { label: "Marigold", hex: "#F2A93B" },
  { label: "Deep Plum", hex: "#6B3D5E" },
  { label: "Soft Sage", hex: "#4E8A63" },
  { label: "Peach Coral", hex: "#FF9E7A" },
] as const;

export default function ProfileSettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, updatePrivacy, updateOwnProfile, setThemePreference } = useDemo();

  const updateProfile = useMutation(api.spaces.updateProfile);
  const updatePrefs = useMutation(api.spaces.updatePreferences);
  const uploadClient = useR2UploadClient(live.spaceId);

  const isSaee = !isLive && state.viewer === "saee";
  const localProfile = state.profiles[state.viewer];
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const selfName = isLive ? live.selfName : localProfile.displayName;
  const initialNickname = isLive ? live.spaceData?.profile?.nickname ?? "" : localProfile.nickname;
  const initialBio = isLive ? live.spaceData?.profile?.bio ?? "" : localProfile.bio;
  const initialBirthday = isLive ? live.spaceData?.profile?.birthday ?? "" : localProfile.birthday;
  const initialColor = isLive
    ? live.spaceData?.profile?.favoriteColor ?? "#E86A92"
    : localProfile.favoriteColor;
  const initialMood = isLive ? live.spaceData?.profile?.moodText ?? "" : localProfile.moodText;

  const previewAvatar = usePreviewPhotoUri(isSaee ? "saee" : "manthan");

  const [nameDraft, setNameDraft] = useState(selfName);
  const [nicknameDraft, setNicknameDraft] = useState(initialNickname);
  const [bioDraft, setBioDraft] = useState(initialBio);
  const [birthdayDraft, setBirthdayDraft] = useState(initialBirthday);
  const [colorDraft, setColorDraft] = useState(initialColor);
  const [moodDraft, setMoodDraft] = useState(initialMood);
  const [localAvatarPreview, setLocalAvatarPreview] = useState<string | undefined>(
    localProfile.localAvatarUri,
  );
  const [rawPickedAvatar, setRawPickedAvatar] = useState<RawPickedPhoto | null>(null);
  const [showCropModal, setShowCropModal] = useState(false);
  const [pendingPreparedAvatar, setPendingPreparedAvatar] = useState<PreparedPhoto | null>(null);
  const [uploadedAvatarKey, setUploadedAvatarKey] = useState<string | undefined>(undefined);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const saveBump = useSharedValue(1);
  const saveBumpStyle = useAnimatedStyle(() => ({
    transform: [{ scale: saveBump.value }],
  }));

  useEffect(() => {
    setNameDraft(selfName);
    setNicknameDraft(initialNickname);
    setBioDraft(initialBio);
    setBirthdayDraft(initialBirthday);
    setColorDraft(initialColor);
    setMoodDraft(initialMood);
    if (!isLive) setLocalAvatarPreview(localProfile.localAvatarUri);
  }, [
    selfName,
    initialNickname,
    initialBio,
    initialBirthday,
    initialColor,
    initialMood,
    isLive,
    localProfile.localAvatarUri,
  ]);

  const avatarUrls = useR2Urls(
    live.spaceId,
    useMemo(
      () => [uploadedAvatarKey ?? live.spaceData?.profile?.avatarR2Key],
      [live.spaceData?.profile?.avatarR2Key, uploadedAvatarKey],
    ),
  );
  const activeKey = uploadedAvatarKey ?? live.spaceData?.profile?.avatarR2Key;
  const liveAvatarUrl = activeKey ? avatarUrls[activeKey] : undefined;

  const readReceiptsEnabled = isLive
    ? live.spaceData?.preferences?.readReceiptsEnabled ?? true
    : state.privacy.readReceiptsEnabled;
  const typingIndicatorEnabled = isLive
    ? live.spaceData?.preferences?.typingIndicatorEnabled ?? true
    : state.privacy.typingIndicatorEnabled;
  const activeTheme: "light" | "dark" | "auto" = isLive
    ? live.spaceData?.preferences?.themePreference ?? "light"
    : state.themePreference;

  const uploadCroppedAvatar = async (prepared: PreparedPhoto) => {
    setLocalAvatarPreview(prepared.uri);
    setPendingPreparedAvatar(prepared);
    setPhotoError(null);
    if (!isLive || !live.spaceId) {
      updateOwnProfile({ localAvatarUri: prepared.uri });
      success();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
      return;
    }

    try {
      setUploadingPhoto(true);
      setUploadPct(8);
      const res = await uploadClient.uploadPhoto(prepared, `${selfName} avatar`, (frac) => {
        setUploadPct(Math.max(8, Math.min(99, Math.round(frac * 100))));
      });
      setUploadPct(100);
      setUploadedAvatarKey(res.r2Key);
      await updateProfile({
        spaceId: live.spaceId,
        displayName: nameDraft.trim() || selfName,
        avatarR2Key: res.r2Key,
      });
      setPendingPreparedAvatar(null);
      success();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2200);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : "Could not upload profile photo. Tap Retry.",
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePickPhoto = async () => {
    tick();
    setErrorMsg(null);
    setPhotoError(null);
    try {
      const raw = await pickRawPhotoAsset(true);
      if (!raw) return;
      setRawPickedAvatar(raw);
      setShowCropModal(true);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not open photo picker.");
    }
  };

  const handleSaveProfile = async () => {
    const cleanName = nameDraft.trim();
    if (!cleanName) {
      setErrorMsg("Display name cannot be empty.");
      return;
    }
    setErrorMsg(null);
    setSaving(true);

    // Optimistic local save + spring save feedback
    const prevLocal = { ...localProfile };
    if (!isLive) {
      updateOwnProfile({
        displayName: cleanName,
        nickname: nicknameDraft.trim(),
        bio: bioDraft.trim(),
        birthday: birthdayDraft.trim(),
        favoriteColor: colorDraft,
        moodText: moodDraft.trim(),
      });
    }

    try {
      if (isLive && live.spaceId) {
        await updateProfile({
          spaceId: live.spaceId,
          displayName: cleanName,
          nickname: nicknameDraft.trim(),
          bio: bioDraft.trim(),
          birthday: birthdayDraft.trim(),
          favoriteColor: colorDraft,
          moodText: moodDraft.trim(),
          ...(uploadedAvatarKey ? { avatarR2Key: uploadedAvatarKey } : {}),
        });
      }
      success();
      if (!reduce) {
        saveBump.value = withSequence(
          withSpring(1.03, { dampingRatio: 0.8 }),
          withSpring(1, { dampingRatio: 0.85 }),
        );
      }
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2400);
    } catch (err) {
      // Rollback optimistic local profile on server rejection
      if (!isLive) updateOwnProfile(prevLocal);
      setErrorMsg(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleThemeSelect = (mode: "light" | "dark" | "auto") => {
    tick();
    setWarmItem("us.themePref.v1", mode);
    colorScheme.set(mode === "auto" ? "system" : mode);
    setThemePreference(mode);
    if (isLive && live.spaceId) {
      void updatePrefs({ spaceId: live.spaceId, themePreference: mode }).catch(() => {});
    }
  };

  return (
    <PaperPage tone="rose">
      <AppBack />
      <PageTitle
        eyebrow="Edit profile"
        title={selfName}
        detail="Changes sync live to your partner. Only you can edit your own profile."
      />

      <Animated.View style={saveBumpStyle}>
        <UsCard className="mb-6 gap-4 p-5">
          <View className="flex-row items-center gap-4">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              onPress={() => void handlePickPhoto()}
              className="items-center"
            >
              <GlassAvatarRing
                size={76}
                tintColor={colorDraft}
                imageSource={
                  localAvatarPreview
                    ? { uri: localAvatarPreview }
                    : liveAvatarUrl
                      ? { uri: liveAvatarUrl }
                      : previewAvatar.uri
                        ? { uri: previewAvatar.uri }
                        : null
                }
                fallbackInitial={selfName.slice(0, 1)}
                active
              />
              <View
                className="-mt-3 rounded-full px-2.5 py-0.5"
                style={{
                  backgroundColor: colors.rose,
                  borderWidth: 1.5,
                  borderColor: "#FFF8F0",
                }}
              >
                <Text className="text-[10px] font-semibold text-white">
                  {uploadingPhoto ? `${uploadPct}%` : "Edit"}
                </Text>
              </View>
            </Pressable>

            <View className="flex-1 gap-1">
              <Text className="font-display text-[24px] leading-7 text-foreground">{selfName}</Text>
              {nicknameDraft ? (
                <Text className="text-[13px] font-medium text-rose">
                  {partnerName} calls you “{nicknameDraft}”
                </Text>
              ) : null}
              <Text className="text-[12.5px] text-muted-foreground">
                {uploadingPhoto
                  ? `Uploading cropped portrait (${uploadPct}%)...`
                  : isLive
                    ? `Your profile · ${live.spaceData?.memberCount ?? 1} of 2 seats active`
                    : "Sample preview · changes persist locally"}
              </Text>
              {uploadingPhoto ? (
                <View className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/60">
                  <View
                    className="h-full rounded-full"
                    style={{ width: `${uploadPct}%`, backgroundColor: colors.rose }}
                  />
                </View>
              ) : null}
              {photoError ? (
                <View className="mt-1 flex-row items-center gap-2">
                  <Text className="flex-1 text-[12px] font-medium text-destructive">
                    {photoError}
                  </Text>
                  {pendingPreparedAvatar ? (
                    <QuietAction
                      label="Retry upload"
                      onPress={() => void uploadCroppedAvatar(pendingPreparedAvatar)}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>

          <View className="gap-3 pt-1">
            <View className="gap-1.5">
              <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                DISPLAY NAME
              </Text>
              <SoftInput
                value={nameDraft}
                onChangeText={setNameDraft}
                placeholder="Your name"
              />
            </View>

            <View className="gap-1.5">
              <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                NICKNAME {partnerName.toUpperCase()} CALLS YOU
              </Text>
              <SoftInput
                value={nicknameDraft}
                onChangeText={setNicknameDraft}
                placeholder="e.g. Jaan, Maan"
              />
            </View>

            <View className="gap-1.5">
              <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                BIO / STATUS LINE
              </Text>
              <SoftInput
                value={bioDraft}
                onChangeText={setBioDraft}
                placeholder="A gentle line about your day..."
              />
            </View>

            <View className="gap-1.5">
              <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                MOOD / PRESENCE TEXT
              </Text>
              <SoftInput
                value={moodDraft}
                onChangeText={setMoodDraft}
                placeholder="Free after 7 pm, listening to rain..."
              />
            </View>

            <DateSelectField
              label="BIRTHDAY"
              value={birthdayDraft}
              onChange={setBirthdayDraft}
              birthDateMode
              placeholder="Choose birthday"
            />

            <View className="gap-2 pt-1">
              <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
                FAVOURITE COLOUR (TINTS YOUR RING & BUBBLES)
              </Text>
              <View className="flex-row flex-wrap gap-2.5">
                {FAVOURITE_COLOURS.map((swatch) => {
                  const selected = colorDraft.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <Pressable
                      key={swatch.hex}
                      accessibilityRole="button"
                      accessibilityLabel={`Select ${swatch.label}`}
                      onPress={() => {
                        tick();
                        setColorDraft(swatch.hex);
                      }}
                      className="flex-row items-center gap-2 rounded-full px-3 py-2"
                      style={{
                        backgroundColor: selected
                          ? swatch.hex
                          : dark
                            ? "rgba(255,255,255,0.08)"
                            : "rgba(255,255,255,0.72)",
                        borderWidth: 1,
                        borderColor: selected ? swatch.hex : "rgba(255,255,255,0.92)",
                      }}
                    >
                      <View
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 7,
                          backgroundColor: swatch.hex,
                          borderWidth: 1.5,
                          borderColor: "#FFFFFF",
                        }}
                      />
                      <Text
                        className={`text-[12.5px] font-medium ${
                          selected ? "text-white" : "text-foreground"
                        }`}
                      >
                        {swatch.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {errorMsg ? (
            <Text className="text-[13px] font-medium text-destructive">{errorMsg}</Text>
          ) : null}

          {savedToast ? (
            <GlassSheet variant="accent" className="flex-row items-center justify-center gap-2 py-2.5">
              <SymbolView {...symbolProps("checkmark.circle.fill")} size={17} tintColor={colors.rose} />
              <Text className="text-[13.5px] font-semibold text-foreground">
                Saved — synced with love ♡
              </Text>
            </GlassSheet>
          ) : null}

          <PrimaryAction
            label={saving ? "Saving..." : savedToast ? "Saved ✓" : "Save profile"}
            disabled={saving || !nameDraft.trim()}
            onPress={() => void handleSaveProfile()}
          />
        </UsCard>
      </Animated.View>

      <SectionHeading title="Appearance theme" />
      <UsCard className="mb-6 gap-3 p-4">
        <Text className="text-[13px] text-muted-foreground">
          Choose Blush Ivory day paper, Midnight Rose night mode, or follow your phone automatically.
        </Text>
        <View className="flex-row gap-2.5">
          {(
            [
              { key: "light", label: "Blush Ivory" },
              { key: "dark", label: "Midnight Rose" },
              { key: "auto", label: "Auto" },
            ] as const
          ).map((t) => {
            const active = activeTheme === t.key;
            return (
              <GlassPill
                key={t.key}
                active={active}
                onPress={() => handleThemeSelect(t.key)}
                className="flex-1 min-h-[42px] overflow-hidden"
                style={active ? { borderColor: "#E86A92" } : undefined}
              >
                {active ? (
                  <LinearGradient
                    colors={["#E86A92", "#FF9E7A"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <Text
                  className={`text-[13px] font-semibold ${
                    active ? "text-white" : "text-foreground"
                  }`}
                >
                  {t.label}
                </Text>
              </GlassPill>
            );
          })}
        </View>
      </UsCard>

      <SectionHeading title="Shared space & counter" />
      <UsCard className="mb-6 p-4">
        <ListRow
          title="Shared space settings"
          subtitle="Space name, Days counter start date (29 June 2026) & cover photo"
          sfIcon="heart.circle.fill"
          onPress={() => router.push("/settings/space")}
        />
      </UsCard>

      <SectionHeading title="Conversation privacy controls" />
      <UsCard className="gap-2.5 p-4">
        <Toggle
          label="Read receipts"
          detail="Show when you've seen messages in Chat"
          value={readReceiptsEnabled}
          onChange={(v) => {
            tick();
            if (isLive && live.spaceId) {
              void updatePrefs({ spaceId: live.spaceId, readReceiptsEnabled: v }).catch(() => {});
            } else {
              updatePrivacy({ readReceiptsEnabled: v });
            }
          }}
        />
        <PaperDivider />
        <Toggle
          label="Typing indicator"
          detail="Share a gentle animated dot when writing"
          value={typingIndicatorEnabled}
          onChange={(v) => {
            tick();
            if (isLive && live.spaceId) {
              void updatePrefs({ spaceId: live.spaceId, typingIndicatorEnabled: v }).catch(
                () => {},
              );
            } else {
              updatePrivacy({ typingIndicatorEnabled: v });
            }
          }}
        />
      </UsCard>

      <CircleAvatarCropModal
        visible={showCropModal}
        rawPhoto={rawPickedAvatar}
        keepOriginalQuality={Boolean(live.spaceData?.preferences?.keepOriginalQuality)}
        tintColor={colorDraft}
        onCancel={() => setShowCropModal(false)}
        onConfirm={(prepared) => {
          setShowCropModal(false);
          void uploadCroppedAvatar(prepared);
        }}
      />
    </PaperPage>
  );
}
