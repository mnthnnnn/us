import { useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient as SvgGrad, Path, Stop } from "react-native-svg";

import { GlassAvatarRing, GlassPill } from "@/components/ui/LiquidGlass";
import { computeDaysCounter } from "@/convex/lib/daysCounter";
import { api } from "@/convex/_generated/api";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { UsCard } from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartbeatLubDubHaptic, heartBurstHaptic, success, tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { armWebAudio, playHeartbeatLubDub, playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

function HeartEcgGlyph({
  size = 112,
  pulsing,
  merged,
}: {
  size?: number;
  pulsing: boolean;
  merged: boolean;
}) {
  const reduce = useReduceMotion();
  const beatScale = useSharedValue(1);

  useEffect(() => {
    if (reduce) {
      beatScale.value = 1;
      return;
    }
    if (pulsing || merged) {
      beatScale.value = withRepeat(
        withSequence(
          withTiming(1.11, { duration: 150, easing: Easing.out(Easing.cubic) }),
          withTiming(1.01, { duration: 110, easing: Easing.inOut(Easing.cubic) }),
          withTiming(1.07, { duration: 130, easing: Easing.out(Easing.cubic) }),
          withTiming(1.0, { duration: 440, easing: Easing.inOut(Easing.cubic) }),
        ),
        -1,
        false,
      );
    } else {
      beatScale.value = withRepeat(
        withSequence(
          withTiming(1.028, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
          withTiming(1.0, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      );
    }
  }, [beatScale, merged, pulsing, reduce]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: beatScale.value }],
  }));

  const height = Math.round(size * 0.9);
  return (
    <Animated.View style={[{ width: size, height, alignItems: "center", justifyContent: "center" }, animatedStyle]}>
      <Svg width={size} height={height} viewBox="0 0 120 108" fill="none">
        <Defs>
          <SvgGrad id="hbRoseGold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={merged ? "#F2A93B" : "#E8937E"} />
            <Stop offset="55%" stopColor="#E28B82" />
            <Stop offset="100%" stopColor={merged ? "#E86A92" : "#CFA08C"} />
          </SvgGrad>
        </Defs>
        {/* Delicate minimal single heart outline */}
        <Path
          d="M60 95 C60 95 16 67 16 37 C16 21 28.5 11 41.5 11 C50 11 56.8 15.6 60 22.2 C63.2 15.6 70 11 78.5 11 C91.5 11 104 21 104 37 C104 67 60 95 60 95 Z"
          stroke="url(#hbRoseGold)"
          strokeWidth={merged ? 2.4 : 2.0}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={merged ? "rgba(242,169,59,0.10)" : pulsing ? "rgba(232,106,146,0.06)" : "none"}
        />
        {/* Clean thin horizontal ECG heartbeat trace across center */}
        <Path
          d="M8 54 H39 L45 44 L51 64 L57 34 L63 72 L69 48 L74 54 H112"
          stroke="url(#hbRoseGold)"
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

function TouchHandIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 4.5 A4.2 4.2 0 0 0 7.8 8.7 M12 2.2 A6.5 6.5 0 0 0 5.5 8.7"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
        opacity={0.75}
      />
      <Path
        d="M10.5 13 V6.8 C10.5 5.95 11.15 5.3 12 5.3 C12.85 5.3 13.5 5.95 13.5 6.8 V11.5 H14.8 C15.5 11.5 16.1 12 16.2 12.65 L17.9 12.95 C18.65 13.1 19.2 13.75 19.2 14.55 V17.5 C19.2 19.75 17.4 21.5 15.15 21.5 H12.2 C10.75 21.5 9.45 20.75 8.7 19.55 L6.7 16.3 C6.3 15.65 6.5 14.8 7.15 14.4 C7.75 14.05 8.5 14.2 8.95 14.75 L10.5 16.6 V13 Z"
        stroke={color}
        strokeWidth={1.45}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function formatFeltAgo(ts: number | null | undefined): string | null {
  if (!ts) return null;
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 45) return "just now";
  if (diffSec < 3600) return `${Math.max(1, Math.round(diffSec / 60))}m ago`;
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function TwoHeartbeatsSection({ variant }: { variant: "full" | "card" }) {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const reduce = useReduceMotion();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state } = useDemo();

  const startHoldLive = useMutation(api.heartbeats.startHold);
  const renewHoldLive = useMutation(api.heartbeats.renewHold);
  const endHoldLive = useMutation(api.heartbeats.endHold);
  const toggleMuteLive = useMutation(api.heartbeats.setHeartbeatMute);

  const hbState = useQuery(
    api.heartbeats.getState,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const resolvedPartnerKey =
    live.spaceData?.partner?.avatarR2Key ?? live.spaceData?.partnerPreset?.avatarR2Key;
  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(
      () => [live.spaceData?.profile?.avatarR2Key, resolvedPartnerKey],
      [resolvedPartnerKey, live.spaceData?.profile?.avatarR2Key],
    ),
  );

  const isSaee = !isLive && state.viewer === "saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const previewSelf = usePreviewPhotoUri(isSaee ? "saee" : "manthan");
  const previewPartner = usePreviewPhotoUri(isSaee ? "manthan" : "saee");
  const selfAvatarUrl = live.spaceData?.profile?.avatarR2Key
    ? r2Urls[live.spaceData.profile.avatarR2Key]
    : undefined;
  const partnerAvatarUrl = resolvedPartnerKey ? r2Urls[resolvedPartnerKey] : undefined;
  const selfAvatarSrc = isLive && selfAvatarUrl ? { uri: selfAvatarUrl } : previewSelf.uri ? { uri: previewSelf.uri } : null;
  const partnerAvatarSrc = isLive && partnerAvatarUrl ? { uri: partnerAvatarUrl } : previewPartner.uri ? { uri: previewPartner.uri } : null;

  const selfColor = isLive ? live.spaceData?.profile?.favoriteColor || "#E86A92" : "#E86A92";
  const partnerColor = isLive ? live.spaceData?.partner?.favoriteColor || "#F2A93B" : "#F2A93B";

  const [localHolding, setLocalHolding] = useState(false);
  const [demoPartnerHolding, setDemoPartnerHolding] = useState(false);
  const [demoMuted, setDemoMuted] = useState(false);
  const [mergedFlash, setMergedFlash] = useState(false);

  const holdStartRef = useRef<number>(0);
  const mergedDuringHoldRef = useRef(false);
  const senderLoopRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const renewLoopRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const partnerHolding = isLive ? Boolean(hbState?.partnerHolding) : demoPartnerHolding && !demoMuted;
  const myHolding = localHolding || Boolean(isLive && hbState?.myHolding);
  const bothHolding = (myHolding && partnerHolding) || mergedFlash;
  const anyPulsing = myHolding || partnerHolding;
  const myPaused = isLive ? Boolean(hbState?.myPaused) : demoMuted;
  const partnerPaused = isLive ? Boolean(hbState?.partnerPaused) : false;

  const partnerHere = useMemo(() => {
    if (!isLive) return true;
    const p = live.presenceList?.find((row) => row.userId !== live.userId);
    return p?.status === "Available" || p?.status === "Up for a call";
  }, [isLive, live.presenceList, live.userId]);

  const daysInfo = computeDaysCounter(
    isLive ? live.spaceData?.space?.daysStartDate : state.sharedSettings.daysStartDate,
    isLive ? live.spaceData?.preferences?.timezone : "Asia/Kolkata",
  );

  // Concentric thin ripple animation while holding / receiving
  const ring1 = useSharedValue(1);
  const ring1Op = useSharedValue(0.22);
  const ring2 = useSharedValue(1);
  const ring2Op = useSharedValue(0.14);
  const btnScale = useSharedValue(1);

  useEffect(() => {
    if (reduce) return;
    if (anyPulsing || bothHolding) {
      ring1.value = withRepeat(
        withSequence(
          withTiming(1.38, { duration: 1200, easing: Easing.out(Easing.cubic) }),
          withTiming(1.0, { duration: 0 }),
        ),
        -1,
        false,
      );
      ring1Op.value = withRepeat(
        withSequence(
          withTiming(0.0, { duration: 1200, easing: Easing.out(Easing.cubic) }),
          withTiming(0.32, { duration: 0 }),
        ),
        -1,
        false,
      );
      ring2.value = withRepeat(
        withSequence(
          withTiming(1.56, { duration: 1500, easing: Easing.out(Easing.cubic) }),
          withTiming(1.0, { duration: 0 }),
        ),
        -1,
        false,
      );
      ring2Op.value = withRepeat(
        withSequence(
          withTiming(0.0, { duration: 1500, easing: Easing.out(Easing.cubic) }),
          withTiming(0.22, { duration: 0 }),
        ),
        -1,
        false,
      );
    } else {
      ring1.value = withTiming(1, { duration: 300 });
      ring1Op.value = withTiming(0.16, { duration: 300 });
      ring2.value = withTiming(1, { duration: 300 });
      ring2Op.value = withTiming(0.1, { duration: 300 });
    }
  }, [anyPulsing, bothHolding, reduce, ring1, ring1Op, ring2, ring2Op]);

  useEffect(() => {
    if (myHolding && partnerHolding && !mergedDuringHoldRef.current) {
      mergedDuringHoldRef.current = true;
      setMergedFlash(true);
      heartBurstHaptic();
      playSoundCue("petal");
    }
  }, [myHolding, partnerHolding]);

  const stopLoops = useCallback(() => {
    if (senderLoopRef.current) {
      clearInterval(senderLoopRef.current);
      senderLoopRef.current = null;
    }
    if (renewLoopRef.current) {
      clearInterval(renewLoopRef.current);
      renewLoopRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoops(), [stopLoops]);

  const handlePressIn = useCallback(() => {
    if (localHolding) return;
    armWebAudio();
    setLocalHolding(true);
    setMergedFlash(false);
    mergedDuringHoldRef.current = partnerHolding;
    holdStartRef.current = Date.now();
    btnScale.value = withSpring(0.96, { dampingRatio: 0.85 });

    const triggerOwnBeat = () => {
      const heldSec = Math.max(0, (Date.now() - holdStartRef.current) / 1000);
      const intensity = Math.min(0.92, 0.35 + (heldSec / 12) * 0.57);
      heartbeatLubDubHaptic(intensity);
      // On active TouchScreen/sender side we also give whisper sound feedback if sounds enabled
      playHeartbeatLubDub(intensity * 0.8);
    };

    triggerOwnBeat();
    stopLoops();
    senderLoopRef.current = setInterval(triggerOwnBeat, 833);

    if (isLive && live.spaceId) {
      void startHoldLive({ spaceId: live.spaceId }).catch(() => {});
      renewLoopRef.current = setInterval(() => {
        if (live.spaceId) {
          void renewHoldLive({ spaceId: live.spaceId }).catch(() => {});
        }
      }, 10_000);
    }
  }, [btnScale, isLive, live.spaceId, localHolding, partnerHolding, renewHoldLive, startHoldLive, stopLoops]);

  const handlePressOut = useCallback(() => {
    if (!localHolding) return;
    setLocalHolding(false);
    stopLoops();
    btnScale.value = withSpring(1, { dampingRatio: 0.85 });

    const durationMs = Math.max(300, Date.now() - holdStartRef.current);
    const merged = mergedDuringHoldRef.current;

    if (isLive && live.spaceId) {
      void endHoldLive({
        spaceId: live.spaceId,
        durationMs,
        clientMergeDetected: merged,
      })
        .then((res) => {
          if (res?.togetherMerge) {
            success();
            setMergedFlash(true);
            setTimeout(() => setMergedFlash(false), 3200);
          }
        })
        .catch(() => {});
    } else if (merged) {
      success();
      setMergedFlash(true);
      setTimeout(() => setMergedFlash(false), 3200);
    }
  }, [btnScale, endHoldLive, isLive, live.spaceId, localHolding, stopLoops]);

  const ring1Style = useAnimatedStyle(() => ({
    transform: [{ scale: ring1.value }],
    opacity: ring1Op.value,
  }));
  const ring2Style = useAnimatedStyle(() => ({
    transform: [{ scale: ring2.value }],
    opacity: ring2Op.value,
  }));
  const btnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }],
  }));

  const feltAgo = formatFeltAgo(hbState?.partnerLastSentAt);
  let headline = "Feel my heartbeat";
  let subWhisper = "Hold to feel their pulse";

  if (bothHolding) {
    headline = "Your hearts beat together";
    subWhisper = "Saved gently in Our Diary ♡";
  } else if (partnerHolding) {
    headline = `${partnerName}'s heartbeat`;
    subWhisper = `Feeling ${partnerName}'s pulse live`;
  } else if (localHolding) {
    headline = "Feel my heartbeat";
    subWhisper = `${partnerName} will feel every beat`;
  } else if (partnerPaused) {
    subWhisper = `${partnerName} paused heartbeats gently`;
  } else if (myPaused) {
    subWhisper = "Incoming heartbeats paused · tap Unpause below";
  } else if (feltAgo) {
    subWhisper = `${partnerName} felt your heartbeat ${feltAgo}`;
  } else if (partnerHere) {
    subWhisper = `${partnerName} is here · hold to share your pulse`;
  }

  const ringStrokeColor = dark ? "rgba(255,217,226,0.28)" : "rgba(186,120,132,0.32)";
  const pillBg = dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.72)";
  const pillBorder = dark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.92)";

  if (variant === "card") {
    return (
      <UsCard hero variant="accent" style={{ paddingHorizontal: 18, paddingVertical: 18, borderRadius: 26 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <GlassAvatarRing size={26} tintColor={selfColor} imageSource={selfAvatarSrc} fallbackInitial={selfName.slice(0, 1)} active />
              <View style={{ marginLeft: -6 }}>
                <GlassAvatarRing size={26} tintColor={partnerColor} imageSource={partnerAvatarSrc} fallbackInitial={partnerName.slice(0, 1)} active={partnerHere || partnerHolding} pulse={partnerHolding} />
              </View>
            </View>
            <Text style={{ fontSize: 10, fontWeight: "600", letterSpacing: 1.8, color: colors.mutedForeground }}>
              TWO HEARTS · ONE RHYTHM
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open full Two Heartbeats"
            onPress={() => {
              tick();
              router.push("/(tabs)/days");
            }}
            style={{ padding: 6 }}
          >
            <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={colors.mutedForeground} />
          </Pressable>
        </View>

        <View style={{ alignItems: "center", paddingVertical: 6 }}>
          <HeartEcgGlyph size={82} pulsing={anyPulsing} merged={bothHolding} />
          <Text
            style={{
              marginTop: 4,
              fontFamily: "Fraunces_500Medium_Italic",
              fontSize: 25,
              lineHeight: 29,
              letterSpacing: -0.4,
              color: colors.foreground,
              textAlign: "center",
            }}
          >
            {headline}
          </Text>

          <Animated.View style={[{ marginTop: 14 }, btnAnimStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Touch and hold to send heartbeat"
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              onResponderTerminate={handlePressOut}
              style={{
                minHeight: 48,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                borderRadius: 999,
                paddingHorizontal: 24,
                paddingVertical: 11,
                backgroundColor: localHolding
                  ? dark
                    ? "rgba(232,106,146,0.28)"
                    : "rgba(255,217,226,0.68)"
                  : pillBg,
                borderWidth: 1,
                borderColor: pillBorder,
                shadowColor: "#B0627C",
                shadowOpacity: 0.12,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 6 },
                ...(Platform.OS === "web"
                  ? ({ backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)" } as object)
                  : null),
              }}
            >
              <TouchHandIcon color={colors.foreground} />
              <Text style={{ fontSize: 15, fontWeight: "500", color: colors.foreground }}>
                {localHolding ? "Sending pulse..." : "Touch and hold"}
              </Text>
            </Pressable>
          </Animated.View>

          <Text style={{ marginTop: 10, fontSize: 12.5, color: colors.mutedForeground, textAlign: "center" }}>
            {subWhisper}
          </Text>
        </View>
      </UsCard>
    );
  }

  return (
    <View style={{ flex: 1, minHeight: 610, justifyContent: "space-between", paddingTop: 6, paddingBottom: 16 }}>
      {/* Top Corners: Self Avatar Left · Tiny Rose Heart Center · Partner Avatar Right */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Your profile"
          onPress={() => {
            tick();
            router.push("/settings/profile");
          }}
          style={{ alignItems: "center", gap: 4 }}
        >
          <GlassAvatarRing
            size={50}
            tintColor={selfColor}
            imageSource={selfAvatarSrc}
            fallbackInitial={selfName.slice(0, 1)}
            active={myHolding}
            pulse={myHolding}
          />
          <Text style={{ fontSize: 12.5, fontWeight: "500", color: colors.foreground }}>You</Text>
        </Pressable>

        <View style={{ alignItems: "center", marginTop: -12 }}>
          <SymbolView
            {...symbolProps("heart.fill")}
            size={13}
            tintColor={bothHolding ? colors.marigold : colors.rose}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${partnerName} profile`}
          onPress={() => {
            tick();
            router.push("/us/partner");
          }}
          style={{ alignItems: "center", gap: 4 }}
        >
          <GlassAvatarRing
            size={50}
            tintColor={partnerColor}
            imageSource={partnerAvatarSrc}
            fallbackInitial={partnerName.slice(0, 1)}
            active={partnerHere || partnerHolding}
            pulse={partnerHolding}
          />
          <Text style={{ fontSize: 12.5, fontWeight: "500", color: colors.foreground }}>{partnerName}</Text>
        </Pressable>
      </View>

      {/* Center Sanctuary: Generous Whitespace · Concentric Hairline Ripples · Single Rose-Gold Heart+ECG · Serif · One Pill */}
      <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 20 }}>
        <View style={{ position: "relative", width: 220, height: 185, alignItems: "center", justifyContent: "center" }}>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                width: 210,
                height: 210,
                borderRadius: 105,
                borderWidth: 1,
                borderColor: ringStrokeColor,
              },
              ring2Style,
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                width: 170,
                height: 170,
                borderRadius: 85,
                borderWidth: 1,
                borderColor: ringStrokeColor,
              },
              ring1Style,
            ]}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Touch and hold heart"
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            onResponderTerminate={handlePressOut}
            style={{ padding: 12 }}
          >
            <HeartEcgGlyph size={120} pulsing={anyPulsing} merged={bothHolding} />
          </Pressable>
        </View>

        <Text
          style={{
            marginTop: 10,
            fontFamily: "Fraunces_500Medium_Italic",
            fontSize: 40,
            lineHeight: 45,
            letterSpacing: -0.8,
            color: colors.foreground,
            textAlign: "center",
          }}
        >
          {bothHolding ? "Your hearts\nbeat together" : "Feel my\nheartbeat"}
        </Text>

        <Text
          style={{
            marginTop: 12,
            fontSize: 11,
            fontWeight: "600",
            letterSpacing: 2.2,
            color: colors.mutedForeground,
            textAlign: "center",
          }}
        >
          TWO HEARTS · ONE RHYTHM
        </Text>

        <Animated.View style={[{ marginTop: 28 }, btnAnimStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Touch and hold to send your heartbeat"
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            onResponderTerminate={handlePressOut}
            style={{
              minWidth: 230,
              minHeight: 54,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              borderRadius: 999,
              paddingHorizontal: 28,
              backgroundColor: localHolding
                ? dark
                  ? "rgba(232,106,146,0.28)"
                  : "rgba(255,217,226,0.72)"
                : pillBg,
              borderWidth: 1,
              borderColor: pillBorder,
              shadowColor: "#B0627C",
              shadowOpacity: localHolding ? 0.24 : 0.14,
              shadowRadius: 22,
              shadowOffset: { width: 0, height: 8 },
              ...(Platform.OS === "web"
                ? ({ backdropFilter: "blur(24px) saturate(165%)", WebkitBackdropFilter: "blur(24px) saturate(165%)" } as object)
                : null),
            }}
          >
            <TouchHandIcon color={colors.foreground} />
            <Text style={{ fontSize: 16.5, fontWeight: "500", color: colors.foreground }}>
              {localHolding ? "Holding..." : "Touch and hold"}
            </Text>
          </Pressable>
        </Animated.View>

        <Text style={{ marginTop: 14, fontSize: 13.5, color: colors.mutedForeground, textAlign: "center" }}>
          {subWhisper}
        </Text>
      </View>

      {/* Quiet Bottom Whisper Controls (Zero Clutter) */}
      <View style={{ alignItems: "center", gap: 10 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 12 }}>
          <Text style={[{ fontSize: 12, color: colors.mutedForeground }, tabularNums]}>
            Day {hbState?.daysCount ?? daysInfo.days}
          </Text>
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>·</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              router.push("/us/diary");
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "500", color: colors.mutedForeground }}>
              History in Diary{(hbState?.todayCount ?? 0) > 0 ? ` (${hbState?.todayCount})` : ""}
            </Text>
          </Pressable>
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>·</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tick();
              if (isLive && live.spaceId) {
                void toggleMuteLive({ spaceId: live.spaceId, paused: !myPaused }).catch(() => {});
              } else {
                setDemoMuted((v) => !v);
              }
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "500", color: myPaused ? colors.rose : colors.mutedForeground }}>
              {myPaused ? "Unpause heartbeats" : "Mute gently"}
            </Text>
          </Pressable>
        </View>

        {!isLive ? (
          <View style={{ alignItems: "center" }}>
            <GlassPill
              onPress={() => {
                tick();
                setDemoPartnerHolding((v) => !v);
              }}
              className="min-h-[34px] px-3.5 py-1"
            >
              <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                {demoPartnerHolding ? "Stop partner pulse preview" : `Preview ${partnerName} holding`}
              </Text>
            </GlassPill>
          </View>
        ) : null}
      </View>
    </View>
  );
}
