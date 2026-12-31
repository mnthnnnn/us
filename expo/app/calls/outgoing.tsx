import { BlurView } from "expo-blur";
import { useAction, useMutation, useQuery } from "convex/react";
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
import { getOrPrefetchIceServers } from "@/lib/calls/iceCache";
import { startGentleRingChime } from "@/lib/calls/webrtcEngine";
import { useDemo } from "@/lib/demo-store";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useLiveUs } from "@/lib/useLiveUs";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

function formatCallError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw ?? "");
  const lower = msg.toLowerCase();
  if (lower.includes("not joined") || lower.includes("second member")) {
    return "Your partner hasn't joined this space yet — once she enters your invite code, voice and video calls connect right away.";
  }
  if (lower.includes("active") && lower.includes("call")) {
    return "A call is already open between you two — tap Home or refresh in a moment.";
  }
  return msg
    .replace(/^\[CONVEX[^\]]*\]\s*/i, "")
    .replace(/\[Request ID:[^\]]*\]\s*/i, "")
    .replace(/Server Error\s*/i, "")
    .replace(/Uncaught Error:\s*/i, "")
    .replace(/\s*at handler\s*\([^)]*\)/gi, "")
    .replace(/\s*Called by client\s*/gi, "")
    .trim()
    .slice(0, 160) || "Couldn't place the call right now.";
}

export default function OutgoingCallScreen() {
  const { mode = "audio" } = useLocalSearchParams<{ mode?: "audio" | "video" }>();
  const router = useRouter();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, logCallOutcome } = useDemo();

  const getIceServers = useAction(api.calls.getIceServers);
  const startCall = useMutation(api.calls.startCall);
  const updateCallState = useMutation(api.calls.updateCallState);

  const [callId, setCallId] = useState<Id<"calls"> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const startedRef = useRef(false);
  const callIdRef = useRef<Id<"calls"> | null>(null);
  const cancelledRef = useRef(false);
  const acceptedRef = useRef(false);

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
    if (!isLive || !live.spaceId) return;
    // Warm up STUN/TURN credentials while ringing so active call connects immediately.
    void getOrPrefetchIceServers(live.spaceId, getIceServers).catch(() => {});
  }, [getIceServers, isLive, live.spaceId]);

  useEffect(() => {
    if (!isLive || !live.spaceId || startedRef.current) return;
    startedRef.current = true;
    const spaceId = live.spaceId;
    const callKind = mode === "video" ? "video" : "audio";
    startCall({ spaceId, kind: callKind })
      .then((res) => {
        callIdRef.current = res.callId;
        if (cancelledRef.current) {
          void updateCallState({ spaceId, callId: res.callId, status: "missed" }).catch(() => {});
          return;
        }
        setCallId(res.callId);
      })
      .catch((e) => setErrorMsg(formatCallError(e)));
  }, [isLive, live.spaceId, mode, startCall, updateCallState]);

  const isLiveRef = useRef(isLive);
  const spaceIdRef = useRef(live.spaceId);
  const updateCallStateRef = useRef(updateCallState);
  isLiveRef.current = isLive;
  spaceIdRef.current = live.spaceId;
  updateCallStateRef.current = updateCallState;

  useEffect(() => {
    return () => {
      // Only cancel when the screen truly unmounts before Accept (refs ensure dep updates never trigger early cancel).
      if (!acceptedRef.current && !cancelledRef.current) {
        cancelledRef.current = true;
        if (isLiveRef.current && spaceIdRef.current && callIdRef.current) {
          void updateCallStateRef
            .current({
              spaceId: spaceIdRef.current,
              callId: callIdRef.current,
              status: "missed",
            })
            .catch(() => {});
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!isLive || !liveCall) return;
    if (liveCall.status === "connecting" || liveCall.status === "connected") {
      acceptedRef.current = true;
      router.replace(`/calls/active?mode=${mode}&callId=${liveCall._id}&role=caller`);
    } else if (
      liveCall.status === "declined" ||
      liveCall.status === "missed" ||
      liveCall.status === "ended" ||
      liveCall.status === "failed"
    ) {
      cancelledRef.current = true;
      router.replace(`/calls/ended?mode=${mode}&reason=${liveCall.status}`);
    }
  }, [isLive, liveCall, mode, router]);

  useEffect(() => {
    if (!isLive || !live.spaceId || !callId || liveCall?.status !== "ringing") return;
    const timeout = setTimeout(() => {
      cancelledRef.current = true;
      void updateCallState({ spaceId: live.spaceId!, callId, status: "missed" }).catch(() => {});
    }, 45_000);
    return () => clearTimeout(timeout);
  }, [callId, isLive, live.spaceId, liveCall?.status, updateCallState]);

  const handleCancel = async () => {
    impact();
    cancelledRef.current = true;
    const activeId = callIdRef.current ?? callId;
    if (isLive && live.spaceId) {
      if (activeId) {
        await updateCallState({
          spaceId: live.spaceId,
          callId: activeId,
          status: "missed",
        }).catch(() => {});
      }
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
          <Text className="max-w-[320px] text-center text-[14.5px] leading-6 text-[#FFF8F0]/85">
            {errorMsg ?? "Ringing gently..."}
          </Text>
          {errorMsg && errorMsg.toLowerCase().includes("invite") ? (
            <View className="mt-2 flex-row gap-2">
              <QuietAction
                label="Invite partner ›"
                icon="person.2.fill"
                onPress={() => router.replace("/onboarding/invite")}
              />
              <QuietAction
                label="Back"
                onPress={() => router.replace("/")}
              />
            </View>
          ) : null}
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
