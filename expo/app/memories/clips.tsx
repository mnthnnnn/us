import { useMutation } from "convex/react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useVideoPlayer, VideoView } from "expo-video";
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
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

function WebClipVideo({
  videoUrl,
  posterUrl,
  paused,
  muted,
}: {
  videoUrl: string;
  posterUrl?: string;
  paused: boolean;
  muted: boolean;
}) {
  const videoRef = useRef<{
    paused: boolean;
    muted: boolean;
    load?: () => void;
    play: () => Promise<void>;
    pause: () => void;
  } | null>(null);
  const [videoReady, setVideoReady] = useState(false);

  const attachRef = useCallback((node: unknown) => {
    videoRef.current = node as typeof videoRef.current;
  }, []);

  useEffect(() => {
    setVideoReady(false);
    videoRef.current?.load?.();
  }, [videoUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
  }, [muted]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) {
      v.pause();
    } else {
      void v.play().catch(() => {});
    }
  }, [paused, videoUrl]);

  return (
    <View style={{ position: "absolute", inset: 0, backgroundColor: "#160A1E" }}>
      {posterUrl && !videoReady ? (
        <Image
          source={{ uri: posterUrl }}
          contentFit="cover"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        />
      ) : null}
      {createElement("video", {
        key: videoUrl,
        ref: attachRef,
        src: videoUrl,
        poster: posterUrl,
        playsInline: true,
        "webkit-playsinline": "true",
        loop: true,
        autoPlay: !paused,
        muted,
        controls: true,
        preload: "auto",
        onLoadedData: () => setVideoReady(true),
        onCanPlay: () => setVideoReady(true),
        onPlaying: () => setVideoReady(true),
        style: {
          position: "relative",
          zIndex: 1,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          backgroundColor: "transparent",
        },
      })}
    </View>
  );
}

function ClipVideoPlayer({
  videoUrl,
  posterUrl,
  paused,
  muted,
}: {
  videoUrl: string;
  posterUrl?: string;
  paused: boolean;
  muted: boolean;
}) {
  if (Platform.OS === "web") {
    return <WebClipVideo videoUrl={videoUrl} posterUrl={posterUrl} paused={paused} muted={muted} />;
  }
  return <NativeClipVideoPlayer videoUrl={videoUrl} posterUrl={posterUrl} paused={paused} muted={muted} />;
}

function NativeClipVideoPlayer({
  videoUrl,
  posterUrl,
  paused,
  muted,
}: {
  videoUrl: string;
  posterUrl?: string;
  paused: boolean;
  muted: boolean;
}) {
  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = true;
    p.muted = muted;
    if (!paused) p.play();
  });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);

  return (
    <>
      {posterUrl ? (
        <Image
          source={{ uri: posterUrl }}
          contentFit="cover"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        />
      ) : null}
      <VideoView
        player={player}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        contentFit="cover"
        nativeControls={false}
      />
    </>
  );
}

export default function ClipsFeedScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const live = useLiveUs();
  const liveMedia = useLiveMedia();
  const isLive = live.isLive;
  const localManifest = useLocalPreviewManifest();
  const { state, reactToMemory, addClipComment, toggleMemoryFavourite, sendChatMessage } =
    useDemo();

  const liveClipsResults = liveMedia.clips;
  const liveMemoriesResults = liveMedia.memories;
  const isLoadingReels =
    isLive &&
    (liveMedia.clipsStatus === "LoadingFirstPage" ||
      liveMedia.memoriesStatus === "LoadingFirstPage");
  const addClipCommentLive = useMutation(api.memories.addClipComment);
  const addMemoryNoteLive = useMutation(api.memories.addMemoryNote);
  const toggleMemoryFavLive = useMutation(api.memories.toggleMemoryFavourite);
  const deleteClipLive = useMutation(api.memories.deleteClip);
  const deleteMemoryLive = useMutation(api.memories.deleteMemory);

  const signedUrls = useR2Urls(
    live.spaceId,
    useMemo(
      () =>
        isLive
          ? [
              ...liveClipsResults.flatMap((c) => [c.posterR2Key, c.r2Key]),
              ...liveMemoriesResults.flatMap((m) => [m.thumbR2Key, m.r2Key]),
            ]
          : [],
      [isLive, liveClipsResults, liveMemoriesResults],
    ),
  );

  const [pausedId, setPausedId] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [commentTargetId, setCommentTargetId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<{
    id: string;
    sourceTable: "clips" | "memories";
    label: string;
  } | null>(null);
  const [deletingClip, setDeletingClip] = useState(false);
  const [sharedToast, setSharedToast] = useState<string | null>(null);
  const [burstMap, setBurstMap] = useState<Record<string, number>>({});
  const lastTapRef = useRef<Record<string, number>>({});

  const clipsList = useMemo(() => {
    if (isLive) {
      const clipPosterKeys = new Set(liveClipsResults.map((c) => c.posterR2Key));
      const clipVideoKeys = new Set(liveClipsResults.map((c) => c.r2Key));

      const videoItems = liveClipsResults.map((c) => {
        const sizeMb =
          c.bytes >= 1024 * 1024
            ? `${(c.bytes / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(c.bytes / 1024))} KB`;
        return {
          id: c._id as string,
          sourceTable: "clips" as const,
          mediaKind: "video" as const,
          createdAt: c.createdAt,
          title: c.caption || "Clip moment",
          caption: c.caption,
          addedBy:
            c.authorName || (c.authorId === live.userId ? live.selfName : live.partnerName),
          canDelete: c.authorId === live.userId,
          sizeLabel: sizeMb,
          dateLabel: new Date(c.createdAt).toLocaleDateString([], { month: "short", day: "numeric" }),
          durationLabel: `0:${String(Math.round(c.durationSec)).padStart(2, "0")}`,
          collection: "Reels",
          tags: c.tags,
          videoUrl: signedUrls[c.r2Key],
          posterUrl: signedUrls[c.posterR2Key],
          blurDataUrl: undefined as string | undefined,
          clipComments: c.comments.map((cm) => ({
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
          isFavourite: false,
          reaction: undefined,
        };
      });

      const photoItems = liveMemoriesResults
        .filter((m) => {
          if (m.kind === "clip") {
            // Skip duplicate poster rows already represented by liveClips, but keep standalone orphaned cards deletable.
            if ((m.r2Key && clipPosterKeys.has(m.r2Key)) || (m.r2Key && clipVideoKeys.has(m.r2Key))) {
              return false;
            }
          }
          return Boolean(m.r2Key || m.thumbR2Key || m.kind === "photo");
        })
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
            sourceTable: "memories" as const,
            mediaKind: "photo" as const,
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
            durationLabel: "Photo",
            collection: "Memories",
            tags: m.tags,
            videoUrl: undefined as string | undefined,
            posterUrl: imgUrl,
            blurDataUrl: m.blurhash,
            clipComments: (m.comments ?? []).map((cm) => ({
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
        });

      return [...videoItems, ...photoItems].sort((a, b) => b.createdAt - a.createdAt);
    }

    const userReels = state.memories
      .filter((m) => m.isClip || m.localPhotoUri)
      .map((m) => ({
        ...m,
        sourceTable: "memories" as const,
        mediaKind: (m.isClip ? "video" : "photo") as "video" | "photo",
        createdAt: 0,
        canDelete: false,
        sizeLabel: undefined as string | undefined,
        videoUrl: m.localVideoUri,
        posterUrl: m.localPosterUri ?? m.localPhotoUri,
        blurDataUrl: undefined as string | undefined,
        isLiveItem: false,
      }));

    if (localManifest && localManifest.clips.length > 0) {
      const archiveClips = localManifest.clips.map((c, idx) => ({
        id: c.id,
        sourceTable: "clips" as const,
        mediaKind: "video" as const,
        createdAt: c.capturedAt,
        title: idx === 0 ? "Just the two of us" : c.caption,
        caption: c.caption,
        addedBy: (idx % 2 === 0 ? "Manthan" : "Saee") as "Manthan" | "Saee",
        canDelete: false,
        sizeLabel: undefined as string | undefined,
        dateLabel: new Date(c.capturedAt).toLocaleDateString([], { month: "short", day: "numeric" }),
        durationLabel: `0:${String(Math.max(1, c.durationSec)).padStart(2, "0")}`,
        collection: "Our Clips",
        tags: ["us", "reels"],
        videoUrl: localMediaUrl(c.clipRel) ?? undefined,
        posterUrl: localMediaUrl(c.posterRel) ?? undefined,
        blurDataUrl: c.blurDataUrl,
        clipComments: [],
        isLiveItem: false,
        imageKey: "memory" as const,
        isFavourite: idx === 0,
        reaction: undefined,
      }));
      return [...userReels, ...archiveClips];
    }

    return userReels;
  }, [
    isLive,
    live.partnerName,
    live.selfName,
    live.userId,
    liveClipsResults,
    liveMemoriesResults,
    localManifest,
    signedUrls,
    state.memories,
  ]);

  const pageHeight = Math.max(540, windowHeight);

  if (clipsList.length === 0) {
    if (isLoadingReels) {
      return (
        <View className="flex-1 justify-between bg-[#160A1E] px-5" style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}>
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
          title="Your first clip belongs here"
          message="Short vertical clips from just the two of you — chronological, private, and free of any algorithm."
          actionLabel="Post a Reel"
          onAction={() => router.push("/memories/add?mode=clip")}
        />
      </View>
    );
  }

  const activeCommentClip = clipsList.find((c) => c.id === commentTargetId);
  const currentActiveClip = clipsList[activeIndex] ?? clipsList[0];

  return (
    <View className="flex-1 bg-[#160A1E]">
      {/* Top frosted controls */}
      <View
        pointerEvents="box-none"
        className="absolute left-0 right-0 z-30 px-4"
        style={{ top: insets.top + 10 }}
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-1.5">
            <GlassPill onPress={() => router.back()} className="min-h-[38px] gap-1 px-3 py-1.5">
              <SymbolView {...symbolProps("chevron.left")} size={14} tintColor="#FFF8F0" />
              <Text className="text-[12.5px] font-semibold text-[#FFF8F0]">Memories</Text>
            </GlassPill>
            <GlassPill
              onPress={() => router.push("/us/diary")}
              className="min-h-[38px] px-3 py-1.5"
            >
              <Text className="text-[12.5px] font-semibold text-[#FFE3C7]">Diary</Text>
            </GlassPill>
          </View>

          <View className="flex-row items-center gap-2">
            {currentActiveClip?.canDelete ? (
              <GlassPill
                accessibilityLabel="Delete current Reel"
                onPress={() => {
                  impact();
                  setConfirmDeleteItem({
                    id: currentActiveClip.id,
                    sourceTable: currentActiveClip.sourceTable,
                    label: currentActiveClip.mediaKind === "video" ? "video" : "photo",
                  });
                }}
                className="h-10 w-10 px-0 py-0"
              >
                <SymbolView {...symbolProps("trash")} size={16} tintColor="#FFB4BE" />
              </GlassPill>
            ) : null}
            <GlassPill
              onPress={() => setSoundOn((v) => !v)}
              className="h-10 w-10 px-0 py-0"
            >
              <SymbolView
                {...symbolProps(soundOn ? "speaker.wave.2.fill" : "speaker.slash.fill")}
                size={16}
                tintColor="#FFF8F0"
              />
            </GlassPill>
            <GlassPill
              accent
              onPress={() => router.push("/memories/add?mode=clip")}
              className="min-h-[38px] gap-1.5 px-3.5 py-1.5"
            >
              <SymbolView {...symbolProps("plus")} size={14} tintColor="#FFF8F0" />
              <Text className="text-[12.5px] font-semibold text-[#FFF8F0]">Post Reel</Text>
            </GlassPill>
          </View>
        </View>
      </View>

      {sharedToast ? (
        <View className="absolute left-5 right-5 z-30 items-center" style={{ top: insets.top + 66 }}>
          <GlassSheet variant="elevated" className="px-4 py-2" style={{ borderRadius: 18 }}>
            <Text className="text-center text-[13px] font-medium text-foreground">{sharedToast}</Text>
          </GlassSheet>
        </View>
      ) : null}

      <FlatList
        data={[...clipsList, { id: "__end__", isEndCard: true } as unknown as (typeof clipsList)[number]]}
        keyExtractor={(item) => item.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.y / pageHeight);
          if (idx >= 0 && idx < clipsList.length && idx !== activeIndex) {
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
                  Strictly chronological. No strangers, no infinite feed, no view counts.
                </Text>
                <View className="mt-6 flex-row gap-3">
                  <QuietAction
                    label="Post a Reel"
                    icon="plus"
                    onPress={() => router.push("/memories/add?mode=clip")}
                  />
                  <QuietAction
                    label="Back to Memories"
                    icon="photo.on.rectangle"
                    onPress={() => router.back()}
                  />
                </View>
              </View>
            );
          }

          const isPaused = pausedId === item.id || index !== activeIndex;
          return (
            <View
              style={{ height: pageHeight }}
              className="relative justify-end bg-[#160A1E]"
            >
              {Platform.OS === "web" ? (
                item.videoUrl ? (
                  <ClipVideoPlayer
                    videoUrl={item.videoUrl}
                    posterUrl={item.posterUrl}
                    paused={isPaused}
                    muted={!soundOn}
                  />
                ) : (
                  <DuskPhotoFrame
                    source={item.posterUrl ? { uri: item.posterUrl } : null}
                    previewKey={item.imageKey}
                    previewIndex={index}
                    blurDataUrl={item.blurDataUrl}
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                  />
                )
              ) : (
                <Pressable
                  onPress={() => {
                    const now = Date.now();
                    const last = lastTapRef.current[item.id] ?? 0;
                    if (now - last < 280) {
                      heartBurstHaptic();
                      playSoundCue("petal");
                      setBurstMap((p) => ({ ...p, [item.id]: (p[item.id] ?? 0) + 1 }));
                      if (!item.isLiveItem) toggleMemoryFavourite(item.id);
                      lastTapRef.current[item.id] = 0;
                      return;
                    }
                    lastTapRef.current[item.id] = now;
                    tick();
                    setPausedId(pausedId === item.id ? null : item.id);
                  }}
                  style={{ position: "absolute", inset: 0 }}
                >
                  {item.videoUrl ? (
                    <ClipVideoPlayer
                      videoUrl={item.videoUrl}
                      posterUrl={item.posterUrl}
                      paused={isPaused}
                      muted={!soundOn}
                    />
                  ) : (
                    <DuskPhotoFrame
                      source={item.posterUrl ? { uri: item.posterUrl } : null}
                      previewKey={item.imageKey}
                      previewIndex={index}
                      blurDataUrl={item.blurDataUrl}
                      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                    />
                  )}
                </Pressable>
              )}

              {/* Top & bottom cinematic gradient scrims — pointerEvents="none" so native video controls & buttons always work */}
              <LinearGradient
                pointerEvents="none"
                colors={[...gradients.scrimTop]}
                style={{ position: "absolute", top: 0, left: 0, right: 0, height: 150, zIndex: 2 }}
              />
              <LinearGradient
                pointerEvents="none"
                colors={[...gradients.scrimBottom]}
                locations={[0, 0.45, 1]}
                style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 220, zIndex: 2 }}
              />

              <View pointerEvents="none" style={{ position: "absolute", inset: 0, zIndex: 3 }}>
                <HeartBurstOverlay triggerKey={burstMap[item.id] ?? 0} />
              </View>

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
                        · {item.dateLabel} · {item.durationLabel ?? "Photo"}
                        {item.sizeLabel ? ` · ${item.sizeLabel}` : ""}
                      </Text>
                    </View>
                    <Text className="font-display text-[22px] leading-7 text-[#FFF8F0]" numberOfLines={2}>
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
                      accessibilityLabel="Love clip"
                      onPress={() => {
                        heartBurstHaptic();
                        playSoundCue("petal");
                        setBurstMap((p) => ({ ...p, [item.id]: (p[item.id] ?? 0) + 1 }));
                        if (item.isLiveItem && item.sourceTable === "memories" && live.spaceId) {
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
                    {(item.clipComments?.length ?? 0) > 0 ? (
                      <Text className="-mt-2 text-[11px] font-semibold text-[#FFF8F0]" style={tabularNums}>
                        {item.clipComments?.length}
                      </Text>
                    ) : null}

                    <GlassPill
                      onPress={() => {
                        success();
                        if (item.isLiveItem && live.spaceId && live.actions.sendMessage) {
                          void live.actions
                            .sendMessage({
                              spaceId: live.spaceId,
                              clientId: `clip-${item.id}-${Date.now()}`,
                              type: "rich_card",
                              body: `Shared clip: ${item.title}`,
                              cardRef: {
                                kind: "clip",
                                title: item.title,
                                subtitle: item.durationLabel ?? "Clip",
                                route: "/memories/clips",
                              },
                            })
                            .catch(() => {});
                        } else {
                          sendChatMessage({
                            type: "rich_card",
                            body: `Shared clip: ${item.title}`,
                            richCard: {
                              kind: "clip",
                              title: item.title,
                              subtitle: `${item.durationLabel ?? "0:12"} · ${item.collection}`,
                              route: "/memories/clips",
                              imageKey: item.imageKey,
                            },
                          });
                        }
                        setSharedToast("Sent clip card to Chat");
                        setTimeout(() => setSharedToast(null), 2200);
                      }}
                      className="h-12 w-12 px-0 py-0"
                    >
                      <SymbolView {...symbolProps("paperplane.fill")} size={18} tintColor="#FFF8F0" />
                    </GlassPill>

                    <GlassPill
                      onPress={() => {
                        tick();
                        if (!item.isLiveItem) toggleMemoryFavourite(item.id);
                        setSharedToast(item.isFavourite ? "Removed from Loved" : "Saved to Memories");
                        setTimeout(() => setSharedToast(null), 2000);
                      }}
                      className="h-12 w-12 px-0 py-0"
                    >
                      <SymbolView
                        {...symbolProps(item.isFavourite ? "bookmark.fill" : "bookmark")}
                        size={18}
                        tintColor={item.isFavourite ? colors.marigoldGlow : "#FFF8F0"}
                      />
                    </GlassPill>

                    {item.canDelete ? (
                      <GlassPill
                        accessibilityLabel="Delete reel item"
                        onPress={() => {
                          impact();
                          setConfirmDeleteItem({
                            id: item.id,
                            sourceTable: item.sourceTable,
                            label: item.mediaKind === "video" ? "video" : "photo",
                          });
                        }}
                        className="h-12 w-12 px-0 py-0"
                      >
                        <SymbolView {...symbolProps("trash")} size={17} tintColor="#FFB4BE" />
                      </GlassPill>
                    ) : null}
                  </View>
                </View>

                {pausedId === item.id ? (
                  <Text className="mt-3 text-[12px] font-medium text-[#FFF8F0]/80">
                    Paused · tap anywhere to resume
                  </Text>
                ) : null}

                {/* Bottom progress hairline */}
                <View className="mt-3 flex-row gap-1">
                  {clipsList.slice(0, 12).map((c, segIdx) => (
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
            </View>
          );
        }}
      />

      {/* 32px Glass Comment Drawer */}
      <Modal
        visible={Boolean(activeCommentClip)}
        transparent
        animationType="slide"
        onRequestClose={() => setCommentTargetId(null)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/50"
          onPress={() => setCommentTargetId(null)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View
              className="gap-3 px-5 pt-3"
              style={{
                backgroundColor: dark ? "#22102C" : "#FFF8F0",
                borderTopLeftRadius: 32,
                borderTopRightRadius: 32,
                borderTopWidth: 1.5,
                borderTopColor: dark ? "rgba(255,217,226,0.25)" : "rgba(255,255,255,0.95)",
                paddingBottom: Math.max(24, insets.bottom + 14),
                ...(Platform.OS === "web"
                  ? ({ backdropFilter: "blur(26px)", WebkitBackdropFilter: "blur(26px)" } as object)
                  : null),
              }}
            >
              <View
                className="mb-1 h-1 w-10 self-center rounded-full"
                style={{ backgroundColor: dark ? "rgba(255,255,255,0.28)" : "rgba(61,30,58,0.18)" }}
              />
              <Text className="font-display text-[22px] text-foreground">Notes on this clip</Text>
              {(activeCommentClip?.clipComments ?? []).length === 0 ? (
                <Text className="text-[14px] text-muted-foreground">
                  No notes yet — leave the first one gently.
                </Text>
              ) : (
                activeCommentClip?.clipComments?.map((c) => (
                  <GlassSheet key={c.id} variant="subtle" className="px-3.5 py-2.5" style={{ borderRadius: 16 }}>
                    <Text className="text-[11.5px] font-semibold text-rose">
                      {c.author} · {c.timeLabel}
                    </Text>
                    <Text className="mt-0.5 text-[14px] text-foreground">{c.text}</Text>
                  </GlassSheet>
                ))
              )}

              <SoftInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder="Write a note on this clip..."
              />
              <View className="flex-row justify-between gap-2 pt-1">
                <QuietAction label="Close" onPress={() => setCommentTargetId(null)} />
                <QuietAction
                  label="Add note"
                  icon="checkmark.circle"
                  onPress={() => {
                    if (!commentTargetId || !commentDraft.trim()) return;
                    success();
                    if (isLive && live.spaceId) {
                      if (activeCommentClip?.sourceTable === "memories") {
                        void addMemoryNoteLive({
                          spaceId: live.spaceId,
                          memoryId: commentTargetId as Id<"memories">,
                          body: commentDraft,
                        }).catch(() => {});
                      } else {
                        void addClipCommentLive({
                          spaceId: live.spaceId,
                          clipId: commentTargetId as Id<"clips">,
                          body: commentDraft,
                        }).catch(() => {});
                      }
                    } else {
                      addClipComment(commentTargetId, commentDraft);
                    }
                    setCommentDraft("");
                  }}
                />
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      {/* Delete Reel Confirmation Modal (works for both Videos & Photos, deleting Convex + R2 cleanly) */}
      <Modal
        visible={Boolean(confirmDeleteItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDeleteItem(null)}
      >
        <View
          className="flex-1 items-center justify-center px-6"
          style={{ backgroundColor: "rgba(22,10,30,0.68)" }}
        >
          <GlassSheet hero variant="elevated" className="w-full max-w-[360px] gap-4 p-5">
            <Text className="font-display text-[22px] text-foreground">
              Delete this {confirmDeleteItem?.label ?? "moment"}?
            </Text>
            <Text className="text-[14px] leading-5 text-muted-foreground">
              This permanently removes it from Reels, Memories, Diary, and Cloudflare R2 storage.
            </Text>
            <View className="flex-row gap-2.5 pt-1">
              <Pressable
                accessibilityRole="button"
                onPress={() => setConfirmDeleteItem(null)}
                className="flex-1 min-h-[46px] items-center justify-center rounded-full bg-white/80"
                style={{ borderWidth: 1, borderColor: "rgba(180,110,130,0.22)" }}
              >
                <Text className="text-[14px] font-semibold text-foreground">Keep</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm delete clip"
                disabled={deletingClip}
                onPress={async () => {
                  if (!confirmDeleteItem || !live.spaceId || deletingClip) return;
                  setDeletingClip(true);
                  try {
                    if (confirmDeleteItem.sourceTable === "memories") {
                      await deleteMemoryLive({
                        spaceId: live.spaceId,
                        memoryId: confirmDeleteItem.id as Id<"memories">,
                      });
                    } else {
                      await deleteClipLive({
                        spaceId: live.spaceId,
                        clipId: confirmDeleteItem.id as Id<"clips">,
                      });
                    }
                    setConfirmDeleteItem(null);
                    setActiveIndex((prev) => Math.max(0, prev - 1));
                    success();
                    setSharedToast("Deleted & freed R2 storage ✓");
                    setTimeout(() => setSharedToast(null), 2400);
                  } catch {
                    setSharedToast("Could not delete — try again.");
                    setTimeout(() => setSharedToast(null), 2400);
                  } finally {
                    setDeletingClip(false);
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
                  {deletingClip ? "Deleting..." : "Delete"}
                </Text>
              </Pressable>
            </View>
          </GlassSheet>
        </View>
      </Modal>
    </View>
  );
}
