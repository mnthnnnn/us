import { useMutation, useQuery } from "convex/react";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { createElement, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { ProgressRing } from "@/components/native/ProgressRing";
import { DuskPhotoFrame, GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import {
  PHOTO_FILTER_PRESETS,
  type PhotoFilterPreset,
} from "@/features/local-preview-media";
import { type MemoryImageKey } from "@/features/sample-data";
import {
  AppBack,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SoftInput,
  UsCard,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import type { PreparedClip } from "@/lib/media/compressClip";
import type { PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickAndCompressClip, pickAndCompressPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { useLiveUs } from "@/lib/useLiveUs";
import { useThemeColors } from "@/lib/theme";

const IMAGE_CHOICES: { key: MemoryImageKey; label: string }[] = [
  { key: "memory", label: "Together" },
  { key: "saee", label: "Portrait" },
  { key: "manthan", label: "Warm glow" },
];

const COLLECTION_PRESETS = ["Ordinary Tuesdays", "Little trips", "Celebrations", "Our clips"];

export default function AddMemoryScreen() {
  const { mode } = useLocalSearchParams<{ mode?: "photo" | "clip" }>();
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { addMemory } = useDemo();
  const collections = useQuery(
    api.memories.listCollections,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const createCollection = useMutation(api.memories.createCollection);
  const addClip = useMutation(api.memories.addClip);
  const uploader = useR2UploadClient(live.spaceId);

  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [placeLabel, setPlaceLabel] = useState("");
  const [collection, setCollection] = useState(mode === "clip" ? "Our clips" : "Ordinary Tuesdays");
  const [imageKey, setImageKey] = useState<MemoryImageKey>("memory");
  const [filterPreset, setFilterPreset] = useState<PhotoFilterPreset>("natural");
  const [isClip, setIsClip] = useState(mode === "clip");
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [preparedClip, setPreparedClip] = useState<PreparedClip | null>(null);
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sentDone, setSentDone] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const keepOriginal = live.spaceData?.preferences?.keepOriginalQuality ?? false;

  const handlePickMedia = async () => {
    setErrorMsg(null);
    setPreparingMedia(true);
    try {
      if (isClip) {
        const clip = await pickAndCompressClip();
        if (clip) {
          setPreparedClip(clip);
          if (!title.trim()) {
            setTitle(`Our clip · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`);
          }
        }
      } else {
        const photo = await pickAndCompressPhoto(keepOriginal);
        if (photo) {
          setPreparedPhoto(photo);
          if (!title.trim()) {
            setTitle(`Moment · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`);
          }
        }
      }
      tick();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not prepare media.");
    } finally {
      setPreparingMedia(false);
    }
  };

  const resolvedTitle =
    title.trim() ||
    (isClip
      ? preparedClip
        ? `Our clip · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`
        : ""
      : preparedPhoto
        ? `Moment · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`
        : "");

  const handleSave = async () => {
    if (!resolvedTitle) return;
    if (isClip && live.isLive && !preparedClip) {
      setErrorMsg("Pick a video first before posting to Reels.");
      return;
    }
    setErrorMsg(null);
    if (live.isLive && live.spaceId && live.actions.addMemory) {
      setUploading(true);
      setProgress(0.08);
      try {
        let collectionId = (collections ?? []).find(
          (c) => c.title.toLowerCase() === collection.trim().toLowerCase(),
        )?._id;
        if (!collectionId && collection.trim()) {
          const res = await createCollection({
            spaceId: live.spaceId,
            title: collection.trim(),
            kind: "everyday",
          });
          collectionId = res.id;
        }

        if (isClip && preparedClip) {
          const uploaded = await uploader.uploadClip(preparedClip, resolvedTitle, setProgress);
          await addClip({
            spaceId: live.spaceId,
            r2Key: uploaded.r2Key,
            posterR2Key: uploaded.posterR2Key,
            mimeType: preparedClip.mimeType,
            bytes: uploaded.bytes,
            durationSec: preparedClip.durationSec,
            width: preparedClip.width,
            height: preparedClip.height,
            caption: caption.trim() || resolvedTitle,
            collectionId,
          });
          await live.actions.addMemory({
            spaceId: live.spaceId,
            kind: "clip",
            title: resolvedTitle,
            caption: caption.trim() || "Kept quietly in our clips.",
            r2Key: uploaded.posterR2Key,
            thumbR2Key: uploaded.posterR2Key,
            mimeType: preparedClip.posterMimeType,
            bytes: preparedClip.posterBytes,
            placeLabel: placeLabel.trim() || undefined,
            collectionId,
          });
        } else if (!isClip && preparedPhoto) {
          const uploaded = await uploader.uploadPhoto(preparedPhoto, resolvedTitle, setProgress);
          await live.actions.addMemory({
            spaceId: live.spaceId,
            kind: "photo",
            title: resolvedTitle,
            caption: caption.trim() || "Kept quietly in our memories.",
            r2Key: uploaded.r2Key,
            thumbR2Key: uploaded.thumbR2Key,
            blurhash: uploaded.blurhash,
            mimeType: preparedPhoto.mimeType,
            bytes: uploaded.bytes,
            placeLabel: placeLabel.trim() || undefined,
            collectionId,
          });
        } else {
          await live.actions.addMemory({
            spaceId: live.spaceId,
            kind: isClip ? "clip" : "note",
            title: resolvedTitle,
            caption: caption.trim() || "Kept quietly in our memories.",
            placeLabel: placeLabel.trim() || undefined,
            collectionId,
          });
        }

        success();
        setSentDone(true);
        setTimeout(() => {
          if (isClip) router.replace("/memories/clips");
          else router.back();
        }, 700);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Could not save memory.");
      } finally {
        setUploading(false);
      }
      return;
    }

    setUploading(true);
    setProgress(0.85);
    setTimeout(() => {
      addMemory({
        title: resolvedTitle,
        caption: caption || (isClip ? "Kept quietly in our clips." : "Kept quietly in our memories."),
        placeLabel,
        collection,
        isClip,
        imageKey,
        localPhotoUri: preparedPhoto?.uri,
        localVideoUri: preparedClip?.uri,
        localPosterUri: preparedClip?.posterUri,
        durationLabel: preparedClip
          ? `0:${String(Math.max(1, Math.round(preparedClip.durationSec))).padStart(2, "0")}`
          : undefined,
      });
      success();
      setSentDone(true);
      setTimeout(() => {
        if (isClip) router.replace("/memories/clips");
        else router.back();
      }, 650);
    }, 350);
  };

  return (
    <PaperPage tone="warm">
      <AppBack />
      <PageTitle
        eyebrow={isClip ? "Private Reels" : "New keepsake"}
        title={isClip ? "Post a Reel" : "Add a memory"}
        detail={
          isClip
            ? "Videos compress to <=720p with a poster frame, appear immediately on Clips for both of you, and notify quietly."
            : "Photos use extreme smart compression (~45-85 KB @ <=1280px, clear quality) before upload."
        }
      />

      {sentDone ? (
        <GlassSheet hero variant="accent" className="items-center py-8">
          <Text className="font-display text-[24px] text-foreground">
            Sent softly to {live.partnerName || "Saee"}
          </Text>
          <Text className="mt-1 text-[14px] text-muted-foreground">
            Saved privately on your shelf.
          </Text>
        </GlassSheet>
      ) : (
        <UsCard className="gap-4">
          <View className="flex-row gap-2">
            {[
              { label: "Photo / Note", clip: false },
              { label: "Short clip (<=720p)", clip: true },
            ].map((opt) => {
              const active = isClip === opt.clip;
              return (
                <GlassPill
                  key={opt.label}
                  active={active}
                  accent={active}
                  onPress={() => {
                    setIsClip(opt.clip);
                    setPreparedPhoto(null);
                    setPreparedClip(null);
                  }}
                  className="flex-1"
                >
                  <Text
                    className={`text-[13.5px] ${
                      active ? "font-semibold text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {opt.label}
                  </Text>
                </GlassPill>
              );
            })}
          </View>

          <View className="gap-3">
            <QuietAction
              label={
                preparingMedia
                  ? "Compressing on device..."
                  : isClip
                    ? preparedClip
                      ? "Choose another video"
                      : "Pick a video / Reel (<=720p)"
                    : preparedPhoto
                      ? "Choose another photo"
                      : "Pick a photo from library"
              }
              icon={isClip ? "video" : "photo"}
              onPress={() => {
                if (!preparingMedia) void handlePickMedia();
              }}
            />

            {preparedPhoto ? (
              <View className="gap-2 rounded-control bg-white/10 p-3">
                <DuskPhotoFrame
                  source={{ uri: preparedPhoto.thumbUri }}
                  filter={filterPreset}
                  style={{ width: "100%", height: 170, borderRadius: 14 }}
                />
                <Text className="text-[12px] text-muted-foreground">
                  Prepared on device: {preparedPhoto.width}x{preparedPhoto.height} WebP ·{" "}
                  {Math.round(preparedPhoto.bytes / 1024)} KB (thumb{" "}
                  {Math.round(preparedPhoto.thumbBytes / 1024)} KB, EXIF stripped)
                </Text>
              </View>
            ) : null}

            {preparedClip ? (
              <View className="gap-2 rounded-control bg-white/10 p-3">
                {Platform.OS === "web" ? (
                  createElement("video", {
                    key: preparedClip.uri,
                    src: preparedClip.uri,
                    poster: preparedClip.posterUri,
                    controls: true,
                    autoPlay: true,
                    loop: true,
                    playsInline: true,
                    "webkit-playsinline": "true",
                    muted: true,
                    style: {
                      width: "100%",
                      height: 240,
                      borderRadius: 16,
                      objectFit: "cover",
                      backgroundColor: "#160A1E",
                    },
                  })
                ) : (
                  <Image
                    source={{ uri: preparedClip.posterUri }}
                    contentFit="cover"
                    style={{ width: "100%", height: 180, borderRadius: 14 }}
                  />
                )}
                <Text className="text-[12px] font-medium text-foreground">
                  Ready · {preparedClip.width}x{preparedClip.height} · {preparedClip.durationSec}s ·{" "}
                  {(preparedClip.bytes / (1024 * 1024)).toFixed(2)} MB · by {live.selfName || "You"}
                </Text>
              </View>
            ) : null}

            {!live.isLive && !preparedPhoto && !preparedClip ? (
              <View className="flex-row gap-2.5">
                {IMAGE_CHOICES.map((c) => {
                  const active = imageKey === c.key;
                  return (
                    <Pressable
                      key={c.key}
                      onPress={() => {
                        tick();
                        setImageKey(c.key);
                      }}
                      className="flex-1 overflow-hidden rounded-control"
                      style={{
                        borderWidth: active ? 2 : 1,
                        borderColor: active ? colors.marigoldGlow : "rgba(255,255,255,0.14)",
                      }}
                    >
                      <DuskPhotoFrame previewKey={c.key} style={{ width: "100%", height: 64 }} />
                      <Text className="bg-white/10 py-1 text-center text-[11px] font-medium text-foreground">
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {!isClip ? (
            <View className="gap-2">
              <Text className="text-[12px] font-medium text-muted-foreground">Warm tone preset</Text>
              <View className="flex-row flex-wrap gap-2">
                {PHOTO_FILTER_PRESETS.map((preset) => (
                  <GlassPill
                    key={preset.key}
                    active={filterPreset === preset.key}
                    accent={filterPreset === preset.key}
                    onPress={() => setFilterPreset(preset.key)}
                    className="min-h-[32px] px-3 py-1"
                  >
                    <Text className="text-[12px] text-foreground">{preset.label}</Text>
                  </GlassPill>
                ))}
              </View>
            </View>
          ) : null}

          <SoftInput
            value={title}
            onChangeText={setTitle}
            placeholder="Give this moment a quiet title"
          />
          <SoftInput
            multiline
            value={caption}
            onChangeText={setCaption}
            placeholder="A few words to remember how it felt..."
            style={{ minHeight: 84, textAlignVertical: "top" }}
          />
          <SoftInput
            value={placeLabel}
            onChangeText={setPlaceLabel}
            placeholder="Place label (optional, typed by you)"
          />
          <SoftInput
            value={collection}
            onChangeText={setCollection}
            placeholder="Collection shelf (e.g. Little trips)"
          />
          <View className="flex-row flex-wrap gap-2">
            {COLLECTION_PRESETS.map((preset) => (
              <GlassPill
                key={preset}
                active={collection.toLowerCase() === preset.toLowerCase()}
                accent={collection.toLowerCase() === preset.toLowerCase()}
                onPress={() => setCollection(preset)}
                className="min-h-[32px] px-3 py-1"
              >
                <Text className="text-[12px] font-medium text-foreground">{preset}</Text>
              </GlassPill>
            ))}
          </View>

          {errorMsg ? <Text className="text-[13px] text-destructive">{errorMsg}</Text> : null}

          {uploading ? (
            <View className="items-center py-2">
              <ProgressRing progress={Math.max(0.1, progress)} size={56} label="Syncing" />
              <Text className="mt-2 text-[12px] text-muted-foreground">
                Uploading compressed media to R2...
              </Text>
            </View>
          ) : (
            <PrimaryAction
              label={isClip ? "Post Reel to Feed" : "Save to Memories"}
              disabled={!resolvedTitle}
              onPress={() => void handleSave()}
            />
          )}
        </UsCard>
      )}
    </PaperPage>
  );
}
