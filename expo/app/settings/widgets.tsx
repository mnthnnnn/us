import { useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Toggle } from "@/components/native/Toggle";
import { DuskPhotoFrame, GlassAvatarRing, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { computeDaysCounter } from "@/convex/lib/daysCounter";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  PairMark,
  PageTitle,
  PaperPage,
  SectionHeading,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartbeatHaptic, tick } from "@/lib/haptics";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

type WidgetSize = "2x2" | "4x2" | "4x4";
type WidgetTheme = "blush" | "midnight";

export default function WidgetsSettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, sendLocalPing } = useDemo();
  const { partnerAvatarSrc } = useSpaceAvatars();

  const updatePrefs = useMutation(api.spaces.updatePreferences);
  const sendSinglePulseLive = useMutation(api.heartbeats.sendSinglePulse);
  const reactWindowLive = useMutation(api.days.reactToLittleWindow);
  const widgetSnap = useQuery(
    api.us.getWidgetSnapshot,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const [widgetSize, setWidgetSize] = useState<WidgetSize>("4x2");
  const [widgetTheme, setWidgetTheme] = useState<WidgetTheme>("blush");
  const [localWindowLoved, setLocalWindowLoved] = useState(false);
  const [pingNotice, setPingNotice] = useState<string | null>(null);

  const daysInfo = computeDaysCounter(
    isLive ? widgetSnap?.daysStartDate ?? live.spaceData?.space?.daysStartDate : state.sharedSettings.daysStartDate,
    isLive ? live.spaceData?.preferences?.timezone : "Asia/Kolkata",
  );

  const lockEnabled = isLive
    ? Boolean(live.spaceData?.preferences?.appLockEnabled)
    : state.appLock.enabled;
  const showPhotoWhenLocked = isLive
    ? Boolean(live.spaceData?.preferences?.widgetShowPhotoWhenLocked)
    : true;
  const hidePhotoNow = isLive
    ? Boolean(widgetSnap?.lockRedacted)
    : lockEnabled && !showPhotoWhenLocked;

  const partnerWin = widgetSnap?.partnerWindow ?? null;
  const urls = useR2Urls(
    live.spaceId,
    useMemo(() => [partnerWin?.thumbR2Key ?? partnerWin?.r2Key], [partnerWin]),
  );
  const partnerImg =
    (partnerWin?.thumbR2Key && urls[partnerWin.thumbR2Key]) ||
    (partnerWin?.r2Key && urls[partnerWin.r2Key]);

  const darkCard = widgetTheme === "midnight";
  const cardBg = darkCard ? "rgba(28, 12, 36, 0.94)" : "rgba(255, 250, 245, 0.92)";
  const fgColor = darkCard ? "#FFF8F0" : "#3D1E3A";
  const mutedColor = darkCard ? "#C9A9BA" : "#8A6B7E";
  const partnerName = isLive ? live.partnerName : state.viewer === "saee" ? "Manthan" : "Saee";

  const heartbeatWidgetText = hidePhotoNow
    ? "App lock is on — open Us to feel heartbeats"
    : `Touch and hold in Us to send ${partnerName} your pulse live`;

  const widgetHeight = widgetSize === "2x2" ? 168 : widgetSize === "4x2" ? 176 : 264;
  const widgetWidth = widgetSize === "2x2" ? 184 : "100%";

  const handleWidgetPing = () => {
    heartbeatHaptic();
    playSoundCue("ping");
    if (isLive && live.spaceId) {
      void sendSinglePulseLive({ spaceId: live.spaceId }).catch(() => {});
    } else {
      sendLocalPing();
    }
    setPingNotice(`Sent a Two Heartbeats pulse to ${partnerName} ♡`);
    setTimeout(() => setPingNotice(null), 2400);
  };

  const handleWidgetHeart = () => {
    heartbeatHaptic();
    playSoundCue("petal");
    if (isLive && live.spaceId) {
      void sendSinglePulseLive({ spaceId: live.spaceId }).catch(() => {});
      if (partnerWin?._id) {
        void reactWindowLive({ spaceId: live.spaceId, windowId: partnerWin._id }).catch(() => {});
      }
    } else {
      setLocalWindowLoved((v) => !v);
    }
    setPingNotice(`Heartbeat pulse sent to ${partnerName} ♡`);
    setTimeout(() => setPingNotice(null), 2200);
  };

  const lovedState = isLive ? Boolean(partnerWin?.lovedByMe) : localWindowLoved;

  return (
    <PaperPage tone="warm">
      <AppBack />
      <PageTitle
        eyebrow="Home-screen widgets"
        title="Always close, never loud"
        detail="Flagship Little Window Android widget updates instantaneously via high-priority FCM push whenever your partner shares a photo."
      />

      {/* Controls: Size (2x2 / 4x2 / 4x4) & Theme (Blush Ivory / Midnight Rose) & Privacy */}
      <UsCard className="mb-5 gap-3.5 p-4">
        <View className="flex-row gap-2">
          {(["2x2", "4x2", "4x4"] as WidgetSize[]).map((sz) => (
            <GlassPill
              key={sz}
              active={widgetSize === sz}
              accent={widgetSize === sz}
              onPress={() => setWidgetSize(sz)}
              className="flex-1 min-h-[36px]"
            >
              <Text className="text-[12px] font-semibold text-foreground">{sz}</Text>
            </GlassPill>
          ))}
        </View>
        <View className="flex-row gap-2">
          {(
            [
              ["blush", "Blush Ivory"],
              ["midnight", "Midnight Rose"],
            ] as const
          ).map(([th, label]) => (
            <GlassPill
              key={th}
              active={widgetTheme === th}
              accent={widgetTheme === th}
              onPress={() => setWidgetTheme(th)}
              className="flex-1 min-h-[36px]"
            >
              <Text className="text-[12px] font-semibold text-foreground">{label}</Text>
            </GlassPill>
          ))}
        </View>

        {lockEnabled ? (
          <Toggle
            label="Show Little Window photo while App Lock is active"
            detail="Privacy rule: off by default unless you opt in"
            value={showPhotoWhenLocked}
            onChange={(v) => {
              tick();
              if (isLive && live.spaceId) {
                void updatePrefs({ spaceId: live.spaceId, widgetShowPhotoWhenLocked: v }).catch(
                  () => {},
                );
              }
            }}
          />
        ) : null}
      </UsCard>

      {pingNotice ? (
        <GlassSheet variant="accent" className="mb-4 px-4 py-2.5" style={{ borderRadius: 18 }}>
          <Text className="text-[13px] font-medium text-foreground">{pingNotice}</Text>
        </GlassSheet>
      ) : null}

      {/* (b) Flagship Instant Little Window Widget */}
      <SectionHeading title={`Flagship · Little Window (${widgetSize})`} />
      <View className="mb-5 items-center">
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/little-window?focus=partner")}
          style={{
            width: widgetWidth,
            height: widgetHeight,
            borderRadius: 28,
            overflow: "hidden",
            backgroundColor: cardBg,
            borderWidth: 1.5,
            borderColor: darkCard ? "rgba(232,106,146,0.35)" : "#FFFFFF",
          }}
        >
          {hidePhotoNow ? (
            <View className="flex-1 items-center justify-center p-4">
              <PairMark size={40} />
              <Text style={{ color: fgColor }} className="mt-2 text-center font-display text-[17px]">
                Locked privately
              </Text>
              <Text style={{ color: mutedColor }} className="text-center text-[11.5px]">
                Tap to unlock Us
              </Text>
            </View>
          ) : (
            <>
              <DuskPhotoFrame
                source={isLive && partnerImg ? { uri: partnerImg } : null}
                previewKey={state.viewer === "saee" ? "manthan" : "saee"}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={["rgba(22,10,30,0.28)", "rgba(22,10,30,0.08)", "rgba(22,10,30,0.72)"]}
                style={StyleSheet.absoluteFill}
              />
              <View className="flex-1 justify-between p-3.5">
                <View className="flex-row items-center justify-between gap-2">
                  <View
                    className="flex-row items-center gap-1.5 rounded-full px-2.5 py-1"
                    style={{ backgroundColor: "rgba(255,248,240,0.88)" }}
                  >
                    <GlassAvatarRing
                      size={18}
                      imageSource={partnerAvatarSrc}
                      fallbackInitial={partnerName.slice(0, 1)}
                      active
                    />
                    <Text className="text-[11px] font-semibold text-[#3D1E3A]">
                      {partnerName} · {isLive ? "live" : "just now"}
                    </Text>
                  </View>
                  <View
                    className="rounded-full px-2 py-0.5"
                    style={{ backgroundColor: "rgba(27,12,32,0.52)" }}
                  >
                    <Text className="text-[10.5px] font-semibold text-[#FFF8F0]" style={tabularNums}>
                      {daysInfo.days}d
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center justify-between gap-2">
                  <Text className="flex-1 text-[12px] font-medium text-white" numberOfLines={1}>
                    {!isLive && state.offlinePreview
                      ? "waiting for connection"
                      : partnerWin?.caption || "Golden hour, just us."}
                  </Text>
                  <View className="flex-row gap-1.5">
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        handleWidgetHeart();
                      }}
                      className="h-8 w-8 items-center justify-center rounded-full"
                      style={{ backgroundColor: "rgba(255,248,240,0.9)" }}
                    >
                      <SymbolView
                        {...symbolProps(lovedState ? "heart.fill" : "heart")}
                        size={14}
                        tintColor="#E86A92"
                      />
                    </Pressable>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        handleWidgetPing();
                      }}
                      className="h-8 w-8 items-center justify-center rounded-full"
                      style={{ backgroundColor: "rgba(255,248,240,0.9)" }}
                    >
                      <SymbolView {...symbolProps("sparkles")} size={14} tintColor="#F2A93B" />
                    </Pressable>
                  </View>
                </View>
              </View>
            </>
          )}
        </Pressable>
      </View>

      {/* (a) Days Counter + (c) Today's Question + (d) One-Tap Ping + (e) Next Countdown */}
      <SectionHeading title="All companion widgets" />
      <View className="mb-5 gap-3.5">
        <Pressable onPress={() => router.push("/(tabs)")}>
          <View
            className="flex-row items-center justify-between rounded-[26px] p-4"
            style={{
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: darkCard ? "rgba(255,255,255,0.14)" : "#FFFFFF",
            }}
          >
            <View>
              <Text style={{ color: colors.rose }} className="text-[10.5px] font-semibold tracking-[1.4px]">
                DAYS OF US
              </Text>
              <Text style={[{ color: fgColor }, tabularNums]} className="font-display text-[26px]">
                {daysInfo.headline}
              </Text>
              <Text style={{ color: mutedColor }} className="text-[12px]">
                {daysInfo.caption}
              </Text>
            </View>
            <PairMark size={40} />
          </View>
        </Pressable>

        <Pressable onPress={() => router.push("/(tabs)/days")}>
          <View
            className="rounded-[26px] p-4"
            style={{
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: darkCard ? "rgba(255,255,255,0.14)" : "#FFFFFF",
            }}
          >
            <Text style={{ color: colors.marigold }} className="text-[10.5px] font-semibold tracking-[1.4px]">
              TWO HEARTBEATS · ONE RHYTHM
            </Text>
            <Text style={{ color: fgColor }} className="mt-1 font-display text-[17px]">
              {heartbeatWidgetText}
            </Text>
          </View>
        </Pressable>

        <Pressable onPress={handleWidgetPing}>
          <View
            className="flex-row items-center justify-between rounded-[26px] p-4"
            style={{
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: darkCard ? "rgba(255,255,255,0.14)" : "#FFFFFF",
            }}
          >
            <View>
              <Text style={{ color: colors.rose }} className="text-[10.5px] font-semibold tracking-[1.4px]">
                ONE-TAP HEARTBEAT PING
              </Text>
              <Text style={{ color: fgColor }} className="font-display text-[18px]">
                Tap to send warmth to {partnerName}
              </Text>
            </View>
            <LinearGradient
              colors={[...gradients.rosePeach]}
              style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" }}
            >
              <SymbolView {...symbolProps("heart.fill")} size={18} tintColor="#FFFFFF" />
            </LinearGradient>
          </View>
        </Pressable>

        <Pressable onPress={() => router.push("/(tabs)")}>
          <View
            className="rounded-[26px] p-4"
            style={{
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: darkCard ? "rgba(255,255,255,0.14)" : "#FFFFFF",
            }}
          >
            <Text style={{ color: colors.rose }} className="text-[10.5px] font-semibold tracking-[1.4px]">
              PINNED MESSAGE · SMALL WIDGET
            </Text>
            {hidePhotoNow ? (
              <Text style={{ color: mutedColor }} className="mt-1 font-display-italic text-[16px]">
                Locked privately — open Us to read pinned note
              </Text>
            ) : (
              <>
                <Text style={{ color: fgColor }} className="mt-1 font-display-italic text-[17px]">
                  “
                  {isLive
                    ? widgetSnap?.pinnedMessage?.body ?? "No pinned note on Home yet — tap to pin"
                    : (state.homePins ?? []).find(
                        (p) => p.status === "active" && p.showFromAt <= Date.now(),
                      )?.body ?? "Pin a message for her — opens in Us"}
                  ”
                </Text>
                <Text style={{ color: mutedColor }} className="mt-1 text-[11px]">
                  {isLive && widgetSnap?.pinnedMessage
                    ? `${widgetSnap.pinnedMessage.authorId === live.userId ? live.selfName : partnerName} · ${widgetSnap.pinnedMessage.occasion}`
                    : "Manthan & Saee · Private small widget"}
                </Text>
              </>
            )}
          </View>
        </Pressable>

        <Pressable onPress={() => router.push("/us/plans")}>
          <View
            className="rounded-[26px] p-4"
            style={{
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: darkCard ? "rgba(255,255,255,0.14)" : "#FFFFFF",
            }}
          >
            <Text style={{ color: colors.rose }} className="text-[10.5px] font-semibold tracking-[1.4px]">
              NEXT PLAN / LETTER COUNTDOWN
            </Text>
            <Text style={{ color: fgColor }} className="mt-1 font-display text-[18px]">
              {widgetSnap?.nextCountdown?.title ?? "Our anniversary · 12 Aug 2026"}
            </Text>
          </View>
        </Pressable>
      </View>

      {/* Setup Guide (Saee Android vs Manthan iPhone PWA) */}
      <SectionHeading title="How to add on both phones" />
      <UsCard className="gap-3 p-5">
        <Text className="text-[12px] font-semibold tracking-[1px] text-rose">
          SAEE'S ANDROID PHONE (FLAGSHIP WIDGET)
        </Text>
        <Text className="text-[14px] leading-5 text-foreground">
          1. Long-press any empty space on your Android home screen → tap Widgets → find US → drag Little Window (2×2, 4×2, or 4×4).
          {"\n"}2. Push-driven refresh: whenever Manthan posts a Little Window photo, Convex sends a high-priority FCM data push so your widget updates cleanly without background polling.
        </Text>
        <Text className="mt-2 text-[12px] font-semibold tracking-[1px] text-marigold">
          MANTHAN'S IPHONE (PWA + HONEST IOS LIMITS)
        </Text>
        <Text className="text-[14px] leading-5 text-muted-foreground">
          iOS Safari Home-Screen PWAs do not support native iOS WidgetKit home-screen extensions. Instead, installing US via Share → Add to Home Screen gives full-screen launch shortcuts, Web Push alerts, and direct-item icon badges cleanly.
        </Text>
      </UsCard>
    </PaperPage>
  );
}
