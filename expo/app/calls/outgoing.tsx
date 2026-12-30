import { BlurView } from "expo-blur";
import { useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { DuskPhotoFrame, GlassAvatarRing } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { TwoCirclesMerge } from "@/features/motion-primitives";
import { QuietAction } from "@/features/shared";
import { startGentleRingChime } from "@/lib/calls/webrtcEngine";
import { useDemo } from "@/lib/demo-store";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useLiveUs } from "@/lib/useLiveUs";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

export default function OutgoingCallScreen() {
  const { mode = "audio" } = useLocalSearchParams<{ mode?: "audio" | "video" }>();
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, logCallOutcome } = useDemo();

  const startCall = useMutation(api.calls.startCall);
  const updateCallState = useMutation(api.calls.updateCallState);

  const [callId, setCallId] = useState<Id<"calls"> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const startedRef = useRef(false);

  const liveCall = useQuery(
    api.calls.getCall,
    isLive && live.spaceId && callId ? { spaceId: live.spaceId, callId } : "skip",
  );

  const isSaee = !isLive && state.viewer === "saee";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";
  const avatarPreview = usePreviewPhotoUri(isSaee ? "manthan" : "saee");
  const { partnerAvatarSrc } = useSpaceAvatars();
  const callPartnerAvatar = partnerAvatarSrc ?? (avatarPreview.uri ? { uri: avatarPreview.uri } : null);

  useEffect(() => {
    const stopChime = startGentleRingChime("outgoing");
    return stopChime;
  }, []);

  useEffect(() => {
    if (!isLive || !live.spaceId || startedRef.current) return;
    startedRef.current = true;
    const callKind = mode === "video" ? "video" : "audio";
    startCall({ spaceId: live.spaceId, kind: callKind })
      .then((res) => setCallId(res.callId))
      .catch((e) => setErrorMsg(e instanceof Error ? e.message : "Could not place call."));
  }, [isLive, live.spaceId, mode, startCall]);

  useEffect(() => {
    if (!isLive || !liveCall) return;
    if (liveCall.status === "connecting" || liveCall.status === "connected") {
      router.replace(`/calls/active?mode=${mode}&callId=${liveCall._id}&role=caller`);
    } else if (liveCall.status === "declined" || liveCall.status === "missed" || liveCall.status === "failed") {
      router.replace(`/calls/ended?mode=${mode}&reason=${liveCall.status}`);
    }
  }, [isLive, liveCall, mode, router]);

  useEffect(() => {
    if (!isLive || !live.spaceId || !callId || liveCall?.status !== "ringing") return;
    const timeout = setTimeout(() => {
      void updateCallState({ spaceId: live.spaceId!, callId, status: "missed" }).catch(() => {});
    }, 45_000);
    return () => clearTimeout(timeout);
  }, [callId, isLive, live.spaceId, liveCall?.status, updateCallState]);

  const handleCancel = async () => {
    impact();
    if (isLive && live.spaceId && callId) {
      await updateCallState({
        spaceId: live.spaceId,
        callId,
        status: "missed",
      }).catch(() => {});
      router.replace(`/calls/ended?mode=${mode}&reason=missed`);
      return;
    }
    logCallOutcome(mode === "video" ? "video" : "audio", "missed");
    router.replace(`/calls/ended?mode=${mode}&reason=missed`);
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
        colors={["rgba(44,20,38,0.48)", "rgba(32,14,34,0.84)"]}
        style={StyleSheet.absoluteFill}
      />

      <View className="flex-1 items-center justify-between px-6 py-16">
        <View className="items-center gap-3">
          <Text className="text-[11px] font-semibold tracking-[1.8px] text-marigold">
            {mode === "video" ? "VIDEO CALL" : "AUDIO CALL"} · PRIVATE
          </Text>
          <Text className="font-display text-[34px] text-[#FFF8F0]">{partnerName}</Text>
          <Text className="text-[15px] text-[#FFF8F0]/80">
            {errorMsg ?? "Ringing gently..."}
          </Text>
        </View>

        <View className="items-center gap-6">
          <GlassAvatarRing
            size={146}
            imageSource={callPartnerAvatar}
            fallbackInitial={partnerName.slice(0, 1)}
            active
            pulse
          />
          <TwoCirclesMerge merged={false} size={46} />
          <Text className="text-center text-[13px] text-[#C9A9BA]">
            Never recorded · TURN credentials fetched securely from Convex
          </Text>
        </View>

        <View className="w-full items-center gap-4">
          {!isLive ? (
            <View className="flex-row flex-wrap justify-center gap-2">
              <QuietAction
                label="Simulate connect"
                icon="checkmark.circle"
                onPress={() => {
                  tick();
                  router.replace(`/calls/active?mode=${mode}`);
                }}
              />
              <QuietAction
                label="Preview incoming"
                icon="bell"
                onPress={() => {
                  tick();
                  router.replace(`/calls/incoming?mode=${mode}`);
                }}
              />
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel call"
            onPress={() => void handleCancel()}
            className="h-16 w-16 items-center justify-center rounded-full bg-destructive active:opacity-85"
          >
            <SymbolView {...symbolProps("xmark")} size={24} tintColor="#FFF8F0" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
