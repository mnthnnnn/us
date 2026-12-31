import { useMutation } from "convex/react";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DuskPhotoFrame,
  GlassPill,
  GlassSheet,
  HeartBurstOverlay,
  SkeletonShimmer,
} from "@/components/ui/LiquidGlass";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  localMediaUrl,
  useLocalPreviewManifest,
} from "@/features/local-preview-media";
import {
  AppBack,
  EmptyInvitation,
  PairMark,
  QuietAction,
  SoftInput,
  WarmReactionBar,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, impact, success, tick } from "@/lib/haptics";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveMedia, useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

/**
 * Full-screen vertical swipeable Memories "Reel View" (strictly photo memories — zero video player or video files).
 */
export default function MemoriesReelViewScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const live = useLiveUs();
  const liveMedia = useLiveMedia();
  const isLive = live.isLive;
  const localManifest = useLocalPreviewManifest();
  const { state, reactToMemory, addMemoryNote, toggleMemoryFavourite, sendChatMessage } =
    useDemo();

  const liveMemoriesResults = liveMedia.memories;
  const isLoadingPhotos = isLive && liveMedia.memoriesStatus === "LoadingFirstPage";

  const addMemoryNoteLive = useMutation(api.memories.addMemoryNote);
  const toggleMemoryFavLive = useMutation(api.memories.toggleMemoryFavourite);
  const deleteMemoryLive = useMutation(api.memories.deleteMemory);

  const photoMemories = useMemo(
    () =>
      isLive
        ? liveMemoriesResults.filter(
            (m) => m.kind !== "clip" && Boolean(m.r2Key || m.thumbR2Key),
          )
        : [],
    [isLive, liveMemoriesResults],
  );

  const signedUrls = useR2Urls(
    live.spaceId,
    useMemo(
      () =>
        isLive ? photoMemories.flatMap((m) => [m.thumbR2Key, m.r2Key]) : [],
      [isLive, photoMemories],
    ),
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [commentTargetId, setCommentTargetId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [sharedToast, setSharedToast] = useState<string | null>(null);
  const [burstMap, setBurstMap] = useState<Record<string, number>>({});
  const lastTapRef = useRef<Record<string, number>>({});

  const itemsList = useMemo(() => {
    if (isLive) {
      return photoMemories
        .map((m) => {
          const sizeLabel = m.bytes
            ? m.bytes >= 1024 * 1024
              ? `${(m.bytes / (1024 * 1024)).toFixed(1)} MB`
              : `${Math.max(1, Math.round(m.bytes / 1024))} KB`
            : undefined;
          const imgUrl =
            (m.r2Key && signedUrls[m.r2Key]) || (m.thumbR2Key && signedUrls[m.thumbR2Key]);
          return {
            id: m._id as string,
            createdAt: m.takenAt || m.createdAt,
            title: m.title,
            caption: m.caption,
            addedBy: m.authorId === live.userId ? live.selfName : live.partnerName,
            canDelete: m.authorId === live.userId,
            sizeLabel,
            dateLabel: new Date(m.takenAt || m.createdAt).toLocaleDateString([], {
              month: "short",
              day: "numeric",
            }),
            collection: "Memories",
            tags: m.tags,
            photoUrl: imgUrl,
            blurDataUrl: m.blurhash,
            notes: (m.comments ?? []).map((cm) => ({
              id: cm._id as string,
              author: cm.authorId === live.userId ? live.selfName : live.partnerName,
              text: cm.body,
              timeLabel: new Date(cm.createdAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              }),
            })),
            isLiveItem: true,
            imageKey: "memory" as const,
            isFavourite: m.isFavourite,
            reaction: undefined,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
    }

    const demoPhotos = state.memories
      .filter((m) => !m.isClip)
      .map((m) => ({
        id: m.id,
        createdAt: 0,
        title: m.title,
        caption: m.caption,
        addedBy: m.addedBy,
        canDelete: false,
        sizeLabel: undefined as string | undefined,
        dateLabel: m.dateLabel,
        collection: m.collection,
        tags: m.tags ?? [],
        photoUrl: m.localPhotoUri ?? m.localPosterUri,
        blurDataUrl: undefined as string | undefined,
        notes: [] as { id: string; author: string; text: string; timeLabel: string }[],
        isLiveItem: false,
        imageKey: m.imageKey,
        isFavourite: m.isFavourite,
        reaction: m.reaction,
      }));

    if (localManifest && localManifest.photos.length > 0) {
      const archivePhotos = localManifest.photos.map((p, idx) => ({
        id: p.id,
        createdAt: p.capturedAt,
        title: idx === 0 ? "Golden evening together" : p.title,
        caption: p.caption,
        addedBy: (idx % 2 === 0 ? "Manthan" : "Saee") as "Manthan" | "Saee",
        canDelete: false,
        sizeLabel: undefined as string | undefined,
        dateLabel: new Date(p.capturedAt).toLocaleDateString([], { month: "short", day: "numeric" }),
        collection: p.collection,
        tags: [] as string[],
        photoUrl: localMediaUrl(p.photoRel) ?? undefined,
        blurDataUrl: p.blurDataUrl,
        notes: [] as { id: string; author: string; text: string; timeLabel: string }[],
        isLiveItem: false,
        imageKey: "memory" as const,
        isFavourite: idx === 0,
        reaction: undefined,
      }));
      return [...demoPhotos, ...archivePhotos];
    }

    return demoPhotos;
  }, [
    isLive,
    live.partnerName,
    live.selfName,
    live.userId,
    localManifest,
    photoMemories,
    signedUrls,
    state.memories,
  ]);

  const pageHeight = Math.max(540, windowHeight);

  if (itemsList.length === 0) {
    if (isLoadingPhotos) {
      return (
        <View
          className="flex-1 justify-between bg-[#160A1E] px-5"
          style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}
        >
          <AppBack />
          <View className="gap-3 pb-4">
            <SkeletonShimmer height={28} borderRadius={14} />
            <SkeletonShimmer height={18} borderRadius={10} />
          </View>
        </View>
      );
    }
    return (
      <View className="flex-1 bg-background px-5" style={{ paddingTop: insets.top + 16 }}>
        <AppBack />
        <EmptyInvitation
          title="Your first photo memory belongs here"
          message="Swipe through quiet photos from just the two of you — chronological, soft, and private."
          actionLabel="Add a photo"
          onAction={() => router.push("/memories/add")}
        />
      </View>
    );
  }

  const activeNoteTarget = itemsList.find((c) => c.id === commentTargetId);
  const currentActive = itemsList[activeIndex] ?? itemsList[0];

  return (
    <View className="flex-1 bg-[#160A1E]">
      {/* Top frosted view-switcher & action bar */}
      <View
        pointerEvents="box-none"
        className="absolute left-0 right-0 z-30 px-4"
        style={{ top: insets.top + 10 }}
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-1.5">
            <GlassPill onPress={() => router.back()} className="min-h-[38px] gap-1.5 px-3 py-1.5">
              <SymbolView {...symbolProps("chevron.left")} size={14} tintColor="#FFF8F0" />
              <Text className="text-[12.5px] font-semibold text-[#FFF8F0]">Change view</Text>
            </GlassPill>
          </View>

          <View className="flex-row items-center gap-2">
            {currentActive?.canDelete ? (
              <GlassPill
                accessibilityLabel="Delete current photo"
                onPress={() => {
                  impact();
                  setConfirmDeleteId(currentActive.id);
                }}
                className="h-10 w-10 px-0 py-0"
              >
                <SymbolView {...symbolProps("trash")} size={16} tintColor="#FFB4BE" />
              </GlassPill>
            ) : null}
            <GlassPill
              accent
              onPress={() => router.push("/memories/add")}
              className="min-h-[38px] gap-1.5 px-3.5 py-1.5"
            >
              <SymbolView {...symbolProps("plus")} size={14} tintColor="#FFF8F0" />
              <Text className="text-[12.5px] font-semibold text-[#FFF8F0]">Add photo</Text>
            </GlassPill>
          </View>
        </View>
      </View>

      {sharedToast ? (
        <View className="absolute left-5 right-5 z-30 items-center" style={{ top: insets.top + 64 }}>
          <GlassSheet variant="elevated" className="px-4 py-2" style={{ borderRadius: 18 }}>
            <Text className="text-center text-[13px] font-medium text-foreground">{sharedToast}</Text>
          </GlassSheet>
        </View>
      ) : null}

      <FlatList
        data={[...itemsList, { id: "__end__", isEndCard: true } as unknown as (typeof itemsList)[number]]}
        keyExtractor={(item) => item.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        windowSize={3}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        removeClippedSubviews
        scrollEventThrottle={16}
        onScroll={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.y / pageHeight);
          if (idx >= 0 && idx < itemsList.length && idx !== activeIndex) {
            setActiveIndex(idx);
          }
        }}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.y / pageHeight);
          setActiveIndex(Math.max(0, idx));
        }}
        renderItem={({ item, index }) => {
          if ((item as unknown as { isEndCard?: boolean }).isEndCard) {
            return (
              <View
                style={{ height: pageHeight }}
                className="items-center justify-center bg-[#160A1E] px-8"
              >
                <PairMark size={52} />
                <Text className="mt-5 text-center font-display text-[26px] leading-8 text-[#FFF8F0]">
                  You’re all caught up — go make a memory.
                </Text>
                <Text className="mt-2 text-center text-[15px] leading-6 text-[#C9A9BA]">
                  Strictly chronological. Just photos of the two of you, calm and private.
                </Text>
                <View className="mt-6 flex-row gap-3">
                  <QuietAction
                    label="Add photo"
                    icon="plus"
                    onPress={() => router.push("/memories/add")}
                  />
                  <QuietAction
                    label="Change view"
                    icon="square.grid.2x2"
                    onPress={() => router.back()}
                  />
                </View>
              </View>
            );
          }

          return (
            <View style={{ height: pageHeight }} className="relative justify-end bg-[#160A1E]">
              <Pressable
                onPress={() => {
                  const now = Date.now();
                  const last = lastTapRef.current[item.id] ?? 0;
                  if (now - last < 260) {
                    heartBurstHaptic();
                    playSoundCue("petal");
                    setBurstMap((p) => ({ ...p, [item.id]: (p[item.id] ?? 0) + 1 }));
                    if (item.isLiveItem && live.spaceId) {
                      void toggleMemoryFavLive({
                        spaceId: live.spaceId,
                        memoryId: item.id as Id<"memories">,
                      }).catch(() => {});
                    } else if (!item.isLiveItem) {
                      toggleMemoryFavourite(item.id);
                    }
                    lastTapRef.current[item.id] = 0;
                    return;
                  }
                  lastTapRef.current[item.id] = now;
                  tick();
                  setChromeHidden((v) => !v);
                }}
                style={{ position: "absolute", inset: 0 }}
              >
                <DuskPhotoFrame
                  source={item.photoUrl ? { uri: item.photoUrl } : null}
                  previewKey={item.imageKey}
                  previewIndex={index}
                  blurDataUrl={item.blurDataUrl}
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                />
              </Pressable>

              {/* Soft edge scrims */}
              <LinearGradient
                pointerEvents="none"
                colors={[...gradients.scrimTop]}
                style={{ position: "absolute", top: 0, left: 0, right: 0, height: 130, zIndex: 2 }}
              />
              {!chromeHidden ? (
                <LinearGradient
                  pointerEvents="none"
                  colors={[...gradients.scrimBottom]}
                  locations={[0, 0.45, 1]}
                  style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 220, zIndex: 2 }}
                />
              ) : null}

              <View pointerEvents="none" style={{ position: "absolute", inset: 0, zIndex: 3 }}>
                <HeartBurstOverlay triggerKey={burstMap[item.id] ?? 0} />
              </View>

              {!chromeHidden ? (
                <View
                  pointerEvents="box-none"
                  className="relative z-10 px-4"
                  style={{
                    paddingBottom:
                      Platform.OS === "web"
                        ? Math.max(26, insets.bottom + 16)
                        : Math.max(22, insets.bottom + 14),
                  }}
                >
                  <View className="flex-row items-end justify-between gap-3">
                    <View className="flex-1 gap-1.5 pb-0.5">
                      <View className="flex-row items-center gap-2">
                        <View
                          className="h-6 w-6 items-center justify-center rounded-full"
                          style={{ backgroundColor: colors.rose }}
                        >
                          <Text className="text-[11px] font-bold text-white">
                            {item.addedBy.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <Text className="text-[13px] font-semibold text-[#FFF8F0]">
                          {item.addedBy}
                        </Text>
                        <Text
                          className="text-[11px] font-medium text-[#FFDCA8]"
                          style={tabularNums}
                        >
                          · {item.dateLabel}
                          {item.sizeLabel ? ` · ${item.sizeLabel}` : ""}
                        </Text>
                      </View>
                      <Text
                        className="font-display text-[22px] leading-7 text-[#FFF8F0]"
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                      {item.caption && item.caption !== item.title ? (
                        <Text className="text-[14px] leading-5 text-[#FFF8F0]/85" numberOfLines={2}>
                          {item.caption}
                        </Text>
                      ) : null}
                      {!item.isLiveItem ? (
                        <View className="pt-1.5">
                          <WarmReactionBar
                            selected={item.reaction}
                            onSelect={(r) => reactToMemory(item.id, r)}
                          />
                        </View>
                      ) : null}
                    </View>

                    {/* Floating Liquid Glass Action Rail */}
                    <View className="items-center gap-3">
                      <GlassPill
                        accessibilityLabel="Love photo"
                        onPress={() => {
                          heartBurstHaptic();
                          playSoundCue("petal");
                          setBurstMap((p) => ({ ...p, [item.id]: (p[item.id] ?? 0) + 1 }));
                          if (item.isLiveItem && live.spaceId) {
                            void toggleMemoryFavLive({
                              spaceId: live.spaceId,
                              memoryId: item.id as Id<"memories">,
                            }).catch(() => {});
                          } else if (!item.isLiveItem) {
                            toggleMemoryFavourite(item.id);
                          }
                        }}
                        className="h-12 w-12 px-0 py-0"
                      >
                        <SymbolView
                          {...symbolProps(item.isFavourite ? "heart.fill" : "heart")}
                          size={20}
                          tintColor={item.isFavourite ? colors.roseGlow : "#FFF8F0"}
                        />
                      </GlassPill>

                      <GlassPill
                        onPress={() => setCommentTargetId(item.id)}
                        className="h-12 w-12 px-0 py-0"
                      >
                        <SymbolView {...symbolProps("bubble.fill")} size={18} tintColor="#FFF8F0" />
                      </GlassPill>
                      {item.notes.length > 0 ? (
                        <Text
                          className="-mt-2 text-[11px] font-semibold text-[#FFF8F0]"
                          style={tabularNums}
                        >
                          {item.notes.length}
                        </Text>
                      ) : null}

                      <GlassPill
                        onPress={() => {
                          success();
                          if (item.isLiveItem && live.spaceId && live.actions.sendMessage) {
                            void live.actions
                              .sendMessage({
                                spaceId: live.spaceId,
                                clientId: `mem-${item.id}-${Date.now()}`,
                                type: "rich_card",
                                body: `Shared memory: ${item.title}`,
                                cardRef: {
                                  kind: "memory",
                                  title: item.title,
                                  subtitle: item.dateLabel,
                                  route: "/memories/clips",
                                },
                              })
                              .catch(() => {});
                          } else {
                            sendChatMessage({
                              type: "rich_card",
                              body: `Shared memory: ${item.title}`,
                              richCard: {
                                kind: "memory",
                                title: item.title,
                                subtitle: `${item.dateLabel} · ${item.collection}`,
                                route: "/memories/clips",
                                imageKey: item.imageKey,
                              },
                            });
                          }
                          setSharedToast("Sent to Chat");
                          setTimeout(() => setSharedToast(null), 2200);
                        }}
                        className="h-12 w-12 px-0 py-0"
                      >
                        <SymbolView
                          {...symbolProps("paperplane.fill")}
                          size={18}
                          tintColor="#FFF8F0"
                        />
                      </GlassPill>

                      {item.canDelete ? (
                        <GlassPill
                          accessibilityLabel="Delete memory"
                          onPress={() => {
                            impact();
                            setConfirmDeleteId(item.id);
                          }}
                          className="h-12 w-12 px-0 py-0"
                        >
                          <SymbolView {...symbolProps("trash")} size={17} tintColor="#FFB4BE" />
                        </GlassPill>
                      ) : null}
                    </View>
                  </View>

                  {/* Bottom progress hairline */}
                  <View className="mt-3 flex-row gap-1">
                    {itemsList.slice(0, 12).map((c, segIdx) => (
                      <View
                        key={c.id}
                        className="h-[2.5px] flex-1 rounded-full"
                        style={{
                          backgroundColor:
                            segIdx === activeIndex ? colors.roseGlow : "rgba(255,255,255,0.28)",
                        }}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          );
        }}
      />

      {/* Comment Drawer */}
      <Modal
        visible={Boolean(activeNoteTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setCommentTargetId(null)}
      >
        <Pressable className="flex-1 justify-end bg-black/50" onPress={() => setCommentTargetId(null)}>
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View
              className="gap-3 px-5 pt-3"
              style={{
                backgroundColor: dark ? "#22102C" : "#FFF8F0",
                borderTopLeftRadius: 32,
                borderTopRightRadius: 32,
                borderTopWidth: 1,
                borderTopColor: dark ? "rgba(255,255,255,0.22)" : "#FFFFFF",
                paddingBottom: Math.max(24, insets.bottom + 14),
              }}
            >
              <View className="mb-1 h-1 w-10 self-center rounded-full bg-muted-foreground/30" />
              <Text className="font-display text-[22px] text-foreground">
                Notes on “{activeNoteTarget?.title}”
              </Text>
              {activeNoteTarget && activeNoteTarget.notes.length > 0 ? (
                <View className="gap-2.5">
                  {activeNoteTarget.notes.map((c) => (
                    <GlassSheet key={c.id} variant="subtle" className="p-3.5" style={{ borderRadius: 16 }}>
                      <Text className="mb-0.5 text-[11.5px] font-semibold text-rose">
                        {c.author} · {c.timeLabel}
                      </Text>
                      <Text className="text-[14.5px] leading-5 text-foreground">{c.text}</Text>
                    </GlassSheet>
                  ))}
                </View>
              ) : (
                <Text className="text-[13.5px] text-muted-foreground">
                  No notes yet — leave a quiet thought for later.
                </Text>
              )}

              <View className="gap-2 pt-1">
                <SoftInput
                  value={commentDraft}
                  onChangeText={setCommentDraft}
                  placeholder="Leave a quiet note..."
                />
                <QuietAction
                  label="Add note"
                  icon="checkmark.circle"
                  onPress={() => {
                    if (!commentDraft.trim() || !commentTargetId) return;
                    success();
                    if (isLive && live.spaceId) {
                      void addMemoryNoteLive({
                        spaceId: live.spaceId,
                        memoryId: commentTargetId as Id<"memories">,
                        body: commentDraft,
                      }).catch(() => {});
                    } else {
                      addMemoryNote(commentTargetId, commentDraft);
                    }
                    setCommentDraft("");
                  }}
                />
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        visible={Boolean(confirmDeleteId)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDeleteId(null)}
      >
        <View
          className="flex-1 items-center justify-center px-6"
          style={{ backgroundColor: "rgba(22,10,30,0.68)" }}
        >
          <GlassSheet hero variant="elevated" className="w-full max-w-[360px] gap-4 p-5">
            <Text className="font-display text-[22px] text-foreground">Delete this photo?</Text>
            <Text className="text-[14px] leading-5 text-muted-foreground">
              This permanently removes it from Memories, Diary, and Cloudflare R2 storage.
            </Text>
            <View className="flex-row gap-2.5 pt-1">
              <Pressable
                accessibilityRole="button"
                onPress={() => setConfirmDeleteId(null)}
                className="flex-1 min-h-[46px] items-center justify-center rounded-full bg-white/80"
                style={{ borderWidth: 1, borderColor: "rgba(180,110,130,0.22)" }}
              >
                <Text className="text-[14px] font-semibold text-foreground">Keep</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm delete memory"
                disabled={deleting}
                onPress={async () => {
                  if (!confirmDeleteId || !live.spaceId || deleting) return;
                  setDeleting(true);
                  try {
                    await deleteMemoryLive({
                      spaceId: live.spaceId,
                      memoryId: confirmDeleteId as Id<"memories">,
                    });
                    setConfirmDeleteId(null);
                    setActiveIndex((prev) => Math.max(0, prev - 1));
                    success();
                    setSharedToast("Deleted & freed R2 storage ✓");
                    setTimeout(() => setSharedToast(null), 2400);
                  } catch {
                    setSharedToast("Could not delete — try again.");
                    setTimeout(() => setSharedToast(null), 2400);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="flex-1 min-h-[46px] items-center justify-center rounded-full"
                style={{
                  backgroundColor: "rgba(201, 82, 94, 0.14)",
                  borderWidth: 1,
                  borderColor: colors.destructive,
                }}
              >
                <Text className="text-[14px] font-semibold text-destructive">
                  {deleting ? "Deleting..." : "Delete"}
                </Text>
              </Pressable>
            </View>
          </GlassSheet>
        </View>
      </Modal>
    </View>
  );
}
