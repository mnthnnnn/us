import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { getWarmItemSync } from "@/lib/warmStorage";

import {
  SAMPLE_BUCKET_LIST,
  SAMPLE_CALL_HISTORY,
  SAMPLE_CHAT_MESSAGES,
  SAMPLE_DEVICES,
  SAMPLE_FUTURE_GOALS,
  SAMPLE_GRATITUDE,
  SAMPLE_IMPORTANT_DATES,
  SAMPLE_LETTERS,
  SAMPLE_MEMORIES,
  SAMPLE_MUSIC_CARDS,
  SAMPLE_NOTIFICATIONS,
  SAMPLE_PAST_DAYS,
  SAMPLE_PLANS,
  SAMPLE_TODAY_QUESTION,
  SAMPLE_UPLOAD_QUEUE,
  SAMPLE_VISION_BOARD,
  type BucketItem,
  type CallHistoryItem,
  type ChatMessageItem,
  type ChatRichCard,
  type DailyQuestionItem,
  type DeviceSession,
  type FutureCategory,
  type FutureGoalItem,
  type FutureHorizon,
  type GentleNotificationItem,
  type GoalStatus,
  type GratitudeItem,
  type ImportantDateItem,
  type LetterItem,
  type LetterKind,
  type LittleExpiry,
  type MemoryImageKey,
  type MemoryItem,
  type MoodTone,
  type MusicCardItem,
  type PlanItem,
  type PlanStage,
  type PresenceOption,
  type PromptCategory,
  type UploadQueueItem,
  type ViewerRole,
  type VisionBoardItem,
  type WarmReaction,
} from "@/features/sample-data";

export interface NotificationSettings {
  dailyQuestionReminder: boolean;
  dailyQuestionTime: string;
  littleWindowUpdates: boolean;
  thinkingOfYouPing: boolean;
  letterUnlocks: boolean;
  importantDates: boolean;
  callsBreakQuietHours: boolean;
  goalEncouragements: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  lockScreenGenericOnly: boolean;
}

export interface PrivacyPreferences {
  readReceiptsEnabled: boolean;
  typingIndicatorEnabled: boolean;
}

export interface AppLockSettings {
  enabled: boolean;
  mode: "biometric" | "pin";
  pin: string;
  lockTiming: "immediately" | "1m" | "1h";
}

export interface PersonalizationDraft {
  accentPreference: "marigold" | "rose";
  sharedSong: string;
  importantDateLabel: string;
  insideJokePrompt: string;
}

export interface LocalProfile {
  displayName: string;
  nickname: string;
  bio: string;
  birthday: string;
  favoriteColor: string;
  moodText: string;
  localAvatarUri?: string;
}

export type HomePinOccasion = "note" | "birthday" | "anniversary";

export interface HomePinnedItem {
  id: string;
  authorRole: ViewerRole;
  authorName: string;
  body: string;
  occasion: HomePinOccasion;
  localPhotoUri?: string;
  localVoiceUri?: string;
  voiceDurationSec?: number;
  showFromAt: number;
  expiresAt?: number;
  status: "active" | "archived";
  lovedByRoles: ViewerRole[];
  createdAt: number;
  updatedAt: number;
}

export interface SharedSpaceSettings {
  spaceName: string;
  daysStartDate: string;
  coverPhotoKey: MemoryImageKey;
  lastEditedBy: string;
}

export type DemoState = {
  examplesVisible: boolean;
  viewer: ViewerRole;
  offlinePreview: boolean;
  quietPause: boolean;
  disconnected: boolean;
  myAnswer: string | null;
  iSkipped: boolean;
  todayReaction: WarmReaction | null;
  privateMood: MoodTone | null;
  dailyPhotoAdded: boolean;
  littleNote: string;
  littlePhotoKey: MemoryImageKey;
  littlePhotoUri?: string;
  littleExpiry: LittleExpiry;
  littleSavedToMemories: boolean;
  saeeWindowSaved: boolean;
  presenceStatus: PresenceOption;
  presenceNote: string;
  presenceExpiry: "2h" | "tonight" | "none";
  pinged: boolean;
  lastPingLabel: string | null;
  customPrompts: { id: string; prompt: string; category: PromptCategory; by: "Manthan" | "Saee" }[];
  pastDays: DailyQuestionItem[];
  messages: ChatMessageItem[];
  callHistory: CallHistoryItem[];
  memories: MemoryItem[];
  uploadQueue: UploadQueueItem[];
  letters: LetterItem[];
  plans: PlanItem[];
  importantDates: ImportantDateItem[];
  musicCards: MusicCardItem[];
  gratitudeNotes: GratitudeItem[];
  bucketList: BucketItem[];
  futureGoals: FutureGoalItem[];
  visionBoard: VisionBoardItem[];
  notificationFeed: GentleNotificationItem[];
  devices: DeviceSession[];
  notifications: NotificationSettings;
  privacy: PrivacyPreferences;
  appLock: AppLockSettings;
  personalization: PersonalizationDraft;
  themePreference: "light" | "dark" | "auto";
  profiles: Record<ViewerRole, LocalProfile>;
  sharedSettings: SharedSpaceSettings;
  welcomeLetterTitle: string;
  welcomeLetterBody: string;
  welcomeShownForSaee: boolean;
  autoGlowLittleWindow: boolean;
  scheduledSurprises: {
    id: string;
    dateIso: string;
    title: string;
    message: string;
    shown: boolean;
  }[];
  homePins: HomePinnedItem[];
};

type DemoContextValue = {
  state: DemoState;
  hydrated: boolean;
  saveAnswer: (answer: string) => void;
  skipToday: () => void;
  resetTodaySample: () => void;
  reactToToday: (reaction: WarmReaction) => void;
  setPrivateMood: (mood: MoodTone | null) => void;
  toggleDailyPhoto: () => void;
  addCustomPrompt: (prompt: string, category: PromptCategory) => void;
  saveLittleWindow: (note: string, photoKey: MemoryImageKey, expiry: LittleExpiry, localPhotoUri?: string) => void;
  toggleAutoGlowLittleWindow: () => void;
  saveLittleNote: (note: string) => void;
  saveWindowToMemories: (whose: "mine" | "saee") => void;
  setPresence: (status: PresenceOption, note: string, expiry: "2h" | "tonight" | "none") => void;
  sendLocalPing: () => void;
  sendChatMessage: (input: {
    body: string;
    type?: ChatMessageItem["type"];
    replyToId?: string;
    imageKey?: MemoryImageKey;
    fileName?: string;
    fileSize?: string;
    voiceDurationSec?: number;
    richCard?: ChatRichCard;
  }) => void;
  reactToMessage: (id: string, reaction: string) => void;
  togglePinMessage: (id: string) => void;
  editChatMessage: (id: string, body: string) => void;
  deleteChatMessage: (id: string, scope: "me" | "both") => void;
  flushOfflineMessages: () => void;
  markDemoChatSeen: () => void;
  updateWelcomeSample: (title: string, body: string) => void;
  dismissWelcomeSample: (saveToLetters?: boolean) => void;
  scheduleSampleSurprise: (dateIso: string, title: string, message: string) => void;
  triggerSaeeWelcomePreview: () => void;
  pinDemoMessage: (input: {
    body: string;
    occasion?: HomePinOccasion;
    localPhotoUri?: string;
    localVoiceUri?: string;
    voiceDurationSec?: number;
    showFromAt?: number;
    expiresAt?: number;
  }) => void;
  updateDemoPin: (
    id: string,
    patch: {
      body: string;
      occasion?: HomePinOccasion;
      localPhotoUri?: string;
      localVoiceUri?: string;
      voiceDurationSec?: number;
      showFromAt?: number;
      expiresAt?: number;
      clearMedia?: boolean;
    },
  ) => void;
  unpinDemoPin: (id: string) => void;
  reactDemoPin: (id: string) => void;
  logCallOutcome: (kind: "audio" | "video", outcome: CallHistoryItem["outcome"], durationLabel?: string) => void;
  addMemory: (input: {
    title: string;
    caption: string;
    placeLabel?: string;
    tags?: string[];
    collection: string;
    isClip?: boolean;
    imageKey?: MemoryImageKey;
    localPhotoUri?: string;
    localVideoUri?: string;
    localPosterUri?: string;
    durationLabel?: string;
    sourceLink?: { platform: string; url: string; note: string };
  }) => void;
  toggleMemoryFavourite: (id: string) => void;
  reactToMemory: (id: string, reaction: WarmReaction) => void;
  addMemoryNote: (id: string, note: string) => void;
  addClipComment: (id: string, text: string) => void;
  addLetter: (input: {
    title: string;
    kind: LetterKind;
    body: string;
    unlockLabel: string;
    timezoneLabel?: string;
    sealImmediately: boolean;
    asDraft?: boolean;
  }) => void;
  openLetter: (id: string) => void;
  addPlan: (input: { title: string; dateLabel: string; timeLabel?: string; placeLabel?: string; note: string }) => string;
  advancePlanStage: (id: string, stage: PlanStage) => void;
  togglePlanCalendar: (id: string) => void;
  toggleImportantDate: (id: string) => void;
  addMusicCard: (input: { title: string; artist: string; note: string; platform: MusicCardItem["platform"]; url: string; listName: string }) => void;
  addGratitudeNote: (text: string) => void;
  addBucketItem: (input: { title: string; horizon: BucketItem["horizon"]; note: string }) => void;
  graduateBucketToPlan: (bucketId: string) => void;
  addFutureGoal: (input: {
    title: string;
    category: FutureCategory;
    horizon: FutureHorizon;
    kind: "shared" | "personal";
    targetDate?: string;
    savingsTargetManual?: number;
    note: string;
    initialStep?: string;
  }) => void;
  toggleGoalStep: (goalId: string, stepId: string) => void;
  addGoalStep: (goalId: string, title: string, owner: "Manthan" | "Saee" | "Us") => void;
  addGoalEncouragement: (goalId: string, text: string) => void;
  updateGoalSavings: (goalId: string, savedAmount: number) => void;
  setGoalStatus: (goalId: string, status: GoalStatus) => void;
  saveGoalToMemories: (goalId: string) => void;
  graduateGoalToPlan: (goalId: string) => void;
  addVisionBoardItem: (input: { title: string; note: string; imageKey?: MemoryImageKey; linkUrl?: string }) => void;
  updateNotifications: (patch: Partial<NotificationSettings>) => void;
  updatePrivacy: (patch: Partial<PrivacyPreferences>) => void;
  updateAppLock: (patch: Partial<AppLockSettings>) => void;
  updatePersonalization: (patch: Partial<PersonalizationDraft>) => void;
  updateOwnProfile: (patch: Partial<LocalProfile>) => void;
  updateSharedSettings: (patch: Partial<SharedSpaceSettings>) => void;
  setThemePreference: (theme: "light" | "dark" | "auto") => void;
  revokeDevice: (id: string) => void;
  setViewer: (viewer: ViewerRole) => void;
  toggleOfflinePreview: () => void;
  toggleQuietPause: () => void;
  setDisconnected: (disconnected: boolean) => void;
  clearExamples: () => void;
  restoreExamples: () => void;
};

const STORE_KEY = "us.complete.prototype.v3";

const initialState: DemoState = {
  examplesVisible: true,
  viewer: "manthan",
  offlinePreview: false,
  quietPause: false,
  disconnected: false,
  myAnswer: SAMPLE_TODAY_QUESTION.manthanAnswer,
  iSkipped: false,
  todayReaction: null,
  privateMood: null,
  dailyPhotoAdded: false,
  littleNote: "Warm afternoon sun by the desk. Saved a quiet second before calls.",
  littlePhotoKey: "manthan",
  littleExpiry: "24h",
  littleSavedToMemories: false,
  saeeWindowSaved: false,
  presenceStatus: "Available",
  presenceNote: "Free after 7 pm",
  presenceExpiry: "tonight",
  pinged: false,
  lastPingLabel: null,
  customPrompts: [],
  pastDays: SAMPLE_PAST_DAYS,
  messages: SAMPLE_CHAT_MESSAGES,
  callHistory: SAMPLE_CALL_HISTORY,
  memories: SAMPLE_MEMORIES,
  uploadQueue: SAMPLE_UPLOAD_QUEUE,
  letters: SAMPLE_LETTERS,
  plans: SAMPLE_PLANS,
  importantDates: SAMPLE_IMPORTANT_DATES,
  musicCards: SAMPLE_MUSIC_CARDS,
  gratitudeNotes: SAMPLE_GRATITUDE,
  bucketList: SAMPLE_BUCKET_LIST,
  futureGoals: SAMPLE_FUTURE_GOALS,
  visionBoard: SAMPLE_VISION_BOARD,
  notificationFeed: SAMPLE_NOTIFICATIONS,
  devices: SAMPLE_DEVICES,
  notifications: {
    dailyQuestionReminder: true,
    dailyQuestionTime: "8:00 pm",
    littleWindowUpdates: false,
    thinkingOfYouPing: true,
    letterUnlocks: true,
    importantDates: false,
    callsBreakQuietHours: true,
    goalEncouragements: false,
    quietHoursStart: "10:30 pm",
    quietHoursEnd: "8:00 am",
    lockScreenGenericOnly: true,
  },
  privacy: {
    readReceiptsEnabled: true,
    typingIndicatorEnabled: true,
  },
  appLock: {
    enabled: false,
    mode: "biometric",
    pin: "2906",
    lockTiming: "1m",
  },
  personalization: {
    accentPreference: "marigold",
    sharedSong: "Kun Faya Kun — A. R. Rahman",
    importantDateLabel: "12 Aug 2026 · Anniversary",
    insideJokePrompt: "Who always takes the longer route home just to finish a song?",
  },
  themePreference: (() => {
    const saved = getWarmItemSync("us.themePref.v1");
    return saved === "light" || saved === "dark" || saved === "auto" ? saved : "light";
  })(),
  profiles: {
    manthan: {
      displayName: "Manthan",
      nickname: "Maan",
      bio: "Building a quiet little world just for the two of us.",
      birthday: "2006-10-22",
      favoriteColor: "#F2A93B",
      moodText: "Available · Listening to rain",
    },
    saee: {
      displayName: "Saee",
      nickname: "Jaan",
      bio: "Slow mornings, warm chai & sunsets with you.",
      birthday: "2009-06-12",
      favoriteColor: "#E86A92",
      moodText: "Free after 7 pm",
    },
  },
  sharedSettings: {
    spaceName: "Us",
    daysStartDate: "2026-06-29",
    coverPhotoKey: "memory",
    lastEditedBy: "Manthan",
  },
  welcomeLetterTitle: "Welcome home, Saee",
  welcomeLetterBody:
    "I wanted a quiet room where it is only ever the two of us — no feed, no strangers, no noise. Before you tap anything else, this world already has a place made for you.",
  welcomeShownForSaee: false,
  autoGlowLittleWindow: true,
  scheduledSurprises: [],
  homePins: [],
};

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(initialState);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORE_KEY)
      .then((value) => {
        if (!value) return;
        try {
          const parsed = JSON.parse(value) as Partial<DemoState>;
          setState({
            ...initialState,
            ...parsed,
            notifications: { ...initialState.notifications, ...(parsed.notifications ?? {}) },
            privacy: { ...initialState.privacy, ...(parsed.privacy ?? {}) },
            appLock: {
              ...initialState.appLock,
              ...(parsed.appLock ?? {}),
              pin: parsed.appLock?.pin === "2912" ? "2906" : (parsed.appLock?.pin ?? "2906"),
            },
            personalization: {
              ...initialState.personalization,
              ...(parsed.personalization ?? {}),
              importantDateLabel:
                parsed.personalization?.importantDateLabel === "10 Jan · Anniversary"
                  ? "12 Aug 2026 · Anniversary"
                  : (parsed.personalization?.importantDateLabel ?? "12 Aug 2026 · Anniversary"),
            },
            profiles: {
              manthan: {
                ...initialState.profiles.manthan,
                ...(parsed.profiles?.manthan ?? {}),
                birthday:
                  parsed.profiles?.manthan?.birthday === "2002-04-14"
                    ? "2006-10-22"
                    : (parsed.profiles?.manthan?.birthday ?? "2006-10-22"),
              },
              saee: {
                ...initialState.profiles.saee,
                ...(parsed.profiles?.saee ?? {}),
                birthday:
                  parsed.profiles?.saee?.birthday === "2002-11-18"
                    ? "2009-06-12"
                    : (parsed.profiles?.saee?.birthday ?? "2009-06-12"),
              },
            },
            sharedSettings: { ...initialState.sharedSettings, ...(parsed.sharedSettings ?? {}) },
            importantDates:
              Array.isArray(parsed.importantDates) &&
              !parsed.importantDates.some(
                (d: { dateLabel?: string; countdownLabel?: string }) =>
                  d.dateLabel === "10 Jan" || d.countdownLabel === "in 12 days",
              )
                ? parsed.importantDates
                : SAMPLE_IMPORTANT_DATES,
          });
        } catch {
          setState(initialState);
        }
      })
      .catch(() => setState(initialState))
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(state)).catch(() => { });
  }, [hydrated, state]);

  const saveAnswer = useCallback((answer: string) => {
    setState((c) => ({ ...c, myAnswer: answer.trim(), iSkipped: false }));
  }, []);

  const skipToday = useCallback(() => {
    setState((c) => ({ ...c, myAnswer: null, iSkipped: true }));
  }, []);

  const resetTodaySample = useCallback(() => {
    setState((c) => ({ ...c, myAnswer: null, iSkipped: false, todayReaction: null }));
  }, []);

  const reactToToday = useCallback((reaction: WarmReaction) => {
    setState((c) => ({ ...c, todayReaction: c.todayReaction === reaction ? null : reaction }));
  }, []);

  const setPrivateMood = useCallback((mood: MoodTone | null) => {
    setState((c) => ({ ...c, privateMood: c.privateMood === mood ? null : mood }));
  }, []);

  const toggleDailyPhoto = useCallback(() => {
    setState((c) => ({ ...c, dailyPhotoAdded: !c.dailyPhotoAdded }));
  }, []);

  const addCustomPrompt = useCallback((prompt: string, category: PromptCategory) => {
    const clean = prompt.trim();
    if (!clean) return;
    setState((c) => ({
      ...c,
      customPrompts: [
        { id: `cp-${Date.now()}`, prompt: clean, category, by: c.viewer === "saee" ? "Saee" : "Manthan" },
        ...c.customPrompts,
      ],
    }));
  }, []);

  const saveLittleWindow = useCallback(
    (note: string, photoKey: MemoryImageKey, expiry: LittleExpiry, localPhotoUri?: string) => {
      setState((c) => ({
        ...c,
        littleNote: note.trim(),
        littlePhotoKey: photoKey,
        littlePhotoUri: localPhotoUri ?? c.littlePhotoUri,
        littleExpiry: expiry,
        littleSavedToMemories: false,
      }));
    },
    [],
  );

  const toggleAutoGlowLittleWindow = useCallback(() => {
    setState((c) => ({ ...c, autoGlowLittleWindow: !c.autoGlowLittleWindow }));
  }, []);

  const saveLittleNote = useCallback((note: string) => {
    setState((c) => ({ ...c, littleNote: note.trim() }));
  }, []);

  const saveWindowToMemories = useCallback((whose: "mine" | "saee") => {
    setState((c) => {
      if (whose === "mine" && c.littleSavedToMemories) return c;
      if (whose === "saee" && c.saeeWindowSaved) return c;
      const newMem: MemoryItem = {
        id: `mem-win-${Date.now()}`,
        title: whose === "saee" ? "Saee's Little Window" : "Your Little Window",
        caption:
          whose === "saee"
            ? "Quiet morning light with filter coffee before the day started."
            : c.littleNote || "Saved from Little Window.",
        dateLabel: "Today · 29 Dec",
        collection: "Little Window keepsakes",
        isFavourite: false,
        isClip: false,
        imageKey: whose === "saee" ? "saee" : c.littlePhotoKey,
        addedBy: whose === "saee" ? "Saee" : "Manthan",
      };
      return {
        ...c,
        memories: [newMem, ...c.memories],
        littleSavedToMemories: whose === "mine" ? true : c.littleSavedToMemories,
        saeeWindowSaved: whose === "saee" ? true : c.saeeWindowSaved,
      };
    });
  }, []);

  const setPresence = useCallback((status: PresenceOption, note: string, expiry: "2h" | "tonight" | "none") => {
    setState((c) => ({
      ...c,
      presenceStatus: status,
      presenceNote: note.trim(),
      presenceExpiry: expiry,
    }));
  }, []);

  const sendLocalPing = useCallback(() => {
    setState((c) => ({ ...c, pinged: true, lastPingLabel: "Sent with love" }));
  }, []);

  const sendChatMessage: DemoContextValue["sendChatMessage"] = useCallback((input) => {
    const clientId = `client-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let wasOffline = false;
    setState((c) => {
      wasOffline = c.offlinePreview;
      const author = c.viewer === "saee" ? "Saee" : "Manthan";
      const now = new Date();
      const timeLabel = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const msg: ChatMessageItem = {
        id: `msg-${Date.now()}`,
        clientId,
        author,
        type: input.type ?? "text",
        body: input.body.trim(),
        dateGroup: "Today",
        timeLabel,
        deliveryState: c.offlinePreview ? "queued" : "sent",
        replyToId: input.replyToId,
        imageKey: input.imageKey,
        fileName: input.fileName,
        fileSize: input.fileSize,
        voiceDurationSec: input.voiceDurationSec,
        richCard: input.richCard,
      };
      return { ...c, messages: [...c.messages, msg] };
    });
    if (!wasOffline) {
      setTimeout(() => {
        setState((c) => ({
          ...c,
          messages: c.messages.map((m) =>
            m.clientId === clientId && m.deliveryState === "sent"
              ? { ...m, deliveryState: "delivered" }
              : m,
          ),
        }));
      }, 320);
    }
  }, []);

  const reactToMessage = useCallback((id: string, reaction: string) => {
    setState((c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.id === id
          ? {
              ...m,
              reaction:
                m.reaction === reaction
                  ? null
                  : (reaction as ChatMessageItem["reaction"]),
            }
          : m,
      ),
    }));
  }, []);

  const togglePinMessage = useCallback((id: string) => {
    setState((c) => ({
      ...c,
      messages: c.messages.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m)),
    }));
  }, []);

  const editChatMessage = useCallback((id: string, body: string) => {
    const clean = body.trim();
    if (!clean) return;
    setState((c) => ({
      ...c,
      messages: c.messages.map((m) => (m.id === id ? { ...m, body: clean, edited: true } : m)),
    }));
  }, []);

  const deleteChatMessage = useCallback((id: string, scope: "me" | "both") => {
    setState((c) => ({
      ...c,
      messages: c.messages.map((m) => {
        if (m.id !== id) return m;
        if (scope === "me") return { ...m, deletedForMe: true };
        return { ...m, deletedForBoth: true, body: "Message deleted", pinned: false };
      }),
    }));
  }, []);

  const flushOfflineMessages = useCallback(() => {
    setState((c) => ({
      ...c,
      offlinePreview: false,
      messages: c.messages.map((m) =>
        m.deliveryState === "queued" ? { ...m, deliveryState: "delivered" } : m,
      ),
    }));
  }, []);

  const markDemoChatSeen = useCallback(() => {
    setState((c) => {
      const activeAuthor = c.viewer === "saee" ? "Saee" : "Manthan";
      const hasUnreadChat = c.notificationFeed.some((n) => n.isNew && n.title === "Chat");
      const hasUnseenPartnerMsg = c.messages.some(
        (m) => m.author !== activeAuthor && m.deliveryState !== "seen",
      );
      if (!hasUnreadChat && !hasUnseenPartnerMsg) return c;
      return {
        ...c,
        notificationFeed: c.notificationFeed.filter(
          (n) => !(n.isNew && n.title === "Chat"),
        ),
        messages: c.messages.map((m) =>
          m.author !== activeAuthor && m.deliveryState !== "seen"
            ? { ...m, deliveryState: "seen" }
            : m,
        ),
      };
    });
  }, []);

  const updateWelcomeSample = useCallback((title: string, body: string) => {
    setState((c) => ({
      ...c,
      welcomeLetterTitle: title.trim() || c.welcomeLetterTitle,
      welcomeLetterBody: body.trim() || c.welcomeLetterBody,
    }));
  }, []);

  const dismissWelcomeSample = useCallback((saveToLetters = true) => {
    setState((c) => {
      const alreadySaved = c.letters.some((l) => l.title === c.welcomeLetterTitle);
      return {
        ...c,
        welcomeShownForSaee: true,
        letters:
          saveToLetters && !alreadySaved
            ? [
                {
                  id: `let-welcome-${Date.now()}`,
                  title: c.welcomeLetterTitle,
                  kind: "letter",
                  from: "Manthan",
                  to: "Saee",
                  status: "opened",
                  unlockLabel: "Opened with you",
                  body: c.welcomeLetterBody,
                },
                ...c.letters,
              ]
            : c.letters,
      };
    });
  }, []);

  const scheduleSampleSurprise = useCallback((dateIso: string, title: string, message: string) => {
    setState((c) => ({
      ...c,
      scheduledSurprises: [
        {
          id: `sur-${Date.now()}`,
          dateIso: dateIso.trim(),
          title: title.trim(),
          message: message.trim(),
          shown: false,
        },
        ...c.scheduledSurprises,
      ],
    }));
  }, []);

  const triggerSaeeWelcomePreview = useCallback(() => {
    setState((c) => ({ ...c, viewer: "saee", welcomeShownForSaee: false }));
  }, []);

  const logCallOutcome = useCallback(
    (kind: "audio" | "video", outcome: CallHistoryItem["outcome"], durationLabel?: string) => {
      setState((c) => {
        const caller = c.viewer === "saee" ? "Saee" : "Manthan";
        const entry: CallHistoryItem = {
          id: `call-${Date.now()}`,
          caller,
          kind,
          outcome,
          durationLabel,
          timeLabel: "Just now",
        };
        const callMsg: ChatMessageItem = {
          id: `msg-call-${Date.now()}`,
          clientId: `call-${Date.now()}`,
          author: caller,
          type: "call_event",
          body:
            outcome === "connected"
              ? `${kind === "video" ? "Video" : "Audio"} call · ${durationLabel ?? "0m 32s"}`
              : outcome === "missed"
                ? `Missed ${kind} call`
                : `${kind === "video" ? "Video" : "Audio"} call declined`,
          dateGroup: "Today",
          timeLabel: "Just now",
          deliveryState: "seen",
        };
        return {
          ...c,
          callHistory: [entry, ...c.callHistory],
          messages: [...c.messages, callMsg],
        };
      });
    },
    [],
  );

  const addMemory: DemoContextValue["addMemory"] = useCallback((input) => {
    setState((c) => ({
      ...c,
      memories: [
        {
          id: `mem-${Date.now()}`,
          title: input.title.trim(),
          caption: input.caption.trim(),
          dateLabel: "Today · 29 Dec",
          placeLabel: input.placeLabel?.trim() || undefined,
          tags: input.tags,
          collection: input.collection.trim() || "Ordinary Tuesdays",
          isFavourite: false,
          isClip: Boolean(input.isClip),
          durationLabel: input.isClip ? (input.durationLabel ?? "0:14") : undefined,
          imageKey: input.imageKey ?? "memory",
          localPhotoUri: input.localPhotoUri,
          localVideoUri: input.localVideoUri,
          localPosterUri: input.localPosterUri,
          addedBy: c.viewer === "saee" ? "Saee" : "Manthan",
          clipComments: input.isClip ? [] : undefined,
          sourceLink: input.sourceLink,
        },
        ...c.memories,
      ],
    }));
  }, []);

  const toggleMemoryFavourite = useCallback((id: string) => {
    setState((c) => ({
      ...c,
      memories: c.memories.map((m) => (m.id === id ? { ...m, isFavourite: !m.isFavourite } : m)),
    }));
  }, []);

  const reactToMemory = useCallback((id: string, reaction: WarmReaction) => {
    setState((c) => ({
      ...c,
      memories: c.memories.map((m) => (m.id === id ? { ...m, reaction: m.reaction === reaction ? null : reaction } : m)),
    }));
  }, []);

  const addMemoryNote = useCallback((id: string, note: string) => {
    setState((c) => ({
      ...c,
      memories: c.memories.map((m) => (m.id === id ? { ...m, quickNote: note.trim() } : m)),
    }));
  }, []);

  const addClipComment = useCallback((id: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setState((c) => ({
      ...c,
      memories: c.memories.map((m) => {
        if (m.id !== id) return m;
        const nextComment = {
          id: `cc-${Date.now()}`,
          author: (c.viewer === "saee" ? "Saee" : "Manthan") as "Manthan" | "Saee",
          text: clean,
          timeLabel: "Just now",
        };
        return { ...m, clipComments: [...(m.clipComments ?? []), nextComment] };
      }),
    }));
  }, []);

  const addLetter: DemoContextValue["addLetter"] = useCallback((input) => {
    setState((c) => {
      const from = c.viewer === "saee" ? "Saee" : "Manthan";
      const to = from === "Manthan" ? "Saee" : "Manthan";
      const status = input.asDraft ? "draft" : input.sealImmediately ? "sealed" : "ready";
      const next: LetterItem = {
        id: `let-${Date.now()}`,
        title: input.title.trim(),
        kind: input.kind,
        from,
        to,
        status,
        unlockLabel: input.asDraft ? "Draft · Private to author" : input.unlockLabel.trim() || "Ready to open",
        timezoneLabel: input.timezoneLabel ?? "Asia/Kolkata (IST)",
        body: input.body.trim(),
      };
      return { ...c, letters: [next, ...c.letters] };
    });
  }, []);

  const openLetter = useCallback((id: string) => {
    setState((c) => ({
      ...c,
      letters: c.letters.map((l) =>
        l.id === id && l.status === "ready"
          ? { ...l, status: "opened", unlockLabel: "Opened today", openedAt: "Today" }
          : l,
      ),
    }));
  }, []);

  const addPlan: DemoContextValue["addPlan"] = useCallback((input) => {
    const id = `plan-${Date.now()}`;
    setState((c) => ({
      ...c,
      plans: [
        {
          id,
          title: input.title.trim(),
          stage: "idea",
          dateLabel: input.dateLabel.trim() || "Soon",
          timeLabel: input.timeLabel?.trim() || undefined,
          placeLabel: input.placeLabel?.trim() || undefined,
          note: input.note.trim(),
          addedToCalendar: false,
        },
        ...c.plans,
      ],
    }));
    return id;
  }, []);

  const advancePlanStage = useCallback((id: string, stage: PlanStage) => {
    setState((c) => ({
      ...c,
      plans: c.plans.map((p) => (p.id === id ? { ...p, stage } : p)),
    }));
  }, []);

  const togglePlanCalendar = useCallback((id: string) => {
    setState((c) => ({
      ...c,
      plans: c.plans.map((p) => (p.id === id ? { ...p, addedToCalendar: !p.addedToCalendar } : p)),
    }));
  }, []);

  const toggleImportantDate = useCallback((id: string) => {
    setState((c) => ({
      ...c,
      importantDates: c.importantDates.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d)),
    }));
  }, []);

  const addMusicCard: DemoContextValue["addMusicCard"] = useCallback((input) => {
    setState((c) => ({
      ...c,
      musicCards: [
        {
          id: `song-${Date.now()}`,
          title: input.title.trim(),
          artist: input.artist.trim(),
          note: input.note.trim(),
          platform: input.platform,
          url: input.url.trim() || "https://open.spotify.com",
          addedBy: c.viewer === "saee" ? "Saee" : "Manthan",
          listName: input.listName.trim() || "Shared songs",
        },
        ...c.musicCards,
      ],
    }));
  }, []);

  const addGratitudeNote = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setState((c) => ({
      ...c,
      gratitudeNotes: [
        {
          id: `grat-${Date.now()}`,
          text: clean,
          from: c.viewer === "saee" ? "Saee" : "Manthan",
          dateLabel: "Today",
        },
        ...c.gratitudeNotes,
      ],
    }));
  }, []);

  const addBucketItem: DemoContextValue["addBucketItem"] = useCallback((input) => {
    setState((c) => ({
      ...c,
      bucketList: [
        {
          id: `buck-${Date.now()}`,
          title: input.title.trim(),
          horizon: input.horizon,
          note: input.note.trim(),
          addedBy: c.viewer === "saee" ? "Saee" : "Manthan",
        },
        ...c.bucketList,
      ],
    }));
  }, []);

  const graduateBucketToPlan = useCallback((bucketId: string) => {
    setState((c) => {
      const target = c.bucketList.find((b) => b.id === bucketId);
      if (!target || target.graduatedToPlanId) return c;
      const planId = `plan-from-${bucketId}`;
      return {
        ...c,
        plans: [
          {
            id: planId,
            title: target.title,
            stage: "planned",
            dateLabel: "Wished for since Dec",
            note: target.note || "Graduated from Bucket List.",
            addedToCalendar: false,
          },
          ...c.plans,
        ],
        bucketList: c.bucketList.map((b) => (b.id === bucketId ? { ...b, graduatedToPlanId: planId } : b)),
      };
    });
  }, []);

  const addFutureGoal: DemoContextValue["addFutureGoal"] = useCallback((input) => {
    setState((c) => {
      const selfName = c.viewer === "saee" ? "Saee" : "Manthan";
      const goal: FutureGoalItem = {
        id: `goal-${Date.now()}`,
        title: input.title.trim(),
        category: input.category,
        horizon: input.horizon,
        kind: input.kind,
        owner: input.kind === "shared" ? "Us" : selfName,
        supportVisibility: "shared",
        targetDate: input.targetDate?.trim() || undefined,
        savingsTargetManual: input.savingsTargetManual,
        savingsSavedManual: input.savingsTargetManual ? 0 : undefined,
        status: "active",
        note: input.note.trim(),
        steps: input.initialStep?.trim()
          ? [{ id: `gs-${Date.now()}`, title: input.initialStep.trim(), owner: input.kind === "shared" ? "Us" : selfName, done: false }]
          : [],
        encouragements: [],
      };
      return { ...c, futureGoals: [goal, ...c.futureGoals] };
    });
  }, []);

  const toggleGoalStep = useCallback((goalId: string, stepId: string) => {
    setState((c) => ({
      ...c,
      futureGoals: c.futureGoals.map((g) =>
        g.id === goalId
          ? {
            ...g,
            steps: g.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
          }
          : g,
      ),
    }));
  }, []);

  const addGoalStep = useCallback((goalId: string, title: string, owner: "Manthan" | "Saee" | "Us") => {
    const clean = title.trim();
    if (!clean) return;
    setState((c) => ({
      ...c,
      futureGoals: c.futureGoals.map((g) =>
        g.id === goalId
          ? { ...g, steps: [...g.steps, { id: `gs-${Date.now()}`, title: clean, owner, done: false }] }
          : g,
      ),
    }));
  }, []);

  const addGoalEncouragement = useCallback((goalId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setState((c) => ({
      ...c,
      futureGoals: c.futureGoals.map((g) =>
        g.id === goalId
          ? {
            ...g,
            encouragements: [
              ...g.encouragements,
              {
                id: `ge-${Date.now()}`,
                author: c.viewer === "saee" ? "Saee" : "Manthan",
                text: clean,
                timeLabel: "Just now",
              },
            ],
          }
          : g,
      ),
    }));
  }, []);

  const updateGoalSavings = useCallback((goalId: string, savedAmount: number) => {
    setState((c) => ({
      ...c,
      futureGoals: c.futureGoals.map((g) =>
        g.id === goalId ? { ...g, savingsSavedManual: Math.max(0, savedAmount) } : g,
      ),
    }));
  }, []);

  const setGoalStatus = useCallback((goalId: string, status: GoalStatus) => {
    setState((c) => ({
      ...c,
      futureGoals: c.futureGoals.map((g) => (g.id === goalId ? { ...g, status } : g)),
    }));
  }, []);

  const saveGoalToMemories = useCallback((goalId: string) => {
    setState((c) => {
      const target = c.futureGoals.find((g) => g.id === goalId);
      if (!target || target.savedToMemory) return c;
      const newMemory: MemoryItem = {
        id: `mem-goal-${Date.now()}`,
        title: `Completed: ${target.title}`,
        caption: target.note || "Celebrated gently from Our Future.",
        dateLabel: "Today · 29 Dec",
        collection: "Milestones",
        isFavourite: true,
        isClip: false,
        imageKey: "memory",
        addedBy: c.viewer === "saee" ? "Saee" : "Manthan",
      };
      return {
        ...c,
        memories: [newMemory, ...c.memories],
        futureGoals: c.futureGoals.map((g) => (g.id === goalId ? { ...g, savedToMemory: true, status: "completed" } : g)),
      };
    });
  }, []);

  const graduateGoalToPlan = useCallback((goalId: string) => {
    setState((c) => {
      const target = c.futureGoals.find((g) => g.id === goalId);
      if (!target || target.graduatedPlanId) return c;
      const planId = `plan-goal-${goalId}`;
      return {
        ...c,
        plans: [
          {
            id: planId,
            title: target.title,
            stage: "planned",
            dateLabel: target.targetDate ?? "From Our Future",
            note: target.note || "Turned into a shared plan.",
            addedToCalendar: false,
          },
          ...c.plans,
        ],
        futureGoals: c.futureGoals.map((g) => (g.id === goalId ? { ...g, graduatedPlanId: planId } : g)),
      };
    });
  }, []);

  const addVisionBoardItem: DemoContextValue["addVisionBoardItem"] = useCallback((input) => {
    setState((c) => ({
      ...c,
      visionBoard: [
        {
          id: `vb-${Date.now()}`,
          title: input.title.trim(),
          note: input.note.trim(),
          imageKey: input.imageKey,
          linkUrl: input.linkUrl?.trim() || undefined,
          addedBy: c.viewer === "saee" ? "Saee" : "Manthan",
        },
        ...c.visionBoard,
      ],
    }));
  }, []);

  const updateNotifications = useCallback((patch: Partial<NotificationSettings>) => {
    setState((c) => ({ ...c, notifications: { ...c.notifications, ...patch } }));
  }, []);

  const updatePrivacy = useCallback((patch: Partial<PrivacyPreferences>) => {
    setState((c) => ({ ...c, privacy: { ...c.privacy, ...patch } }));
  }, []);

  const updateAppLock = useCallback((patch: Partial<AppLockSettings>) => {
    setState((c) => ({ ...c, appLock: { ...c.appLock, ...patch } }));
  }, []);

  const updatePersonalization = useCallback((patch: Partial<PersonalizationDraft>) => {
    setState((c) => ({ ...c, personalization: { ...c.personalization, ...patch } }));
  }, []);

  const revokeDevice = useCallback((id: string) => {
    setState((c) => ({ ...c, devices: c.devices.filter((d) => d.id !== id || d.isCurrent) }));
  }, []);

  const setViewer = useCallback((viewer: ViewerRole) => {
    setState((c) => ({ ...c, viewer }));
  }, []);

  const toggleOfflinePreview = useCallback(() => {
    setState((c) => ({ ...c, offlinePreview: !c.offlinePreview }));
  }, []);

  const toggleQuietPause = useCallback(() => {
    setState((c) => ({ ...c, quietPause: !c.quietPause }));
  }, []);

  const setDisconnected = useCallback((disconnected: boolean) => {
    setState((c) => ({ ...c, disconnected }));
  }, []);

  const updateOwnProfile = useCallback((patch: Partial<LocalProfile>) => {
    setState((c) => ({
      ...c,
      profiles: {
        ...c.profiles,
        [c.viewer]: { ...c.profiles[c.viewer], ...patch },
      },
    }));
  }, []);

  const updateSharedSettings = useCallback((patch: Partial<SharedSpaceSettings>) => {
    setState((c) => ({
      ...c,
      sharedSettings: {
        ...c.sharedSettings,
        ...patch,
        lastEditedBy: c.profiles[c.viewer]?.displayName ?? (c.viewer === "saee" ? "Saee" : "Manthan"),
      },
    }));
  }, []);

  const setThemePreference = useCallback((themePreference: "light" | "dark" | "auto") => {
    setState((c) => ({ ...c, themePreference }));
  }, []);

  const clearExamples = useCallback(() => {
    setState((c) => ({
      ...c,
      examplesVisible: false,
      myAnswer: null,
      iSkipped: false,
      todayReaction: null,
      privateMood: null,
      dailyPhotoAdded: false,
      littleNote: "",
      pinged: false,
      lastPingLabel: null,
      pastDays: [],
      messages: [],
      callHistory: [],
      memories: [],
      uploadQueue: [],
      letters: [],
      plans: [],
      musicCards: [],
      gratitudeNotes: [],
      bucketList: [],
      futureGoals: [],
      visionBoard: [],
      notificationFeed: [],
      homePins: [],
    }));
  }, []);

  const pinDemoMessage = useCallback(
    (input: {
      body: string;
      occasion?: HomePinOccasion;
      localPhotoUri?: string;
      localVoiceUri?: string;
      voiceDurationSec?: number;
      showFromAt?: number;
      expiresAt?: number;
    }) => {
      const now = Date.now();
      setState((c) => {
        const selfName = c.profiles[c.viewer].displayName;
        const archived = (c.homePins ?? []).map((p) =>
          p.authorRole === c.viewer && p.status === "active"
            ? { ...p, status: "archived" as const, updatedAt: now }
            : p,
        );
        const nextPin: HomePinnedItem = {
          id: `pin-${now}`,
          authorRole: c.viewer,
          authorName: selfName,
          body: input.body.trim(),
          occasion: input.occasion ?? "note",
          localPhotoUri: input.localPhotoUri,
          localVoiceUri: input.localVoiceUri,
          voiceDurationSec: input.voiceDurationSec,
          showFromAt: input.showFromAt ?? now,
          expiresAt: input.expiresAt,
          status: "active",
          lovedByRoles: [],
          createdAt: now,
          updatedAt: now,
        };
        return { ...c, homePins: [nextPin, ...archived] };
      });
    },
    [],
  );

  const updateDemoPin = useCallback(
    (
      id: string,
      patch: {
        body: string;
        occasion?: HomePinOccasion;
        localPhotoUri?: string;
        localVoiceUri?: string;
        voiceDurationSec?: number;
        showFromAt?: number;
        expiresAt?: number;
        clearMedia?: boolean;
      },
    ) => {
      const now = Date.now();
      setState((c) => ({
        ...c,
        homePins: (c.homePins ?? []).map((p) => {
          if (p.id !== id || p.authorRole !== c.viewer) return p;
          return {
            ...p,
            body: patch.body.trim(),
            occasion: patch.occasion ?? p.occasion,
            localPhotoUri: patch.clearMedia ? undefined : patch.localPhotoUri ?? p.localPhotoUri,
            localVoiceUri: patch.clearMedia ? undefined : patch.localVoiceUri ?? p.localVoiceUri,
            voiceDurationSec: patch.clearMedia ? undefined : patch.voiceDurationSec ?? p.voiceDurationSec,
            showFromAt: patch.showFromAt ?? p.showFromAt,
            expiresAt: patch.expiresAt,
            updatedAt: now,
          };
        }),
      }));
    },
    [],
  );

  const unpinDemoPin = useCallback((id: string) => {
    const now = Date.now();
    setState((c) => ({
      ...c,
      homePins: (c.homePins ?? []).map((p) =>
        p.id === id && p.authorRole === c.viewer
          ? { ...p, status: "archived" as const, updatedAt: now }
          : p,
      ),
    }));
  }, []);

  const reactDemoPin = useCallback((id: string) => {
    const now = Date.now();
    setState((c) => ({
      ...c,
      homePins: (c.homePins ?? []).map((p) => {
        if (p.id !== id) return p;
        const has = p.lovedByRoles.includes(c.viewer);
        return {
          ...p,
          lovedByRoles: has ? p.lovedByRoles.filter((r) => r !== c.viewer) : [...p.lovedByRoles, c.viewer],
          updatedAt: now,
        };
      }),
    }));
  }, []);

  const restoreExamples = useCallback(() => {
    setState((c) => ({
      ...initialState,
      viewer: c.viewer,
      notifications: c.notifications,
      privacy: c.privacy,
      appLock: c.appLock,
      personalization: c.personalization,
    }));
  }, []);

  const value = useMemo(
    () => ({
      state,
      hydrated,
      saveAnswer,
      skipToday,
      resetTodaySample,
      reactToToday,
      setPrivateMood,
      toggleDailyPhoto,
      addCustomPrompt,
      saveLittleWindow,
      saveLittleNote,
      saveWindowToMemories,
      setPresence,
      sendLocalPing,
      sendChatMessage,
      reactToMessage,
      togglePinMessage,
      editChatMessage,
      deleteChatMessage,
      flushOfflineMessages,
      markDemoChatSeen,
      updateWelcomeSample,
      dismissWelcomeSample,
      scheduleSampleSurprise,
      triggerSaeeWelcomePreview,
      toggleAutoGlowLittleWindow,
      logCallOutcome,
      addMemory,
      toggleMemoryFavourite,
      reactToMemory,
      addMemoryNote,
      addClipComment,
      addLetter,
      openLetter,
      addPlan,
      advancePlanStage,
      togglePlanCalendar,
      toggleImportantDate,
      addMusicCard,
      addGratitudeNote,
      addBucketItem,
      graduateBucketToPlan,
      addFutureGoal,
      toggleGoalStep,
      addGoalStep,
      addGoalEncouragement,
      updateGoalSavings,
      setGoalStatus,
      saveGoalToMemories,
      graduateGoalToPlan,
      addVisionBoardItem,
      updateNotifications,
      updatePrivacy,
      updateAppLock,
      updatePersonalization,
      updateOwnProfile,
      updateSharedSettings,
      setThemePreference,
      revokeDevice,
      setViewer,
      toggleOfflinePreview,
      toggleQuietPause,
      setDisconnected,
      clearExamples,
      restoreExamples,
      pinDemoMessage,
      updateDemoPin,
      unpinDemoPin,
      reactDemoPin,
    }),
    [
      state,
      hydrated,
      saveAnswer,
      skipToday,
      resetTodaySample,
      reactToToday,
      setPrivateMood,
      toggleDailyPhoto,
      addCustomPrompt,
      saveLittleWindow,
      saveLittleNote,
      saveWindowToMemories,
      setPresence,
      sendLocalPing,
      sendChatMessage,
      reactToMessage,
      togglePinMessage,
      editChatMessage,
      deleteChatMessage,
      flushOfflineMessages,
      markDemoChatSeen,
      updateWelcomeSample,
      dismissWelcomeSample,
      scheduleSampleSurprise,
      triggerSaeeWelcomePreview,
      toggleAutoGlowLittleWindow,
      logCallOutcome,
      addMemory,
      toggleMemoryFavourite,
      reactToMemory,
      addMemoryNote,
      addClipComment,
      addLetter,
      openLetter,
      addPlan,
      advancePlanStage,
      togglePlanCalendar,
      toggleImportantDate,
      addMusicCard,
      addGratitudeNote,
      addBucketItem,
      graduateBucketToPlan,
      addFutureGoal,
      toggleGoalStep,
      addGoalStep,
      addGoalEncouragement,
      updateGoalSavings,
      setGoalStatus,
      saveGoalToMemories,
      graduateGoalToPlan,
      addVisionBoardItem,
      updateNotifications,
      updatePrivacy,
      updateAppLock,
      updatePersonalization,
      updateOwnProfile,
      updateSharedSettings,
      setThemePreference,
      revokeDevice,
      setViewer,
      toggleOfflinePreview,
      toggleQuietPause,
      setDisconnected,
      clearExamples,
      restoreExamples,
      pinDemoMessage,
      updateDemoPin,
      unpinDemoPin,
      reactDemoPin,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo must be used inside DemoProvider");
  return context;
}
