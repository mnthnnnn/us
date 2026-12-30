import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateSelectField } from "@/components/ui/DateSelectField";
import { DuskPhotoFrame, GlassAvatarRing, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PrimaryAction, QuietAction, SoftInput } from "@/features/shared";
import { useDemo, type HomePinOccasion } from "@/lib/demo-store";
import { heartBurstHaptic, success, tick } from "@/lib/haptics";
import { pickAndCompressPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import {
  startVoiceRecording,
  type ActiveVoiceRecorder,
  type RecordedVoiceNote,
} from "@/lib/media/voiceNote";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

function WaxPinEmblem({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36">
      <Defs>
        <SvgGradient id="waxPinGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#E86A92" />
          <Stop offset="100%" stopColor="#B8425E" />
        </SvgGradient>
      </Defs>
      <Circle cx="18" cy="18" r="15" fill="url(#waxPinGrad)" />
      <Circle cx="18" cy="18" r="12" fill="none" stroke="rgba(255,248,240,0.45)" strokeWidth="1" />
      <Path
        d="M18 23.2 C17.8 23 13.4 19.8 13.4 16.8 C13.4 15.2 14.6 14 16.1 14 C17 14 17.7 14.5 18 15.2 C18.3 14.5 19 14 19.9 14 C21.4 14 22.6 15.2 22.6 16.8 C22.6 19.8 18.2 23 18 23.2 Z"
        fill="#FFF8F0"
      />
    </Svg>
  );
}

function occasionLabel(occ: HomePinOccasion): string {
  if (occ === "birthday") return "Birthday pin";
  if (occ === "anniversary") return "Anniversary pin";
  return "Pinned note";
}

function dateIsoToStartMs(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return Date.now();
  return new Date(y, m - 1, d, 0, 5, 0, 0).getTime();
}

function dateIsoToEndMs(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return Date.now() + 86_400_000;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

function todayLocalIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function HomePinnedCard({
  selfAvatarSrc,
  partnerAvatarSrc,
  selfColor,
  partnerColor,
}: {
  selfAvatarSrc?: { uri: string } | null;
  partnerAvatarSrc?: { uri: string } | null;
  selfColor?: string;
  partnerColor?: string;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, pinDemoMessage, updateDemoPin, unpinDemoPin, reactDemoPin } = useDemo();
  const uploader = useR2UploadClient(live.spaceId);

  const isSaee = !isLive && state.viewer === "saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const livePinned = useQuery(
    api.pins.getHomePinnedState,
    isLive && live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const pinMutation = useMutation(api.pins.pinHomeMessage);
  const updateMutation = useMutation(api.pins.updateHomePin);
  const unpinMutation = useMutation(api.pins.unpinHomePin);
  const reactMutation = useMutation(api.pins.reactToHomePin);
  const markTabViewed = useMutation(api.us.markTabViewed);

  useEffect(() => {
    if (!isLive || !live.spaceId) return;
    if (live.homeSummary?.tabBadges?.home) {
      void markTabViewed({ spaceId: live.spaceId, tab: "home" }).catch(() => {});
    }
  }, [isLive, live.homeSummary?.tabBadges?.home, live.spaceId, markTabViewed]);

  const mediaKeys = useMemo(() => {
    if (!isLive || !livePinned) return [];
    const keys: (string | undefined)[] = [];
    for (const p of livePinned.visiblePins) {
      keys.push(p.thumbR2Key, p.r2Key, p.voiceR2Key);
    }
    if (livePinned.myUpcomingPin) {
      keys.push(
        livePinned.myUpcomingPin.thumbR2Key,
        livePinned.myUpcomingPin.r2Key,
        livePinned.myUpcomingPin.voiceR2Key,
      );
    }
    return keys;
  }, [isLive, livePinned]);
  const r2Urls = useR2Urls(live.spaceId, mediaKeys);

  const [composeOpen, setComposeOpen] = useState(false);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [body, setBody] = useState("");
  const [occasion, setOccasion] = useState<HomePinOccasion>("note");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [showFromDate, setShowFromDate] = useState(todayLocalIso());
  const [expireEnabled, setExpireEnabled] = useState(false);
  const [expireDate, setExpireDate] = useState("");
  const [photoObj, setPhotoObj] = useState<Awaited<ReturnType<typeof pickAndCompressPhoto>> | null>(null);
  const [photoUriPreview, setPhotoUriPreview] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordedVoice, setRecordedVoice] = useState<RecordedVoiceNote | null>(null);
  const [voiceUriPreview, setVoiceUriPreview] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const recorderRef = useRef<ActiveVoiceRecorder | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    return () => {
      playerRef.current?.remove();
    };
  }, []);

  const now = Date.now();
  const displayPins = useMemo(() => {
    if (isLive) {
      return (livePinned?.visiblePins ?? []).map((p) => ({
        id: String(p._id),
        isMine: p.isMine,
        authorName: p.isMine ? selfName : partnerName,
        body: p.body,
        occasion: p.occasion as HomePinOccasion,
        photoUrl: (p.thumbR2Key && r2Urls[p.thumbR2Key]) || (p.r2Key && r2Urls[p.r2Key]) || null,
        voiceUrl: (p.voiceR2Key && r2Urls[p.voiceR2Key]) || null,
        voiceDurationSec: p.voiceDurationSec,
        lovedByMe: p.lovedByMe,
        loveCount: p.loveCount,
        dateLabel: new Date(p.showFromAt || p.createdAt).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        }),
        expiresAt: p.expiresAt,
      }));
    }

    return (state.homePins ?? [])
      .filter((p) => p.status === "active" && p.showFromAt <= now && (!p.expiresAt || p.expiresAt > now))
      .map((p) => ({
        id: p.id,
        isMine: p.authorRole === state.viewer,
        authorName: p.authorName,
        body: p.body,
        occasion: p.occasion,
        photoUrl: p.localPhotoUri ?? null,
        voiceUrl: p.localVoiceUri ?? null,
        voiceDurationSec: p.voiceDurationSec,
        lovedByMe: p.lovedByRoles.includes(state.viewer),
        loveCount: p.lovedByRoles.length,
        dateLabel: new Date(p.showFromAt || p.createdAt).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        }),
        expiresAt: p.expiresAt,
      }));
  }, [isLive, livePinned?.visiblePins, now, partnerName, r2Urls, selfName, state.homePins, state.viewer]);

  const upcomingMine = useMemo(() => {
    if (isLive) {
      const u = livePinned?.myUpcomingPin;
      if (!u) return null;
      return {
        id: String(u._id),
        body: u.body,
        occasion: u.occasion as HomePinOccasion,
        showFromAt: u.showFromAt,
        expiresAt: u.expiresAt,
      };
    }
    const u = (state.homePins ?? []).find(
      (p) => p.authorRole === state.viewer && p.status === "active" && p.showFromAt > now,
    );
    return u
      ? {
          id: u.id,
          body: u.body,
          occasion: u.occasion,
          showFromAt: u.showFromAt,
          expiresAt: u.expiresAt,
        }
      : null;
  }, [isLive, livePinned?.myUpcomingPin, now, state.homePins, state.viewer]);

  const historyItems = useMemo(() => {
    if (isLive) {
      return (livePinned?.history ?? []).map((h) => ({
        id: String(h._id),
        authorName: h.authorId === live.userId ? selfName : partnerName,
        body: h.body,
        occasion: h.occasion as HomePinOccasion,
        dateLabel: new Date(h.showFromAt || h.createdAt).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
      }));
    }
    return (state.homePins ?? [])
      .filter((p) => p.showFromAt <= now && (p.status === "archived" || (p.expiresAt !== undefined && p.expiresAt <= now)))
      .map((p) => ({
        id: p.id,
        authorName: p.authorName,
        body: p.body,
        occasion: p.occasion,
        dateLabel: new Date(p.showFromAt || p.createdAt).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
      }));
  }, [isLive, live.userId, livePinned?.history, now, partnerName, selfName, state.homePins]);

  const openCompose = (existing?: {
    id: string;
    body: string;
    occasion: HomePinOccasion;
    photoUrl?: string | null;
    showFromAt?: number;
    expiresAt?: number;
  }) => {
    tick();
    setErr(null);
    if (existing) {
      setEditingPinId(existing.id);
      setBody(existing.body);
      setOccasion(existing.occasion);
      setPhotoUriPreview(existing.photoUrl ?? null);
      setScheduleEnabled(Boolean(existing.showFromAt && existing.showFromAt > Date.now()));
      setShowFromDate(
        existing.showFromAt ? new Date(existing.showFromAt).toISOString().slice(0, 10) : todayLocalIso(),
      );
      setExpireEnabled(Boolean(existing.expiresAt));
      setExpireDate(existing.expiresAt ? new Date(existing.expiresAt).toISOString().slice(0, 10) : "");
    } else {
      setEditingPinId(null);
      setBody("");
      setOccasion("note");
      setScheduleEnabled(false);
      setShowFromDate(todayLocalIso());
      setExpireEnabled(false);
      setExpireDate("");
      setPhotoObj(null);
      setPhotoUriPreview(null);
      setRecordedVoice(null);
      setVoiceUriPreview(null);
    }
    setComposeOpen(true);
  };

  const handleToggleVoiceRecord = async () => {
    setErr(null);
    if (recording && recorderRef.current) {
      const done = await recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
      if (done) {
        setRecordedVoice(done);
        setVoiceUriPreview(done.uri);
      }
      return;
    }
    try {
      const rec = await startVoiceRecording();
      recorderRef.current = rec;
      setRecording(true);
    } catch {
      setErr("Microphone access needed for a pinned voice note.");
    }
  };

  const handlePlayVoice = (id: string, url: string) => {
    if (playingId === id) {
      playerRef.current?.pause();
      setPlayingId(null);
      return;
    }
    try {
      playerRef.current?.remove();
      const player = createAudioPlayer({ uri: url });
      playerRef.current = player;
      player.play();
      setPlayingId(id);
    } catch {
      setPlayingId(null);
    }
  };

  const handleSave = async () => {
    if (!body.trim()) {
      setErr("Write a short message to pin.");
      return;
    }
    const showFromAt = scheduleEnabled ? dateIsoToStartMs(showFromDate) : undefined;
    const expiresAt = expireEnabled && expireDate ? dateIsoToEndMs(expireDate) : undefined;
    if (expiresAt !== undefined && expiresAt <= (showFromAt ?? Date.now())) {
      setErr("Auto-expire date should be after the show-from date.");
      return;
    }

    setBusy(true);
    setErr(null);
    try {
      if (isLive && live.spaceId) {
        let r2Key: string | undefined;
        let thumbR2Key: string | undefined;
        let voiceR2Key: string | undefined;
        let voiceDurationSec: number | undefined;

        if (photoObj) {
          const res = await uploader.uploadPhoto(photoObj, body.trim().slice(0, 60));
          r2Key = res.r2Key;
          thumbR2Key = res.thumbR2Key;
        }
        if (recordedVoice) {
          const vRes = await uploader.uploadVoice(recordedVoice);
          voiceR2Key = vRes.r2Key;
          voiceDurationSec = recordedVoice.durationSec;
        }

        if (editingPinId) {
          await updateMutation({
            spaceId: live.spaceId,
            pinId: editingPinId as Id<"homePins">,
            body: body.trim(),
            occasion,
            r2Key,
            thumbR2Key,
            voiceR2Key,
            voiceDurationSec,
            showFromAt: scheduleEnabled ? showFromAt : undefined,
            expiresAt,
            clearExpiresAt: !expireEnabled,
          });
        } else {
          await pinMutation({
            spaceId: live.spaceId,
            body: body.trim(),
            occasion,
            r2Key,
            thumbR2Key,
            voiceR2Key,
            voiceDurationSec,
            showFromAt,
            expiresAt,
          });
        }
      } else {
        if (editingPinId) {
          updateDemoPin(editingPinId, {
            body: body.trim(),
            occasion,
            localPhotoUri: photoUriPreview ?? undefined,
            localVoiceUri: voiceUriPreview ?? undefined,
            voiceDurationSec: recordedVoice?.durationSec,
            showFromAt: scheduleEnabled ? showFromAt : undefined,
            expiresAt,
          });
        } else {
          pinDemoMessage({
            body: body.trim(),
            occasion,
            localPhotoUri: photoUriPreview ?? undefined,
            localVoiceUri: voiceUriPreview ?? undefined,
            voiceDurationSec: recordedVoice?.durationSec,
            showFromAt,
            expiresAt,
          });
        }
      }
      success();
      playSoundCue("seal");
      setComposeOpen(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save pinned message.");
    } finally {
      setBusy(false);
    }
  };

  const emptyInviteCopy =
    selfName.toLowerCase().includes("saee")
      ? "Pin a message for him"
      : "Pin a message for her";

  return (
    <View style={{ marginBottom: 12 }}>
      {displayPins.length === 0 ? (
        <Pressable accessibilityRole="button" onPress={() => openCompose()}>
          <GlassSheet
            className="flex-row items-center justify-between gap-3 px-4 py-2.5"
            style={{ borderRadius: 20, paddingVertical: 10 }}
          >
            <View className="flex-1 flex-row items-center gap-2.5">
              <WaxPinEmblem size={26} />
              <View className="flex-1">
                <Text className="font-display-italic text-[15.5px] text-foreground">
                  {emptyInviteCopy}
                </Text>
                <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                  Leave one note, photo or voice at the top of Home
                </Text>
              </View>
            </View>
            <View
              className="rounded-full px-3 py-1.5"
              style={{
                backgroundColor: dark ? "rgba(232,106,146,0.22)" : "rgba(255,217,226,0.7)",
              }}
            >
              <Text className="text-[11.5px] font-semibold text-rose">Pin</Text>
            </View>
          </GlassSheet>
        </Pressable>
      ) : (
        <View className="gap-2.5">
          {displayPins.map((pin) => (
            <GlassSheet
              key={pin.id}
              hero
              variant="accent"
              style={{ borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14 }}
            >
              <View className="mb-2 flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2">
                  <GlassAvatarRing
                    size={28}
                    tintColor={pin.isMine ? selfColor : partnerColor}
                    imageSource={pin.isMine ? selfAvatarSrc : partnerAvatarSrc}
                    fallbackInitial={pin.authorName.slice(0, 1)}
                    active
                  />
                  <View>
                    <Text className="text-[12px] font-semibold text-foreground">
                      {pin.authorName} · {pin.dateLabel}
                    </Text>
                    <Text className="text-[9.5px] font-semibold tracking-[1.2px] text-rose">
                      {occasionLabel(pin.occasion).toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center gap-1.5">
                  <WaxPinEmblem size={26} />
                </View>
              </View>

              <Text
                style={{
                  fontFamily: "Fraunces_500Medium_Italic",
                  fontSize: 18,
                  lineHeight: 25,
                  color: colors.foreground,
                }}
              >
                “{pin.body}”
              </Text>

              {pin.photoUrl ? (
                <DuskPhotoFrame
                  source={{ uri: pin.photoUrl }}
                  style={{ height: 124, borderRadius: 16, marginTop: 10 }}
                />
              ) : null}

              {pin.voiceUrl ? (
                <GlassPill
                  onPress={() => handlePlayVoice(pin.id, pin.voiceUrl!)}
                  className="mt-2.5 min-h-[34px] self-start gap-2 px-3 py-1"
                >
                  <SymbolView
                    {...symbolProps(playingId === pin.id ? "pause.fill" : "play.fill")}
                    size={12}
                    tintColor={colors.rose}
                  />
                  <Text className="text-[11.5px] font-semibold text-foreground" style={tabularNums}>
                    {playingId === pin.id ? "Playing voice..." : `Voice note · ${pin.voiceDurationSec ?? 4}s`}
                  </Text>
                </GlassPill>
              ) : null}

              <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
                <View className="flex-row items-center gap-2">
                  <GlassPill
                    active={pin.lovedByMe}
                    accent={pin.lovedByMe}
                    onPress={() => {
                      heartBurstHaptic();
                      playSoundCue("petal");
                      if (isLive && live.spaceId) {
                        void reactMutation({
                          spaceId: live.spaceId,
                          pinId: pin.id as Id<"homePins">,
                        }).catch(() => {});
                      } else {
                        reactDemoPin(pin.id);
                      }
                    }}
                    className="min-h-[32px] gap-1.5 px-3 py-1"
                  >
                    <SymbolView
                      {...symbolProps(pin.lovedByMe ? "heart.fill" : "heart")}
                      size={12}
                      tintColor={colors.rose}
                    />
                    <Text className="text-[11.5px] font-semibold text-foreground">
                      {pin.lovedByMe ? "Loved" : pin.loveCount > 0 ? `${partnerName} loved` : "Heart"}
                    </Text>
                  </GlassPill>

                  <GlassPill
                    onPress={() => {
                      tick();
                      router.push("/(tabs)/chat");
                    }}
                    className="min-h-[32px] gap-1.5 px-3 py-1"
                  >
                    <SymbolView {...symbolProps("bubble.left.fill")} size={11} tintColor={colors.foreground} />
                    <Text className="text-[11.5px] font-semibold text-foreground">Reply in chat</Text>
                  </GlassPill>
                </View>

                {pin.isMine ? (
                  <View className="flex-row items-center gap-2">
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        openCompose({
                          id: pin.id,
                          body: pin.body,
                          occasion: pin.occasion,
                          photoUrl: pin.photoUrl,
                          expiresAt: pin.expiresAt,
                        })
                      }
                    >
                      <Text className="text-[11.5px] font-semibold text-rose">Edit</Text>
                    </Pressable>
                    <Text className="text-muted-foreground">·</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        tick();
                        if (isLive && live.spaceId) {
                          void unpinMutation({
                            spaceId: live.spaceId,
                            pinId: pin.id as Id<"homePins">,
                          }).catch(() => {});
                        } else {
                          unpinDemoPin(pin.id);
                        }
                      }}
                    >
                      <Text className="text-[11.5px] font-semibold text-muted-foreground">Unpin</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" onPress={() => openCompose()}>
                    <Text className="text-[11.5px] font-semibold text-rose">+ Pin yours</Text>
                  </Pressable>
                )}
              </View>
            </GlassSheet>
          ))}
        </View>
      )}

      {upcomingMine ? (
        <GlassSheet variant="subtle" className="mt-2 flex-row items-center justify-between px-3.5 py-2" style={{ borderRadius: 16 }}>
          <Text className="flex-1 text-[11.5px] text-muted-foreground" numberOfLines={1}>
            Scheduled for {new Date(upcomingMine.showFromAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · hidden from {partnerName} until then
          </Text>
          <View className="flex-row items-center gap-2.5 pl-2">
            <Pressable
              onPress={() =>
                openCompose({
                  id: upcomingMine.id,
                  body: upcomingMine.body,
                  occasion: upcomingMine.occasion,
                  showFromAt: upcomingMine.showFromAt,
                  expiresAt: upcomingMine.expiresAt,
                })
              }
            >
              <Text className="text-[11px] font-semibold text-rose">Edit</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (isLive && live.spaceId) {
                  void unpinMutation({
                    spaceId: live.spaceId,
                    pinId: upcomingMine.id as Id<"homePins">,
                  }).catch(() => {});
                } else {
                  unpinDemoPin(upcomingMine.id);
                }
              }}
            >
              <Text className="text-[11px] font-semibold text-muted-foreground">Cancel</Text>
            </Pressable>
          </View>
        </GlassSheet>
      ) : null}

      {historyItems.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            tick();
            setHistoryOpen(true);
          }}
          className="mt-1.5 self-end px-2 py-0.5"
        >
          <Text className="text-[11px] font-medium text-muted-foreground">
            Past pinned notes ({historyItems.length}) ›
          </Text>
        </Pressable>
      ) : null}

      {/* Compose / Edit Pinned Message Modal */}
      <Modal
        visible={composeOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setComposeOpen(false)}
      >
        <View className="flex-1 justify-end" style={{ backgroundColor: "rgba(22,10,30,0.45)" }}>
          <View
            className="max-h-[90%] rounded-t-[32px] px-5 pt-4"
            style={{
              backgroundColor: dark ? "#22102C" : "#FFF8F0",
              paddingBottom: Math.max(24, insets.bottom + 14),
            }}
          >
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="font-display text-[22px] text-foreground">
                {editingPinId ? "Edit pinned note" : `Pin for ${partnerName}`}
              </Text>
              <Pressable onPress={() => setComposeOpen(false)}>
                <Text className="text-[14px] font-semibold text-rose">Close</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              <SoftInput
                multiline
                value={body}
                onChangeText={setBody}
                placeholder="Write a loving, important note for the top of Home..."
                style={{ minHeight: 90, textAlignVertical: "top" }}
              />

              <View className="flex-row flex-wrap gap-2">
                {(
                  [
                    ["note", "Pinned note"],
                    ["birthday", "Birthday"],
                    ["anniversary", "Anniversary"],
                  ] as [HomePinOccasion, string][]
                ).map(([key, label]) => (
                  <GlassPill
                    key={key}
                    active={occasion === key}
                    accent={occasion === key}
                    onPress={() => setOccasion(key)}
                    className="min-h-[34px] px-3 py-1"
                  >
                    <Text className="text-[12px] font-semibold text-foreground">{label}</Text>
                  </GlassPill>
                ))}
              </View>

              <View className="flex-row flex-wrap gap-2">
                <QuietAction
                  label={photoUriPreview ? "Change photo" : "Add photo"}
                  icon="photo"
                  onPress={async () => {
                    setErr(null);
                    try {
                      const picked = await pickAndCompressPhoto();
                      if (picked) {
                        setPhotoObj(picked);
                        setPhotoUriPreview(picked.uri);
                      }
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "Could not choose photo.");
                    }
                  }}
                />
                <QuietAction
                  label={recording ? "Stop voice note" : recordedVoice ? "Re-record voice" : "Voice note"}
                  icon={recording ? "stop.circle.fill" : "mic.fill"}
                  onPress={() => void handleToggleVoiceRecord()}
                />
              </View>

              {photoUriPreview ? (
                <DuskPhotoFrame source={{ uri: photoUriPreview }} style={{ height: 110, borderRadius: 16 }} />
              ) : null}

              <GlassSheet className="gap-3 p-3.5" style={{ borderRadius: 20 }}>
                <View className="flex-row items-center justify-between">
                  <Text className="text-[13px] font-semibold text-foreground">
                    Schedule show-from date
                  </Text>
                  <GlassPill
                    active={scheduleEnabled}
                    accent={scheduleEnabled}
                    onPress={() => setScheduleEnabled((v) => !v)}
                    className="min-h-[30px] px-3 py-1"
                  >
                    <Text className="text-[11.5px] font-semibold text-foreground">
                      {scheduleEnabled ? "Scheduled" : "Show now"}
                    </Text>
                  </GlassPill>
                </View>

                {scheduleEnabled ? (
                  <DateSelectField
                    label="Show starting on"
                    value={showFromDate}
                    onChange={setShowFromDate}
                  />
                ) : null}

                <View className="flex-row items-center justify-between">
                  <Text className="text-[13px] font-semibold text-foreground">Auto-expire date</Text>
                  <GlassPill
                    active={expireEnabled}
                    accent={expireEnabled}
                    onPress={() => {
                      setExpireEnabled((v) => !v);
                      if (!expireDate) setExpireDate(todayLocalIso());
                    }}
                    className="min-h-[30px] px-3 py-1"
                  >
                    <Text className="text-[11.5px] font-semibold text-foreground">
                      {expireEnabled ? "Enabled" : "Keep pinned"}
                    </Text>
                  </GlassPill>
                </View>

                {expireEnabled ? (
                  <DateSelectField
                    label="Unpin automatically after"
                    value={expireDate || todayLocalIso()}
                    onChange={setExpireDate}
                  />
                ) : null}
              </GlassSheet>

              {err ? <Text className="text-[12.5px] text-destructive">{err}</Text> : null}

              <PrimaryAction
                label={busy ? "Pinning..." : editingPinId ? "Save pinned message" : "Pin to Home"}
                disabled={busy}
                onPress={() => void handleSave()}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Past Pinned Messages History Modal */}
      <Modal
        visible={historyOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setHistoryOpen(false)}
      >
        <View className="flex-1 justify-end" style={{ backgroundColor: "rgba(22,10,30,0.45)" }}>
          <View
            className="max-h-[75%] rounded-t-[32px] px-5 pt-4"
            style={{
              backgroundColor: dark ? "#22102C" : "#FFF8F0",
              paddingBottom: Math.max(24, insets.bottom + 14),
            }}
          >
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="font-display text-[22px] text-foreground">Pinned History</Text>
              <Pressable onPress={() => setHistoryOpen(false)}>
                <Text className="text-[14px] font-semibold text-rose">Close</Text>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {historyItems.map((h) => (
                <GlassSheet key={h.id} className="gap-1 p-3.5" style={{ borderRadius: 20 }}>
                  <Text className="text-[10.5px] font-semibold tracking-[1px] text-rose">
                    📌 {occasionLabel(h.occasion).toUpperCase()} · {h.authorName} · {h.dateLabel}
                  </Text>
                  <Text className="font-display-italic text-[16px] text-foreground">“{h.body}”</Text>
                </GlassSheet>
              ))}
              <View className="mt-2">
                <QuietAction
                  label="Open all in Our Diary"
                  icon="book"
                  onPress={() => {
                    setHistoryOpen(false);
                    router.push("/us/diary");
                  }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
