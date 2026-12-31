import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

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
import type { PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickAndCompressPhoto } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { useLiveUs } from "@/lib/useLiveUs";
import { useThemeColors } from "@/lib/theme";

const IMAGE_CHOICES: { key: MemoryImageKey; label: string }[] = [
  { key: "memory", label: "Together" },
  { key: "saee", label: "Portrait" },
  { key: "manthan", label: "Warm glow" },
];

const COLLECTION_PRESETS = ["Ordinary Tuesdays", "Little trips", "Celebrations", "Everyday"];

export default function AddMemoryScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const live = useLiveUs();
  const { addMemory } = useDemo();
  const collections = useQuery(
    api.memories.listCollections,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const createCollection = useMutation(api.memories.createCollection);
  const uploader = useR2UploadClient(live.spaceId);

  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [placeLabel, setPlaceLabel] = useState("");
  const [collection, setCollection] = useState("Ordinary Tuesdays");
  const [imageKey, setImageKey] = useState<MemoryImageKey>("memory");
  const [filterPreset, setFilterPreset] = useState<PhotoFilterPreset>("natural");
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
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
      const photo = await pickAndCompressPhoto(keepOriginal);
      if (photo) {
        setPreparedPhoto(photo);
        if (!title.trim()) {
          setTitle(
            `Moment · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`,
          );
        }
      }
      tick();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not prepare photo.");
    } finally {
      setPreparingMedia(false);
    }
  };

  const resolvedTitle =
    title.trim() ||
    (preparedPhoto
      ? `Moment · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`
      : "");

  const handleSave = async () => {
    if (!resolvedTitle) return;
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

        if (preparedPhoto) {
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
            kind: "note",
            title: resolvedTitle,
            caption: caption.trim() || "Kept quietly in our memories.",
            placeLabel: placeLabel.trim() || undefined,
            collectionId,
          });
        }

        success();
        setSentDone(true);
        setTimeout(() => {
          router.back();
        }, 600);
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
        caption: caption || "Kept quietly in our memories.",
        placeLabel,
        collection,
        isClip: false,
        imageKey,
        localPhotoUri: preparedPhoto?.uri,
      });
      success();
      setSentDone(true);
      setTimeout(() => {
        router.back();
      }, 550);
    }, 320);
  };

  return (
    <PaperPage tone="warm">
      <AppBack />
      <PageTitle
        eyebrow="New keepsake"
        title="Add a memory"
        detail="Photos compress cleanly on-device (~45-85 KB @ <=1280px, crisp quality) before private upload."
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
          <View className="gap-3">
            <QuietAction
              label={
                preparingMedia
                  ? "Compressing on device..."
                  : preparedPhoto
                    ? "Choose another photo"
                    : "Pick a photo from library"
              }
              icon="photo"
              onPress={() => {
                if (!preparingMedia) void handlePickMedia();
              }}
            />

            {preparedPhoto ? (
              <View className="gap-2 rounded-control bg-white/10 p-3">
                <DuskPhotoFrame
                  source={{ uri: preparedPhoto.thumbUri }}
                  filter={filterPreset}
                  style={{ width: "100%", height: 190, borderRadius: 14 }}
                />
                <Text className="text-[12px] text-muted-foreground">
                  Prepared on device: {preparedPhoto.width}x{preparedPhoto.height} WebP ·{" "}
                  {Math.round(preparedPhoto.bytes / 1024)} KB (thumb{" "}
                  {Math.round(preparedPhoto.thumbBytes / 1024)} KB, EXIF stripped)
                </Text>
              </View>
            ) : null}

            {!live.isLive && !preparedPhoto ? (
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
                Uploading compressed photo to R2...
              </Text>
            </View>
          ) : (
            <PrimaryAction
              label="Save to Memories"
              disabled={!resolvedTitle}
              onPress={() => void handleSave()}
            />
          )}
        </UsCard>
      )}
    </PaperPage>
  );
}
