import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAction, useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { registerForExpoPushToken } from "@/lib/push";
import { useR2Urls } from "@/lib/useR2Urls";
import { getWarmItemSync, hydrateWarmStorage, setWarmItem } from "@/lib/warmStorage";

const DEVICE_ID_KEY = "us.device.identifier.v1";

async function getOrCreateDeviceId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const fresh = `dev-${Platform.OS}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, fresh);
    return fresh;
  } catch {
    return `dev-${Platform.OS}-ephemeral`;
  }
}

function getDeviceLabel(): string {
  if (Platform.OS === "ios") return "iPhone (Us)";
  if (Platform.OS === "android") return "Android phone (Us)";
  return "Web / PWA";
}

function useSpaceQuery(enabled: boolean) {
  return useQuery(api.spaces.getMySpace, enabled ? {} : "skip");
}
function useWindowsQuery(spaceId: Id<"spaces"> | undefined) {
  return useQuery(api.days.getLittleWindows, spaceId ? { spaceId } : "skip");
}
function usePresenceQuery(spaceId: Id<"spaces"> | undefined) {
  return useQuery(api.days.getPresence, spaceId ? { spaceId } : "skip");
}
function useHomeSummaryQuery(spaceId: Id<"spaces"> | undefined) {
  return useQuery(api.us.getHomeSummary, spaceId ? { spaceId } : "skip");
}
function useChatPaginatedQuery(spaceId: Id<"spaces"> | undefined) {
  return usePaginatedQuery(
    api.chat.listMessages,
    spaceId ? { spaceId } : "skip",
    { initialNumItems: 12 },
  );
}
function useClipsPaginatedQuery(spaceId: Id<"spaces"> | undefined) {
  return usePaginatedQuery(
    api.memories.listClips,
    spaceId ? { spaceId } : "skip",
    { initialNumItems: 20 },
  );
}
function useMemoriesPaginatedQuery(spaceId: Id<"spaces"> | undefined) {
  return usePaginatedQuery(
    api.memories.listMemories,
    spaceId ? { spaceId } : "skip",
    { initialNumItems: 30 },
  );
}
function useLettersPaginatedQuery(spaceId: Id<"spaces"> | undefined) {
  return usePaginatedQuery(
    api.letters.listLetters,
    spaceId ? { spaceId } : "skip",
    { initialNumItems: 30 },
  );
}
function useDiaryUnifiedQuery(spaceId: Id<"spaces"> | undefined) {
  return useQuery(
    api.diary.listUnifiedDiary,
    spaceId ? { spaceId, filterKind: "all" } : "skip",
  );
}

export interface LiveSpaceContextValue {
  isConfigured: boolean;
  isLoadingAuth: boolean;
  isAuthenticated: boolean;
  isLive: boolean;
  spaceId: Id<"spaces"> | undefined;
  userId: Id<"users"> | undefined;
  selfName: string;
  partnerName: string;
  warmSelfAvatarKey?: string;
  warmPartnerAvatarKey?: string;
  spaceData: ReturnType<typeof useSpaceQuery> | undefined;
  todayState: undefined;
  littleWindows: ReturnType<typeof useWindowsQuery> | undefined;
  presenceList: ReturnType<typeof usePresenceQuery> | undefined;
  homeSummary: ReturnType<typeof useHomeSummaryQuery> | undefined;
  chatMessages: ReturnType<typeof useChatPaginatedQuery>["results"];
  loadMoreChat: ReturnType<typeof useChatPaginatedQuery>["loadMore"];
  chatStatus: ReturnType<typeof useChatPaginatedQuery>["status"];
  actions: {
    sendPing: ReturnType<typeof useMutation<typeof api.days.sendPing>> | null;
    submitAnswer: ReturnType<typeof useMutation<typeof api.days.submitAnswer>> | null;
    skipToday: ReturnType<typeof useMutation<typeof api.days.skipToday>> | null;
    addCustomPrompt: ReturnType<typeof useMutation<typeof api.days.addCustomPrompt>> | null;
    reactToTodayAnswer: ReturnType<typeof useMutation<typeof api.days.reactToTodayAnswer>> | null;
    savePrivateMood: ReturnType<typeof useMutation<typeof api.days.savePrivateMood>> | null;
    postLittleWindow: ReturnType<typeof useMutation<typeof api.days.postLittleWindow>> | null;
    saveLittleWindowToMemories: ReturnType<typeof useMutation<typeof api.days.saveLittleWindowToMemories>> | null;
    updatePresence: ReturnType<typeof useMutation<typeof api.days.updatePresence>> | null;
    sendMessage: ReturnType<typeof useMutation<typeof api.chat.sendMessage>> | null;
    toggleReaction: ReturnType<typeof useMutation<typeof api.chat.toggleReaction>> | null;
    editMessage: ReturnType<typeof useMutation<typeof api.chat.editMessage>> | null;
    deleteMessage: ReturnType<typeof useMutation<typeof api.chat.deleteMessage>> | null;
    pinMessage: ReturnType<typeof useMutation<typeof api.chat.pinMessage>> | null;
    markSeen: ReturnType<typeof useMutation<typeof api.chat.markSeen>> | null;
    setTyping: ReturnType<typeof useMutation<typeof api.chat.setTyping>> | null;
    addMemory: ReturnType<typeof useMutation<typeof api.memories.addMemory>> | null;
    requestUploadUrl: ReturnType<typeof useAction<typeof api.media.requestUploadUrl>> | null;
  };
}

const defaultLiveValue: LiveSpaceContextValue = {
  isConfigured: false,
  isLoadingAuth: false,
  isAuthenticated: false,
  isLive: false,
  spaceId: undefined,
  userId: undefined,
  selfName: "You",
  partnerName: "Partner",
  spaceData: undefined,
  todayState: undefined,
  littleWindows: undefined,
  presenceList: undefined,
  homeSummary: undefined,
  chatMessages: [],
  loadMoreChat: () => {},
  chatStatus: "Exhausted",
  actions: {
    sendPing: null,
    submitAnswer: null,
    skipToday: null,
    addCustomPrompt: null,
    reactToTodayAnswer: null,
    savePrivateMood: null,
    postLittleWindow: null,
    saveLittleWindowToMemories: null,
    updatePresence: null,
    sendMessage: null,
    toggleReaction: null,
    editMessage: null,
    deleteMessage: null,
    pinMessage: null,
    markSeen: null,
    setTyping: null,
    addMemory: null,
    requestUploadUrl: null,
  },
};

const LiveSpaceContext = createContext<LiveSpaceContextValue>(defaultLiveValue);

export interface LiveChatContextValue {
  chatMessages: ReturnType<typeof useChatPaginatedQuery>["results"];
  loadMoreChat: ReturnType<typeof useChatPaginatedQuery>["loadMore"];
  chatStatus: ReturnType<typeof useChatPaginatedQuery>["status"];
}

const LiveChatContext = createContext<LiveChatContextValue>({
  chatMessages: [],
  loadMoreChat: () => {},
  chatStatus: "Exhausted",
});

export interface LiveMediaContextValue {
  clips: ReturnType<typeof useClipsPaginatedQuery>["results"];
  clipsStatus: ReturnType<typeof useClipsPaginatedQuery>["status"];
  loadMoreClips: ReturnType<typeof useClipsPaginatedQuery>["loadMore"];
  memories: ReturnType<typeof useMemoriesPaginatedQuery>["results"];
  memoriesStatus: ReturnType<typeof useMemoriesPaginatedQuery>["status"];
  loadMoreMemories: ReturnType<typeof useMemoriesPaginatedQuery>["loadMore"];
  letters: ReturnType<typeof useLettersPaginatedQuery>["results"];
  lettersStatus: ReturnType<typeof useLettersPaginatedQuery>["status"];
  loadMoreLetters: ReturnType<typeof useLettersPaginatedQuery>["loadMore"];
  diaryEntries: ReturnType<typeof useDiaryUnifiedQuery> | undefined;
}

const defaultLiveMediaValue: LiveMediaContextValue = {
  clips: [],
  clipsStatus: "Exhausted",
  loadMoreClips: () => {},
  memories: [],
  memoriesStatus: "Exhausted",
  loadMoreMemories: () => {},
  letters: [],
  lettersStatus: "Exhausted",
  loadMoreLetters: () => {},
  diaryEntries: undefined,
};

const LiveMediaContext = createContext<LiveMediaContextValue>(defaultLiveMediaValue);

function LiveMediaBridge({
  spaceId,
  children,
}: {
  spaceId: Id<"spaces"> | undefined;
  children: ReactNode;
}) {
  // Keep Clips, Memories, Letters, and Diary warm across navigation so Reels/Memories/Diary render at 0ms.
  const clipsPaginated = useClipsPaginatedQuery(spaceId);
  const memoriesPaginated = useMemoriesPaginatedQuery(spaceId);
  const lettersPaginated = useLettersPaginatedQuery(spaceId);
  const diaryEntries = useDiaryUnifiedQuery(spaceId);

  const warmMediaKeys = useMemo(() => {
    if (!spaceId) return [];
    return [
      ...clipsPaginated.results.slice(0, 8).flatMap((c) => [c.posterR2Key, c.r2Key]),
      ...memoriesPaginated.results.slice(0, 12).flatMap((m) => [m.thumbR2Key, m.r2Key]),
    ];
  }, [clipsPaginated.results, memoriesPaginated.results, spaceId]);
  useR2Urls(spaceId, warmMediaKeys);

  const value = useMemo<LiveMediaContextValue>(
    () => ({
      clips: clipsPaginated.results,
      clipsStatus: clipsPaginated.status,
      loadMoreClips: clipsPaginated.loadMore,
      memories: memoriesPaginated.results,
      memoriesStatus: memoriesPaginated.status,
      loadMoreMemories: memoriesPaginated.loadMore,
      letters: lettersPaginated.results,
      lettersStatus: lettersPaginated.status,
      loadMoreLetters: lettersPaginated.loadMore,
      diaryEntries,
    }),
    [
      clipsPaginated.loadMore,
      clipsPaginated.results,
      clipsPaginated.status,
      diaryEntries,
      lettersPaginated.loadMore,
      lettersPaginated.results,
      lettersPaginated.status,
      memoriesPaginated.loadMore,
      memoriesPaginated.results,
      memoriesPaginated.status,
    ],
  );
  return <LiveMediaContext.Provider value={value}>{children}</LiveMediaContext.Provider>;
}

function LiveChatBridge({
  spaceId,
  children,
}: {
  spaceId: Id<"spaces"> | undefined;
  children: ReactNode;
}) {
  // Keep latest 12 messages warmly subscribed across all tabs so opening Chat renders messages in 0ms without flashing empty.
  const chatPaginated = useChatPaginatedQuery(spaceId);
  const value = useMemo<LiveChatContextValue>(
    () => ({
      chatMessages: chatPaginated.results,
      loadMoreChat: chatPaginated.loadMore,
      chatStatus: chatPaginated.status,
    }),
    [chatPaginated.loadMore, chatPaginated.results, chatPaginated.status],
  );
  return <LiveChatContext.Provider value={value}>{children}</LiveChatContext.Provider>;
}

const WARM_SNAPSHOT_KEY = "us.warmSpaceSnapshot.v1";

type WarmSpaceSnapshot = {
  spaceId: string;
  selfName: string;
  partnerName: string;
  selfAvatarKey?: string;
  partnerAvatarKey?: string;
};

function readWarmSnapshotSync(): WarmSpaceSnapshot | null {
  try {
    const raw = getWarmItemSync(WARM_SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as WarmSpaceSnapshot) : null;
  } catch {
    return null;
  }
}

function writeWarmSnapshotSync(val: WarmSpaceSnapshot | null): void {
  setWarmItem(WARM_SNAPSHOT_KEY, val ? JSON.stringify(val) : null);
}

/**
 * Mounted inside ConvexAuthProvider so reactive queries and mutations run cleanly
 * when authenticated and signed into a real two-member space.
 */
export function LiveSpaceBridge({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [, setWarmBump] = useState(0);
  useEffect(() => {
    hydrateWarmStorage([WARM_SNAPSHOT_KEY], () => setWarmBump((n) => n + 1));
  }, []);
  const spaceData = useSpaceQuery(isAuthenticated);
  const warmSnap = readWarmSnapshotSync();
  const spaceId = spaceData?.space?._id;
  const userId = spaceData?.userId;
  const isLive = Boolean(isAuthenticated && (spaceId ?? warmSnap?.spaceId));

  const littleWindows = useWindowsQuery(spaceId);
  const presenceList = usePresenceQuery(spaceId);
  const homeSummary = useHomeSummaryQuery(spaceId);

  const warmSelfAvatarKey = spaceData?.profile?.avatarR2Key ?? warmSnap?.selfAvatarKey;
  const warmPartnerAvatarKey =
    spaceData?.partner?.avatarR2Key ??
    spaceData?.partnerPreset?.avatarR2Key ??
    warmSnap?.partnerAvatarKey;

  useR2Urls(
    spaceId,
    useMemo(
      () => [
        warmSelfAvatarKey,
        warmPartnerAvatarKey,
        spaceData?.space?.coverR2Key,
        littleWindows?.[0]?.thumbR2Key ?? littleWindows?.[0]?.r2Key,
      ],
      [
        littleWindows,
        spaceData?.space?.coverR2Key,
        warmPartnerAvatarKey,
        warmSelfAvatarKey,
      ],
    ),
  );

  const registerToken = useMutation(api.notifications.registerPushToken);
  const registerDevice = useMutation(api.spaces.registerDeviceSession);

  const sendPing = useMutation(api.days.sendPing);
  const submitAnswer = useMutation(api.days.submitAnswer);
  const skipToday = useMutation(api.days.skipToday);
  const addCustomPrompt = useMutation(api.days.addCustomPrompt);
  const reactToTodayAnswer = useMutation(api.days.reactToTodayAnswer);
  const savePrivateMood = useMutation(api.days.savePrivateMood);
  const postLittleWindow = useMutation(api.days.postLittleWindow);
  const saveLittleWindowToMemories = useMutation(api.days.saveLittleWindowToMemories);
  const updatePresence = useMutation(api.days.updatePresence);
  const sendMessage = useMutation(api.chat.sendMessage);
  const toggleReaction = useMutation(api.chat.toggleReaction);
  const editMessage = useMutation(api.chat.editMessage);
  const deleteMessage = useMutation(api.chat.deleteMessage);
  const pinMessage = useMutation(api.chat.pinMessage);
  const markSeen = useMutation(api.chat.markSeen);
  const setTyping = useMutation(api.chat.setTyping);
  const addMemory = useMutation(api.memories.addMemory);
  const requestUploadUrl = useAction(api.media.requestUploadUrl);

  const registeredSessionRef = useRef<string | null>(null);
  const initialPresenceRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !spaceId) return;
    let active = true;
    registerForExpoPushToken()
      .then((res) => {
        if (!active || !res) return;
        return registerToken({
          spaceId,
          token: res.token,
          platform: res.platform,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, registerToken, spaceId]);

  useEffect(() => {
    if (!isAuthenticated || !spaceId) return;
    if (registeredSessionRef.current === spaceId) return;
    registeredSessionRef.current = spaceId;
    const platform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
    getOrCreateDeviceId()
      .then((deviceId) =>
        registerDevice({
          spaceId,
          deviceId,
          deviceName: getDeviceLabel(),
          platform,
        }),
      )
      .catch(() => {});
  }, [isAuthenticated, registerDevice, spaceId]);

  useEffect(() => {
    if (!isLive || !spaceId || !userId || presenceList === undefined) return;
    if (initialPresenceRef.current === `${spaceId}:${userId}`) return;
    initialPresenceRef.current = `${spaceId}:${userId}`;
    const existing = presenceList.find((p) => p.userId === userId);
    if (!existing) {
      void updatePresence({ spaceId, status: "Available" }).catch(() => {});
    }
  }, [isLive, presenceList, spaceId, updatePresence, userId]);

  const selfName = spaceData?.profile?.displayName ?? warmSnap?.selfName ?? "You";
  const partnerName =
    spaceData?.partner?.displayName ??
    spaceData?.partnerPreset?.displayName ??
    warmSnap?.partnerName ??
    "Your partner";

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      writeWarmSnapshotSync(null);
      return;
    }
    if (spaceId && spaceData?.profile?.displayName) {
      writeWarmSnapshotSync({
        spaceId: String(spaceId),
        selfName: spaceData.profile.displayName,
        partnerName:
          spaceData.partner?.displayName ??
          spaceData.partnerPreset?.displayName ??
          "Your partner",
        selfAvatarKey: spaceData.profile.avatarR2Key,
        partnerAvatarKey:
          spaceData.partner?.avatarR2Key ?? spaceData.partnerPreset?.avatarR2Key,
      });
    }
  }, [
    isAuthenticated,
    isLoading,
    spaceData?.partner?.avatarR2Key,
    spaceData?.partner?.displayName,
    spaceData?.partnerPreset?.avatarR2Key,
    spaceData?.partnerPreset?.displayName,
    spaceData?.profile?.avatarR2Key,
    spaceData?.profile?.displayName,
    spaceId,
  ]);

  const value = useMemo<LiveSpaceContextValue>(
    () => ({
      isConfigured: true,
      isLoadingAuth: isLoading,
      isAuthenticated,
      isLive,
      spaceId,
      userId,
      selfName,
      partnerName,
      warmSelfAvatarKey,
      warmPartnerAvatarKey,
      spaceData,
      todayState: undefined,
      littleWindows,
      presenceList,
      homeSummary,
      chatMessages: defaultLiveValue.chatMessages,
      loadMoreChat: defaultLiveValue.loadMoreChat,
      chatStatus: defaultLiveValue.chatStatus,
      actions: {
        sendPing,
        submitAnswer,
        skipToday,
        addCustomPrompt,
        reactToTodayAnswer,
        savePrivateMood,
        postLittleWindow,
        saveLittleWindowToMemories,
        updatePresence,
        sendMessage,
        toggleReaction,
        editMessage,
        deleteMessage,
        pinMessage,
        markSeen,
        setTyping,
        addMemory,
        requestUploadUrl,
      },
    }),
    [
      addCustomPrompt,
      addMemory,
      deleteMessage,
      editMessage,
      homeSummary,
      isAuthenticated,
      isLive,
      isLoading,
      littleWindows,
      markSeen,
      partnerName,
      pinMessage,
      postLittleWindow,
      presenceList,
      reactToTodayAnswer,
      requestUploadUrl,
      saveLittleWindowToMemories,
      savePrivateMood,
      selfName,
      sendMessage,
      sendPing,
      setTyping,
      skipToday,
      spaceData,
      spaceId,
      submitAnswer,
      toggleReaction,
      updatePresence,
      userId,
    ],
  );

  return (
    <LiveSpaceContext.Provider value={value}>
      <LiveMediaBridge spaceId={spaceId}>
        <LiveChatBridge spaceId={spaceId}>{children}</LiveChatBridge>
      </LiveMediaBridge>
    </LiveSpaceContext.Provider>
  );
}

export function useLiveUs(): LiveSpaceContextValue {
  return useContext(LiveSpaceContext);
}

export function useLiveChat(): LiveChatContextValue {
  return useContext(LiveChatContext);
}

export function useLiveMedia(): LiveMediaContextValue {
  return useContext(LiveMediaContext);
}
