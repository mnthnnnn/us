import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ExpandCard, useExpandControl } from "@/components/ui/ExpandCard";
import {
  DuskPhotoFrame,
  GlassIconButton,
  GlassPill,
  GlassSheet,
  HeartBurstOverlay,
  SkeletonShimmer,
  SpringPressable,
} from "@/components/ui/LiquidGlass";
import { NotificationPopover } from "@/components/ui/NotificationPopover";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  localMediaUrl,
  useLocalPreviewManifest,
} from "@/features/local-preview-media";
import { type MemoryItem, type WarmReaction } from "@/features/sample-data";
import {
  EmptyInvitation,
  PairMark,
  PaperPage,
  QuietAction,
  SectionHeading,
  SoftInput,
  UsCard,
  WarmReactionBar,
} from "@/features/shared";
import { useDemo } from "@/lib/demo-store";
import { heartBurstHaptic, impact, success, tick } from "@/lib/haptics";
import { useEntrance } from "@/lib/motion";
import { playSoundCue } from "@/lib/sound";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useLiveMedia, useLiveUs } from "@/lib/useLiveUs";
import { useR2Urls } from "@/lib/useR2Urls";

type MemoryFilter = "timeline" | "collections" | "favourites" | "on_this_day";

type SampleMemoryDisplayItem = MemoryItem & {
  localUri: string | null;
  thumbUri: string | null;
  blurDataUrl?: string;
  previewIndex: number;
};

const FILTERS: { key: MemoryFilter; label: string }[] = [
  { key: "timeline", label: "Timeline" },
  { key: "collections", label: "Collections" },
  { key: "favourites", label: "Favourites" },
  { key: "on_this_day", label: "On this day" },
];

export function MemoriesScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const enter = useEntrance("memories");
  const live = useLiveUs();
  const liveMedia = useLiveMedia();
  const isLive = live.isLive;
  const localManifest = useLocalPreviewManifest();
  const { state, toggleMemoryFavourite, reactToMemory, addMemoryNote, sendChatMessage } = useDemo();

  const [filter, setFilter] = useState<MemoryFilter>("timeline");
  const [viewMode, setViewMode] = useState<"grid" | "timeline">("grid");
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [selectedLiveCollectionId, setSelectedLiveCollectionId] = useState<Id<"collections"> | null>(
    null,
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [lightboxHeart, setLightboxHeart] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const lastTapRef = useRef(0);

  const usingWarmAll = filter === "timeline" && !selectedLiveCollectionId;
  const filteredMemoriesPaginated = usePaginatedQuery(
    api.memories.listMemories,
    live.spaceId && !usingWarmAll
      ? {
          spaceId: live.spaceId,
          favouritesOnly: filter === "favourites" ? true : undefined,
          collectionId:
            filter === "collections" && selectedLiveCollectionId ? selectedLiveCollectionId : undefined,
        }
      : "skip",
    { initialNumItems: 30 },
  );
  const activeMemoriesResults = usingWarmAll ? liveMedia.memories : filteredMemoriesPaginated.results;
  const activeMemoriesStatus = usingWarmAll ? liveMedia.memoriesStatus : filteredMemoriesPaginated.status;
  const monthDayKey = useMemo(() => new Date().toISOString().slice(5, 10), []);
  const liveOnThisDay = useQuery(
    api.memories.listOnThisDay,
    live.spaceId && filter === "on_this_day"
      ? { spaceId: live.spaceId, monthDayKey }
      : "skip",
  );
  const liveCollections = useQuery(
    api.memories.listCollections,
    live.spaceId ? { spaceId: live.spaceId } : "skip",
  );

  const liveClipsPaginated = { results: [] as never[] };
  const toggleFavLive = useMutation(api.memories.toggleMemoryFavourite);
  const reactLive = useMutation(api.memories.toggleMemoryReaction);
  const addNoteLive = useMutation(api.memories.addMemoryNote);
  const updateMemoryLive = useMutation(api.memories.updateMemory);
  const deleteMemoryLive = useMutation(api.memories.deleteMemory);
  const markTabViewed = useMutation(api.us.markTabViewed);
  const expandCtl = useExpandControl();
  const [burstMemId, setBurstMemId] = useState<string | null>(null);
  const [burstTick, setBurstTick] = useState(0);
  const [confirmDeleteMemId, setConfirmDeleteMemId] = useState<string | null>(null);
  const [deletingMem, setDeletingMem] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [editMemTarget, setEditMemTarget] = useState<{
    id: Id<"memories">;
    title: string;
    caption: string;
    placeLabel: string;
    tags: string[];
  } | null>(null);
  const [savingEditMem, setSavingEditMem] = useState(false);
  const spaceTags = live.spaceData?.space?.customTags ?? [
    "Us",
    "Trips",
    "Home",
    "Everyday",
    "Celebrations",
    "Milestone",
  ];

  useEffect(() => {
    if (!isLive || !live.spaceId) return;
    if (live.homeSummary?.tabBadges?.memories) {
      void markTabViewed({ spaceId: live.spaceId, tab: "memories" }).catch(() => {});
    }
  }, [isLive, live.homeSummary?.tabBadges?.memories, live.spaceId, markTabViewed]);

  const rawLiveList = useMemo(
    () =>
      (filter === "on_this_day" ? liveOnThisDay ?? [] : activeMemoriesResults).filter(
        (m) => m.kind !== "clip",
      ),
    [activeMemoriesResults, filter, liveOnThisDay],
  );
  const memoriesStillLoading =
    filter === "on_this_day"
      ? liveOnThisDay === undefined
      : activeMemoriesStatus === "LoadingFirstPage";
  const liveList = useMemo(
    () =>
      selectedTag
        ? rawLiveList.filter((m) =>
            (m.tags ?? []).some((t) => t.toLowerCase() === selectedTag.toLowerCase()),
          )
        : rawLiveList,
    [rawLiveList, selectedTag],
  );

  const r2Urls = useR2Urls(
    live.spaceId,
    useMemo(
      () => (isLive ? liveList.flatMap((m) => [m.thumbR2Key, m.r2Key]) : []),
      [isLive, liveList],
    ),
  );

  const collectionTitleById = useMemo(
    () => new Map((liveCollections ?? []).map((c) => [c._id, c.title])),
    [liveCollections],
  );

  // Merge user-added preview memories + local archive photos in preview mode
  const samplePool: SampleMemoryDisplayItem[] = useMemo(() => {
    const userAdded = state.memories
      .filter((m) => !m.id.startsWith("mem-1") && !m.id.startsWith("mem-2") && !m.id.startsWith("mem-3") && !m.id.startsWith("mem-4") && !m.id.startsWith("mem-5") && !m.id.startsWith("mem-6"))
      .map((m, idx) => ({
        ...m,
        localUri: m.localPhotoUri ?? m.localPosterUri ?? null,
        thumbUri: m.localPhotoUri ?? m.localPosterUri ?? null,
        blurDataUrl: undefined,
        previewIndex: idx,
      }));

    if (!localManifest || localManifest.photos.length === 0) {
      return state.memories.map((m, idx) => ({
        ...m,
        localUri: m.localPhotoUri ?? m.localPosterUri ?? null,
        thumbUri: m.localPhotoUri ?? m.localPosterUri ?? null,
        blurDataUrl: undefined,
        previewIndex: idx,
      }));
    }
    const archiveItems = localManifest.photos.map((p, idx) => ({
      id: p.id,
      title: idx === 0 ? "Golden evening together" : p.title,
      caption: p.caption,
      dateLabel: new Date(p.capturedAt).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      collection: p.collection,
      isFavourite: idx < 6,
      isClip: false,
      imageKey: "memory" as const,
      addedBy: (idx % 2 === 0 ? "Manthan" : "Saee") as "Manthan" | "Saee",
      onThisDay: idx === 0,
      localUri: localMediaUrl(p.photoRel),
      thumbUri: localMediaUrl(p.thumbRel),
      blurDataUrl: p.blurDataUrl,
      previewIndex: idx,
    }));
    return [...userAdded, ...archiveItems];
  }, [localManifest, state.memories]);

  const sampleCollections = useMemo(() => {
    const map = new Map<string, typeof samplePool>();
    for (const m of samplePool) {
      const list = map.get(m.collection) ?? [];
      list.push(m);
      map.set(m.collection, list);
    }
    return [...map.entries()];
  }, [samplePool]);

  const sampleFiltered = useMemo(() => {
    if (filter === "favourites") return samplePool.filter((m) => m.isFavourite);
    if (filter === "on_this_day") return samplePool.filter((m) => m.onThisDay);
    if (filter === "collections" && selectedCollection) {
      return samplePool.filter((m) => m.collection === selectedCollection);
    }
    return samplePool;
  }, [filter, samplePool, selectedCollection]);

  const activeLightboxSample =
    !isLive && lightboxIdx !== null ? sampleFiltered[lightboxIdx] ?? null : null;
  const activeLightboxLive =
    isLive && lightboxIdx !== null ? liveList[lightboxIdx] ?? null : null;
  const activeLightboxLiveUrl = activeLightboxLive
    ? (activeLightboxLive.r2Key && r2Urls[activeLightboxLive.r2Key]) ||
      (activeLightboxLive.thumbR2Key && r2Urls[activeLightboxLive.thumbR2Key]) ||
      null
    : null;

  return (
    <PaperPage tone="dusk">
      <Animated.View entering={enter(0)} style={{ marginBottom: 20 }}>
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 pr-2">
            <View className="mb-1.5 flex-row items-center gap-2">
              <PairMark size={20} />
              <Text className="text-[12px] font-semibold tracking-[0.4px] text-muted-foreground">
                {live.selfName || "Manthan"} & {live.partnerName || "Saee"}
              </Text>
            </View>
            <Text className="font-display text-[34px] leading-[40px] tracking-[-0.6px] text-foreground">
              Memories
            </Text>
            <Text className="mt-1 text-[14px] leading-5 text-muted-foreground">
              Our story, beautifully kept ♡
            </Text>
          </View>
          <View className="flex-row items-center gap-2 pt-3">
            <GlassIconButton
              icon="plus"
              size={42}
              accessibilityLabel="Add memory photo"
              onPress={() => router.push("/memories/add")}
            />
            <GlassIconButton
              icon="magnifyingglass"
              size={42}
              accessibilityLabel="Search memories"
              onPress={() => router.push("/search")}
            />
            <GlassIconButton
              icon="bell"
              size={42}
              accessibilityLabel="Notifications"
              onPress={() => setNotifOpen(true)}
            />
          </View>
        </View>
      </Animated.View>

      {/* Clean View Switcher inside Memories: Grid · Cards · Reel view (photos only) */}
      <Animated.View entering={enter(0)} style={{ marginBottom: 18 }}>
        <GlassSheet className="flex-row items-center gap-1.5 p-1.5" style={{ borderRadius: 999 }}>
          {(
            [
              { key: "grid", label: "Grid", active: viewMode === "grid" },
              { key: "cards", label: "Cards", active: viewMode === "timeline" },
              { key: "reel", label: "Reel view", active: false },
            ] as const
          ).map((opt) => (
            <SpringPressable
              key={opt.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: opt.active }}
              onPress={() => {
                if (opt.key === "reel") {
                  router.push("/memories/clips");
                  return;
                }
                setViewMode(opt.key === "grid" ? "grid" : "timeline");
              }}
              pressScale={0.96}
              containerStyle={{ flex: 1 }}
              className="min-h-[40px] items-center justify-center overflow-hidden rounded-full"
            >
              {opt.active ? (
                <LinearGradient
                  colors={[...gradients.rosePeach]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
              <Text
                className={`text-[13px] font-semibold ${
                  opt.active ? "text-[#FFF8F0]" : "text-foreground"
                }`}
              >
                {opt.label}
              </Text>
            </SpringPressable>
          ))}
        </GlassSheet>
      </Animated.View>

      {isLive ? (
        filter === "collections" && !selectedLiveCollectionId ? (
          liveCollections === undefined ? (
            <View className="gap-3">
              <SkeletonShimmer height={96} borderRadius={22} />
              <SkeletonShimmer height={96} borderRadius={22} />
            </View>
          ) : liveCollections.length === 0 ? (
            <EmptyInvitation
              title="No shelves yet"
              message="Group ordinary Tuesdays, trips, or small moments into quiet shelves."
              actionLabel="Add first memory"
              onAction={() => router.push("/memories/add")}
            />
          ) : (
            <View className="gap-3">
              {(liveCollections ?? []).map((col, idx) => (
                <Pressable
                  key={col._id}
                  accessibilityRole="button"
                  onPress={() => {
                    tick();
                    setSelectedLiveCollectionId(col._id);
                  }}
                >
                  <GlassSheet className="flex-row items-center gap-4 p-3.5">
                    <DuskPhotoFrame
                      previewKey="memory"
                      previewIndex={idx}
                      style={{ width: 72, height: 72, borderRadius: 18 }}
                    />
                    <View className="flex-1 gap-1">
                      <Text className="font-display text-[20px] text-foreground">{col.title}</Text>
                      <Text className="text-[13px] capitalize text-muted-foreground">{col.kind}</Text>
                    </View>
                    <SymbolView
                      {...symbolProps("chevron.right")}
                      size={16}
                      tintColor={colors.mutedForeground}
                    />
                  </GlassSheet>
                </Pressable>
              ))}
            </View>
          )
        ) : (
          <>
            {selectedLiveCollectionId ? (
              <View className="mb-3 flex-row items-center justify-between">
                <Text className="font-display text-[20px] text-foreground">
                  {collectionTitleById.get(selectedLiveCollectionId) ?? "Collection"}
                </Text>
                <QuietAction label="All shelves" onPress={() => setSelectedLiveCollectionId(null)} />
              </View>
            ) : null}

            {liveList.length === 0 ? (
              memoriesStillLoading ? (
                <View className="gap-4">
                  <SkeletonShimmer height={240} borderRadius={24} />
                  <SkeletonShimmer height={240} borderRadius={24} />
                </View>
              ) : (
                <EmptyInvitation
                  title="Nothing on this shelf yet"
                  message="Add a photo or shared note from today."
                  actionLabel="Add a memory"
                  onAction={() => router.push("/memories/add")}
                />
              )
            ) : viewMode === "grid" ? (
              <View className="gap-4">
                {liveList[0] ? (
                  <GlassSheet className="overflow-hidden p-0" style={{ padding: 0, borderRadius: 26 }}>
                    <SpringPressable
                      onPress={() => setLightboxIdx(0)}
                      pressScale={0.985}
                      className="overflow-hidden"
                      style={{ height: 220 }}
                    >
                      <DuskPhotoFrame
                        source={
                          (liveList[0].r2Key && r2Urls[liveList[0].r2Key]) ||
                          (liveList[0].thumbR2Key && r2Urls[liveList[0].thumbR2Key])
                            ? {
                                uri: (liveList[0].r2Key && r2Urls[liveList[0].r2Key]) ||
                                  (liveList[0].thumbR2Key && r2Urls[liveList[0].thumbR2Key]) ||
                                  "",
                              }
                            : null
                        }
                        previewKey="memory"
                        previewIndex={0}
                        style={StyleSheet.absoluteFill}
                      />
                      <LinearGradient
                        colors={["rgba(27,12,32,0.08)", "rgba(27,12,32,0.12)", "rgba(27,12,32,0.68)"]}
                        locations={[0, 0.52, 1]}
                        style={StyleSheet.absoluteFill}
                      />
                      <View className="flex-1 justify-between p-3.5">
                        <View
                          className="self-start rounded-full px-3 py-1.5"
                          style={{
                            backgroundColor: "rgba(255,248,240,0.88)",
                            borderWidth: 1,
                            borderColor: "rgba(255,255,255,0.96)",
                          }}
                        >
                          <Text className="text-[11.5px] font-semibold text-[#3D1E3A]">
                            ✦ Latest Memory
                          </Text>
                        </View>
                        <View className="flex-row items-end justify-between gap-2">
                          <View className="flex-1 pr-2">
                            <Text className="font-display text-[20px] leading-6 text-[#FFF8F0]" numberOfLines={1}>
                              {liveList[0].title}
                            </Text>
                            <Text className="text-[12.5px] text-[#FFF8F0]/85" numberOfLines={1}>
                              {liveList[0].caption}
                            </Text>
                          </View>
                          <GlassPill
                            onPress={(e) => {
                              e.stopPropagation?.();
                              router.push("/memories/clips");
                            }}
                            className="min-h-[34px] px-3 py-1"
                          >
                            <Text className="text-[11.5px] font-semibold text-[#FFF8F0]">Reel view ›</Text>
                          </GlassPill>
                        </View>
                      </View>
                    </SpringPressable>
                  </GlassSheet>
                ) : null}

                <View className="flex-row items-baseline justify-between pt-1">
                  <View className="flex-row items-baseline gap-2.5">
                    <Text className="font-display text-[22px] text-foreground">All Photos</Text>
                    <Text className="text-[12.5px] font-medium text-muted-foreground" style={tabularNums}>
                      {liveList.length} {liveList.length === 1 ? "moment" : "moments"}
                    </Text>
                  </View>
                  <SpringPressable onPress={() => setViewMode("timeline")} pressScale={0.94}>
                    <Text className="text-[12.5px] font-medium text-muted-foreground">
                      Cards ›
                    </Text>
                  </SpringPressable>
                </View>

                <View className="flex-row flex-wrap">
                  {liveList.map((item, idx) => {
                    const thumb =
                      (item.thumbR2Key && r2Urls[item.thumbR2Key]) ||
                      (item.r2Key && r2Urls[item.r2Key]);
                    return (
                      <View key={item._id} style={{ width: "33.333%", padding: 3.5 }}>
                        <SpringPressable
                          onPress={() => setLightboxIdx(idx)}
                          pressScale={0.94}
                          className="overflow-hidden"
                          style={{
                            aspectRatio: 0.88,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: dark ? "rgba(255,224,236,0.16)" : "rgba(255,255,255,0.85)",
                          }}
                        >
                          <DuskPhotoFrame
                            source={thumb ? { uri: thumb } : null}
                            previewKey="memory"
                            previewIndex={idx}
                            style={StyleSheet.absoluteFill}
                          />
                          {item.isFavourite ? (
                            <View className="absolute right-2 top-2 h-6 w-6 items-center justify-center rounded-full bg-black/45">
                              <SymbolView {...symbolProps("heart.fill")} size={11} tintColor={colors.roseGlow} />
                            </View>
                          ) : null}
                        </SpringPressable>
                      </View>
                    );
                  })}
                </View>
                {filter !== "on_this_day" && activeMemoriesStatus === "CanLoadMore" ? (
                  <QuietAction
                    label="Load earlier memories"
                    onPress={() =>
                      usingWarmAll
                        ? liveMedia.loadMoreMemories(20)
                        : filteredMemoriesPaginated.loadMore(20)
                    }
                  />
                ) : null}
              </View>
            ) : (
              <View className="gap-4">
                {liveList.map((item, idx) => {
                  const draft = noteDrafts[item._id] ?? "";
                  const imgUrl =
                    (item.thumbR2Key && r2Urls[item.thumbR2Key]) ||
                    (item.r2Key && r2Urls[item.r2Key]);
                  const dateLabel = new Date(item.takenAt).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  });
                  const itemReactions = (
                    "reactions" in item && Array.isArray(item.reactions) ? item.reactions : []
                  ) as { userId: string; reaction: string }[];
                  const itemComments = (
                    "comments" in item && Array.isArray(item.comments) ? item.comments : []
                  ) as { _id: string; authorId: string; body: string }[];
                  const myReaction = itemReactions.find((r) => r.userId === live.userId)
                    ?.reaction as WarmReaction | undefined;
                  const collectionLabel =
                    (item.collectionId && collectionTitleById.get(item.collectionId)) || "Memories";
                  const addedByLabel =
                    item.authorId === live.userId ? live.selfName : live.partnerName;

                  return (
                    <ExpandCard
                      key={item._id}
                      accessibilityLabel={`${item.title}, ${dateLabel}`}
                      style={{ borderRadius: 24 }}
                      face={
                        <GlassSheet className="overflow-hidden p-0" style={{ padding: 0 }}>
                          <View style={{ height: 240 }}>
                            <DuskPhotoFrame
                              source={imgUrl ? { uri: imgUrl } : null}
                              previewKey="memory"
                              previewIndex={idx}
                              style={StyleSheet.absoluteFill}
                            />
                            <LinearGradient
                              colors={[...gradients.scrimBottom]}
                              locations={[0.35, 0.72, 1]}
                              style={StyleSheet.absoluteFill}
                            />
                            {item.authorId === live.userId ? (
                              <View className="absolute right-3.5 top-3.5 flex-row items-center gap-2">
                                <SpringPressable
                                  accessibilityLabel={item.isFavourite ? "Unfavourite" : "Favourite"}
                                  pressScale={0.84}
                                  haptic={false}
                                  onPress={(e) => {
                                    e.stopPropagation?.();
                                    heartBurstHaptic();
                                    playSoundCue("petal");
                                    setBurstMemId(item._id);
                                    setBurstTick((n) => n + 1);
                                    if (!live.spaceId) return;
                                    void toggleFavLive({
                                      spaceId: live.spaceId,
                                      memoryId: item._id,
                                    }).catch(() => {});
                                  }}
                                  className="h-8 w-8 items-center justify-center rounded-full bg-black/55"
                                >
                                  <SymbolView
                                    {...symbolProps(item.isFavourite ? "heart.fill" : "heart")}
                                    size={14}
                                    tintColor={item.isFavourite ? colors.roseGlow : "#FFF8F0"}
                                  />
                                </SpringPressable>
                                <SpringPressable
                                  accessibilityLabel="Delete memory"
                                  pressScale={0.88}
                                  haptic={false}
                                  onPress={(e) => {
                                    e.stopPropagation?.();
                                    impact();
                                    if (confirmDeleteMemId === item._id && !deletingMem) {
                                      if (!live.spaceId) return;
                                      setDeletingMem(true);
                                      void deleteMemoryLive({
                                        spaceId: live.spaceId,
                                        memoryId: item._id,
                                      })
                                        .then(() => {
                                          success();
                                          setConfirmDeleteMemId(null);
                                        })
                                        .catch(() => {})
                                        .finally(() => setDeletingMem(false));
                                    } else {
                                      setConfirmDeleteMemId(item._id);
                                    }
                                  }}
                                  className="flex-row items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5"
                                >
                                  <SymbolView
                                    {...symbolProps("trash")}
                                    size={13}
                                    tintColor="#FFB4BE"
                                  />
                                  {confirmDeleteMemId === item._id ? (
                                    <Text className="text-[11px] font-semibold text-[#FFB4BE]">
                                      {deletingMem ? "..." : "Confirm"}
                                    </Text>
                                  ) : null}
                                </SpringPressable>
                              </View>
                            ) : (
                              <SpringPressable
                                accessibilityLabel={item.isFavourite ? "Unfavourite" : "Favourite"}
                                pressScale={0.84}
                                haptic={false}
                                onPress={(e) => {
                                  e.stopPropagation?.();
                                  heartBurstHaptic();
                                  playSoundCue("petal");
                                  setBurstMemId(item._id);
                                  setBurstTick((n) => n + 1);
                                  if (!live.spaceId) return;
                                  void toggleFavLive({
                                    spaceId: live.spaceId,
                                    memoryId: item._id,
                                  }).catch(() => {});
                                }}
                                className="absolute right-3.5 top-3.5 h-8 w-8 items-center justify-center rounded-full bg-black/50"
                              >
                                <SymbolView
                                  {...symbolProps(item.isFavourite ? "heart.fill" : "heart")}
                                  size={15}
                                  tintColor={item.isFavourite ? colors.roseGlow : "#FFF8F0"}
                                />
                              </SpringPressable>
                            )}
                            <HeartBurstOverlay
                              triggerKey={burstMemId === item._id ? burstTick : 0}
                            />
                            <View className="mt-auto p-4">
                              <Text className="text-[11.5px] font-medium text-marigold" style={tabularNums}>
                                {dateLabel}
                                {item.placeLabel ? ` · ${item.placeLabel}` : ""}
                              </Text>
                              <Text className="font-display text-[22px] leading-7 text-[#FFF8F0]">
                                {item.title}
                              </Text>
                              <Text numberOfLines={2} className="mt-0.5 text-[14px] leading-5 text-[#FFF8F0]/85">
                                {item.caption}
                              </Text>
                            </View>
                          </View>
                        </GlassSheet>
                      }
                    >
                      <View className="gap-5 px-5 pb-12 pt-2">
                        <View className="flex-row flex-wrap items-center justify-between gap-2">
                          <Text className="text-[13px] text-muted-foreground">
                            Kept in {collectionLabel} · by {addedByLabel}
                          </Text>
                          <View className="flex-row gap-2">
                            <QuietAction
                              label={item.isFavourite ? "Favourited" : "Favourite"}
                              icon={item.isFavourite ? "heart.fill" : "heart"}
                              onPress={() => {
                                heartBurstHaptic();
                                playSoundCue("petal");
                                if (!live.spaceId) return;
                                void toggleFavLive({
                                  spaceId: live.spaceId,
                                  memoryId: item._id,
                                }).catch(() => {});
                              }}
                            />
                            <QuietAction
                              label="Edit"
                              icon="pencil"
                              onPress={() => {
                                tick();
                                setEditMemTarget({
                                  id: item._id,
                                  title: item.title,
                                  caption: item.caption,
                                  placeLabel: item.placeLabel ?? "",
                                  tags: item.tags ?? [],
                                });
                              }}
                            />
                            {item.authorId === live.userId ? (
                              confirmDeleteMemId === item._id ? (
                                <QuietAction
                                  label={deletingMem ? "Deleting..." : "Confirm delete"}
                                  icon="trash"
                                  onPress={() => {
                                    if (!live.spaceId || deletingMem) return;
                                    setDeletingMem(true);
                                    void deleteMemoryLive({
                                      spaceId: live.spaceId,
                                      memoryId: item._id,
                                    })
                                      .then(() => {
                                        success();
                                        setConfirmDeleteMemId(null);
                                        expandCtl.close();
                                      })
                                      .catch(() => {})
                                      .finally(() => setDeletingMem(false));
                                  }}
                                />
                              ) : (
                                <QuietAction
                                  label="Delete"
                                  icon="trash"
                                  onPress={() => {
                                    impact();
                                    setConfirmDeleteMemId(item._id);
                                  }}
                                />
                              )
                            ) : null}
                            <QuietAction
                              label="Send to Chat"
                              icon="paperplane"
                              onPress={() => {
                                if (!live.spaceId || !live.actions.sendMessage) return;
                                success();
                                void live.actions
                                  .sendMessage({
                                    spaceId: live.spaceId,
                                    clientId: `mem-${item._id}-${Date.now()}`,
                                    type: "rich_card",
                                    body: `Shared memory: ${item.title}`,
                                    cardRef: {
                                      kind: "memory",
                                      title: item.title,
                                      subtitle: dateLabel,
                                      route: "/(tabs)/memories",
                                    },
                                  })
                                  .catch(() => {});
                                router.push("/(tabs)/chat");
                              }}
                            />
                          </View>
                        </View>

                        <View className="gap-2">
                          <Text className="text-[13px] text-muted-foreground">Leave a warm feeling</Text>
                          <WarmReactionBar
                            selected={myReaction}
                            onSelect={(r) => {
                              if (!live.spaceId) return;
                              void reactLive({
                                spaceId: live.spaceId,
                                memoryId: item._id,
                                reaction: r,
                              }).catch(() => {});
                            }}
                          />
                        </View>

                        {itemComments.map((c) => (
                          <GlassSheet key={c._id} variant="subtle" className="p-4" style={{ borderRadius: 16 }}>
                            <Text className="mb-1 text-[12px] font-semibold text-marigold">
                              {c.authorId === live.userId ? live.selfName : live.partnerName}
                            </Text>
                            <Text className="text-[15px] leading-6 text-foreground">{c.body}</Text>
                          </GlassSheet>
                        ))}

                        <View className="gap-2">
                          <SoftInput
                            value={draft}
                            onChangeText={(text) =>
                              setNoteDrafts((prev) => ({ ...prev, [item._id]: text }))
                            }
                            placeholder="Leave a quiet note on this memory..."
                          />
                          {draft.trim() ? (
                            <QuietAction
                              label="Save note"
                              icon="checkmark.circle"
                              onPress={() => {
                                if (!live.spaceId) return;
                                success();
                                void addNoteLive({
                                  spaceId: live.spaceId,
                                  memoryId: item._id,
                                  body: draft,
                                }).catch(() => {});
                                setNoteDrafts((prev) => ({ ...prev, [item._id]: "" }));
                              }}
                            />
                          ) : null}
                        </View>
                      </View>
                    </ExpandCard>
                  );
                })}
                {filter !== "on_this_day" && activeMemoriesStatus === "CanLoadMore" ? (
                  <QuietAction
                    label="Load earlier memories"
                    onPress={() =>
                      usingWarmAll
                        ? liveMedia.loadMoreMemories(20)
                        : filteredMemoriesPaginated.loadMore(20)
                    }
                  />
                ) : null}
              </View>
            )}
          </>
        )
      ) : filter === "collections" && !selectedCollection ? (
        sampleCollections.length === 0 ? (
          <EmptyInvitation
            title="No shelves yet"
            message="Group ordinary Tuesdays, trips, or small moments into quiet shelves."
            actionLabel="Add first memory"
            onAction={() => router.push("/memories/add")}
          />
        ) : (
          <View className="gap-3">
            {sampleCollections.map(([name, items], idx) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                onPress={() => {
                  tick();
                  setSelectedCollection(name);
                }}
              >
                <GlassSheet className="flex-row items-center gap-4 p-3.5">
                  <DuskPhotoFrame
                    source={items[0].thumbUri ? { uri: items[0].thumbUri } : null}
                    previewKey="memory"
                    previewIndex={items[0].previewIndex ?? idx}
                    blurDataUrl={items[0].blurDataUrl}
                    style={{ width: 72, height: 72, borderRadius: 18 }}
                  />
                  <View className="flex-1 gap-1">
                    <Text className="font-display text-[20px] text-foreground">{name}</Text>
                    <Text className="text-[13px] text-muted-foreground" style={tabularNums}>
                      {items.length} {items.length === 1 ? "moment" : "moments"}
                    </Text>
                  </View>
                  <SymbolView
                    {...symbolProps("chevron.right")}
                    size={16}
                    tintColor={colors.mutedForeground}
                  />
                </GlassSheet>
              </Pressable>
            ))}
          </View>
        )
      ) : (
        <>
          {selectedCollection ? (
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="font-display text-[20px] text-foreground">{selectedCollection}</Text>
              <QuietAction label="All shelves" onPress={() => setSelectedCollection(null)} />
            </View>
          ) : null}

          {sampleFiltered.length === 0 ? (
            <EmptyInvitation
              title="Nothing on this shelf yet"
              message="Add a photo, short clip, or shared link card from today."
              actionLabel="Add a memory"
              onAction={() => router.push("/memories/add")}
            />
          ) : viewMode === "grid" ? (
            <View className="gap-4">
              {/* Hero On-This-Day Feature Card (Blush Ivory Board 03) */}
              {sampleFiltered[0] ? (
                <GlassSheet className="overflow-hidden p-0" style={{ padding: 0, borderRadius: 26 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tick();
                      setLightboxIdx(0);
                    }}
                    className="overflow-hidden active:scale-[0.99]"
                    style={{ height: 220 }}
                  >
                    <DuskPhotoFrame
                      source={sampleFiltered[0].localUri ? { uri: sampleFiltered[0].localUri } : null}
                      previewKey="memory"
                      previewIndex={sampleFiltered[0].previewIndex}
                      blurDataUrl={sampleFiltered[0].blurDataUrl}
                      style={StyleSheet.absoluteFill}
                    />
                    <LinearGradient
                      colors={["rgba(27,12,32,0.08)", "rgba(27,12,32,0.12)", "rgba(27,12,32,0.68)"]}
                      locations={[0, 0.52, 1]}
                      style={StyleSheet.absoluteFill}
                    />
                    <View className="flex-1 justify-between p-3.5">
                      <View
                        className="self-start rounded-full px-3 py-1.5"
                        style={{
                          backgroundColor: "rgba(255,248,240,0.88)",
                          borderWidth: 1,
                          borderColor: "rgba(255,255,255,0.96)",
                        }}
                      >
                        <Text className="text-[11.5px] font-semibold text-[#3D1E3A]">
                          ✦ On This Day
                        </Text>
                      </View>
                      <View className="flex-row items-center justify-between gap-2">
                        <View
                          className="rounded-full px-3 py-1"
                          style={{ backgroundColor: "rgba(27,12,32,0.48)" }}
                        >
                          <Text className="text-[11.5px] font-medium text-[#FFF8F0]" style={tabularNums}>
                            ♡ {sampleFiltered[0].dateLabel} · {sampleFiltered[0].collection}
                          </Text>
                        </View>
                        <View
                          className="flex-row items-center gap-1 rounded-full px-2.5 py-1"
                          style={{ backgroundColor: "rgba(255,248,240,0.9)" }}
                        >
                          <SymbolView
                            {...symbolProps(sampleFiltered[0].isFavourite ? "heart.fill" : "heart")}
                            size={12}
                            tintColor="#E86A92"
                          />
                          <Text className="text-[11px] font-semibold text-[#3D1E3A]">
                            {sampleFiltered[0].isFavourite ? "Loved" : "Save"}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tick();
                      setLightboxIdx(0);
                    }}
                    className="flex-row items-center justify-between px-4 py-3.5"
                  >
                    <View className="flex-1 pr-3">
                      <Text className="font-display text-[21px] leading-7 text-foreground">
                        {sampleFiltered[0].title}
                      </Text>
                      <Text className="mt-0.5 text-[13px] text-muted-foreground" numberOfLines={1}>
                        {sampleFiltered[0].caption}
                      </Text>
                    </View>
                    <View className="h-9 w-9 items-center justify-center rounded-full bg-muted/60">
                      <SymbolView {...symbolProps("arrow.right")} size={14} tintColor={colors.foreground} />
                    </View>
                  </Pressable>
                </GlassSheet>
              ) : null}

              <View className="flex-row items-baseline justify-between pt-1">
                <View className="flex-row items-baseline gap-2.5">
                  <Text className="font-display text-[22px] text-foreground">This Month</Text>
                  <Text className="text-[12.5px] font-medium text-muted-foreground" style={tabularNums}>
                    {sampleFiltered.length} moments
                  </Text>
                </View>
                <Pressable onPress={() => setViewMode("timeline")} accessibilityRole="button">
                  <Text className="text-[12.5px] font-medium text-muted-foreground">
                    Timeline ›
                  </Text>
                </Pressable>
              </View>

              {/* Instagram-grade 3-column rounded 16px tile grid */}
              <View className="flex-row flex-wrap">
                {sampleFiltered.map((item, idx) => (
                  <View key={item.id} style={{ width: "33.333%", padding: 3.5 }}>
                    <SpringPressable
                      onPress={() => setLightboxIdx(idx)}
                      pressScale={0.94}
                      className="overflow-hidden"
                      style={{
                        aspectRatio: 0.88,
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: dark ? "rgba(255,224,236,0.16)" : "rgba(255,255,255,0.85)",
                      }}
                    >
                      <DuskPhotoFrame
                        source={item.thumbUri ? { uri: item.thumbUri } : null}
                        previewKey="memory"
                        previewIndex={item.previewIndex}
                        blurDataUrl={item.blurDataUrl}
                        style={StyleSheet.absoluteFill}
                      />
                      {item.isFavourite ? (
                        <View className="absolute right-2 top-2 h-6 w-6 items-center justify-center rounded-full bg-black/45">
                          <SymbolView {...symbolProps("heart.fill")} size={11} tintColor={colors.roseGlow} />
                        </View>
                      ) : null}
                    </SpringPressable>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <View className="gap-4">
              {sampleFiltered.map((item) => {
                const draft = noteDrafts[item.id] ?? "";
                return (
                  <ExpandCard
                    key={item.id}
                    accessibilityLabel={`${item.title}, ${item.dateLabel}`}
                    style={{ borderRadius: 24 }}
                    face={
                      <GlassSheet className="overflow-hidden p-0" style={{ padding: 0 }}>
                        <View style={{ height: 240 }}>
                          <DuskPhotoFrame
                            source={item.localUri ? { uri: item.localUri } : null}
                            previewKey="memory"
                            previewIndex={item.previewIndex}
                            blurDataUrl={item.blurDataUrl}
                            style={StyleSheet.absoluteFill}
                          />
                          <LinearGradient
                            colors={[...gradients.scrimBottom]}
                            locations={[0.35, 0.72, 1]}
                            style={StyleSheet.absoluteFill}
                          />
                          {item.isFavourite ? (
                            <View className="absolute right-3.5 top-3.5 h-8 w-8 items-center justify-center rounded-full bg-black/45">
                              <SymbolView {...symbolProps("heart.fill")} size={15} tintColor={colors.roseGlow} />
                            </View>
                          ) : null}
                          <View className="mt-auto p-5">
                            <Text className="text-[11.5px] font-medium text-marigold" style={tabularNums}>
                              {item.dateLabel}
                              {item.placeLabel ? ` · ${item.placeLabel}` : ""}
                            </Text>
                            <Text className="font-display text-[22px] leading-7 text-[#FFF8F0]">
                              {item.title}
                            </Text>
                            <Text className="text-[14px] leading-5 text-[#FFF8F0]/85">
                              {item.caption}
                            </Text>
                          </View>
                        </View>
                      </GlassSheet>
                    }
                  >
                    <View className="gap-5 px-5 pb-12 pt-2">
                      <View className="flex-row flex-wrap items-center justify-between gap-2">
                        <Text className="text-[13px] text-muted-foreground">
                          Kept in {item.collection} · by {item.addedBy}
                        </Text>
                        <View className="flex-row gap-2">
                          <QuietAction
                            label={item.isFavourite ? "Favourited" : "Favourite"}
                            icon={item.isFavourite ? "heart.fill" : "heart"}
                            onPress={() => toggleMemoryFavourite(item.id)}
                          />
                          <QuietAction
                            label="Send to Chat"
                            icon="paperplane"
                            onPress={() => {
                              success();
                              sendChatMessage({
                                type: "rich_card",
                                body: `Shared memory: ${item.title}`,
                                richCard: {
                                  kind: "memory",
                                  title: item.title,
                                  subtitle: item.dateLabel,
                                  route: "/(tabs)/memories",
                                  imageKey: item.imageKey,
                                },
                              });
                              router.push("/(tabs)/chat");
                            }}
                          />
                        </View>
                      </View>

                      <View className="gap-2">
                        <Text className="text-[13px] text-muted-foreground">Leave a warm feeling</Text>
                        <WarmReactionBar
                          selected={item.reaction}
                          onSelect={(r) => reactToMemory(item.id, r)}
                        />
                      </View>

                      <View className="gap-2">
                        <SoftInput
                          value={draft}
                          onChangeText={(text) =>
                            setNoteDrafts((prev) => ({ ...prev, [item.id]: text }))
                          }
                          placeholder="Leave a quiet note on this memory..."
                        />
                        {draft.trim() ? (
                          <QuietAction
                            label="Save note"
                            icon="checkmark.circle"
                            onPress={() => {
                              success();
                              addMemoryNote(item.id, draft);
                              setNoteDrafts((prev) => ({ ...prev, [item.id]: "" }));
                            }}
                          />
                        ) : null}
                      </View>
                    </View>
                  </ExpandCard>
                );
              })}
            </View>
          )}
        </>
      )}

      {/* Pipeline & import */}
      <SectionHeading title="Pipeline & import" />
      <View className="gap-3">
        <UsCard className="flex-row items-center justify-between gap-3">
          <View className="flex-1 pr-2">
            <Text className="font-display text-[18px] text-foreground">Share-sheet import</Text>
            <Text className="text-[13px] leading-5 text-muted-foreground">
              Save a song, post, or link as a clean card with a note.
            </Text>
          </View>
          <QuietAction label="Import" icon="square.and.arrow.down" onPress={() => router.push("/import")} />
        </UsCard>
        <UsCard className="flex-row items-center justify-between gap-3">
          <View className="flex-1 pr-2">
            <Text className="font-display text-[18px] text-foreground">Upload queue</Text>
            <Text className="text-[13px] leading-5 text-muted-foreground">
              Resumable photo uploads
            </Text>
          </View>
          <QuietAction label="View" icon="icloud.and.arrow.up" onPress={() => router.push("/memories/upload-queue")} />
        </UsCard>
      </View>

      {/* Immersive Lightbox Viewer Modal (Live + Sample) */}
      <Modal
        visible={Boolean(activeLightboxSample || activeLightboxLive)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxIdx(null)}
      >
        {(activeLightboxSample || activeLightboxLive) && lightboxIdx !== null ? (
          <View className="flex-1 bg-[#160A1E]">
            <Pressable
              className="flex-1"
              onPress={() => {
                const now = Date.now();
                if (now - lastTapRef.current < 260) {
                  heartBurstHaptic();
                  playSoundCue("petal");
                  setLightboxHeart((k) => k + 1);
                  if (activeLightboxLive && live.spaceId) {
                    void toggleFavLive({
                      spaceId: live.spaceId,
                      memoryId: activeLightboxLive._id,
                    }).catch(() => {});
                  } else if (activeLightboxSample) {
                    toggleMemoryFavourite(activeLightboxSample.id);
                  }
                  lastTapRef.current = 0;
                  return;
                }
                lastTapRef.current = now;
              }}
            >
              <DuskPhotoFrame
                source={
                  activeLightboxLiveUrl
                    ? { uri: activeLightboxLiveUrl }
                    : activeLightboxSample?.localUri
                      ? { uri: activeLightboxSample.localUri }
                      : null
                }
                previewKey="memory"
                previewIndex={activeLightboxSample?.previewIndex ?? lightboxIdx}
                blurDataUrl={activeLightboxSample?.blurDataUrl}
                style={StyleSheet.absoluteFill}
              />
              <HeartBurstOverlay triggerKey={lightboxHeart} />
            </Pressable>

            <View
              className="absolute left-4 right-4 flex-row items-center justify-between"
              style={{ top: insets.top + 12 }}
            >
              <GlassPill onPress={() => setLightboxIdx(null)}>
                <Text className="text-[13px] font-semibold text-[#FFF8F0]">Close</Text>
              </GlassPill>
              <Text className="text-[12px] font-medium text-[#FFF8F0]" style={tabularNums}>
                {lightboxIdx + 1} / {isLive ? liveList.length : sampleFiltered.length}
              </Text>
              <View className="flex-row gap-2">
                <GlassPill
                  onPress={() => {
                    const total = isLive ? liveList.length : sampleFiltered.length;
                    if (total > 0) setLightboxIdx((lightboxIdx - 1 + total) % total);
                  }}
                >
                  <SymbolView {...symbolProps("chevron.left")} size={14} tintColor="#FFF8F0" />
                </GlassPill>
                <GlassPill
                  onPress={() => {
                    const total = isLive ? liveList.length : sampleFiltered.length;
                    if (total > 0) setLightboxIdx((lightboxIdx + 1) % total);
                  }}
                >
                  <SymbolView {...symbolProps("chevron.right")} size={14} tintColor="#FFF8F0" />
                </GlassPill>
              </View>
            </View>

            <View
              className="absolute bottom-0 left-0 right-0 p-5"
              style={{ paddingBottom: Math.max(20, insets.bottom + 12) }}
            >
              <GlassSheet className="p-4">
                <Text className="text-[11px] font-semibold tracking-[1.4px] text-marigold" style={tabularNums}>
                  {activeLightboxLive
                    ? new Date(activeLightboxLive.takenAt).toLocaleDateString().toUpperCase()
                    : `${activeLightboxSample?.collection.toUpperCase()} · ${activeLightboxSample?.dateLabel.toUpperCase()}`}
                </Text>
                <Text className="mt-1 font-display text-[22px] text-[#FFF8F0]">
                  {activeLightboxLive ? activeLightboxLive.title : activeLightboxSample?.title}
                </Text>
                <Text className="mt-1 text-[14px] text-[#FFF8F0]/85">
                  {activeLightboxLive ? activeLightboxLive.caption : activeLightboxSample?.caption}
                </Text>
              </GlassSheet>
            </View>
          </View>
        ) : null}
      </Modal>

      {/* Edit Shared Moment Sheet */}
      <Modal
        visible={Boolean(editMemTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditMemTarget(null)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/40"
          onPress={() => setEditMemTarget(null)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View
              className="gap-3 px-5 pt-4"
              style={{
                backgroundColor: dark ? "#23102C" : "#FFF8F0",
                borderTopLeftRadius: 30,
                borderTopRightRadius: 30,
                paddingBottom: Math.max(24, insets.bottom + 14),
              }}
            >
              <View className="mb-1 h-1 w-10 self-center rounded-full bg-muted-foreground/30" />
              <Text className="font-display text-[22px] text-foreground">Edit moment</Text>
              {editMemTarget ? (
                <>
                  <SoftInput
                    value={editMemTarget.title}
                    onChangeText={(v) => setEditMemTarget({ ...editMemTarget, title: v })}
                    placeholder="Title"
                  />
                  <SoftInput
                    value={editMemTarget.caption}
                    onChangeText={(v) => setEditMemTarget({ ...editMemTarget, caption: v })}
                    multiline
                    placeholder="Caption"
                  />
                  <SoftInput
                    value={editMemTarget.placeLabel}
                    onChangeText={(v) => setEditMemTarget({ ...editMemTarget, placeLabel: v })}
                    placeholder="Place (optional)"
                  />
                  <View className="flex-row flex-wrap gap-1.5 pt-1">
                    {spaceTags.map((tag) => {
                      const hasTag = editMemTarget.tags.some(
                        (t) => t.toLowerCase() === tag.toLowerCase(),
                      );
                      return (
                        <GlassPill
                          key={tag}
                          active={hasTag}
                          onPress={() => {
                            tick();
                            const nextTags = hasTag
                              ? editMemTarget.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                              : [...editMemTarget.tags, tag];
                            setEditMemTarget({ ...editMemTarget, tags: nextTags });
                          }}
                          className="min-h-[32px] px-3 py-1"
                        >
                          <Text
                            className={`text-[12px] ${
                              hasTag ? "font-semibold text-rose" : "text-muted-foreground"
                            }`}
                          >
                            #{tag}
                          </Text>
                        </GlassPill>
                      );
                    })}
                  </View>
                  <View className="mt-2 flex-row justify-end gap-2.5">
                    <QuietAction label="Cancel" onPress={() => setEditMemTarget(null)} />
                    <QuietAction
                      label={savingEditMem ? "Saving..." : "Save changes"}
                      icon="checkmark.circle"
                      onPress={() => {
                        if (!live.spaceId || !editMemTarget || savingEditMem) return;
                        setSavingEditMem(true);
                        void updateMemoryLive({
                          spaceId: live.spaceId,
                          memoryId: editMemTarget.id,
                          title: editMemTarget.title,
                          caption: editMemTarget.caption,
                          placeLabel: editMemTarget.placeLabel,
                          tags: editMemTarget.tags,
                        })
                          .then(() => {
                            success();
                            setEditMemTarget(null);
                          })
                          .catch(() => {})
                          .finally(() => setSavingEditMem(false));
                      }}
                    />
                  </View>
                </>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <NotificationPopover visible={notifOpen} onClose={() => setNotifOpen(false)} />
    </PaperPage>
  );
}
