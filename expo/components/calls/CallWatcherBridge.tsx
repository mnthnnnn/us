import { BlurView } from "expo-blur";
import { useAction, useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import * as Notifications from "expo-notifications";
import { usePathname, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { clearTopAlert } from "@/components/ui/IncomingAlertBanner";
import { DuskPhotoFrame, GlassAvatarRing } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { TwoCirclesMerge } from "@/features/motion-primitives";
import { getOrPrefetchIceServers } from "@/lib/calls/iceCache";
import { startGentleRingChime } from "@/lib/calls/webrtcEngine";
import { impact, success } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

/**
 * Listens for live incoming calls in Convex (both PWA & Native), registers Android's
 * high-priority `incoming-calls` notification channel, pre-warms ICE credentials,
 * auto-presents the incoming call screen/modal without needing a notification click,
 * and cleans up immediately if the caller cuts the call.
 */
export function CallWatcherBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { partnerAvatarSrc } = useSpaceAvatars();
  const getIceServers = useAction(api.calls.getIceServers);
  const updateCallState = useMutation(api.calls.updateCallState);

  const lastHandledCallId = useRef<string | null>(null);
  const [joining, setJoining] = useState(false);

  const activeCall = useQuery(
    api.calls.getActiveCall,
    live.isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  useEffect(() => {
    if (Platform.OS === "android") {
      void Notifications.setNotificationChannelAsync("incoming-calls", {
        name: "Incoming calls",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 350, 250, 350],
        lightColor: "#F6C177",
        sound: "default",
      }).catch(() => {});
    }

    if (Platform.OS !== "web") {
      const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const route = response.notification.request.content.data?.route;
        if (typeof route === "string" && route.startsWith("/")) {
          router.push(route as never);
        }
      });
      return () => sub.remove();
    }
  }, [router]);

  const isRingingForMe = Boolean(
    live.isLive &&
      activeCall &&
      activeCall.status === "ringing" &&
      activeCall.calleeId === live.userId,
  );
  const inCallUi =
    pathname === "/calls/incoming" ||
    pathname === "/calls/active" ||
    pathname === "/calls/outgoing";

  useEffect(() => {
    if (!isRingingForMe || !activeCall || !live.spaceId) {
      lastHandledCallId.current = null;
      setJoining(false);
      // Clear any stale incoming-call top banner the moment the caller cuts/ends the call.
      if (!activeCall || ["ended", "missed", "declined", "failed"].includes(activeCall.status)) {
        clearTopAlert();
      }
      return;
    }

    // Pre-fetch ICE servers immediately so tapping Accept connects audio with 0ms credential wait.
    void getOrPrefetchIceServers(live.spaceId, getIceServers).catch(() => {});

    if (inCallUi) return;

    const target = `/calls/incoming?mode=${activeCall.kind}&callId=${activeCall._id}`;
    const navigateToIncoming = () => {
      if (pathname === "/calls/ended") {
        router.replace(target as never);
      } else {
        router.push(target as never);
      }
    };

    if (lastHandledCallId.current !== activeCall._id) {
      lastHandledCallId.current = activeCall._id;
      navigateToIncoming();
    }

    const recheckOnResume = () => {
      if (!inCallUi) {
        navigateToIncoming();
      }
    };

    const appSub = AppState.addEventListener("change", (next) => {
      if (next === "active") recheckOnResume();
    });
    const g = globalThis as unknown as {
      addEventListener?: (ev: string, cb: () => void) => void;
      removeEventListener?: (ev: string, cb: () => void) => void;
      document?: {
        visibilityState?: string;
        addEventListener?: (ev: string, cb: () => void) => void;
        removeEventListener?: (ev: string, cb: () => void) => void;
      };
    };
    const onVisible = () => {
      if (!g.document?.visibilityState || g.document.visibilityState === "visible") {
        recheckOnResume();
      }
    };
    if (Platform.OS === "web") {
      g.addEventListener?.("focus", onVisible);
      g.document?.addEventListener?.("visibilitychange", onVisible);
    }
    return () => {
      appSub.remove();
      if (Platform.OS === "web") {
        g.removeEventListener?.("focus", onVisible);
        g.document?.removeEventListener?.("visibilitychange", onVisible);
      }
    };
  }, [activeCall, getIceServers, inCallUi, isRingingForMe, live.spaceId, router]);

  const showFallbackModal = Boolean(isRingingForMe && !inCallUi && activeCall);

  useEffect(() => {
    if (!showFallbackModal) return;
    const stop = startGentleRingChime("incoming", live.partnerName);
    return stop;
  }, [live.partnerName, showFallbackModal]);

  if (!showFallbackModal || !activeCall || !live.spaceId) return null;

  const callKind = activeCall.kind;
  const targetId = activeCall._id;
  const spaceId = live.spaceId;

  const handleAccept = async () => {
    if (joining) return;
    setJoining(true);
    success();
    clearTopAlert();
    try {
      const res = await updateCallState({
        spaceId,
        callId: targetId,
        status: "connecting",
      });
      if (res && !res.updated && res.alreadyEnded) {
        router.replace(`/calls/ended?mode=${callKind}&reason=${res.status}`);
        return;
      }
    } catch {
      // Safe fallback to active screen verification
    }
    router.replace(`/calls/active?mode=${callKind}&callId=${targetId}&role=callee`);
  };

  const handleDecline = async () => {
    impact();
    clearTopAlert();
    await updateCallState({
      spaceId,
      callId: targetId,
      status: "declined",
    }).catch(() => {});
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => void handleDecline()}>
      <View className="flex-1 bg-[#160A1E]">
        <DuskPhotoFrame source={partnerAvatarSrc} previewKey="saee" style={StyleSheet.absoluteFill} />
        {Platform.OS !== "web" ? (
          <BlurView intensity={70} tint="dark" style={StyleSheet.absoluteFill} />
        ) : (
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backdropFilter: "blur(32px) saturate(140%)",
                WebkitBackdropFilter: "blur(32px) saturate(140%)",
              } as object,
            ]}
          />
        )}
        <LinearGradient
          colors={["rgba(44,20,38,0.52)", "rgba(32,14,34,0.88)"]}
          style={StyleSheet.absoluteFill}
        />

        <View className="flex-1 items-center justify-between px-6 py-16">
          <View className="items-center gap-2">
            <Text className="text-[11px] font-semibold tracking-[1.8px] text-marigold">
              INCOMING {callKind === "video" ? "VIDEO" : "AUDIO"} CALL
            </Text>
            <Text className="font-display text-[34px] text-[#FFF8F0]">
              {live.partnerName} is calling
            </Text>
            <Text className="text-[14px] text-[#C9A9BA]">
              Private, encrypted in transit, never recorded
            </Text>
          </View>

          <View className="items-center gap-6">
            <GlassAvatarRing
              size={152}
              imageSource={partnerAvatarSrc}
              fallbackInitial={live.partnerName.slice(0, 1)}
              active
              pulse
            />
            <TwoCirclesMerge merged size={48} />
          </View>

          <View className="w-full max-w-[280px] flex-row items-center justify-between">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Decline incoming call"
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
              accessibilityLabel="Accept incoming call"
              onPress={() => void handleAccept()}
              className="items-center gap-2"
            >
              <View
                className="h-16 w-16 items-center justify-center rounded-full"
                style={{ backgroundColor: colors.sage }}
              >
                <SymbolView
                  {...symbolProps(callKind === "video" ? "video.fill" : "phone.fill")}
                  size={24}
                  tintColor="#FFF8F0"
                />
              </View>
              <Text className="text-[13px] font-semibold text-[#FFF8F0]">Accept</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
