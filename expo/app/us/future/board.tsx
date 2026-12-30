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
import { success } from "@/lib/haptics";
import { gradients } from "@/lib/theme";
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

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(() => (liveBoard ?? []).flatMap((b) => [b.thumbR2Key, b.r2Key]), [liveBoard]),
  );

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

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
          <PrimaryAction
            label="Add to board"
            disabled={!title.trim()}
            onPress={() => {
              if (isLive && live.spaceId) {
                void addBoardLive({
                  spaceId: live.spaceId,
                  title: title.trim(),
                  note: note.trim(),
                  linkUrl: linkUrl.trim() || undefined,
                }).catch(() => {});
              } else {
                addVisionBoardItem({ title, note, imageKey: "memory", linkUrl: linkUrl.trim() || undefined });
              }
              setTitle("");
              setNote("");
              setLinkUrl("");
              setShowAdd(false);
              success();
            }}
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
