import { useMutation, useQuery } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { DuskPhotoFrame, GlassSheet } from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import {
  AppBack,
  EmptyInvitation,
  PageTitle,
  PaperPage,
  PrimaryAction,
  QuietAction,
  SoftInput,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { success, tick } from "@/lib/haptics";
import { compressPhotoForUpload, type PreparedPhoto } from "@/lib/media/compressPhoto";
import { pickRawPhotoAsset } from "@/lib/media/pickMedia";
import { useR2UploadClient } from "@/lib/media/useR2UploadClient";
import { gradients, tabularNums } from "@/lib/theme";
import { useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

export default function DreamBoardScreen() {
  const live = useLiveUs();
  const isLive = live.isLive;
  const { state, addVisionBoardItem } = useDemo();

  const liveBoard = useQuery(
    api.us.listDreamBoard,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );
  const addBoardLive = useMutation(api.us.addDreamBoardItem);
  const uploader = useR2UploadClient(live.spaceId);

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(() => (liveBoard ?? []).flatMap((b) => [b.thumbR2Key, b.r2Key]), [liveBoard]),
  );

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handlePickPhoto = async () => {
    tick();
    setErrMsg(null);
    try {
      const raw = await pickRawPhotoAsset(false);
      if (!raw) return;
      setPreviewUri(raw.uri);
      setPreparing(true);
      const keepOrig = Boolean(live.spaceData?.preferences?.keepOriginalQuality);
      const prepared = await compressPhotoForUpload({
        uri: raw.uri,
        width: raw.width,
        height: raw.height,
        keepOriginalQuality: keepOrig,
      });
      setPreparedPhoto(prepared);
      setPreviewUri(prepared.uri);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Could not prepare photo.");
    } finally {
      setPreparing(false);
    }
  };

  const handleSaveCard = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    setErrMsg(null);
    try {
      if (isLive && live.spaceId) {
        let r2Key: string | undefined;
        let thumbR2Key: string | undefined;
        if (preparedPhoto) {
          setUploadPct(5);
          const up = await uploader.uploadPhoto(preparedPhoto, title.trim(), (p) =>
            setUploadPct(Math.max(5, Math.round(p * 100))),
          );
          r2Key = up.r2Key;
          thumbR2Key = up.thumbR2Key;
          setUploadPct(100);
        }
        await addBoardLive({
          spaceId: live.spaceId,
          title: title.trim(),
          note: note.trim(),
          r2Key,
          thumbR2Key,
          linkUrl: linkUrl.trim() || undefined,
        });
      } else {
        addVisionBoardItem({
          title: title.trim(),
          note: note.trim(),
          imageKey: "memory",
          linkUrl: linkUrl.trim() || undefined,
        });
      }
      setTitle("");
      setNote("");
      setLinkUrl("");
      setPreviewUri(null);
      setPreparedPhoto(null);
      setUploadPct(null);
      setShowAdd(false);
      success();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Could not save dream card. Tap Add to retry.");
    } finally {
      setSaving(false);
    }
  };

  const items = isLive
    ? (liveBoard ?? []).map((item, idx) => ({
        id: item._id as string,
        title: item.title,
        note: item.note,
        addedBy: item.addedBy === live.userId ? live.selfName : live.partnerName,
        imgUrl: (item.thumbR2Key && r2Urls[item.thumbR2Key]) || (item.r2Key && r2Urls[item.r2Key]),
        linkUrl: item.linkUrl,
        previewIndex: idx,
      }))
    : state.visionBoard.map((item, idx) => ({
        ...item,
        imgUrl: undefined as string | undefined,
        linkUrl: item.linkUrl,
        previewIndex: idx + 3,
      }));

  return (
    <PaperPage tone="dawn">
      <AppBack />
      <PageTitle
        eyebrow="Our future"
        title="Dream board"
        detail="Photos, notes, and quiet inspirations for the life you are building together."
      />

      <QuietAction
        label={showAdd ? "Close" : "Pin a dream card"}
        icon="plus.circle"
        onPress={() => setShowAdd((v) => !v)}
      />

      {showAdd ? (
        <GlassSheet className="mt-3 gap-3">
          <SoftInput value={title} onChangeText={setTitle} placeholder="Dream card title" />
          <SoftInput value={note} onChangeText={setNote} placeholder="A small note about how it feels..." />
          <SoftInput value={linkUrl} onChangeText={setLinkUrl} placeholder="Optional link" autoCapitalize="none" />
          <QuietAction
            label={
              preparing
                ? "Compressing selected photo..."
                : previewUri
                  ? "Change dream photo"
                  : "Add dream photo"
            }
            icon="photo"
            onPress={() => void handlePickPhoto()}
          />
          {previewUri ? (
            <View className="gap-1.5">
              <DuskPhotoFrame source={{ uri: previewUri }} style={{ height: 156, borderRadius: 18 }} />
              {preparedPhoto ? (
                <Text className="text-[12px] text-muted-foreground" style={tabularNums}>
                  Compressed clearly · {Math.round(preparedPhoto.bytes / 1024)} KB
                </Text>
              ) : null}
            </View>
          ) : null}
          {uploadPct !== null && saving ? (
            <Text className="text-[12.5px] font-semibold text-rose" style={tabularNums}>
              Uploading to private R2... {uploadPct}%
            </Text>
          ) : null}
          {errMsg ? <Text className="text-[13px] text-destructive">{errMsg}</Text> : null}
          <PrimaryAction
            label={saving ? "Saving dream card..." : "Add to board"}
            disabled={!title.trim() || saving || preparing}
            onPress={() => void handleSaveCard()}
          />
        </GlassSheet>
      ) : null}

      <View className="mt-5 gap-4">
        {items.length === 0 ? (
          <EmptyInvitation
            title="Your dream board is open"
            message="Add a photo, a corner of a future home, or a small ritual you want to build."
          />
        ) : (
          items.map((item) => (
            <GlassSheet key={item.id} className="overflow-hidden p-0" style={{ padding: 0 }}>
              <View style={{ height: 210 }}>
                <DuskPhotoFrame
                  source={item.imgUrl ? { uri: item.imgUrl } : null}
                  previewKey="memory"
                  previewIndex={item.previewIndex}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={[...gradients.scrimBottom]}
                  locations={[0.35, 0.72, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <View className="mt-auto p-5">
                  <Text className="text-[11px] font-semibold tracking-[1.3px] text-marigold">
                    ADDED BY {item.addedBy.toUpperCase()}
                  </Text>
                  <Text className="mt-0.5 font-display text-[22px] text-[#FFF8F0]">
                    {item.title}
                  </Text>
                </View>
              </View>
              <View className="gap-1 px-5 py-4">
                <Text className="text-[14.5px] leading-6 text-foreground">{item.note}</Text>
                {item.linkUrl ? (
                  <Text className="text-[12px] text-muted-foreground">{item.linkUrl}</Text>
                ) : null}
              </View>
            </GlassSheet>
          ))
        )}
      </View>
    </PaperPage>
  );
}
