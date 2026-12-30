import { BlurView } from "expo-blur";
import { useAction, useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import {
  DuskPhotoFrame,
  GlassAvatarRing,
  GlassPill,
} from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { QuietAction } from "@/features/shared";
import {
  createPeerSession,
  isWebRtcAvailable,
  switchCameraFacing,
  type RtcStreamHandle,
} from "@/lib/calls/webrtcEngine";
import { useDemo } from "@/lib/demo-store";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { tabularNums, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";

function WebMediaView({
  stream,
  muted,
  mirrored,
  style,
}: {
  stream: RtcStreamHandle | null;
  muted?: boolean;
  mirrored?: boolean;
  style: Record<string, string | number>;
}) {
  const attachRef = useCallback(
    (node: unknown) => {
      if (!node || !stream) return;
      const el = node as { srcObject?: unknown; muted?: boolean; play?: () => Promise<void> };
      el.srcObject = stream;
      if (muted !== undefined) el.muted = muted;
      void el.play?.().catch(() => {});
    },
    [muted, stream],
  );

  if (Platform.OS !== "web" || !stream) return null;
  return createElement("video", {
    ref: attachRef,
    autoPlay: true,
    playsInline: true,
    muted: Boolean(muted),
    style: {
      objectFit: "cover",
      transform: mirrored ? "scaleX(-1)" : undefined,
      ...style,
    },
  });
}

export default function ActiveCallScreen() {
  const { mode = "audio", callId, role = "caller" } = useLocalSearchParams<{
    mode?: "audio" | "video";
    callId?: string;
    role?: "caller" | "callee";
  }>();
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, logCallOutcome } = useDemo();

  const getIceServers = useAction(api.calls.getIceServers);
  const sendSignal = useMutation(api.calls.sendSignal);
  const updateCallState = useMutation(api.calls.updateCallState);

  const liveCall = useQuery(
    api.calls.getCall,
    isLive && live.spaceId && callId ? { spaceId: live.spaceId, callId: callId as Id<"calls"> } : "skip",
  );

  const isSaee = !isLive && state.viewer === "saee";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";
  const partnerPreview = usePreviewPhotoUri(isSaee ? "manthan" : "saee");

  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(mode === "video");
  const [cameraOn, setCameraOn] = useState(mode === "video");
  const [frontCamera, setFrontCamera] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);
  const [backgroundPaused, setBackgroundPaused] = useState(false);
  const [hasTurnRelay, setHasTurnRelay] = useState(false);
  const [rtcNote, setRtcNote] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<RtcStreamHandle | null>(null);
  const [remoteStream, setRemoteStream] = useState<RtcStreamHandle | null>(null);

  const pcRef = useRef<Awaited<ReturnType<typeof createPeerSession>>["pc"] | null>(null);
  const localStreamRef = useRef<RtcStreamHandle | null>(null);
  const addedIceRef = useRef<Set<string>>(new Set());
  const offeredRef = useRef(false);
  const answeredRef = useRef(false);
  const remoteDescSetRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isLive || !live.spaceId || !callId) return;
    if (!isWebRtcAvailable()) {
      setRtcNote("Live audio/video WebRTC activates on PWA browsers and native APK builds.");
      return;
    }

    let cancelled = false;
    const typedCallId = callId as Id<"calls">;

    (async () => {
      try {
        const ice = await getIceServers({ spaceId: live.spaceId! });
        if (cancelled) return;
        setHasTurnRelay(ice.hasTurnRelay);

        const session = await createPeerSession({
          iceServers: ice.iceServers,
          mode: mode === "video" ? "video" : "audio",
          onIceCandidate: (candJson) => {
            void sendSignal({
              spaceId: live.spaceId!,
              callId: typedCallId,
              iceCandidate: candJson,
            }).catch(() => {});
          },
          onRemoteStream: (stream) => {
            if (!cancelled) setRemoteStream(stream);
          },
          onConnectionState: (connState) => {
            if (cancelled) return;
            if (connState === "connected") {
              setReconnecting(false);
              void updateCallState({
                spaceId: live.spaceId!,
                callId: typedCallId,
                status: "connected",
              }).catch(() => {});
            } else if (connState === "disconnected" || connState === "checking") {
              setReconnecting(true);
            } else if (connState === "failed") {
              setReconnecting(true);
              if (role === "caller" && pcRef.current) {
                void pcRef.current
                  .createOffer({ iceRestart: true })
                  .then((offer) => pcRef.current?.setLocalDescription(offer).then(() => offer))
                  .then((offer) => {
                    if (offer) {
                      return sendSignal({
                        spaceId: live.spaceId!,
                        callId: typedCallId,
                        offerSdp: JSON.stringify(offer),
                      });
                    }
                    return undefined;
                  })
                  .catch(() => {});
              }
            }
          },
        });

        if (cancelled) {
          session.localStream.getTracks().forEach((t) => t.stop());
          session.pc.close();
          return;
        }

        pcRef.current = session.pc;
        localStreamRef.current = session.localStream;
        setLocalStream(session.localStream);

        if (role === "caller" && !offeredRef.current) {
          offeredRef.current = true;
          const offer = await session.pc.createOffer();
          await session.pc.setLocalDescription(offer);
          await sendSignal({
            spaceId: live.spaceId!,
            callId: typedCallId,
            offerSdp: JSON.stringify(offer),
          });
        }
      } catch (e) {
        if (!cancelled) {
          setRtcNote(e instanceof Error ? e.message : "Could not start media stream.");
        }
      }
    })();

    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current = null;
    };
  }, [callId, getIceServers, isLive, live.spaceId, mode, role, sendSignal, updateCallState]);

  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !liveCall || !live.spaceId || !callId) return;

    const handleSignals = async () => {
      if ((pc as { signalingState?: string }).signalingState === "closed") return;
      if (role === "callee" && liveCall.offerSdp && !answeredRef.current) {
        try {
          const offer = JSON.parse(liveCall.offerSdp) as { type: string; sdp: string };
          answeredRef.current = true;
          await pc.setRemoteDescription(offer);
          remoteDescSetRef.current = true;
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendSignal({
            spaceId: live.spaceId!,
            callId: callId as Id<"calls">,
            answerSdp: JSON.stringify(answer),
          });
        } catch {
          answeredRef.current = false;
        }
      } else if (role === "caller" && liveCall.answerSdp && !remoteDescSetRef.current) {
        try {
          const answer = JSON.parse(liveCall.answerSdp) as { type: string; sdp: string };
          await pc.setRemoteDescription(answer);
          remoteDescSetRef.current = true;
        } catch {
          // Ignore transient partial SDP packets safely
        }
      }

      // Immediately drain any ICE candidates that arrived before or alongside remoteDescription.
      if (remoteDescSetRef.current && liveCall.iceCandidates) {
        for (const item of liveCall.iceCandidates) {
          if (item.fromUserId === live.userId) continue;
          if (addedIceRef.current.has(item.candidate)) continue;
          addedIceRef.current.add(item.candidate);
          try {
            const cand = JSON.parse(item.candidate);
            await pc.addIceCandidate(cand).catch(() => {});
          } catch {
            // Skip malformed ICE packet without interrupting call setup
          }
        }
      }
    };

    void handleSignals().catch(() => {});
  }, [callId, live.spaceId, live.userId, liveCall, role, sendSignal]);

  useEffect(() => {
    if (!isLive || !liveCall) return;
    if (["ended", "missed", "declined", "failed"].includes(liveCall.status)) {
      const mm = Math.floor(seconds / 60);
      const ss = String(seconds % 60).padStart(2, "0");
      router.replace(
        `/calls/ended?mode=${mode}&reason=${liveCall.status}&duration=${encodeURIComponent(`${mm}m ${ss}s`)}`,
      );
    }
  }, [isLive, liveCall, mode, router, seconds]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const isBg = next !== "active";
      setBackgroundPaused(isBg);
      const videoTracks = localStreamRef.current?.getVideoTracks() ?? [];
      for (const vt of videoTracks) {
        vt.enabled = !isBg && cameraOn;
      }
      if (!isBg && reconnecting && role === "caller" && pcRef.current && live.spaceId && callId) {
        void pcRef.current
          .createOffer({ iceRestart: true })
          .then((offer) => pcRef.current?.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            if (offer) {
              return sendSignal({
                spaceId: live.spaceId!,
                callId: callId as Id<"calls">,
                offerSdp: JSON.stringify(offer),
              });
            }
            return undefined;
          })
          .catch(() => {});
      }
    });
    return () => sub.remove();
  }, [callId, cameraOn, live.spaceId, reconnecting, role, sendSignal]);

  useEffect(() => {
    const audioTracks = localStreamRef.current?.getAudioTracks() ?? [];
    for (const at of audioTracks) at.enabled = !muted;
  }, [muted]);

  useEffect(() => {
    const videoTracks = localStreamRef.current?.getVideoTracks() ?? [];
    for (const vt of videoTracks) vt.enabled = cameraOn && !backgroundPaused;
  }, [backgroundPaused, cameraOn]);

  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, "0");
  const durationLabel = `${mm}m ${ss}s`;

  const handleHangUp = async () => {
    impact();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    if (isLive && live.spaceId && callId) {
      await updateCallState({
        spaceId: live.spaceId,
        callId: callId as Id<"calls">,
        status: "ended",
        durationSec: seconds,
      }).catch(() => {});
      router.replace(`/calls/ended?mode=${mode}&reason=ended&duration=${encodeURIComponent(durationLabel)}`);
      return;
    }
    logCallOutcome(mode === "video" ? "video" : "audio", "connected", durationLabel);
    router.replace(`/calls/ended?mode=${mode}&reason=ended&duration=${encodeURIComponent(durationLabel)}`);
  };

  return (
    <View className="flex-1 bg-[#160A1E]">
      <DuskPhotoFrame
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
              backdropFilter: "blur(34px) saturate(140%)",
              WebkitBackdropFilter: "blur(34px) saturate(140%)",
            } as object,
          ]}
        />
      )}
      <LinearGradient
        colors={["rgba(44,20,38,0.44)", "rgba(32,14,34,0.82)"]}
        style={StyleSheet.absoluteFill}
      />

      <View className="mx-auto w-full max-w-[560px] flex-1 justify-between px-5 py-12">
        <View className="items-center gap-2">
          <Text className="text-[11px] font-semibold tracking-[1.6px] text-[#FFE3C7]">
            {cameraOn ? "IN VIDEO CALL" : "IN AUDIO CALL"} · NEVER RECORDED
          </Text>
          <Text className="font-display text-[34px] text-[#FFF8F0]">{partnerName}</Text>
          <View
            className="flex-row items-center gap-2 rounded-full px-3.5 py-1"
            style={{
              backgroundColor: "rgba(255,248,240,0.16)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.28)",
            }}
          >
            <View className="h-2 w-2 rounded-full bg-[#E86A92]" />
            <Text className="text-[13.5px] font-medium text-[#FFF8F0]" style={tabularNums}>
              {backgroundPaused
                ? "Paused cleanly"
                : reconnecting
                  ? "Reconnecting..."
                  : `${durationLabel} · ${hasTurnRelay ? "TURN relay" : "Direct"}`}
            </Text>
          </View>
          {rtcNote ? (
            <Text className="mt-1 text-center text-[12px] text-[#C9A9BA]">{rtcNote}</Text>
          ) : null}
        </View>

        {cameraOn ? (
          <View
            className="my-4 flex-1 overflow-hidden rounded-hero"
            style={{
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.22)",
            }}
          >
            {remoteStream && Platform.OS === "web" ? (
              <WebMediaView stream={remoteStream} style={{ width: "100%", height: "100%" }} />
            ) : (
              <DuskPhotoFrame previewKey={isSaee ? "manthan" : "saee"} style={StyleSheet.absoluteFill} />
            )}

            <View
              className="absolute bottom-4 right-4 overflow-hidden rounded-card"
              style={{ borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" }}
            >
              {localStream && Platform.OS === "web" ? (
                <WebMediaView
                  stream={localStream}
                  muted
                  mirrored={frontCamera}
                  style={{ width: 92, height: 124 }}
                />
              ) : (
                <DuskPhotoFrame
                  previewKey={isSaee ? "saee" : "manthan"}
                  style={{ width: 92, height: 124 }}
                />
              )}
              <Text className="bg-black/60 py-0.5 text-center text-[10px] text-[#FFF8F0]">
                {frontCamera ? "Front" : "Back"}
              </Text>
            </View>
          </View>
        ) : (
          <View className="items-center gap-4">
            {remoteStream && Platform.OS === "web" ? (
              <WebMediaView stream={remoteStream} style={{ width: 1, height: 1, opacity: 0 }} />
            ) : null}
            <GlassAvatarRing
              size={154}
              imageSource={partnerPreview.uri ? { uri: partnerPreview.uri } : null}
              fallbackInitial={partnerName.slice(0, 1)}
              active
            />
            <Text className="text-[14px] text-[#C9A9BA]">Keypad-free calm audio</Text>
          </View>
        )}

        <View className="items-center gap-4">
          {!isLive ? (
            <QuietAction
              label={reconnecting ? "Simulate network back" : "Simulate reconnect"}
              onPress={() => {
                tick();
                setReconnecting((v) => !v);
              }}
            />
          ) : null}

          <View
            className="w-full flex-row items-center justify-around rounded-full px-3 py-2.5"
            style={{
              backgroundColor: "rgba(255, 248, 240, 0.16)",
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.28)",
              ...(Platform.OS === "web"
                ? ({ backdropFilter: "blur(24px)", WebkitBackdropFilter: "blur(24px)" } as object)
                : null),
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={muted ? "Unmute" : "Mute"}
              onPress={() => setMuted((v) => !v)}
              className="items-center gap-1"
            >
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{
                  backgroundColor: muted ? "rgba(232, 106, 146, 0.45)" : "rgba(255, 255, 255, 0.22)",
                }}
              >
                <SymbolView
                  {...symbolProps(muted ? "mic.slash.fill" : "mic.fill")}
                  size={19}
                  tintColor="#FFF8F0"
                />
              </View>
              <Text className="text-[11px] font-medium text-[#FFF8F0]">{muted ? "Muted" : "Mute"}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cameraOn ? "Turn camera off" : "Turn camera on"}
              onPress={() => setCameraOn((v) => !v)}
              className="items-center gap-1"
            >
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{
                  backgroundColor: cameraOn ? "rgba(255, 255, 255, 0.22)" : "rgba(232, 106, 146, 0.35)",
                }}
              >
                <SymbolView {...symbolProps("video.fill")} size={19} tintColor="#FFF8F0" />
              </View>
              <Text className="text-[11px] font-medium text-[#FFF8F0]">Camera</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="End call"
              onPress={() => void handleHangUp()}
              className="h-16 w-16 items-center justify-center overflow-hidden rounded-full active:opacity-85"
              style={{
                borderWidth: 1.5,
                borderColor: "rgba(255,255,255,0.45)",
              }}
            >
              <LinearGradient
                colors={["#C9525E", "#E86A92"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <SymbolView {...symbolProps("phone.down.fill")} size={24} tintColor="#FFFFFF" />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle speaker"
              onPress={() => setSpeaker((v) => !v)}
              className="items-center gap-1"
            >
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{
                  backgroundColor: speaker ? "rgba(255, 255, 255, 0.32)" : "rgba(255, 255, 255, 0.20)",
                }}
              >
                <SymbolView {...symbolProps("speaker.wave.2.fill")} size={19} tintColor="#FFF8F0" />
              </View>
              <Text className="text-[11px] font-medium text-[#FFF8F0]">Speaker</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Flip camera"
              onPress={() => {
                tick();
                const next = !frontCamera;
                setFrontCamera(next);
                if (pcRef.current && cameraOn) {
                  void switchCameraFacing(
                    pcRef.current,
                    localStreamRef.current,
                    next ? "user" : "environment",
                  )
                    .then((swapped) => {
                      if (swapped) {
                        localStreamRef.current = swapped;
                        setLocalStream(swapped);
                      }
                    })
                    .catch(() => {});
                }
              }}
              className="items-center gap-1"
            >
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: "rgba(255, 255, 255, 0.22)" }}
              >
                <SymbolView
                  {...symbolProps("arrow.triangle.2.circlepath")}
                  size={19}
                  tintColor="#FFF8F0"
                />
              </View>
              <Text className="text-[11px] font-medium text-[#FFF8F0]">Flip</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}
