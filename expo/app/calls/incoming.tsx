import { BlurView } from "expo-blur";
import { useAction, useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { clearTopAlert } from "@/components/ui/IncomingAlertBanner";
import { DuskPhotoFrame, GlassAvatarRing } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { TwoCirclesMerge } from "@/features/motion-primitives";
import { getOrPrefetchIceServers } from "@/lib/calls/iceCache";
import { startGentleRingChime } from "@/lib/calls/webrtcEngine";
import { useDemo } from "@/lib/demo-store";
import { impact, success } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

export default function IncomingCallScreen() {
  const { mode = "audio", callId } = useLocalSearchParams<{
    mode?: "audio" | "video";
    callId?: string;
  }>();
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, logCallOutcome } = useDemo();

  const getIceServers = useAction(api.calls.getIceServers);
  const updateCallState = useMutation(api.calls.updateCallState);
  const [joining, setJoining] = useState(false);

  const activeCallFallback = useQuery(
    api.calls.getActiveCall,
    isLive && live.spaceId && !callId ? { spaceId: live.spaceId } : "skip",
  );
  const targetCallId = (callId as Id<"calls"> | undefined) ?? activeCallFallback?._id;
  const liveCall = useQuery(
    api.calls.getCall,
    isLive && live.spaceId && targetCallId ? { spaceId: live.spaceId, callId: targetCallId } : "skip",
  );

  const isSaee = !isLive && state.viewer === "saee";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";
  const resolvedMode = liveCall?.kind ?? mode;
  const avatarPreview = usePreviewPhotoUri(isSaee ? "manthan" : "saee");
  const { partnerAvatarSrc } = useSpaceAvatars();
  const callPartnerAvatar = partnerAvatarSrc ?? (avatarPreview.uri ? { uri: avatarPreview.uri } : null);

  useEffect(() => {
    clearTopAlert();
    const stopChime = startGentleRingChime("incoming", partnerName);
    return stopChime;
  }, [partnerName]);

  useEffect(() => {
    if (!isLive || !live.spaceId) return;
    // Pre-fetch ICE servers while ringing so Accept connects immediately with 0ms setup delay.
    void getOrPrefetchIceServers(live.spaceId, getIceServers).catch(() => {});
  }, [getIceServers, isLive, live.spaceId]);

  useEffect(() => {
    if (!isLive) return;
    if (liveCall && ["missed", "declined", "ended", "failed"].includes(liveCall.status)) {
      clearTopAlert();
      router.replace(`/calls/ended?mode=${resolvedMode}&reason=${liveCall.status}`);
      return;
    }
    if (!callId && activeCallFallback === null) {
      const t = setTimeout(() => {
        router.replace(`/calls/ended?mode=${resolvedMode}&reason=missed`);
      }, 650);
      return () => clearTimeout(t);
    }
  }, [activeCallFallback, callId, isLive, liveCall, resolvedMode, router]);

  const handleDecline = async () => {
    impact();
    clearTopAlert();
    if (isLive && live.spaceId && targetCallId) {
      await updateCallState({
        spaceId: live.spaceId,
        callId: targetCallId,
        status: "declined",
      }).catch(() => {});
      router.replace(`/calls/ended?mode=${resolvedMode}&reason=declined`);
      return;
    }
    logCallOutcome(resolvedMode === "video" ? "video" : "audio", "declined");
    router.replace(`/calls/ended?mode=${resolvedMode}&reason=declined`);
  };

  const handleAccept = async () => {
    if (joining) return;
    setJoining(true);
    success();
    clearTopAlert();
    if (isLive && live.spaceId && targetCallId) {
      try {
        const res = await updateCallState({
          spaceId: live.spaceId,
          callId: targetCallId,
          status: "connecting",
        });
        if (res && !res.updated && res.alreadyEnded) {
          router.replace(`/calls/ended?mode=${resolvedMode}&reason=${res.status}`);
          return;
        }
      } catch {
        // Fallback: check liveCall status safely
      }
      router.replace(`/calls/active?mode=${resolvedMode}&callId=${targetCallId}&role=callee`);
      return;
    }
    router.replace(`/calls/active?mode=${resolvedMode}`);
  };

  return (
    <View className="flex-1 bg-[#160A1E]">
      <DuskPhotoFrame
        source={partnerAvatarSrc}
        previewKey={isSaee ? "manthan" : "saee"}
        style={StyleSheet.absoluteFill}
      />
      {Platform.OS !== "web" ? (
        <BlurView intensity={70} tint="dark" style={StyleSheet.absoluteFill} />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backdropFilter: "blur(36px) saturate(140%)",
              WebkitBackdropFilter: "blur(36px) saturate(140%)",
            } as object,
          ]}
        />
      )}
      <LinearGradient
        colors={["rgba(44,20,38,0.48)", "rgba(32,14,34,0.82)"]}
        style={StyleSheet.absoluteFill}
      />

      <View className="flex-1 items-center justify-between px-6 py-16">
        <View className="items-center gap-2">
          <Text className="text-[11px] font-semibold tracking-[1.8px] text-marigold">
            INCOMING {resolvedMode === "video" ? "VIDEO" : "AUDIO"} CALL
          </Text>
          <Text className="font-display text-[34px] text-[#FFF8F0]">
            {partnerName} is calling
          </Text>
          <Text className="text-[14px] text-[#C9A9BA]">
            Private, encrypted in transit, never recorded
          </Text>
        </View>

        <View className="items-center gap-6">
          <GlassAvatarRing
            size={152}
            imageSource={callPartnerAvatar}
            fallbackInitial={partnerName.slice(0, 1)}
            active
            pulse
          />
          <TwoCirclesMerge merged size={48} />
        </View>

        <View className="w-full max-w-[280px] flex-row items-center justify-between">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Decline call"
            onPress={() => void handleDecline()}
            className="items-center gap-2"
          >
            <View className="h-16 w-16 items-center justify-center rounded-full bg-destructive">
              <SymbolView {...symbolProps("xmark")} size={24} tintColor="#FFF8F0" />
            </View>
            <Text className="text-[13px] text-[#C9A9BA]">Decline</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Accept call"
            onPress={() => void handleAccept()}
            className="items-center gap-2"
          >
            <View
              className="h-16 w-16 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.sage }}
            >
              <SymbolView
                {...symbolProps(resolvedMode === "video" ? "video.fill" : "phone.fill")}
                size={24}
                tintColor="#FFF8F0"
              />
            </View>
            <Text className="text-[13px] font-semibold text-[#FFF8F0]">Accept</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
