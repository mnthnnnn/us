import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
import { CircleAvatarCropModal } from "@/components/ui/CircleAvatarCropModal";
import { DateSelectField } from "@/components/ui/DateSelectField";
import {
  DuskPhotoFrame,
  GlassAvatarRing,
  GlassPill,
  GlassSheet,
  setAtmosphereRuntime,
} from "@/components/ui/LiquidGlass";
import { DEFAULT_DAYS_START_DATE } from "@/convex/lib/daysCounter";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  DaysCounterCard,
  ListRow,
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
import type { PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickAndCompressPhoto, pickRawPhotoAsset, type RawPickedPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

export default function SharedSpaceSettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, updateSharedSettings, updateWelcomeSample, scheduleSampleSurprise, triggerSaeeWelcomePreview } =
    useDemo();

  const updateShared = useMutation(api.spaces.updateSharedSettings);
  const updatePrefs = useMutation(api.spaces.updatePreferences);
  const presetPartnerMutation = useMutation(api.spaces.presetPartnerSeat);
  const updateSpaceTagsMutation = useMutation(api.spaces.updateSpaceTags);
  const updateWelcomeMutation = useMutation(api.spaces.updateWelcomeConfig);
  const scheduleSurpriseMutation = useMutation(api.spaces.scheduleSurprisePopup);
  const surprises = useQuery(
    api.spaces.listSurprisePopups,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const uploadClient = useR2UploadClient(live.spaceId);

  const memberCount = live.spaceData?.memberCount ?? 1;
  const preset = live.spaceData?.partnerPreset;
  const [presetName, setPresetName] = useState(preset?.displayName ?? "Saee");
  const [presetNick, setPresetNick] = useState(preset?.nickname ?? "");
  const [presetBio, setPresetBio] = useState(preset?.bio ?? "");
  const [presetColor, setPresetColor] = useState(preset?.favoriteColor ?? "#E86A92");
  const [presetSaved, setPresetSaved] = useState(false);
  const [presetLocalUri, setPresetLocalUri] = useState<string | undefined>(undefined);
  const [presetRawPhoto, setPresetRawPhoto] = useState<RawPickedPhoto | null>(null);
  const [showPresetCrop, setShowPresetCrop] = useState(false);
  const [uploadingPresetPhoto, setUploadingPresetPhoto] = useState(false);
  const [presetUploadPct, setPresetUploadPct] = useState(0);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [uploadedPresetKey, setUploadedPresetKey] = useState<string | undefined>(undefined);
  const [newTagText, setNewTagText] = useState("");
  const currentTags = live.spaceData?.space?.customTags ?? [
    "Us",
    "Trips",
    "Home",
    "Everyday",
    "Celebrations",
    "Milestone",
  ];

  const activePresetKey = uploadedPresetKey ?? preset?.avatarR2Key;
  const presetAvatarUrls = useR2Urls(
    live.spaceId,
    useMemo(() => [activePresetKey], [activePresetKey]),
  );
  const livePresetAvatarUrl = activePresetKey ? presetAvatarUrls[activePresetKey] : undefined;

  useEffect(() => {
    if (!preset) return;
    if (preset.displayName) setPresetName(preset.displayName);
    if (preset.nickname) setPresetNick(preset.nickname);
    if (preset.bio) setPresetBio(preset.bio);
    if (preset.favoriteColor) setPresetColor(preset.favoriteColor);
  }, [preset]);

  const uploadCroppedPresetPhoto = async (prepared: PreparedPhoto) => {
    if (!live.spaceId) return;
    setPresetLocalUri(prepared.uri);
    setPresetError(null);
    setUploadingPresetPhoto(true);
    setPresetUploadPct(10);
    try {
      const res = await uploadClient.uploadPhoto(prepared, "Saee profile photo", (frac) => {
        setPresetUploadPct(Math.max(10, Math.min(99, Math.round(frac * 100))));
      });
      setPresetUploadPct(100);
      setUploadedPresetKey(res.r2Key);
      await presetPartnerMutation({
        spaceId: live.spaceId,
        displayName: presetName.trim() || "Saee",
        avatarR2Key: res.r2Key,
      });
      success();
      setPresetSaved(true);
      setTimeout(() => setPresetSaved(false), 2400);
    } catch (err) {
      setPresetError(err instanceof Error ? err.message : "Could not upload Saee's photo.");
    } finally {
      setUploadingPresetPhoto(false);
    }
  };

  const initialSpaceName = isLive ? live.spaceData?.space?.name ?? "Us" : state.sharedSettings.spaceName;
  const initialStartDate = isLive
    ? live.spaceData?.space?.daysStartDate ?? DEFAULT_DAYS_START_DATE
    : state.sharedSettings.daysStartDate;
  const lastEditedBy = isLive
    ? live.spaceData?.space?.lastEditedByName
    : state.sharedSettings.lastEditedBy;

  const [spaceName, setSpaceName] = useState(initialSpaceName);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [localCoverUri, setLocalCoverUri] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initialWelcomeTitle =
    (isLive ? live.spaceData?.space?.welcomeTitle : state.welcomeLetterTitle) ??
    "Welcome home, Saee";
  const initialWelcomeBody =
    (isLive ? live.spaceData?.space?.welcomeBody : state.welcomeLetterBody) ??
    "I built this quiet corner just for the two of us — no noise, no crowd, only our days and everything ahead.";
  const [welcomeTitle, setWelcomeTitle] = useState(initialWelcomeTitle);
  const [welcomeBody, setWelcomeBody] = useState(initialWelcomeBody);
  const [welcomeSaved, setWelcomeSaved] = useState(false);

  const [surpriseDate, setSurpriseDate] = useState("2026-08-12");
  const [surpriseTitle, setSurpriseTitle] = useState("");
  const [surpriseMessage, setSurpriseMessage] = useState("");
  const [surpriseSaved, setSurpriseSaved] = useState(false);

  useEffect(() => {
    setSpaceName(initialSpaceName);
    setStartDate(initialStartDate);
  }, [initialSpaceName, initialStartDate]);

  useEffect(() => {
    setWelcomeTitle(initialWelcomeTitle);
    setWelcomeBody(initialWelcomeBody);
  }, [initialWelcomeTitle, initialWelcomeBody]);

  const coverUrls = useR2Urls(
    live.spaceId,
    useMemo(() => [live.spaceData?.space?.coverR2Key], [live.spaceData?.space?.coverR2Key]),
  );
  const liveCoverUrl =
    live.spaceData?.space?.coverR2Key && coverUrls[live.spaceData.space.coverR2Key];

  const handleSave = async () => {
    if (!spaceName.trim()) {
      setErrorMsg("Space name cannot be empty.");
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      if (isLive && live.spaceId) {
        await updateShared({
          spaceId: live.spaceId,
          spaceName: spaceName.trim(),
          daysStartDate: startDate.trim(),
        });
      } else {
        updateSharedSettings({
          spaceName: spaceName.trim(),
          daysStartDate: startDate.trim() || DEFAULT_DAYS_START_DATE,
        });
      }
      success();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2200);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save shared settings.");
    } finally {
      setSaving(false);
    }
  };

  const handlePickCover = async () => {
    tick();
    setErrorMsg(null);
    try {
      const prepared = await pickAndCompressPhoto(
        Boolean(live.spaceData?.preferences?.keepOriginalQuality),
      );
      if (!prepared) return;
      setLocalCoverUri(prepared.uri);
      if (isLive && live.spaceId) {
        const res = await uploadClient.uploadPhoto(prepared, "Shared space cover");
        await updateShared({ spaceId: live.spaceId, coverR2Key: res.r2Key });
        success();
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 2000);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not upload cover photo.");
    }
  };

  return (
    <PaperPage tone="warm">
      <AppBack />
      <PageTitle
        eyebrow="Shared settings"
        title="Our space together"
        detail="Either Manthan or Saee can update shared space settings — both phones stay in sync and see who changed it."
      />

      <View className="mb-6">
        <DaysCounterCard
          startDateIso={startDate}
          timezone={isLive ? live.spaceData?.preferences?.timezone : "Asia/Kolkata"}
        />
      </View>

      <UsCard className="mb-6 gap-4 p-5">
        {lastEditedBy ? (
          <View className="flex-row items-center gap-2">
            <View className="h-2 w-2 rounded-full bg-rose" />
            <Text className="text-[12.5px] font-medium text-muted-foreground">
              Last updated by {lastEditedBy}
            </Text>
          </View>
        ) : null}

        <View className="gap-1.5">
          <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
            SPACE NAME
          </Text>
          <SoftInput
            value={spaceName}
            onChangeText={setSpaceName}
            placeholder="Us"
          />
        </View>

        <View className="gap-1.5">
          <DateSelectField
            label="DAYS COUNTER START DATE"
            value={startDate}
            onChange={setStartDate}
            allowClear={false}
            placeholder={DEFAULT_DAYS_START_DATE}
            presets={[
              { label: "29 June 2026", iso: "2026-06-29" },
              { label: "12 Aug 2026", iso: "2026-08-12" },
            ]}
          />
          <Text className="text-[12px] text-muted-foreground">
            Defaults to 29 June 2026 ({DEFAULT_DAYS_START_DATE}) in Asia/Kolkata.
          </Text>
        </View>

        <View className="gap-2">
          <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
            SHARED COVER PHOTO
          </Text>
          <DuskPhotoFrame
            source={
              liveCoverUrl
                ? { uri: liveCoverUrl }
                : localCoverUri
                  ? { uri: localCoverUri }
                  : null
            }
            previewKey="hero"
            style={{ width: "100%", height: 150, borderRadius: 20 }}
          />
          <QuietAction
            label="Choose cover photo"
            icon="photo.on.rectangle"
            onPress={() => void handlePickCover()}
          />
        </View>

        {errorMsg ? (
          <Text className="text-[13px] font-medium text-destructive">{errorMsg}</Text>
        ) : null}

        {savedToast ? (
          <GlassSheet variant="accent" className="flex-row items-center justify-center gap-2 py-2.5">
            <SymbolView {...symbolProps("checkmark.circle.fill")} size={17} tintColor={colors.rose} />
            <Text className="text-[13.5px] font-semibold text-foreground">
              Shared settings saved ✓
            </Text>
          </GlassSheet>
        ) : null}

        <PrimaryAction
          label={saving ? "Saving..." : "Save shared settings"}
          disabled={saving || !spaceName.trim()}
          onPress={() => void handleSave()}
        />
      </UsCard>

      <SectionHeading title="Time & seasonal atmosphere" />
      <UsCard className="mb-5 gap-3.5 p-5">
        <Text className="text-[13px] leading-5 text-muted-foreground">
          Defaults automatically by time of day in Asia/Kolkata (morning sunrise, afternoon blush, evening dusk, night stars), with gentle seasonal nuance.
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {(["auto", "morning", "afternoon", "evening", "night"] as const).map((w) => {
            const cur = isLive ? live.spaceData?.preferences?.weatherOverride ?? "auto" : "auto";
            return (
              <GlassPill
                key={w}
                active={cur === w}
                accent={cur === w}
                onPress={() => {
                  setAtmosphereRuntime({ weatherOverride: w });
                  if (isLive && live.spaceId) {
                    void updatePrefs({ spaceId: live.spaceId, weatherOverride: w }).catch(() => {});
                  }
                }}
                className="min-h-[34px] px-3 py-1"
              >
                <Text className="text-[12px] font-semibold capitalize text-foreground">{w}</Text>
              </GlassPill>
            );
          })}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {(["auto", "monsoon", "winter", "spring"] as const).map((s) => {
            const cur = isLive ? live.spaceData?.preferences?.seasonTheme ?? "auto" : "auto";
            return (
              <GlassPill
                key={s}
                active={cur === s}
                accent={cur === s}
                onPress={() => {
                  setAtmosphereRuntime({ seasonTheme: s });
                  if (isLive && live.spaceId) {
                    void updatePrefs({ spaceId: live.spaceId, seasonTheme: s }).catch(() => {});
                  }
                }}
                className="min-h-[34px] px-3 py-1"
              >
                <Text className="text-[12px] font-semibold capitalize text-foreground">
                  {s === "auto" ? "Auto season" : s}
                </Text>
              </GlassPill>
            );
          })}
        </View>
        <Toggle
          label="Festival greetings (opt-in)"
          detail="Show gentle warm wishes on Indian & shared cultural festivals"
          value={isLive ? Boolean(live.spaceData?.preferences?.festivalGreetingsEnabled) : false}
          onChange={(v) => {
            tick();
            if (isLive && live.spaceId) {
              void updatePrefs({ spaceId: live.spaceId, festivalGreetingsEnabled: v }).catch(
                () => {},
              );
            }
          }}
        />
      </UsCard>

      <SectionHeading title="Important dates & anniversaries" />
      <UsCard className="p-4">
        <ListRow
          title="Dates & shared calendar"
          subtitle="Anniversaries, birthdays & upcoming dates"
          sfIcon="calendar"
          onPress={() => router.push("/us/calendar")}
        />
      </UsCard>

      <SectionHeading title="Saee’s welcome & scheduled surprises" />
      <UsCard className="mb-6 gap-4 p-5">
        <Text className="text-[13px] leading-5 text-muted-foreground">
          Edit the sealed welcome envelope Saee receives on her first login, or schedule a special-day surprise popup (anniversary, monthly 29th, or birthday) that opens cleanly on her next visit.
        </Text>

        <View className="gap-1.5">
          <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
            WELCOME LETTER HEADING
          </Text>
          <SoftInput
            value={welcomeTitle}
            onChangeText={setWelcomeTitle}
            placeholder="Welcome home, Saee"
          />
        </View>

        <View className="gap-1.5">
          <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
            WELCOME LETTER MESSAGE
          </Text>
          <SoftInput
            value={welcomeBody}
            onChangeText={setWelcomeBody}
            multiline
            placeholder="Write something only for her..."
          />
        </View>

        <View className="flex-row flex-wrap items-center gap-2">
          <QuietAction
            label={welcomeSaved ? "Saved" : "Save welcome letter"}
            icon="checkmark.circle"
            onPress={() => {
              tick();
              if (isLive && live.spaceId) {
                void updateWelcomeMutation({
                  spaceId: live.spaceId,
                  welcomeTitle: welcomeTitle.trim(),
                  welcomeBody: welcomeBody.trim(),
                }).then(() => {
                  success();
                  setWelcomeSaved(true);
                  setTimeout(() => setWelcomeSaved(false), 2000);
                });
              } else {
                updateWelcomeSample(welcomeTitle, welcomeBody);
                success();
                setWelcomeSaved(true);
                setTimeout(() => setWelcomeSaved(false), 2000);
              }
            }}
          />
          {!isLive ? (
            <QuietAction
              label="Preview Saee’s welcome"
              icon="sparkles"
              onPress={() => {
                tick();
                triggerSaeeWelcomePreview();
                router.push("/(tabs)");
              }}
            />
          ) : null}
        </View>

        <View className="mt-2 gap-3 border-t pt-4" style={{ borderColor: colors.border }}>
          <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
            SCHEDULE A SPECIAL-DAY SURPRISE
          </Text>
          <DateSelectField
            label="SURPRISE DATE"
            value={surpriseDate}
            onChange={setSurpriseDate}
            allowClear={false}
            placeholder="Choose a date"
            presets={[
              { label: "12 Aug · Anniversary", iso: "2026-08-12" },
              { label: "12 Jun · Saee’s B’day", iso: "2027-06-12" },
              { label: "22 Oct · Manthan’s B’day", iso: "2027-10-22" },
            ]}
          />
          <SoftInput
            value={surpriseTitle}
            onChangeText={setSurpriseTitle}
            placeholder="Surprise title (e.g. Happy anniversary, Saee)"
          />
          <SoftInput
            value={surpriseMessage}
            onChangeText={setSurpriseMessage}
            multiline
            placeholder="Your sealed message for that day..."
          />
          <QuietAction
            label={surpriseSaved ? "Scheduled" : "Schedule surprise popup"}
            icon="gift"
            onPress={() => {
              if (!surpriseTitle.trim() || !surpriseMessage.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(surpriseDate.trim())) {
                return;
              }
              tick();
              if (isLive && live.spaceId) {
                void scheduleSurpriseMutation({
                  spaceId: live.spaceId,
                  scheduledDateIso: surpriseDate.trim(),
                  title: surpriseTitle.trim(),
                  message: surpriseMessage.trim(),
                  targetRole: "partner",
                }).then(() => {
                  success();
                  setSurpriseTitle("");
                  setSurpriseMessage("");
                  setSurpriseSaved(true);
                  setTimeout(() => setSurpriseSaved(false), 2000);
                });
              } else {
                scheduleSampleSurprise(surpriseDate, surpriseTitle, surpriseMessage);
                success();
                setSurpriseTitle("");
                setSurpriseMessage("");
                setSurpriseSaved(true);
                setTimeout(() => setSurpriseSaved(false), 2000);
              }
            }}
          />

          {(isLive ? surprises ?? [] : state.scheduledSurprises).length > 0 ? (
            <View className="gap-1.5 pt-1">
              {(isLive
                ? (surprises ?? []).map((s) => ({
                    id: String(s._id),
                    dateIso: s.scheduledDateIso,
                    title: s.title,
                    shown: s.shownToUserIds.length > 0,
                  }))
                : state.scheduledSurprises.map((s) => ({
                    id: s.id,
                    dateIso: s.dateIso,
                    title: s.title,
                    shown: s.shown,
                  }))
              ).map((item) => (
                <Text key={item.id} className="text-[12.5px] text-muted-foreground">
                  {item.dateIso} · {item.title} {item.shown ? "(opened)" : "(waiting)"}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </UsCard>

      {isLive && live.spaceId ? (
        <>
          <SectionHeading title="Saee's pre-filled seat" />
          <UsCard className="mb-6 gap-3.5 p-5">
            {memberCount < 2 ? (
              <>
                <Text className="text-[13.5px] leading-5 text-muted-foreground">
                  Pre-fill Saee’s profile photo, name, and favourite colour now so her space feels ready the moment she creates her own private password and enters her invite code.
                </Text>

                <View className="flex-row items-center gap-3.5 py-1">
                  <GlassAvatarRing
                    size={72}
                    tintColor={presetColor || "#E86A92"}
                    imageSource={
                      presetLocalUri
                        ? { uri: presetLocalUri }
                        : livePresetAvatarUrl
                          ? { uri: livePresetAvatarUrl }
                          : null
                    }
                    fallbackInitial={(presetName.trim() || "S").slice(0, 1)}
                    active
                  />
                  <View className="flex-1 gap-1.5">
                    <Text className="text-[14px] font-semibold text-foreground">
                      {presetName.trim() || "Saee"}
                    </Text>
                    <Text className="text-[12px] text-muted-foreground">
                      {uploadingPresetPhoto
                        ? `Compressing & saving (${presetUploadPct}%)...`
                        : activePresetKey || presetLocalUri
                          ? "Her profile photo is staged & ready for invite ✓"
                          : "Choose a portrait photo for her circle avatar"}
                    </Text>
                    {uploadingPresetPhoto ? (
                      <View className="h-1.5 w-full overflow-hidden rounded-full bg-rose/15">
                        <View
                          className="h-full rounded-full bg-rose"
                          style={{ width: `${presetUploadPct}%` }}
                        />
                      </View>
                    ) : null}
                  </View>
                </View>

                <SoftInput
                  value={presetName}
                  onChangeText={setPresetName}
                  placeholder="Her display name (e.g. Saee)"
                />
                <SoftInput
                  value={presetNick}
                  onChangeText={setPresetNick}
                  placeholder="Affectionate nickname (optional)"
                />
                <SoftInput
                  value={presetBio}
                  onChangeText={setPresetBio}
                  multiline
                  placeholder="A short sweet bio for her profile card"
                />

                {presetError ? (
                  <Text className="text-[13px] font-medium text-destructive">{presetError}</Text>
                ) : null}

                {presetSaved ? (
                  <GlassSheet variant="accent" className="flex-row items-center justify-center gap-2 py-2">
                    <SymbolView {...symbolProps("checkmark.circle.fill")} size={16} tintColor={colors.rose} />
                    <Text className="text-[13px] font-semibold text-foreground">
                      Saved for {presetName.trim() || "Saee"} ✓
                    </Text>
                  </GlassSheet>
                ) : null}

                <View className="flex-row flex-wrap gap-2">
                  <QuietAction
                    label={uploadingPresetPhoto ? `Saving ${presetUploadPct}%` : "Set her photo"}
                    icon="camera"
                    onPress={async () => {
                      if (!live.spaceId || uploadingPresetPhoto) return;
                      setPresetError(null);
                      try {
                        const raw = await pickRawPhotoAsset(true);
                        if (!raw) return;
                        setPresetRawPhoto(raw);
                        setShowPresetCrop(true);
                      } catch (err) {
                        setPresetError(
                          err instanceof Error ? err.message : "Could not open photo picker.",
                        );
                      }
                    }}
                  />
                  <QuietAction
                    label={presetSaved ? "Saved for Saee" : "Save pre-setup"}
                    icon="checkmark.circle"
                    onPress={() => {
                      if (!live.spaceId) return;
                      setPresetError(null);
                      void presetPartnerMutation({
                        spaceId: live.spaceId,
                        displayName: presetName.trim() || "Saee",
                        nickname: presetNick.trim(),
                        bio: presetBio.trim(),
                        favoriteColor: presetColor.trim() || "#E86A92",
                      })
                        .then(() => {
                          success();
                          setPresetSaved(true);
                          setTimeout(() => setPresetSaved(false), 2000);
                        })
                        .catch((err) =>
                          setPresetError(err instanceof Error ? err.message : "Could not save preset."),
                        );
                    }}
                  />
                </View>
              </>
            ) : (
              <Text className="text-[13.5px] leading-5 text-muted-foreground">
                Saee has created her own private account and claimed her profile seat. Each person now owns and edits only their own profile.
              </Text>
            )}
          </UsCard>

          <SectionHeading title="Custom memory tags" />
          <UsCard className="mb-6 gap-3 p-5">
            <Text className="text-[13.5px] leading-5 text-muted-foreground">
              Add or remove tags you both use to filter Memories & Diary.
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {currentTags.map((tag) => (
                <GlassPill
                  key={tag}
                  onPress={() => {
                    if (!live.spaceId || currentTags.length <= 1) return;
                    tick();
                    void updateSpaceTagsMutation({ spaceId: live.spaceId, removeTag: tag }).catch(
                      () => {},
                    );
                  }}
                  className="min-h-[32px] gap-1.5 px-3 py-1"
                >
                  <Text className="text-[12px] font-medium text-foreground">#{tag}</Text>
                  <Text className="text-[11px] text-muted-foreground">×</Text>
                </GlassPill>
              ))}
            </View>
            <View className="flex-row items-center gap-2">
              <SoftInput
                value={newTagText}
                onChangeText={setNewTagText}
                placeholder="Add new tag (e.g. Late Night)"
                className="flex-1"
              />
              <QuietAction
                label="Add"
                icon="plus"
                onPress={() => {
                  const clean = newTagText.trim();
                  if (!live.spaceId || !clean) return;
                  tick();
                  setNewTagText("");
                  void updateSpaceTagsMutation({ spaceId: live.spaceId, addTag: clean }).catch(
                    () => {},
                  );
                }}
              />
            </View>
          </UsCard>
        </>
      ) : null}

      <SectionHeading title="Space tools & keeping" />
      <UsCard className="p-0 overflow-hidden">
        <ListRow
          title="Home Screen Widgets"
          subtitle="Live Little Window photo & days counter on your phone"
          sfIcon="rectangle.stack"
          onPress={() => router.push("/settings/widgets")}
        />
        <ListRow
          title="Invite & Space Setup"
          subtitle="Private invite link and two-person space key"
          sfIcon="person.2.fill"
          onPress={() => router.push("/onboarding/invite")}
        />
        <ListRow
          title="Export & Backup"
          subtitle="Download your full private archive as ZIP + JSON"
          sfIcon="arrow.down.doc"
          onPress={() => router.push("/settings/export")}
        />
        <ListRow
          title="Save Shared Links & Search"
          subtitle="Import links or search every kept memory"
          sfIcon="magnifyingglass"
          onPress={() => router.push("/search")}
        />
      </UsCard>

      <CircleAvatarCropModal
        visible={showPresetCrop}
        rawPhoto={presetRawPhoto}
        keepOriginalQuality={Boolean(live.spaceData?.preferences?.keepOriginalQuality)}
        tintColor={presetColor || "#E86A92"}
        onCancel={() => setShowPresetCrop(false)}
        onConfirm={(prepared) => {
          setShowPresetCrop(false);
          void uploadCroppedPresetPhoto(prepared);
        }}
      />
    </PaperPage>
  );
}
