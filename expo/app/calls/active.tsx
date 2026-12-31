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
import { getOrPrefetchIceServers } from "@/lib/calls/iceCache";
import {
  createPeerSession,
  enableCameraOnPeer,
  enforceLowLatencyAudioPlayout,
  isWebRtcAvailable,
  optimizeOpusLowLatencySdp,
  probeAudioPipelineHealth,
  switchCameraFacing,
  type RtcStreamHandle,
} from "@/lib/calls/webrtcEngine";
import { useDemo } from "@/lib/demo-store";
import { impact, tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { tabularNums, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useSpaceAvatars } from "@/lib/useSpaceAvatars";

function WebMediaView({
  stream,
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
      if (el.srcObject !== stream) el.srcObject = stream;
      // Remote audio plays strictly through WebAudioSink so audio never doubles or gets throttled.
      el.muted = true;
      void el.play?.().catch(() => {});
    },
    [stream],
  );

  if (Platform.OS !== "web" || !stream) return null;
  return createElement("video", {
    ref: attachRef,
    autoPlay: true,
    playsInline: true,
    muted: true,
    style: {
      objectFit: "cover",
      transform: mirrored ? "scaleX(-1)" : undefined,
      ...style,
    },
  });
}

function WebAudioSink({
  stream,
  speaker,
  onAudioEl,
  onBlockedChange,
}: {
  stream: RtcStreamHandle | null;
  speaker: boolean;
  onAudioEl: (el: { play?: () => Promise<void>; muted?: boolean; volume?: number } | null) => void;
  onBlockedChange: (blocked: boolean) => void;
}) {
  const elRef = useRef<{
    srcObject?: unknown;
    muted?: boolean;
    volume?: number;
    play?: () => Promise<void>;
  } | null>(null);
  const onAudioElRef = useRef(onAudioEl);
  const onBlockedRef = useRef(onBlockedChange);
  onAudioElRef.current = onAudioEl;
  onBlockedRef.current = onBlockedChange;

  const attachRef = useCallback((node: unknown) => {
    const el = node as {
      srcObject?: unknown;
      muted?: boolean;
      volume?: number;
      play?: () => Promise<void>;
    } | null;
    elRef.current = el;
    onAudioElRef.current(el);
  }, []);

  // Only bind srcObject & start playback when stream or its audio track changes — plus keep-alive watchdog if browser pauses audio.
  const audioTrackId = stream?.getAudioTracks?.()[0]?.id ?? "";
  useEffect(() => {
    const el = elRef.current as
      | ({
          srcObject?: unknown;
          muted?: boolean;
          volume?: number;
          paused?: boolean;
          ended?: boolean;
          play?: () => Promise<void>;
        })
      | null;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = false;
    el.volume = speaker ? 1 : 0.72;
    const ensurePlaying = () => {
      void el
        .play?.()
        .then(() => onBlockedRef.current(false))
        .catch(() => onBlockedRef.current(true));
    };
    ensurePlaying();

    const audioTrack = stream.getAudioTracks?.()[0] as
      | { addEventListener?: (e: string, cb: () => void) => void; removeEventListener?: (e: string, cb: () => void) => void }
      | undefined;
    audioTrack?.addEventListener?.("unmute", ensurePlaying);

    const watchdog = setInterval(() => {
      if (el.paused && !el.ended) {
        ensurePlaying();
      }
    }, 2500);
    return () => {
      clearInterval(watchdog);
      audioTrack?.removeEventListener?.("unmute", ensurePlaying);
    };
  }, [stream, audioTrackId, speaker]);

  useEffect(() => {
    if (elRef.current) {
      elRef.current.volume = speaker ? 1 : 0.72;
    }
  }, [speaker]);

  if (Platform.OS !== "web" || !stream) return null;
  return createElement("audio", {
    ref: attachRef,
    autoPlay: true,
    playsInline: true,
    style: { position: "absolute", width: 0, height: 0, opacity: 0, pointerEvents: "none" },
  });
}

function formatCallDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mm = Math.floor(safe / 60);
  const ss = String(safe % 60).padStart(2, "0");
  return `${mm}m ${ss}s`;
}

function CallStatusPill({
  startedAtMs,
  peerConnected,
  backgroundPaused,
  reconnecting,
  iceRoute,
  hasTurnRelay,
}: {
  startedAtMs: number;
  peerConnected: boolean;
  backgroundPaused: boolean;
  reconnecting: boolean;
  iceRoute: "direct" | "relay" | null;
  hasTurnRelay: boolean;
}) {
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)),
  );
  useEffect(() => {
    const id = setInterval(() => {
      setSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [startedAtMs]);

  return (
    <View
      className="flex-row items-center gap-2 rounded-full px-3.5 py-1"
      style={{
        backgroundColor: "rgba(255,248,240,0.16)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.28)",
      }}
    >
      <View
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: peerConnected ? "#4ADE80" : "#E86A92" }}
      />
      <Text className="text-[13.5px] font-medium text-[#FFF8F0]" style={tabularNums}>
        {backgroundPaused
          ? "Paused cleanly"
          : reconnecting
            ? "Reconnecting..."
            : `${formatCallDuration(seconds)} · ${
                peerConnected
                  ? iceRoute === "relay"
                    ? "Live · TURN Relay"
                    : hasTurnRelay
                      ? "Live · Direct (STUN)"
                      : "Live · Direct"
                  : hasTurnRelay
                    ? "Connecting (STUN + TURN)..."
                    : "Connecting (STUN)..."
              }`}
      </Text>
    </View>
  );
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
  const { partnerAvatarSrc, selfAvatarSrc } = useSpaceAvatars();
  const resolvedPartnerAvatar = partnerAvatarSrc ?? (partnerPreview.uri ? { uri: partnerPreview.uri } : null);

  const [startedAtMs] = useState(() => Date.now());
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(mode === "video");
  const [cameraOn, setCameraOn] = useState(mode === "video");
  const [frontCamera, setFrontCamera] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);
  const [backgroundPaused, setBackgroundPaused] = useState(false);
  const [hasTurnRelay, setHasTurnRelay] = useState(false);
  const [rtcNote, setRtcNote] = useState<string | null>(null);
  const [iceRoute, setIceRoute] = useState<"direct" | "relay" | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [pcReadySeq, setPcReadySeq] = useState(0);
  const [peerConnected, setPeerConnected] = useState(false);
  const [localStream, setLocalStream] = useState<RtcStreamHandle | null>(null);
  const [remoteStream, setRemoteStream] = useState<RtcStreamHandle | null>(null);

  const pcRef = useRef<Awaited<ReturnType<typeof createPeerSession>>["pc"] | null>(null);
  const localStreamRef = useRef<RtcStreamHandle | null>(null);
  const remoteStreamRef = useRef<RtcStreamHandle | null>(null);
  const remoteAudioElRef = useRef<{ play?: () => Promise<void>; muted?: boolean; volume?: number } | null>(null);
  const addedIceRef = useRef<Set<string>>(new Set());
  const offeredRef = useRef(false);
  const lastProcessedOfferRef = useRef<string | null>(null);
  const lastProcessedAnswerRef = useRef<string | null>(null);
  const pendingIceRef = useRef<unknown[]>([]);
  const signalQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastAudioBytesRef = useRef<number>(0);
  const stalledAudioChecksRef = useRef<number>(0);

  const triggerIceRestart = useCallback(async () => {
    if (!isLive || !live.spaceId || !callId || !pcRef.current) return;
    if (pcRef.current.signalingState === "closed") return;
    try {
      const freshIce = await getIceServers({ spaceId: live.spaceId });
      setHasTurnRelay(freshIce.hasTurnRelay);
      pcRef.current.setConfiguration?.({
        iceServers: freshIce.iceServers,
        iceTransportPolicy: "all",
      });
      if (role === "caller") {
        const rawOffer = await pcRef.current.createOffer({ iceRestart: true });
        const offer = optimizeOpusLowLatencySdp(rawOffer);
        await pcRef.current.setLocalDescription(offer);
        const serialized = JSON.stringify(offer);
        lastProcessedOfferRef.current = serialized;
        lastProcessedAnswerRef.current = null;
        await sendSignal({
          spaceId: live.spaceId,
          callId: callId as Id<"calls">,
          offerSdp: serialized,
        });
      }
    } catch {
      // Transient restart failure handled cleanly on next state transition
    }
  }, [callId, getIceServers, isLive, live.spaceId, role, sendSignal]);

  // Monitor live RTP audio flow and reinforce 20ms playout target so NetEQ never drifts into progressive voice delay
  useEffect(() => {
    if (!isLive || !peerConnected || !pcReadySeq) return;
    lastAudioBytesRef.current = 0;
    stalledAudioChecksRef.current = 0;
    const id = setInterval(() => {
      const pc = pcRef.current;
      if (!pc || pc.signalingState === "closed") return;
      enforceLowLatencyAudioPlayout(pc);
      void probeAudioPipelineHealth(pc).then((snap) => {
        if (!snap) return;
        const stalled =
          (snap.inboundBytes > 0 && snap.inboundBytes === lastAudioBytesRef.current) ||
          (snap.avgJitterMs !== null && snap.avgJitterMs > 220);
        lastAudioBytesRef.current = snap.inboundBytes;
        if (stalled) {
          stalledAudioChecksRef.current += 1;
          if (stalledAudioChecksRef.current >= 2) {
            stalledAudioChecksRef.current = 0;
            setReconnecting(true);
            void triggerIceRestart();
          }
        } else {
          stalledAudioChecksRef.current = 0;
        }
      });
    }, 2500);
    return () => clearInterval(id);
  }, [isLive, pcReadySeq, peerConnected, triggerIceRestart]);

  useEffect(() => {
    if (!isLive || !live.spaceId || !callId) return;
    if (!isWebRtcAvailable()) {
      setRtcNote("Live audio/video WebRTC activates on PWA browsers and native APK builds.");
      return;
    }

    let cancelled = false;
    const typedCallId = callId as Id<"calls">;
    const pendingOutgoingIce: string[] = [];
    let iceFlushTimer: ReturnType<typeof setTimeout> | null = null;

    const flushOutgoingIce = () => {
      iceFlushTimer = null;
      if (cancelled || pendingOutgoingIce.length === 0) return;
      const batch = pendingOutgoingIce.splice(0, pendingOutgoingIce.length);
      void sendSignal({
        spaceId: live.spaceId!,
        callId: typedCallId,
        iceCandidatesBatch: batch,
      }).catch(() => {});
    };

    const queueOutgoingIce = (candJson: string) => {
      pendingOutgoingIce.push(candJson);
      if (!iceFlushTimer) {
        iceFlushTimer = setTimeout(flushOutgoingIce, 15);
      }
    };

    (async () => {
      try {
        const ice = await getOrPrefetchIceServers(live.spaceId!, getIceServers);
        if (cancelled) return;
        setHasTurnRelay(ice.hasTurnRelay);

        const session = await createPeerSession({
          iceServers: ice.iceServers,
          mode: mode === "video" ? "video" : "audio",
          onIceCandidate: queueOutgoingIce,
          onRemoteStream: (stream) => {
            if (!cancelled) {
              remoteStreamRef.current = stream;
              setRemoteStream(stream);
            }
          },
          onRouteDetected: (route) => {
            if (!cancelled) setIceRoute(route);
          },
          onConnectionState: (connState) => {
            if (cancelled) return;
            if (connState === "connected" || connState === "completed") {
              setReconnecting(false);
              setPeerConnected(true);
              void updateCallState({
                spaceId: live.spaceId!,
                callId: typedCallId,
                status: "connected",
              }).catch(() => {});
            } else if (connState === "disconnected" || connState === "checking") {
              if (!remoteStreamRef.current) setReconnecting(true);
            } else if (connState === "failed") {
              setReconnecting(true);
              void triggerIceRestart();
            }
          },
        });

        if (cancelled) {
          session.localStream.getTracks().forEach((t) => t.stop());
          session.pc.close();
          return;
        }

        if (session.cameraUnavailableReason) {
          setCameraOn(false);
          setRtcNote("Camera unavailable right now — connected with voice. Tap Camera to retry.");
        }

        pcRef.current = session.pc;
        localStreamRef.current = session.localStream;
        setLocalStream(session.localStream);
        setPcReadySeq((n) => n + 1);

        if (role === "caller" && !offeredRef.current) {
          offeredRef.current = true;
          const rawOffer = await session.pc.createOffer();
          const offer = optimizeOpusLowLatencySdp(rawOffer);
          await session.pc.setLocalDescription(offer);
          const serializedOffer = JSON.stringify(offer);
          lastProcessedOfferRef.current = serializedOffer;
          await sendSignal({
            spaceId: live.spaceId!,
            callId: typedCallId,
            offerSdp: serializedOffer,
          });
        }
      } catch (e) {
        if (!cancelled) {
          setRtcNote(e instanceof Error ? e.message : "Allow microphone & camera access to hear each other.");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (iceFlushTimer) clearTimeout(iceFlushTimer);
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current = null;
    };
  }, [callId, getIceServers, isLive, live.spaceId, mode, role, sendSignal, triggerIceRestart, updateCallState]);

  // Automatic STUN -> TURN ICE restart ONLY if peer connection & remote audio stalled at 8s.
  useEffect(() => {
    if (!isLive || peerConnected || remoteStream || !pcReadySeq || role !== "caller") return;
    const stallTimer = setTimeout(() => {
      if (!remoteStreamRef.current) {
        void triggerIceRestart();
      }
    }, 8000);
    return () => clearTimeout(stallTimer);
  }, [isLive, pcReadySeq, peerConnected, remoteStream, role, triggerIceRestart]);

  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !liveCall || !live.spaceId || !callId) return;

    const handleSignals = async () => {
      if (pc.signalingState === "closed") return;

      // Apply incoming remote offer (initial offer for callee OR mid-call camera renegotiation from partner)
      if (
        liveCall.offerSdp &&
        liveCall.offerSdp !== lastProcessedOfferRef.current &&
        liveCall.offerSdp !== JSON.stringify(pc.localDescription)
      ) {
        try {
          const offer = JSON.parse(liveCall.offerSdp) as { type: string; sdp: string };
          lastProcessedOfferRef.current = liveCall.offerSdp;
          await pc.setRemoteDescription(offer);
          const rawAnswer = await pc.createAnswer();
          const answer = optimizeOpusLowLatencySdp(rawAnswer);
          await pc.setLocalDescription(answer);
          const serializedAnswer = JSON.stringify(answer);
          lastProcessedAnswerRef.current = serializedAnswer;
          await sendSignal({
            spaceId: live.spaceId!,
            callId: callId as Id<"calls">,
            answerSdp: serializedAnswer,
          });
        } catch {
          lastProcessedOfferRef.current = null;
        }
      }

      // Apply incoming remote answer (for whichever side sent the latest offer)
      if (
        liveCall.answerSdp &&
        liveCall.answerSdp !== lastProcessedAnswerRef.current &&
        liveCall.answerSdp !== JSON.stringify(pc.localDescription) &&
        pc.signalingState === "have-local-offer"
      ) {
        try {
          const answer = JSON.parse(liveCall.answerSdp) as { type: string; sdp: string };
          lastProcessedAnswerRef.current = liveCall.answerSdp;
          await pc.setRemoteDescription(answer);
        } catch {
          // Ignore transient partial SDP packets safely
        }
      }

      // Collect new partner ICE candidates and apply immediately once remoteDescription is set
      if (liveCall.iceCandidates) {
        for (const item of liveCall.iceCandidates) {
          if (item.fromUserId === live.userId) continue;
          if (addedIceRef.current.has(item.candidate)) continue;
          addedIceRef.current.add(item.candidate);
          try {
            pendingIceRef.current.push(JSON.parse(item.candidate));
          } catch {
            // Skip malformed ICE packet
          }
        }
      }

      if (pc.remoteDescription && pendingIceRef.current.length > 0) {
        const toFlush = pendingIceRef.current.splice(0, pendingIceRef.current.length);
        for (const cand of toFlush) {
          await pc.addIceCandidate(cand).catch(() => {});
        }
      }
    };

    signalQueueRef.current = signalQueueRef.current
      .then(() => handleSignals())
      .catch(() => {});
  }, [callId, live.spaceId, live.userId, liveCall, pcReadySeq, sendSignal]);

  useEffect(() => {
    if (!isLive || !liveCall) return;
    if (["ended", "missed", "declined", "failed"].includes(liveCall.status)) {
      const dur = formatCallDuration((Date.now() - startedAtMs) / 1000);
      router.replace(
        `/calls/ended?mode=${mode}&reason=${liveCall.status}&duration=${encodeURIComponent(dur)}`,
      );
    }
  }, [isLive, liveCall, mode, router, startedAtMs]);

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
          .then((raw) => {
            const offer = optimizeOpusLowLatencySdp(raw);
            return pcRef.current?.setLocalDescription(offer).then(() => offer);
          })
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

  const remoteHasVideo = (remoteStream?.getVideoTracks() ?? []).some((t) => t.readyState !== "ended");
  const showVideoStage = cameraOn || remoteHasVideo;

  const handleToggleCamera = async () => {
    tick();
    const next = !cameraOn;
    if (!next) {
      setCameraOn(false);
      return;
    }

    const existingTracks = localStreamRef.current?.getVideoTracks() ?? [];
    if (existingTracks.length > 0 || !isLive || !pcRef.current || !live.spaceId || !callId) {
      setCameraOn(true);
      setRtcNote(null);
      return;
    }

    try {
      const res = await enableCameraOnPeer(
        pcRef.current,
        localStreamRef.current,
        frontCamera ? "user" : "environment",
      );
      localStreamRef.current = res.stream;
      setLocalStream(res.stream);
      setCameraOn(true);
      setRtcNote(null);
      if (res.needsRenegotiation && pcRef.current.signalingState === "stable") {
        const rawOffer = await pcRef.current.createOffer();
        const offer = optimizeOpusLowLatencySdp(rawOffer);
        await pcRef.current.setLocalDescription(offer);
        const serializedOffer = JSON.stringify(offer);
        lastProcessedOfferRef.current = serializedOffer;
        lastProcessedAnswerRef.current = null;
        await sendSignal({
          spaceId: live.spaceId,
          callId: callId as Id<"calls">,
          offerSdp: serializedOffer,
        });
      }
    } catch (camErr) {
      setCameraOn(false);
      setRtcNote(
        camErr instanceof Error
          ? `Camera could not turn on: ${camErr.message}`
          : "Camera permission denied or camera busy.",
      );
    }
  };

  const handleResumeBlockedAudio = () => {
    tick();
    const el = remoteAudioElRef.current;
    if (!el) return;
    el.muted = false;
    el.volume = speaker ? 1 : 0.72;
    void el
      .play?.()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  };

  const handleHangUp = async () => {
    impact();
    const totalSec = Math.max(0, Math.round((Date.now() - startedAtMs) / 1000));
    const finalDur = formatCallDuration(totalSec);
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    if (isLive && live.spaceId && callId) {
      await updateCallState({
        spaceId: live.spaceId,
        callId: callId as Id<"calls">,
        status: "ended",
        durationSec: totalSec,
      }).catch(() => {});
      router.replace(`/calls/ended?mode=${mode}&reason=ended&duration=${encodeURIComponent(finalDur)}`);
      return;
    }
    logCallOutcome(mode === "video" ? "video" : "audio", "connected", finalDur);
    router.replace(`/calls/ended?mode=${mode}&reason=ended&duration=${encodeURIComponent(finalDur)}`);
  };

  return (
    <View className="flex-1 bg-[#160A1E]">
      {Platform.OS === "web" && remoteStream ? (
        <WebAudioSink
          stream={remoteStream}
          speaker={speaker}
          onAudioEl={(el) => {
            remoteAudioElRef.current = el;
          }}
          onBlockedChange={setAudioBlocked}
        />
      ) : null}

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
            {showVideoStage ? "IN VIDEO CALL" : "IN AUDIO CALL"} · NEVER RECORDED
          </Text>
          <Text className="font-display text-[34px] text-[#FFF8F0]">{partnerName}</Text>
          <CallStatusPill
            startedAtMs={startedAtMs}
            peerConnected={peerConnected}
            backgroundPaused={backgroundPaused}
            reconnecting={reconnecting}
            iceRoute={iceRoute}
            hasTurnRelay={hasTurnRelay}
          />
          {rtcNote ? (
            <Text className="mt-1 text-center text-[12px] text-[#C9A9BA]">{rtcNote}</Text>
          ) : null}
          {audioBlocked ? (
            <GlassPill
              onPress={handleResumeBlockedAudio}
              className="mt-1 min-h-[38px] px-4 py-1.5"
            >
              <Text className="text-[13px] font-semibold text-[#FFF8F0]">
                Tap to enable partner audio
              </Text>
            </GlassPill>
          ) : null}
        </View>

        {showVideoStage ? (
          <View
            className="my-4 flex-1 overflow-hidden rounded-hero"
            style={{
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.22)",
            }}
          >
            {remoteHasVideo && remoteStream && Platform.OS === "web" ? (
              <WebMediaView stream={remoteStream} style={{ width: "100%", height: "100%" }} />
            ) : (
              <DuskPhotoFrame
                source={partnerAvatarSrc}
                previewKey={isSaee ? "manthan" : "saee"}
                style={StyleSheet.absoluteFill}
              />
            )}

            <View
              className="absolute bottom-4 right-4 overflow-hidden rounded-card"
              style={{ borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" }}
            >
              {cameraOn && localStream && Platform.OS === "web" ? (
                <WebMediaView
                  stream={localStream}
                  muted
                  mirrored={frontCamera}
                  style={{ width: 92, height: 124 }}
                />
              ) : (
                <DuskPhotoFrame
                  source={selfAvatarSrc}
                  previewKey={isSaee ? "saee" : "manthan"}
                  style={{ width: 92, height: 124 }}
                />
              )}
              <Text className="bg-black/60 py-0.5 text-center text-[10px] text-[#FFF8F0]">
                {cameraOn ? (frontCamera ? "Front" : "Back") : "Cam off"}
              </Text>
            </View>
          </View>
        ) : (
          <View className="items-center gap-4">
            <GlassAvatarRing
              size={154}
              imageSource={resolvedPartnerAvatar}
              fallbackInitial={partnerName.slice(0, 1)}
              active
            />
            <Text className="text-[14px] text-[#C9A9BA]">
              {peerConnected ? "Voice connected · echo cancellation on" : "Connecting microphone..."}
            </Text>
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
              onPress={() => void handleToggleCamera()}
              className="items-center gap-1"
            >
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{
                  backgroundColor: cameraOn ? "rgba(255, 255, 255, 0.34)" : "rgba(232, 106, 146, 0.35)",
                }}
              >
                <SymbolView {...symbolProps("video.fill")} size={19} tintColor="#FFF8F0" />
              </View>
              <Text className="text-[11px] font-medium text-[#FFF8F0]">{cameraOn ? "Cam on" : "Camera"}</Text>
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
              onPress={() => {
                tick();
                setSpeaker((v) => {
                  const next = !v;
                  if (remoteAudioElRef.current) {
                    remoteAudioElRef.current.volume = next ? 1 : 0.72;
                  }
                  return next;
                });
              }}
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
