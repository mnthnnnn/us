import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";

import {
  DuskPhotoFrame,
  GlassAvatarRing,
  GlassIconButton,
  GlassPill,
  GlassSheet,
  setAtmosphereRuntime,
  type MoodWeatherKind,
} from "@/components/ui/LiquidGlass";
import { NotificationPopover } from "@/components/ui/NotificationPopover";
import { HomePinnedCard } from "@/components/home/HomePinnedCard";
import {
  SurpriseWelcomeModal,
  type WelcomeSurprisePayload,
} from "@/components/welcome/SurpriseWelcomeModal";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { computeDaysCounter } from "@/convex/lib/daysCounter";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { ThinkingOfYouPing } from "@/features/motion-primitives";
import { SAMPLE_TODAY_QUESTION } from "@/features/sample-data";
import {
  EmptyInvitation,
  PairMark,
  PaperPage,
  PhotoMoment,
  QuietAction,
  SampleToggle,
  SectionHeading,
  UsBrandLogo,
  UsCard,
  useCalendarNow,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { tick } from "@/lib/haptics";
import { useEntrance } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

function resolveLocalTimezone(preferred?: string): string {
  if (preferred) return preferred;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

function timeWord(
  timeZone = "Asia/Kolkata",
  nowMs = Date.now(),
): "morning" | "afternoon" | "evening" | "night" {
  let hour: number;
  try {
    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date(nowMs));
    hour = Number.parseInt(hourStr, 10) % 24;
  } catch {
    hour = new Date(nowMs).getHours();
  }
  if (hour >= 4 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

function calendarParts(timeZone = "Asia/Kolkata", nowMs = Date.now()): {
  eyebrowDate: string;
  weekday: string;
  todayShort: string;
} {
  try {
    const now = new Date(nowMs);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(now);
    const monthLong = new Intl.DateTimeFormat("en-US", { timeZone, month: "long" }).format(now);
    const monthShort = new Intl.DateTimeFormat("en-US", { timeZone, month: "short" }).format(now);
    const day = new Intl.DateTimeFormat("en-US", { timeZone, day: "numeric" }).format(now);
    return {
      eyebrowDate: `${weekday.toUpperCase()}, ${monthLong.toUpperCase()} ${day}`,
      weekday,
      todayShort: `${monthShort} ${day}`,
    };
  } catch {
    return { eyebrowDate: "TODAY", weekday: "Today", todayShort: "Today" };
  }
}

function BotanicalSprig({ variant = "greeting" }: { variant?: "greeting" | "card" }) {
  return (
    <View pointerEvents="none" style={{ opacity: 0.78 }}>
      <Svg
        width={variant === "greeting" ? 74 : 50}
        height={variant === "greeting" ? 96 : 62}
        viewBox="0 0 80 100"
      >
        <Path
          d="M44 96 C46 72, 52 50, 58 26 M48 64 C38 56, 32 48, 28 38 M52 52 C60 44, 68 38, 72 30"
          fill="none"
          stroke="#A88A82"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <Circle cx="26" cy="34" r="11" fill="#F7C7D2" opacity={0.88} />
        <Circle cx="26" cy="34" r="6" fill="#E89AAE" opacity={0.7} />
        <Circle cx="58" cy="22" r="7.5" fill="#F2A93B" opacity={0.92} />
        <Circle cx="70" cy="30" r="4.5" fill="#FFE3C7" opacity={0.92} />
      </Svg>
    </View>
  );
}

function SwashUnderline() {
  return (
    <Svg width={98} height={14} viewBox="0 0 98 14" style={{ marginTop: 2 }}>
      <Path
        d="M4 5 C28 11, 58 11, 79 7"
        fill="none"
        stroke="#E86A92"
        strokeOpacity={0.55}
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <Path
        d="M87 11.2 C86.8 11 83.5 8.6 83.5 6.4 C83.5 5.2 84.4 4.3 85.6 4.3 C86.3 4.3 86.8 4.7 87 5.2 C87.2 4.7 87.7 4.3 88.4 4.3 C89.6 4.3 90.5 5.2 90.5 6.4 C90.5 8.6 87.2 11 87 11.2 Z"
        fill="none"
        stroke="#E86A92"
        strokeWidth="1.2"
      />
    </Svg>
  );
}

export function HomeScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const enter = useEntrance("home");
  const { state, sendLocalPing, dismissWelcomeSample } = useDemo();
  const live = useLiveUs();
  const [notifOpen, setNotifOpen] = useState(false);
  const [dismissedSampleIds, setDismissedSampleIds] = useState<string[]>([]);

  const isLive = live.isLive;
  const isSaee = !isLive && state.viewer === "saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const pendingWelcome = useQuery(
    api.spaces.getPendingWelcomePopup,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const dismissWelcomeMutation = useMutation(api.spaces.dismissWelcomePopup);
  const clearMoodWeatherMutation = useMutation(api.spaces.clearMoodWeather);

  const selfColor = isLive
    ? live.spaceData?.profile?.favoriteColor
    : state.profiles[state.viewer].favoriteColor;
  const partnerColor = isLive
    ? live.spaceData?.partner?.favoriteColor
    : state.profiles[isSaee ? "manthan" : "saee"].favoriteColor;
  const livePresence = isLive
    ? live.presenceList?.find((p) => p.userId !== live.userId)?.status ?? "Hidden"
    : state.presenceStatus;

  const timezone = resolveLocalTimezone(isLive ? live.spaceData?.preferences?.timezone : undefined);
  const nowMs = useCalendarNow(timezone);
  const startDateIso = isLive
    ? live.spaceData?.space?.daysStartDate
    : state.sharedSettings.daysStartDate;
  const daysInfo = computeDaysCounter(startDateIso, timezone, nowMs);
  const cal = calendarParts(timezone, nowMs);
  const greetingTime = timeWord(timezone, nowMs);

  const activeMoodWeather = useMemo(() => {
    if (isLive) {
      const sp = live.spaceData?.space;
      if (sp?.moodWeatherMood && sp.moodWeatherExpiresAt && sp.moodWeatherExpiresAt > nowMs) {
        const who = sp.moodWeatherAuthorId === live.userId ? live.selfName : live.partnerName;
        const minsLeft = Math.max(1, Math.ceil((sp.moodWeatherExpiresAt - nowMs) / 60000));
        return { mood: sp.moodWeatherMood as MoodWeatherKind, author: who, minsLeft };
      }
      return null;
    }
    return null;
  }, [isLive, live.partnerName, live.selfName, live.spaceData?.space, live.userId, nowMs]);

  const handleClearMoodWeather = () => {
    tick();
    setAtmosphereRuntime({ moodWeather: null });
    if (isLive && live.spaceId) {
      void clearMoodWeatherMutation({ spaceId: live.spaceId }).catch(() => {});
    }
  };

  const partnerAnswered = isLive
    ? Boolean(live.todayState?.partnerStatus.answered)
    : isSaee
      ? Boolean(state.myAnswer)
      : Boolean(SAMPLE_TODAY_QUESTION.saeeAnswer);
  const myAnswered = isLive
    ? Boolean(live.todayState?.myAnswer && !live.todayState.myAnswer.skipped)
    : isSaee
      ? Boolean(SAMPLE_TODAY_QUESTION.saeeAnswer)
      : Boolean(state.myAnswer);
  const bothAnswered = isLive
    ? Boolean(live.todayState?.isRevealed)
    : partnerAnswered && myAnswered;

  const activePrompt = isLive
    ? live.todayState?.question.prompt ?? "Today’s question is getting ready..."
    : SAMPLE_TODAY_QUESTION.prompt;

  const livePartnerWindow = isLive
    ? live.littleWindows?.find((w) => w.authorId !== live.userId) ?? null
    : null;
  const liveMyWindow = isLive
    ? live.littleWindows?.find((w) => w.authorId === live.userId) ?? null
    : null;

  const summary = live.homeSummary;
  const autoGlowEnabled = isLive
    ? live.spaceData?.preferences?.autoRotateLittleWindow ?? true
    : state.autoGlowLittleWindow;
  const liveMemoryGlow = usePaginatedQuery(
    api.memories.listMemories,
    isLive && live.spaceId && autoGlowEnabled ? { spaceId: live.spaceId } : "skip",
    { initialNumItems: 8 },
  );
  const autoGlowMemPartner = useMemo(() => {
    if (!isLive || !autoGlowEnabled) return null;
    const photos = liveMemoryGlow.results.filter((m) => m.r2Key || m.thumbR2Key);
    if (photos.length === 0) return null;
    const slot = Math.floor(nowMs / (4 * 3600 * 1000)) % photos.length;
    return photos[slot] ?? null;
  }, [autoGlowEnabled, isLive, liveMemoryGlow.results, nowMs]);
  const autoGlowMemSelf = useMemo(() => {
    if (!isLive || !autoGlowEnabled) return null;
    const photos = liveMemoryGlow.results.filter((m) => m.r2Key || m.thumbR2Key);
    if (photos.length === 0) return null;
    const slot = (Math.floor(nowMs / (4 * 3600 * 1000)) + 1) % photos.length;
    return photos[slot] ?? null;
  }, [autoGlowEnabled, isLive, liveMemoryGlow.results, nowMs]);

  const r2Keys = useMemo(
    () => [
      livePartnerWindow?.thumbR2Key ?? livePartnerWindow?.r2Key,
      liveMyWindow?.thumbR2Key ?? liveMyWindow?.r2Key,
      autoGlowMemPartner?.thumbR2Key ?? autoGlowMemPartner?.r2Key,
      autoGlowMemSelf?.thumbR2Key ?? autoGlowMemSelf?.r2Key,
      summary?.resurfacedMemory?.thumbR2Key ?? summary?.resurfacedMemory?.r2Key,
      live.spaceData?.profile?.avatarR2Key,
      live.spaceData?.partner?.avatarR2Key,
      pendingWelcome?.photoR2Key ?? undefined,
    ],
    [
      autoGlowMemPartner,
      autoGlowMemSelf,
      live.spaceData?.partner?.avatarR2Key,
      live.spaceData?.profile?.avatarR2Key,
      liveMyWindow,
      livePartnerWindow,
      pendingWelcome?.photoR2Key,
      summary?.resurfacedMemory,
    ],
  );
  const r2Urls = useR2Urls(live.spaceId, r2Keys);

  const welcomePayload: WelcomeSurprisePayload | null = useMemo(() => {
    if (isLive) {
      if (!pendingWelcome) return null;
      return {
        kind: pendingWelcome.kind,
        popupId: pendingWelcome.popupId ? String(pendingWelcome.popupId) : undefined,
        milestoneKey: pendingWelcome.milestoneKey,
        title: pendingWelcome.title,
        body: pendingWelcome.body,
        photoUrl: pendingWelcome.photoR2Key ? r2Urls[pendingWelcome.photoR2Key] ?? null : null,
      };
    }
    if (!isSaee) return null;
    if (!state.welcomeShownForSaee) {
      return {
        kind: "welcome",
        title: state.welcomeLetterTitle,
        body: state.welcomeLetterBody,
      };
    }
    let todayIso: string;
    try {
      todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(nowMs));
    } catch {
      todayIso = new Date(nowMs).toISOString().slice(0, 10);
    }
    const dueSample = state.scheduledSurprises.find(
      (s) => !s.shown && !dismissedSampleIds.includes(s.id) && s.dateIso <= todayIso,
    );
    if (dueSample) {
      return {
        kind: "scheduled",
        popupId: dueSample.id,
        title: dueSample.title,
        body: dueSample.message,
      };
    }
    return null;
  }, [
    dismissedSampleIds,
    isLive,
    isSaee,
    nowMs,
    pendingWelcome,
    r2Urls,
    state.scheduledSurprises,
    state.welcomeLetterBody,
    state.welcomeLetterTitle,
    state.welcomeShownForSaee,
    timezone,
  ]);

  const handleDismissWelcome = (payload: WelcomeSurprisePayload) => {
    if (isLive && live.spaceId) {
      void dismissWelcomeMutation({
        spaceId: live.spaceId,
        kind: payload.kind,
        popupId: payload.popupId as Id<"surprisePopups"> | undefined,
        milestoneKey: payload.milestoneKey,
        title: payload.title,
        body: payload.body,
      }).catch(() => {});
    } else {
      if (payload.popupId) {
        setDismissedSampleIds((prev) =>
          prev.includes(payload.popupId!) ? prev : [...prev, payload.popupId!],
        );
      }
      dismissWelcomeSample(true);
    }
  };

  const partnerWinUrl =
    (livePartnerWindow?.thumbR2Key && r2Urls[livePartnerWindow.thumbR2Key]) ||
    (livePartnerWindow?.r2Key && r2Urls[livePartnerWindow.r2Key]) ||
    (autoGlowMemPartner?.thumbR2Key && r2Urls[autoGlowMemPartner.thumbR2Key]) ||
    (autoGlowMemPartner?.r2Key && r2Urls[autoGlowMemPartner.r2Key]);
  const myWinUrl =
    (liveMyWindow?.thumbR2Key && r2Urls[liveMyWindow.thumbR2Key]) ||
    (liveMyWindow?.r2Key && r2Urls[liveMyWindow.r2Key]) ||
    (autoGlowMemSelf?.thumbR2Key && r2Urls[autoGlowMemSelf.thumbR2Key]) ||
    (autoGlowMemSelf?.r2Key && r2Urls[autoGlowMemSelf.r2Key]);
  const resurfacedUrl =
    (summary?.resurfacedMemory?.thumbR2Key && r2Urls[summary.resurfacedMemory.thumbR2Key]) ||
    (summary?.resurfacedMemory?.r2Key && r2Urls[summary.resurfacedMemory.r2Key]);
  const selfAvatarUrl = live.spaceData?.profile?.avatarR2Key
    ? r2Urls[live.spaceData.profile.avatarR2Key]
    : undefined;
  const partnerAvatarUrl = live.spaceData?.partner?.avatarR2Key
    ? r2Urls[live.spaceData.partner.avatarR2Key]
    : undefined;

  const previewPartnerUri = usePreviewPhotoUri(isSaee ? "manthan" : "saee");
  const previewSelfUri = usePreviewPhotoUri(isSaee ? "saee" : state.littlePhotoKey);

  const selfAvatarSrc =
    isLive && selfAvatarUrl
      ? { uri: selfAvatarUrl }
      : previewSelfUri.uri
        ? { uri: previewSelfUri.uri }
        : null;
  const partnerAvatarSrc =
    isLive && partnerAvatarUrl
      ? { uri: partnerAvatarUrl }
      : previewPartnerUri.uri
        ? { uri: previewPartnerUri.uri }
        : null;

  const nextPlan = isLive ? summary?.nextPlan ?? null : state.plans.find((p) => p.stage !== "done") ?? null;
  const resurfacedMemory = isLive
    ? summary?.resurfacedMemory ?? null
    : state.memories.find((m) => m.onThisDay) ?? state.memories[0] ?? null;
  const featuredLetter = isLive
    ? summary?.featuredLetter ?? null
    : state.letters.find((l) => l.status === "ready" || l.status === "sealed") ?? null;
  const featuredGoal = isLive
    ? summary?.featuredGoal ?? null
    : state.futureGoals.find((g) => g.status === "active") ?? null;
  const hasClip = isLive
    ? Boolean(summary?.latestClip)
    : Boolean(state.memories.find((m) => m.isClip));
  const clipTitle = isLive
    ? summary?.latestClip?.caption || "Your latest clip"
    : state.memories.find((m) => m.isClip)?.title ?? "";
  const hasNewNotification = isLive
    ? Boolean(summary?.hasNewNotification)
    : state.notificationFeed.some((n) => n.isNew);
  const isQuietPaused = isLive
    ? live.spaceData?.space?.status === "paused"
    : state.quietPause;

  let questionStatusCopy = "Both of you answer";
  if (isLive ? live.todayState?.myAnswer?.skipped : state.iSkipped && !isSaee) {
    questionStatusCopy = "Skipped gently";
  } else if (bothAnswered) {
    questionStatusCopy = "Both answered";
  } else if (partnerAnswered && !myAnswered) {
    questionStatusCopy = `${partnerName} answered`;
  } else if (myAnswered && !partnerAnswered) {
    questionStatusCopy = `Waiting for ${partnerName}`;
  }

  const presencePulse = livePresence === "Available" || livePresence === "Up for a call";

  return (
    <PaperPage tone="dusk">
      {/* 1. Sculpted US Vector Logo + `TOGETHER, ALWAYS` left, Bell + Avatar right */}
      <Animated.View entering={enter(0)} style={{ marginBottom: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
          <View>
            <UsBrandLogo size="sm" />
            <Text
              style={{
                marginTop: 2,
                fontSize: 9.5,
                fontWeight: "600",
                letterSpacing: 2,
                color: colors.mutedForeground,
              }}
            >
              TOGETHER, ALWAYS
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <GlassIconButton
              icon="bell"
              size={40}
              accessibilityLabel="Notifications"
              dotColor={hasNewNotification ? colors.rose : undefined}
              onPress={() => setNotifOpen(true)}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile settings"
              onPress={() => {
                tick();
                router.push("/settings/profile");
              }}
              style={{ borderRadius: 20 }}
            >
              <GlassAvatarRing
                size={40}
                tintColor={selfColor}
                imageSource={selfAvatarSrc}
                fallbackInitial={selfName.slice(0, 1)}
                active
              />
            </Pressable>
          </View>
        </View>
      </Animated.View>

      {/* 2. Tight Editorial Serif Greeting + Right-Aligned Whisper + Botanical Sprig */}
      <Animated.View entering={enter(0)} style={{ marginBottom: 10 }}>
        <View style={{ position: "relative" }}>
          <View style={{ position: "absolute", right: -10, top: 8 }}>
            <BotanicalSprig variant="greeting" />
          </View>

          <View
            style={{
              marginBottom: 4,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                letterSpacing: 1.8,
                color: colors.mutedForeground,
              }}
            >
              {cal.eyebrowDate}
            </Text>

            {activeMoodWeather ? (
              <GlassPill
                active
                accent
                onPress={handleClearMoodWeather}
                className="min-h-[26px] px-2.5 py-0.5"
              >
                <Text className="text-[10.5px] font-semibold text-foreground" numberOfLines={1}>
                  {activeMoodWeather.author}’s mood · {activeMoodWeather.mood} · {activeMoodWeather.minsLeft}m ×
                </Text>
              </GlassPill>
            ) : null}
          </View>

          <Text
            style={{
              fontFamily: "Fraunces_400Regular",
              fontSize: 40,
              lineHeight: 41,
              letterSpacing: -1.1,
              color: colors.foreground,
            }}
          >
            Good {greetingTime},
          </Text>

          <View
            style={{
              marginTop: 1,
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View>
              <Text
                style={{
                  fontFamily: "Fraunces_500Medium_Italic",
                  fontSize: 40,
                  lineHeight: 41,
                  letterSpacing: -1,
                  color: colors.foreground,
                }}
              >
                to us.
              </Text>
              <SwashUnderline />
            </View>

            <View style={{ alignItems: "flex-end", paddingBottom: 4, paddingRight: 2 }}>
              <Text
                style={{
                  fontFamily: "Fraunces_500Medium_Italic",
                  fontSize: 12.5,
                  lineHeight: 16.5,
                  textAlign: "right",
                  color: colors.foreground,
                  opacity: 0.85,
                }}
              >
                {cal.weekday} feels softer{"\n"}when it’s us.
              </Text>
              <View
                style={{
                  marginTop: 4,
                  width: 34,
                  height: 1,
                  backgroundColor: dark ? "rgba(255,255,255,0.22)" : "rgba(154,115,135,0.30)",
                }}
              />
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Hairline Section Separator */}
      <View
        style={{
          height: 1,
          marginBottom: 10,
          backgroundColor: dark ? "rgba(255,255,255,0.12)" : "rgba(154,115,135,0.22)",
        }}
      />

      {/* 3. Large Prominent Days of Us Centerpiece (Bigger 76px Avatars, Connecting Arch, Giant 64px 184) */}
      <Animated.View entering={enter(1)} style={{ marginBottom: 10 }}>
        <View style={{ alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 18,
                height: 1,
                backgroundColor: dark ? "rgba(255,255,255,0.28)" : "rgba(154,115,135,0.38)",
              }}
            />
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                letterSpacing: 2.4,
                color: colors.mutedForeground,
              }}
            >
              DAYS OF US
            </Text>
            <View
              style={{
                width: 18,
                height: 1,
                backgroundColor: dark ? "rgba(255,255,255,0.28)" : "rgba(154,115,135,0.38)",
              }}
            />
          </View>
          <View style={{ marginTop: 4, marginBottom: 2 }}>
            <SymbolView {...symbolProps("heart.fill")} size={10} tintColor={colors.rose} />
          </View>

          <View
            style={{
              position: "relative",
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 14,
              paddingVertical: 4,
            }}
          >
            {/* Connecting Arch Curve Behind Avatars & Number */}
            <View
              pointerEvents="none"
              style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" }}
            >
              <Svg width={290} height={88} viewBox="0 0 290 88">
                <Path
                  d="M 40 70 Q 145 -10 250 70"
                  fill="none"
                  stroke={dark ? "rgba(255,255,255,0.14)" : "rgba(154,115,135,0.22)"}
                  strokeWidth="1.15"
                />
              </Svg>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${partnerName}'s window`}
              onPress={() => {
                tick();
                router.push("/little-window?focus=partner");
              }}
              style={{ alignItems: "center" }}
            >
              <GlassAvatarRing
                size={76}
                tintColor={partnerColor}
                imageSource={partnerAvatarSrc}
                fallbackInitial={partnerName.slice(0, 1)}
                active
                pulse={presencePulse}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Days counter settings"
              onPress={() => {
                tick();
                router.push("/settings/space");
              }}
              style={{ alignItems: "center", paddingHorizontal: 8 }}
            >
              <Text
                style={[
                  {
                    fontFamily: "Fraunces_500Medium",
                    fontSize: 64,
                    lineHeight: 66,
                    letterSpacing: -2,
                    color: colors.foreground,
                  },
                  tabularNums,
                ]}
              >
                {daysInfo.days}
              </Text>
              <Text
                style={{
                  marginTop: -2,
                  fontSize: 12,
                  fontWeight: "500",
                  color: colors.mutedForeground,
                }}
              >
                since {daysInfo.startDateDisplay.toLowerCase()}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Your window"
              onPress={() => {
                tick();
                router.push("/little-window?focus=mine");
              }}
              style={{ alignItems: "center" }}
            >
              <GlassAvatarRing
                size={76}
                tintColor={selfColor}
                imageSource={selfAvatarSrc}
                fallbackInitial={selfName.slice(0, 1)}
                active
              />
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              router.push("/settings/space");
            }}
            style={{
              marginTop: 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderRadius: 999,
              paddingHorizontal: 14,
              paddingVertical: 6,
              backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.72)",
              borderWidth: 1,
              borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.94)",
            }}
          >
            <SymbolView {...symbolProps("calendar")} size={12} tintColor={colors.mutedForeground} />
            <Text
              style={[
                {
                  fontFamily: "Fraunces_500Medium_Italic",
                  fontSize: 12.5,
                  color: colors.mutedForeground,
                },
                tabularNums,
              ]}
            >
              {daysInfo.milestoneLabel
                ? `${daysInfo.milestoneLabel} · Day ${daysInfo.days} ♡`
                : `Day ${daysInfo.days} of forever ♡`}
            </Text>
          </Pressable>
        </View>
      </Animated.View>

      {/* Homepage Pinned Important Message Card under Greeting / Days Hero */}
      <Animated.View entering={enter(1)}>
        <HomePinnedCard
          selfAvatarSrc={selfAvatarSrc}
          partnerAvatarSrc={partnerAvatarSrc}
          selfColor={selfColor}
          partnerColor={partnerColor}
        />
      </Animated.View>

      {/* 4. Compact Frosted QUESTION OF THE DAY Card + Deep Plum CTA */}
      <Animated.View entering={enter(1)} style={{ marginBottom: 12 }}>
        <View style={{ position: "relative" }}>
          <View style={{ position: "absolute", right: -10, top: -18, zIndex: 10 }}>
            <BotanicalSprig variant="card" />
          </View>

          <UsCard
            hero
            variant="accent"
            style={{ paddingHorizontal: 16, paddingVertical: 14, borderRadius: 22 }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View
                  style={{
                    borderRadius: 999,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.74)",
                    borderWidth: 1,
                    borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.94)",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 9,
                      fontWeight: "600",
                      letterSpacing: 1.3,
                      color: colors.mutedForeground,
                    }}
                  >
                    QUESTION OF THE DAY
                  </Text>
                </View>
                <SymbolView {...symbolProps("sparkles")} size={11} tintColor={colors.marigold} />
              </View>
              <SymbolView {...symbolProps("heart")} size={14} tintColor={colors.mutedForeground} />
            </View>

            <Text
              style={{
                marginBottom: 12,
                fontFamily: "Fraunces_400Regular",
                fontSize: 18.5,
                lineHeight: 24,
                letterSpacing: -0.3,
                color: colors.foreground,
              }}
            >
              {activePrompt}
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <GlassAvatarRing
                    size={24}
                    tintColor={partnerColor}
                    imageSource={partnerAvatarSrc}
                    fallbackInitial={partnerName.slice(0, 1)}
                    active
                  />
                  <View style={{ marginLeft: -7 }}>
                    <GlassAvatarRing
                      size={24}
                      tintColor={selfColor}
                      imageSource={selfAvatarSrc}
                      fallbackInitial={selfName.slice(0, 1)}
                      active
                    />
                  </View>
                </View>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 11.5, fontWeight: "500", color: colors.mutedForeground, flex: 1 }}
                >
                  {questionStatusCopy}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  tick();
                  router.push("/(tabs)/days");
                }}
                style={{
                  minHeight: 34,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  overflow: "hidden",
                  borderRadius: 999,
                  paddingHorizontal: 14,
                  shadowColor: "#3D1E3A",
                  shadowOpacity: 0.22,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                }}
              >
                <LinearGradient
                  colors={[...gradients.plumAction]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#FFFFFF" }}>
                  {bothAnswered ? "Open reveal" : "Answer together"}
                </Text>
                <SymbolView {...symbolProps("arrow.right")} size={11} tintColor="#FFFFFF" />
              </Pressable>
            </View>
          </UsCard>
        </View>
      </Animated.View>

      {/* 5. Little Window 2-Up Section — Clearly Visible Right in the Main Frame */}
      <Animated.View entering={enter(2)} style={{ marginBottom: 22 }}>
        <View
          style={{
            marginBottom: 10,
            flexDirection: "row",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text
            style={{
              fontFamily: "Fraunces_400Regular",
              fontSize: 23,
              lineHeight: 27,
              letterSpacing: -0.4,
              color: colors.foreground,
            }}
          >
            Little Window
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              router.push("/little-window?focus=mine&openCompose=1");
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 11,
              paddingVertical: 5,
              borderRadius: 999,
              backgroundColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.82)",
              borderWidth: 1,
              borderColor: dark ? "rgba(255,255,255,0.18)" : "#FFFFFF",
            }}
          >
            <SymbolView {...symbolProps("camera.fill")} size={11} tintColor={colors.rose} />
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                letterSpacing: 0.9,
                color: colors.foreground,
              }}
            >
              UPDATE YOURS
            </Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <PhotoMoment
            compact
            height={162}
            previewKey={isSaee ? "manthan" : "saee"}
            eyebrow={`${partnerName} · Little Window`}
            title={
              isLive
                ? livePartnerWindow?.caption ||
                  (autoGlowMemPartner ? `${autoGlowMemPartner.title} · auto-glow` : "Window quiet today")
                : state.examplesVisible
                  ? "Golden hour, just us."
                  : "Window quiet today"
            }
            subtitle={`♡  ${cal.todayShort}`}
            image={isLive && partnerWinUrl ? { uri: partnerWinUrl } : null}
            onPress={() => router.push("/little-window?focus=partner")}
          />
          <PhotoMoment
            compact
            height={162}
            previewKey={isSaee ? "saee" : state.littlePhotoKey}
            eyebrow="Your Morning · Edit"
            title={
              isLive
                ? liveMyWindow?.caption ||
                  (autoGlowMemSelf ? `${autoGlowMemSelf.title} · auto-glow` : "Tap to update yours")
                : state.examplesVisible
                  ? state.littleNote || "Slow mornings together."
                  : "Tap to add yours"
            }
            subtitle={`♡  ${cal.todayShort}`}
            image={
              isLive && myWinUrl
                ? { uri: myWinUrl }
                : !isLive && state.littlePhotoUri
                  ? { uri: state.littlePhotoUri }
                  : null
            }
            onPress={() => router.push("/little-window?focus=mine&openCompose=1")}
          />
        </View>
      </Animated.View>

      {isQuietPaused ? (
        <GlassSheet variant="subtle" className="mb-4 px-4 py-3" style={{ borderRadius: 18 }}>
          <Text className="text-[14px] text-foreground">
            Quiet mode is on. Nothing will nudge you.
          </Text>
        </GlassSheet>
      ) : null}

      {!isLive && state.offlinePreview ? (
        <GlassSheet variant="subtle" className="mb-4 px-4 py-2.5" style={{ borderRadius: 18 }}>
          <Text className="text-[13px] text-muted-foreground">
            Offline — showing your last shared moment.
          </Text>
        </GlassSheet>
      ) : null}

      <SampleToggle />

      {/* Below-the-fold calm continuation */}
      <Animated.View entering={enter(3)} style={{ marginBottom: 18 }}>
        <ThinkingOfYouPing
          pinged={state.pinged}
          partnerName={partnerName}
          onPing={() => {
            sendLocalPing();
            if (isLive && live.spaceId && live.actions.sendPing) {
              void live.actions.sendPing({ spaceId: live.spaceId }).catch(() => {});
            }
          }}
        />
      </Animated.View>

      {/* Diary, Doodle & Curated Monthly Scrapbook Strip */}
      <Animated.View entering={enter(3)} style={{ marginBottom: 18 }}>
        <GlassSheet className="gap-2.5 px-4 py-3.5" style={{ borderRadius: 24 }}>
          <Text className="text-[10.5px] font-semibold tracking-[1.4px] text-rose">
            OUR WORLD TOGETHER
          </Text>
          <View className="flex-row gap-2">
            <GlassPill onPress={() => router.push("/us/diary")} className="flex-1 min-h-[38px]">
              <Text className="text-[12px] font-semibold text-foreground">Diary</Text>
            </GlassPill>
            <GlassPill onPress={() => router.push("/us/doodle")} className="flex-1 min-h-[38px]">
              <Text className="text-[12px] font-semibold text-foreground">Doodle</Text>
            </GlassPill>
            <GlassPill onPress={() => router.push("/us/scrapbook")} className="flex-1 min-h-[38px]">
              <Text className="text-[12px] font-semibold text-foreground">Scrapbook</Text>
            </GlassPill>
          </View>
        </GlassSheet>
      </Animated.View>

      {featuredLetter ? (
        <Animated.View entering={enter(3)} style={{ marginBottom: 18 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              router.push(
                `/letters/${"_id" in featuredLetter ? featuredLetter._id : featuredLetter.id}`,
              );
            }}
          >
            <UsCard className="px-5 py-4">
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-[11px] font-semibold tracking-[1.4px] text-rose">
                    {featuredLetter.status === "sealed" ? "TIME CAPSULE" : "LETTER WAITING"}
                  </Text>
                  <Text className="font-display text-[20px] text-foreground">
                    {featuredLetter.status === "sealed" && "_id" in featuredLetter
                      ? "Sealed envelope"
                      : featuredLetter.title}
                  </Text>
                  <Text className="text-[13px] text-muted-foreground" style={tabularNums}>
                    {"_id" in featuredLetter
                      ? featuredLetter.status === "sealed"
                        ? `Opens ${new Date(featuredLetter.unlockAt).toLocaleDateString()}`
                        : "Opened for both of you"
                      : `From ${featuredLetter.from} · ${featuredLetter.unlockLabel}`}
                  </Text>
                </View>
                <View
                  className="h-11 w-11 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: dark ? "rgba(232,106,146,0.2)" : "rgba(255,217,226,0.6)",
                  }}
                >
                  <SymbolView
                    {...symbolProps(featuredLetter.status === "sealed" ? "lock.fill" : "envelope.fill")}
                    size={19}
                    tintColor={colors.rose}
                  />
                </View>
              </View>
            </UsCard>
          </Pressable>
        </Animated.View>
      ) : null}

      {hasClip ? (
        <Animated.View entering={enter(3)} style={{ marginBottom: 18 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              router.push("/memories/clips");
            }}
            className="overflow-hidden rounded-card active:scale-[0.99]"
            style={{
              height: 126,
              borderWidth: 1,
              borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.92)",
              shadowColor: "#3D1E3A",
              shadowOpacity: 0.1,
              shadowRadius: 18,
              shadowOffset: { width: 0, height: 8 },
            }}
          >
            <DuskPhotoFrame previewKey="hero" previewIndex={2} style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={["rgba(38,16,38,0.82)", "rgba(38,16,38,0.34)"]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <View className="flex-1 flex-row items-center justify-between px-5">
              <View className="flex-1 gap-1 pr-3">
                <Text className="text-[11px] font-semibold tracking-[1.4px] text-softGold">
                  PRIVATE REELS · JUST US
                </Text>
                <Text numberOfLines={1} className="font-display text-[20px] text-[#FFF8F0]">
                  {clipTitle}
                </Text>
                <Text className="text-[13px] text-[#FFF8F0]/85">
                  Full-screen vertical moments for two
                </Text>
              </View>
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{
                  backgroundColor: "rgba(255,255,255,0.22)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.45)",
                }}
              >
                <SymbolView {...symbolProps("play.fill")} size={20} tintColor="#FFF8F0" />
              </View>
            </View>
          </Pressable>
        </Animated.View>
      ) : null}

      <Animated.View entering={enter(4)}>
        <SectionHeading
          title="On this day"
          action={<QuietAction label="Memories" onPress={() => router.push("/(tabs)/memories")} />}
        />
        {resurfacedMemory ? (
          <PhotoMoment
            previewKey="memory"
            previewIndex={0}
            title={resurfacedMemory.title}
            subtitle={
              "_id" in resurfacedMemory
                ? `${new Date(resurfacedMemory.takenAt).toLocaleDateString()} · ${resurfacedMemory.caption}`
                : `${resurfacedMemory.dateLabel} · ${resurfacedMemory.caption}`
            }
            image={"_id" in resurfacedMemory && resurfacedUrl ? { uri: resurfacedUrl } : null}
            onPress={() => router.push("/(tabs)/memories")}
          />
        ) : (
          <EmptyInvitation
            title="Your keepsake shelf starts with one photo"
            message="Add a quiet moment from today or import a favourite photo together."
            actionLabel="Add first memory"
            onAction={() => router.push("/memories/add")}
          />
        )}
      </Animated.View>

      <Animated.View entering={enter(5)}>
        <SectionHeading
          title="Next plan"
          action={<QuietAction label="All plans" onPress={() => router.push("/us/plans")} />}
        />
        {nextPlan ? (
          <Pressable accessibilityRole="button" onPress={() => router.push("/us/plans")}>
            <UsCard className="p-5">
              <Text className="mb-1 text-[12px] font-semibold tracking-[1px] text-rose" style={tabularNums}>
                {"_id" in nextPlan
                  ? nextPlan.startsAt
                    ? new Date(nextPlan.startsAt).toLocaleDateString()
                    : nextPlan.stage.toUpperCase()
                  : `${nextPlan.dateLabel}${nextPlan.timeLabel ? ` · ${nextPlan.timeLabel}` : ""}`}
              </Text>
              <Text className="mb-1 font-display text-[21px] leading-7 text-foreground">
                {nextPlan.title}
              </Text>
              <Text className="text-[14px] leading-5 text-muted-foreground">
                {"_id" in nextPlan ? nextPlan.notes : nextPlan.note}
              </Text>
            </UsCard>
          </Pressable>
        ) : (
          <EmptyInvitation
            title="What shall we look forward to?"
            message="Keep shared dates, walks, or trips gently in Plans."
            actionLabel="Add a plan"
            onAction={() => router.push("/us/plans")}
          />
        )}
      </Animated.View>

      {featuredGoal ? (
        <Animated.View entering={enter(5)} style={{ marginTop: 18 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push(
                `/us/future/${"_id" in featuredGoal ? featuredGoal._id : featuredGoal.id}`,
              )
            }
          >
            <UsCard className="p-5">
              <Text className="mb-1 text-[11px] font-semibold tracking-[1.4px] text-marigold">
                OUR FUTURE · {featuredGoal.horizon.toUpperCase()}
              </Text>
              <Text className="mb-1 font-display text-[20px] text-foreground">
                {featuredGoal.title}
              </Text>
              <Text className="text-[13px] text-muted-foreground" style={tabularNums}>
                {"_id" in featuredGoal
                  ? featuredGoal.note || "Tap to open gentle steps together"
                  : `${featuredGoal.steps.filter((s) => s.done).length} of ${featuredGoal.steps.length} gentle steps`}
              </Text>
            </UsCard>
          </Pressable>
        </Animated.View>
      ) : null}

      {/* Quick actions + Petal Create Launcher */}
      <View className="mt-7 flex-row items-center justify-center gap-4">
        {[
          { label: "Add", icon: "plus" as const, route: "/create" },
          { label: "Message", icon: "bubble.fill" as const, route: "/(tabs)/chat" },
          { label: "Window", icon: "camera.fill" as const, route: "/little-window" },
          { label: "Call", icon: "phone.fill" as const, route: "/calls/outgoing?mode=audio" },
        ].map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            onPress={() => {
              tick();
              router.push(item.route as never);
            }}
            className="items-center gap-2"
          >
            <GlassSheet
              className="h-14 w-14 items-center justify-center p-0"
              style={{ borderRadius: 28, padding: 0 }}
            >
              <SymbolView {...symbolProps(item.icon)} size={20} tintColor={colors.rose} />
            </GlassSheet>
            <Text className="text-[12px] font-medium text-muted-foreground">{item.label}</Text>
          </Pressable>
        ))}
      </View>

      <View className="mt-9 items-center gap-3 pb-2">
        <PairMark size={36} />
        <Text className="text-center font-display text-[17px] text-foreground">
          You’re all caught up — go make a memory.
        </Text>
      </View>

      <NotificationPopover visible={notifOpen} onClose={() => setNotifOpen(false)} />
      <SurpriseWelcomeModal payload={welcomePayload} onDismiss={handleDismissWelcome} />
    </PaperPage>
  );
}
