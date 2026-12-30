import { useMutation } from "convex/react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Toggle } from "@/components/native/Toggle";
import {
  DuskPhotoFrame,
  GlassAvatarRing,
  GlassPill,
  GlassSheet,
  HeartBurstOverlay,
} from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import { usePreviewPhotoUri } from "@/features/local-preview-media";
import { type LittleExpiry, type MemoryImageKey } from "@/features/sample-data";
import {
  PrimaryAction,
  QuietAction,
  SoftInput,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { impact, success, tick } from "@/lib/haptics";
import type { PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickAndCompressPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { symbolProps } from "@/lib/symbols";
import { gradients, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

const PHOTO_CHOICES: { key: MemoryImageKey; label: string }[] = [
  { key: "manthan", label: "Warm moment" },
  { key: "saee", label: "Us together" },
  { key: "memory", label: "Quiet light" },
];

const EXPIRY_OPTIONS: { key: LittleExpiry; label: string }[] = [
  { key: "24h", label: "24 hours" },
  { key: "48h", label: "48 hours" },
  { key: "keep", label: "Keep in Memories" },
];

export default function LittleWindowScreen() {
  const { focus, openCompose } = useLocalSearchParams<{
    focus?: "partner" | "mine";
    openCompose?: string;
  }>();
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const live = useLiveUs();
  const updatePrefs = useMutation(api.spaces.updatePreferences);
  const uploader = useR2UploadClient(live.spaceId);
  const {
    state,
    saveLittleWindow,
    toggleAutoGlowLittleWindow,
    saveWindowToMemories,
    sendChatMessage,
  } = useDemo();

  const isLive = live.isLive;
  const isSaee = !isLive && state.viewer === "saee";
  const selfName = isLive ? live.selfName : isSaee ? "Saee" : "Manthan";
  const partnerName = isLive ? live.partnerName : isSaee ? "Manthan" : "Saee";

  const partnerWin = isLive
    ? live.littleWindows?.find((w) => w.authorId !== live.userId) ?? null
    : null;
  const myWin = isLive
    ? live.littleWindows?.find((w) => w.authorId === live.userId) ?? null
    : null;

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(
      () => [
        partnerWin?.r2Key ?? partnerWin?.thumbR2Key,
        myWin?.r2Key ?? myWin?.thumbR2Key,
      ],
      [myWin, partnerWin],
    ),
  );
  const partnerWinImg =
    (partnerWin?.r2Key && r2Urls[partnerWin.r2Key]) ||
    (partnerWin?.thumbR2Key && r2Urls[partnerWin.thumbR2Key]);
  const myWinImg =
    (myWin?.r2Key && r2Urls[myWin.r2Key]) ||
    (myWin?.thumbR2Key && r2Urls[myWin.thumbR2Key]);

  const partnerPreview = usePreviewPhotoUri(isSaee ? "manthan" : "saee");
  const myPreview = usePreviewPhotoUri(isSaee ? "saee" : state.littlePhotoKey);

  const [activeSlide, setActiveSlide] = useState<0 | 1>(focus === "mine" ? 1 : 0);
  const [composeOpen, setComposeOpen] = useState(openCompose === "1");
  const [zoomed, setZoomed] = useState(false);
  const [heartKey, setHeartKey] = useState(0);
  const [replyDraft, setReplyDraft] = useState("");
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const lastTapRef = useRef(0);

  const [photoKey, setPhotoKey] = useState<MemoryImageKey>(state.littlePhotoKey);
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [note, setNote] = useState(isLive ? myWin?.caption ?? "" : state.littleNote);
  const [expiry, setExpiry] = useState<LittleExpiry>(state.littleExpiry);
  const [savedToast, setSavedToast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const alreadySavedToMemories = isLive
    ? Boolean(partnerWin?.savedToMemoryId) || savedToast
    : state.saeeWindowSaved;

  const handlePickPhoto = async () => {
    setErrorMsg(null);
    try {
      const keepOriginal = live.spaceData?.preferences?.keepOriginalQuality ?? false;
      const photo = await pickAndCompressPhoto(keepOriginal);
      if (photo) {
        setPreparedPhoto(photo);
        tick();
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not choose photo.");
    }
  };

  const handleShare = async () => {
    setErrorMsg(null);
    if (isLive && live.spaceId && live.actions.postLittleWindow) {
      setBusy(true);
      try {
        let uploaded: { r2Key: string; thumbR2Key: string; bytes: number; blurhash: string } | null = null;
        if (preparedPhoto) {
          uploaded = await uploader.uploadPhoto(preparedPhoto, "Little Window");
        }
        await live.actions.postLittleWindow({
          spaceId: live.spaceId,
          kind: uploaded ? "photo" : "note",
          caption: note.trim() || "Quiet moment",
          r2Key: uploaded?.r2Key,
          thumbR2Key: uploaded?.thumbR2Key,
          blurhash: uploaded?.blurhash,
          mimeType: preparedPhoto ? preparedPhoto.mimeType : undefined,
          bytes: uploaded?.bytes,
          expiresInHours: expiry === "24h" ? 24 : expiry === "48h" ? 48 : undefined,
        });
        success();
        setComposeOpen(false);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Could not update Little Window.");
      } finally {
        setBusy(false);
      }
      return;
    }

    success();
    saveLittleWindow(note, photoKey, expiry, preparedPhoto?.uri);
    setComposeOpen(false);
  };

  const handleSendReply = async () => {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    success();
    if (isLive && live.spaceId && live.actions.sendMessage) {
      await live.actions
        .sendMessage({
          spaceId: live.spaceId,
          clientId: `lw-reply-${Date.now()}`,
          type: "text",
          body: `About your Little Window: ${trimmed}`,
        })
        .catch(() => {});
    } else {
      sendChatMessage({
        type: "text",
        body: `About your Little Window: ${trimmed}`,
      });
    }
    setReplyDraft("");
    setSentNotice(`Sent softly to ${partnerName}`);
    setTimeout(() => setSentNotice(null), 2200);
  };

  const handleViewerTap = (side: "left" | "right") => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      impact();
      setHeartKey((k) => k + 1);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    tick();
    setActiveSlide(side === "left" ? 0 : 1);
  };

  const showingPartner = activeSlide === 0;
  const activeCaption = showingPartner
    ? isLive
      ? partnerWin?.caption || `${partnerName}'s window is quiet today.`
      : isSaee
        ? state.littleNote || "This light + you = my favourite place."
        : "Golden evening light before the rain cleared."
    : isLive
      ? myWin?.caption || "Your window is quiet — tap below to update."
      : state.littleNote || "Your window is quiet — tap below to update.";

  const activeTimeLabel = showingPartner ? "Earlier today" : "Shared just now";

  return (
    <View className="flex-1 bg-[#160A1E]">
      <View
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ scale: zoomed ? 1.18 : 1 }] },
        ]}
      >
        <DuskPhotoFrame
          source={
            showingPartner
              ? isLive && partnerWinImg
                ? { uri: partnerWinImg }
                : null
              : isLive && myWinImg
                ? { uri: myWinImg }
                : !isLive && state.littlePhotoUri
                  ? { uri: state.littlePhotoUri }
                  : null
          }
          previewKey={showingPartner ? (isSaee ? "manthan" : "saee") : isSaee ? "saee" : photoKey}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <LinearGradient
        colors={[...gradients.scrimTop]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: 170 }}
      />
      <LinearGradient
        colors={[...gradients.scrimBottom]}
        style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 290 }}
      />

      <View className="flex-1 flex-row">
        <Pressable className="flex-1" onPress={() => handleViewerTap("left")} />
        <Pressable className="flex-1" onPress={() => handleViewerTap("right")} />
      </View>

      <HeartBurstOverlay triggerKey={heartKey} />

      {/* Top story progress bars & header */}
      <View
        pointerEvents="box-none"
        className="absolute left-0 right-0 px-4"
        style={{ top: insets.top + 10 }}
      >
        <View className="mb-3 flex-row gap-2">
          {[0, 1].map((idx) => (
            <Pressable
              key={idx}
              onPress={() => setActiveSlide(idx as 0 | 1)}
              className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"
            >
              <View
                className="h-full rounded-full"
                style={{
                  width: activeSlide === idx ? "100%" : activeSlide > idx ? "100%" : "0%",
                  backgroundColor: "#FFFFFF",
                }}
              />
            </Pressable>
          ))}
        </View>

        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2.5">
            <GlassAvatarRing
              size={40}
              imageSource={
                showingPartner
                  ? partnerPreview.uri
                    ? { uri: partnerPreview.uri }
                    : null
                  : myPreview.uri
                    ? { uri: myPreview.uri }
                    : null
              }
              fallbackInitial={(showingPartner ? partnerName : selfName).slice(0, 1)}
              active
            />
            <View>
              <Text className="text-[11px] font-semibold tracking-[1.2px] text-white/80">
                LITTLE WINDOW
              </Text>
              <Text className="font-display text-[19px] leading-6 text-white">
                {showingPartner ? partnerName : `${selfName} (You)`} · {activeTimeLabel}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => setZoomed((z) => !z)}
              className="h-10 w-10 items-center justify-center rounded-full bg-black/30"
            >
              <SymbolView
                {...symbolProps(zoomed ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right")}
                size={15}
                tintColor="#FFFFFF"
              />
            </Pressable>
            <Pressable
              onPress={() => router.back()}
              className="h-10 w-10 items-center justify-center rounded-full bg-black/30"
            >
              <SymbolView {...symbolProps("xmark")} size={15} tintColor="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Bottom caption bubble, reply input, & action pills (Board 04 right) */}
      <View
        className="absolute bottom-0 left-0 right-0 px-4"
        style={{ paddingBottom: Math.max(20, insets.bottom + 12) }}
      >
        {sentNotice ? (
          <View className="mb-3 self-center rounded-full bg-white/85 px-4 py-1.5">
            <Text className="text-[12.5px] font-semibold text-[#3D1E3A]">{sentNotice}</Text>
          </View>
        ) : null}

        <View
          className="mb-3 rounded-card p-4"
          style={{
            backgroundColor: "rgba(255, 248, 240, 0.24)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.36)",
            ...(Platform.OS === "web"
              ? ({ backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)" } as object)
              : null),
          }}
        >
          <Text className="font-display text-[19px] leading-6 text-white">
            {activeCaption}
          </Text>
          <Text className="mt-1 text-[12px] text-white/80">
            {showingPartner ? partnerName : selfName} · {activeTimeLabel}
          </Text>
        </View>

        {/* Frosted reply composer + rose send pill */}
        <View className="mb-3 flex-row items-center gap-2">
          <SoftInput
            value={replyDraft}
            onChangeText={setReplyDraft}
            placeholder={`Reply to ${partnerName}'s window...`}
            placeholderTextColor="rgba(255,255,255,0.72)"
            className="flex-1 rounded-full"
            style={{
              minHeight: 46,
              backgroundColor: "rgba(255,255,255,0.18)",
              borderColor: "rgba(255,255,255,0.34)",
              color: "#FFFFFF",
            }}
          />
          <Pressable
            onPress={() => void handleSendReply()}
            className="h-11 w-11 items-center justify-center overflow-hidden rounded-full"
          >
            <LinearGradient
              colors={[...gradients.rosePeach]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <SymbolView {...symbolProps("paperplane.fill")} size={17} tintColor="#FFFFFF" />
          </Pressable>
        </View>

        {/* Love / Save / Update pills */}
        <View className="flex-row items-center justify-between gap-2">
          <Pressable
            onPress={() => {
              impact();
              setHeartKey((k) => k + 1);
            }}
            className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full bg-white/20 py-2.5"
          >
            <SymbolView {...symbolProps("heart.fill")} size={14} tintColor="#FF8FA3" />
            <Text className="text-[12.5px] font-semibold text-white">Love</Text>
          </Pressable>

          {showingPartner ? (
            <Pressable
              onPress={() => {
                if (alreadySavedToMemories) return;
                if (isLive) {
                  if (!partnerWin || !live.spaceId || !live.actions.saveLittleWindowToMemories) return;
                  success();
                  setSavedToast(true);
                  void live.actions
                    .saveLittleWindowToMemories({
                      spaceId: live.spaceId,
                      windowId: partnerWin._id,
                    })
                    .catch(() => {});
                } else {
                  success();
                  saveWindowToMemories("saee");
                }
              }}
              className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full bg-white/20 py-2.5"
            >
              <SymbolView
                {...symbolProps(alreadySavedToMemories ? "checkmark.circle.fill" : "bookmark.fill")}
                size={14}
                tintColor="#FFD59B"
              />
              <Text className="text-[12.5px] font-semibold text-white">
                {alreadySavedToMemories ? "Saved" : "Save"}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => setComposeOpen(true)}
            className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full bg-white/20 py-2.5"
          >
            <SymbolView {...symbolProps("camera.fill")} size={14} tintColor="#FFFFFF" />
            <Text className="text-[12.5px] font-semibold text-white">Update</Text>
          </Pressable>
        </View>
      </View>

      {/* Glass Compose Bottom Sheet (32px top corners + grabber) */}
      <Modal
        visible={composeOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setComposeOpen(false)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/40"
          onPress={() => setComposeOpen(false)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View
              className="px-5 pt-3"
              style={{
                backgroundColor: dark ? "#23102C" : "#FFF8F0",
                borderTopLeftRadius: 32,
                borderTopRightRadius: 32,
                borderTopWidth: 1,
                borderTopColor: dark ? "rgba(255,255,255,0.2)" : "#FFFFFF",
                paddingBottom: Math.max(24, insets.bottom + 14),
                ...(Platform.OS === "web"
                  ? ({
                      backdropFilter: "blur(28px) saturate(165%)",
                      WebkitBackdropFilter: "blur(28px) saturate(165%)",
                    } as object)
                  : null),
              }}
            >
              <View className="mb-4 h-1 w-10 self-center rounded-full bg-muted-foreground/30" />
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text className="mb-1 font-display text-[24px] text-foreground">
                  Update your Little Window
                </Text>
                <Text className="mb-4 text-[13.5px] leading-5 text-muted-foreground">
                  Share a photo right now or let Auto-glow softly rotate shared Memory photos every 4 hours when quiet.
                </Text>

                <View className="mb-4 gap-2.5">
                  <QuietAction
                    label={preparedPhoto ? "Choose another photo" : "Pick & compress a photo"}
                    icon="camera"
                    onPress={() => void handlePickPhoto()}
                  />
                  {preparedPhoto ? (
                    <GlassSheet variant="subtle" className="gap-2 p-3" style={{ borderRadius: 16 }}>
                      <Image
                        source={{ uri: preparedPhoto.thumbUri }}
                        contentFit="cover"
                        style={{ width: "100%", height: 140, borderRadius: 12 }}
                      />
                      <Text className="text-[12px] text-muted-foreground">
                        WebP {preparedPhoto.width}x{preparedPhoto.height} ·{" "}
                        {Math.round(preparedPhoto.bytes / 1024)} KB (EXIF stripped)
                      </Text>
                    </GlassSheet>
                  ) : !isLive ? (
                    <View className="flex-row gap-2.5">
                      {PHOTO_CHOICES.map((choice) => {
                        const active = photoKey === choice.key;
                        return (
                          <Pressable
                            key={choice.key}
                            onPress={() => {
                              tick();
                              setPhotoKey(choice.key);
                            }}
                            className="flex-1 overflow-hidden rounded-control"
                            style={{
                              borderWidth: active ? 2 : 1,
                              borderColor: active ? colors.rose : colors.border,
                            }}
                          >
                            <DuskPhotoFrame previewKey={choice.key} style={{ width: "100%", height: 82 }} />
                            <Text className="bg-card/85 px-2 py-1.5 text-center text-[11px] font-medium text-foreground">
                              {choice.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                <View className="mb-4 rounded-[18px] bg-white/40 px-3.5 py-2.5 dark:bg-white/10">
                  <Toggle
                    label="Auto-glow from Memories when quiet"
                    detail="Gently rotates your shared Memories on Home when no live window is active"
                    value={
                      isLive
                        ? live.spaceData?.preferences?.autoRotateLittleWindow ?? true
                        : state.autoGlowLittleWindow
                    }
                    onChange={(v) => {
                      tick();
                      if (isLive && live.spaceId) {
                        void updatePrefs({ spaceId: live.spaceId, autoRotateLittleWindow: v }).catch(() => {});
                      } else {
                        toggleAutoGlowLittleWindow();
                      }
                    }}
                  />
                </View>

                <SoftInput
                  multiline
                  value={note}
                  onChangeText={setNote}
                  placeholder="One quiet line about right now..."
                  style={{ minHeight: 84, textAlignVertical: "top", marginBottom: 14 }}
                />

                <Text className="mb-2 text-[13px] text-muted-foreground">How long should it stay?</Text>
                <View className="mb-5 flex-row flex-wrap gap-2">
                  {EXPIRY_OPTIONS.map((opt) => (
                    <GlassPill
                      key={opt.key}
                      active={expiry === opt.key}
                      accent={expiry === opt.key}
                      onPress={() => setExpiry(opt.key)}
                      className="min-h-[36px] px-3.5 py-1.5"
                    >
                      <Text className="text-[13px] font-medium text-foreground">{opt.label}</Text>
                    </GlassPill>
                  ))}
                </View>

                {errorMsg ? <Text className="mb-3 text-[13px] text-destructive">{errorMsg}</Text> : null}

                <PrimaryAction
                  label={busy ? "Uploading..." : "Share to Little Window"}
                  disabled={busy}
                  onPress={() => void handleShare()}
                />
              </ScrollView>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
