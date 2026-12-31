import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    createdAt: v.number(),
  }),

  profiles: defineTable({
    userId: v.id("users"),
    displayName: v.string(),
    nickname: v.optional(v.string()),
    bio: v.optional(v.string()),
    birthday: v.optional(v.string()),
    favoriteColor: v.optional(v.string()),
    moodText: v.optional(v.string()),
    avatarR2Key: v.optional(v.string()),
    timezone: v.string(), // e.g. "Asia/Kolkata"
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  spaces: defineTable({
    name: v.string(),
    status: v.union(v.literal("active"), v.literal("paused"), v.literal("disconnected")),
    pausedByUserId: v.optional(v.id("users")),
    disconnectedAt: v.optional(v.number()),
    coverR2Key: v.optional(v.string()),
    daysStartDate: v.optional(v.string()), // YYYY-MM-DD, defaults to 2026-06-29
    welcomeTitle: v.optional(v.string()),
    welcomeBody: v.optional(v.string()),
    welcomePhotoR2Key: v.optional(v.string()),
    welcomeSeenByUserIds: v.optional(v.array(v.id("users"))),
    milestonePopupsSeen: v.optional(v.array(v.string())),
    moodWeatherMood: v.optional(
      v.union(
        v.literal("sunny"),
        v.literal("calm"),
        v.literal("rain"),
        v.literal("sparkles"),
        v.literal("rose"),
      ),
    ),
    moodWeatherAuthorId: v.optional(v.id("users")),
    moodWeatherExpiresAt: v.optional(v.number()),
    lastEditedByName: v.optional(v.string()),
    lastEditedAt: v.optional(v.number()),
    customTags: v.optional(v.array(v.string())),
    partnerPreset: v.optional(
      v.object({
        displayName: v.optional(v.string()),
        nickname: v.optional(v.string()),
        bio: v.optional(v.string()),
        birthday: v.optional(v.string()),
        favoriteColor: v.optional(v.string()),
        avatarR2Key: v.optional(v.string()),
        updatedAt: v.number(),
      }),
    ),
    createdBy: v.id("users"),
    createdAt: v.number(),
  }).index("by_created_by", ["createdBy"]),

  // Server-enforced hard maximum of 2 active members per spaceId.
  spaceMembers: defineTable({
    spaceId: v.id("spaces"),
    userId: v.id("users"),
    role: v.union(v.literal("creator"), v.literal("partner")),
    state: v.union(v.literal("active"), v.literal("left"), v.literal("revoked")),
    joinedAt: v.number(),
  })
    .index("by_space", ["spaceId"])
    .index("by_space_state", ["spaceId", "state"])
    .index("by_user", ["userId"])
    .index("by_space_user", ["spaceId", "userId"]),

  // Single-use, expiring, revocable invite hashes. Raw invite codes are NEVER stored.
  invitations: defineTable({
    spaceId: v.id("spaces"),
    tokenHash: v.string(),
    expiresAt: v.number(),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("revoked"),
      v.literal("expired"),
    ),
    createdBy: v.id("users"),
    acceptedBy: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_space", ["spaceId"])
    .index("by_token_hash", ["tokenHash"]),

  dailyQuestions: defineTable({
    spaceId: v.id("spaces"),
    dateKey: v.string(), // YYYY-MM-DD in space timezone
    category: v.union(
      v.literal("thoughtful"),
      v.literal("memory"),
      v.literal("appreciation"),
      v.literal("fun"),
      v.literal("future"),
    ),
    prompt: v.string(),
    authorId: v.optional(v.id("users")),
    isCustom: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_space_date", ["spaceId", "dateKey"])
    .index("by_space_created", ["spaceId", "createdAt"]),

  dailyAnswers: defineTable({
    spaceId: v.id("spaces"),
    questionId: v.id("dailyQuestions"),
    authorId: v.id("users"),
    body: v.string(),
    // Strictly private to authorId; never returned to the other member.
    privateMood: v.optional(v.string()),
    photoR2Key: v.optional(v.string()),
    skipped: v.boolean(),
    revealedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_question", ["questionId"])
    .index("by_question_author", ["questionId", "authorId"])
    .index("by_space_revealed", ["spaceId", "revealedAt"])
    .searchIndex("search_body", {
      searchField: "body",
      filterFields: ["spaceId"],
    }),

  dailyAnswerReactions: defineTable({
    spaceId: v.id("spaces"),
    questionId: v.id("dailyQuestions"),
    userId: v.id("users"),
    reaction: v.string(),
    createdAt: v.number(),
  })
    .index("by_question", ["questionId"])
    .index("by_question_user", ["questionId", "userId"]),

  littleWindows: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    kind: v.union(v.literal("photo"), v.literal("clip"), v.literal("voice"), v.literal("note")),
    caption: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    blurhash: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    bytes: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    savedToMemoryId: v.optional(v.id("memories")),
    reactionByUserIds: v.optional(v.array(v.id("users"))),
    createdAt: v.number(),
  })
    .index("by_space_author", ["spaceId", "authorId"])
    .index("by_space_created", ["spaceId", "createdAt"])
    .index("by_expires", ["expiresAt"]),

  // Used strictly for gentle rate-limiting; never exposed as counts/streaks.
  pings: defineTable({
    spaceId: v.id("spaces"),
    senderId: v.id("users"),
    createdAt: v.number(),
  }).index("by_space_sender_created", ["spaceId", "senderId", "createdAt"]),

  heartbeatStates: defineTable({
    spaceId: v.id("spaces"),
    userId: v.id("users"),
    holding: v.boolean(),
    startedAt: v.optional(v.number()),
    lastPulseAt: v.number(),
    pausedByMe: v.optional(v.boolean()),
    lastNotifiedAt: v.optional(v.number()),
  })
    .index("by_space", ["spaceId"])
    .index("by_space_user", ["spaceId", "userId"]),

  heartbeatMoments: defineTable({
    spaceId: v.id("spaces"),
    senderId: v.id("users"),
    durationMs: v.number(),
    togetherMerge: v.boolean(),
    dateIso: v.string(),
    createdAt: v.number(),
  })
    .index("by_space_created", ["spaceId", "createdAt"])
    .index("by_space_date", ["spaceId", "dateIso"]),

  presence: defineTable({
    spaceId: v.id("spaces"),
    userId: v.id("users"),
    status: v.union(
      v.literal("Available"),
      v.literal("Up for a call"),
      v.literal("Busy"),
      v.literal("Sleeping"),
      v.literal("Hidden"),
    ),
    note: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    hidden: v.boolean(),
    typingUntil: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_space_user", ["spaceId", "userId"])
    .index("by_expires", ["expiresAt"]),

  messages: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    clientId: v.string(), // For offline-queue idempotency & de-duplication
    type: v.union(
      v.literal("text"),
      v.literal("photo"),
      v.literal("video"),
      v.literal("file"),
      v.literal("voice"),
      v.literal("rich_card"),
      v.literal("call_event"),
    ),
    body: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    bytes: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    waveform: v.optional(v.array(v.number())),
    cardRef: v.optional(
      v.object({
        kind: v.string(),
        title: v.string(),
        subtitle: v.string(),
        route: v.string(),
      }),
    ),
    replyToId: v.optional(v.id("messages")),
    replyPreviewBody: v.optional(v.string()),
    replyPreviewAuthorId: v.optional(v.id("users")),
    reactionsSummary: v.optional(
      v.array(
        v.object({
          userId: v.id("users"),
          reaction: v.string(),
        }),
      ),
    ),
    pinned: v.boolean(),
    editedAt: v.optional(v.number()),
    deletedForUserIds: v.optional(v.array(v.id("users"))),
    deletedForBoth: v.optional(v.boolean()),
    deliveredAt: v.optional(v.number()),
    seenAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_space_created", ["spaceId", "createdAt"])
    .index("by_space_client_id", ["spaceId", "clientId"])
    .index("by_space_pinned", ["spaceId", "pinned"])
    .index("by_reply", ["replyToId"])
    .searchIndex("search_body", {
      searchField: "body",
      filterFields: ["spaceId"],
    }),

  messageReactions: defineTable({
    spaceId: v.id("spaces"),
    messageId: v.id("messages"),
    userId: v.id("users"),
    reaction: v.string(),
    createdAt: v.number(),
  })
    .index("by_message", ["messageId"])
    .index("by_message_user", ["messageId", "userId"]),

  calls: defineTable({
    spaceId: v.id("spaces"),
    callerId: v.id("users"),
    calleeId: v.id("users"),
    kind: v.union(v.literal("audio"), v.literal("video")),
    status: v.union(
      v.literal("ringing"),
      v.literal("connecting"),
      v.literal("connected"),
      v.literal("ended"),
      v.literal("missed"),
      v.literal("declined"),
      v.literal("failed"),
    ),
    offerSdp: v.optional(v.string()),
    answerSdp: v.optional(v.string()),
    iceCandidates: v.optional(
      v.array(
        v.object({
          fromUserId: v.id("users"),
          candidate: v.string(),
          createdAt: v.number(),
        }),
      ),
    ),
    startedAt: v.number(),
    endedAt: v.optional(v.number()),
    durationSec: v.optional(v.number()),
  })
    .index("by_space_started", ["spaceId", "startedAt"])
    .index("by_space_status", ["spaceId", "status"]),

  clips: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    r2Key: v.string(),
    posterR2Key: v.string(),
    blurhash: v.optional(v.string()),
    mimeType: v.string(),
    bytes: v.number(),
    durationSec: v.number(),
    width: v.number(),
    height: v.number(),
    caption: v.string(),
    tags: v.array(v.string()),
    collectionId: v.optional(v.id("collections")),
    lovedByUserIds: v.optional(v.array(v.id("users"))),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  clipComments: defineTable({
    spaceId: v.id("spaces"),
    clipId: v.id("clips"),
    authorId: v.id("users"),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_clip_created", ["clipId", "createdAt"]),

  memories: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    kind: v.union(v.literal("photo"), v.literal("clip"), v.literal("note"), v.literal("link")),
    title: v.string(),
    caption: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    blurhash: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    bytes: v.optional(v.number()),
    takenAt: v.number(),
    dateKey: v.string(), // MM-DD for On This Day
    placeLabel: v.optional(v.string()),
    tags: v.array(v.string()),
    collectionId: v.optional(v.id("collections")),
    isFavourite: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_space_taken", ["spaceId", "takenAt"])
    .index("by_space_date_key", ["spaceId", "dateKey"])
    .index("by_space_collection", ["spaceId", "collectionId"])
    .index("by_space_favourite", ["spaceId", "isFavourite"])
    .searchIndex("search_caption", {
      searchField: "caption",
      filterFields: ["spaceId"],
    }),

  collections: defineTable({
    spaceId: v.id("spaces"),
    title: v.string(),
    kind: v.union(v.literal("trips"), v.literal("celebrations"), v.literal("everyday"), v.literal("custom")),
    coverR2Key: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  memoryReactions: defineTable({
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
    userId: v.id("users"),
    reaction: v.string(),
    createdAt: v.number(),
  })
    .index("by_memory", ["memoryId"])
    .index("by_memory_user", ["memoryId", "userId"]),

  memoryComments: defineTable({
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
    authorId: v.id("users"),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_memory_created", ["memoryId", "createdAt"]),

  // Sealed letters leak NOTHING (no title/body/media) until status === "opened" && unlockAt <= now.
  letters: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    recipientId: v.id("users"),
    kind: v.union(v.literal("letter"), v.literal("secret_drop"), v.literal("time_capsule")),
    title: v.string(),
    body: v.string(),
    mediaR2Keys: v.optional(v.array(v.string())),
    unlockAt: v.number(),
    timezone: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("sealed"),
      v.literal("opened"),
      v.literal("cancelled"),
    ),
    openedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_space_status_unlock", ["spaceId", "status", "unlockAt"])
    .index("by_space_author", ["spaceId", "authorId"])
    .index("by_status_unlock", ["status", "unlockAt"])
    .searchIndex("search_body", {
      searchField: "body",
      filterFields: ["spaceId", "status"],
    }),

  plans: defineTable({
    spaceId: v.id("spaces"),
    createdBy: v.id("users"),
    title: v.string(),
    notes: v.string(),
    startsAt: v.optional(v.number()),
    placeLabel: v.optional(v.string()),
    stage: v.union(v.literal("idea"), v.literal("planned"), v.literal("done"), v.literal("cancelled")),
    importantDate: v.optional(v.boolean()),
    reminderSentAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_space_stage", ["spaceId", "stage"])
    .index("by_space_starts", ["spaceId", "startsAt"])
    .index("by_stage_starts", ["stage", "startsAt"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["spaceId"],
    }),

  musicItems: defineTable({
    spaceId: v.id("spaces"),
    addedBy: v.id("users"),
    title: v.string(),
    artist: v.string(),
    album: v.optional(v.string()),
    platform: v.union(v.literal("Spotify"), v.literal("Apple Music"), v.literal("YouTube Music")),
    url: v.string(),
    note: v.string(),
    listName: v.string(),
    createdAt: v.number(),
  })
    .index("by_space_created", ["spaceId", "createdAt"])
    .index("by_space_list", ["spaceId", "listName"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["spaceId"],
    }),

  imports: defineTable({
    spaceId: v.id("spaces"),
    sharedBy: v.id("users"),
    url: v.string(),
    title: v.string(),
    note: v.string(),
    destination: v.union(v.literal("chat"), v.literal("music"), v.literal("memories")),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  games: defineTable({
    spaceId: v.id("spaces"),
    kind: v.string(),
    prompt: v.string(),
    options: v.optional(v.array(v.string())),
    authorId: v.optional(v.id("users")),
    createdAt: v.number(),
  }).index("by_space_kind", ["spaceId", "kind"]),

  gameSessions: defineTable({
    spaceId: v.id("spaces"),
    gameId: v.id("games"),
    state: v.union(v.literal("waiting"), v.literal("revealed"), v.literal("paused"), v.literal("completed")),
    answers: v.array(
      v.object({
        userId: v.id("users"),
        body: v.string(),
        submittedAt: v.number(),
      }),
    ),
    revealedAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  gratitude: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    body: v.string(),
    isFavourite: v.boolean(),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  bucketList: defineTable({
    spaceId: v.id("spaces"),
    addedBy: v.id("users"),
    title: v.string(),
    horizon: v.union(v.literal("Someday"), v.literal("This year"), v.literal("Our future")),
    note: v.string(),
    status: v.union(v.literal("wish"), v.literal("planned"), v.literal("done"), v.literal("let_go")),
    planId: v.optional(v.id("plans")),
    memoryId: v.optional(v.id("memories")),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  futureGoals: defineTable({
    spaceId: v.id("spaces"),
    ownerId: v.id("users"),
    title: v.string(),
    category: v.string(),
    horizon: v.union(
      v.literal("This year"),
      v.literal("Someday"),
      v.literal("5 years"),
      v.literal("10 years"),
    ),
    kind: v.union(v.literal("shared"), v.literal("personal")),
    supportVisibility: v.union(v.literal("shared"), v.literal("private")),
    targetDate: v.optional(v.string()),
    savingsTargetManual: v.optional(v.number()),
    savingsSavedManual: v.optional(v.number()),
    status: v.union(
      v.literal("active"),
      v.literal("resting"),
      v.literal("completed"),
      v.literal("let_go"),
    ),
    note: v.string(),
    savedMemoryId: v.optional(v.id("memories")),
    graduatedPlanId: v.optional(v.id("plans")),
    createdAt: v.number(),
  })
    .index("by_space_horizon", ["spaceId", "horizon"])
    .index("by_space_status", ["spaceId", "status"]),

  futureSteps: defineTable({
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
    title: v.string(),
    ownerLabel: v.union(v.literal("Manthan"), v.literal("Saee"), v.literal("Us")),
    optionalDate: v.optional(v.string()),
    doneAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_goal_created", ["goalId", "createdAt"]),

  dreamBoard: defineTable({
    spaceId: v.id("spaces"),
    addedBy: v.id("users"),
    title: v.string(),
    note: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    linkUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  importantDates: defineTable({
    spaceId: v.id("spaces"),
    createdBy: v.id("users"),
    title: v.string(),
    dateIso: v.string(),
    enabled: v.boolean(),
    createdAt: v.number(),
  }).index("by_space", ["spaceId"]),

  goalEncouragements: defineTable({
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
    authorId: v.id("users"),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_goal_created", ["goalId", "createdAt"]),

  yearReviews: defineTable({
    spaceId: v.id("spaces"),
    year: v.number(),
    optedInUserIds: v.array(v.id("users")),
    excludedIds: v.array(v.string()),
    finalisedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_space_year", ["spaceId", "year"]),

  deviceSessions: defineTable({
    userId: v.id("users"),
    spaceId: v.optional(v.id("spaces")),
    deviceId: v.string(),
    deviceName: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android"), v.literal("web")),
    lastActiveAt: v.number(),
    revokedAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_space", ["spaceId"])
    .index("by_user_device", ["userId", "deviceId"]),

  notifications: defineTable({
    spaceId: v.id("spaces"),
    recipientId: v.id("users"),
    category: v.string(),
    // Always generic by default; never contains sealed/private content.
    genericTitle: v.string(),
    genericBody: v.string(),
    targetRoute: v.string(),
    readAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_recipient_created", ["recipientId", "createdAt"]),

  pushTokens: defineTable({
    userId: v.id("users"),
    spaceId: v.optional(v.id("spaces")),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android"), v.literal("web")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_token", ["token"]),

  pushSubscriptions: defineTable({
    userId: v.id("users"),
    spaceId: v.optional(v.id("spaces")),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgent: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_endpoint", ["endpoint"]),

  preferences: defineTable({
    spaceId: v.id("spaces"),
    userId: v.id("users"),
    timezone: v.string(), // Default "Asia/Kolkata"
    readReceiptsEnabled: v.boolean(),
    typingIndicatorEnabled: v.boolean(),
    keepOriginalQuality: v.boolean(),
    dailyQuestionReminder: v.boolean(),
    dailyQuestionHour: v.number(), // 20 = 8pm IST
    quietHoursStartHour: v.number(), // 22 = 10:30pm/10pm
    quietHoursEndHour: v.number(), // 8 = 8am
    lockScreenGenericOnly: v.boolean(),
    littleWindowUpdates: v.boolean(),
    thinkingOfYouPing: v.boolean(),
    letterUnlocks: v.boolean(),
    importantDates: v.boolean(),
    callsBreakQuietHours: v.boolean(),
    goalEncouragements: v.boolean(),
    dailyReminderLastDateKey: v.optional(v.string()),
    appLockEnabled: v.optional(v.boolean()),
    appLockPinHash: v.optional(v.string()),
    appLockTiming: v.optional(v.union(v.literal("immediately"), v.literal("1m"), v.literal("1h"))),
    widgetShowPhotoWhenLocked: v.optional(v.boolean()),
    accentPreference: v.optional(v.union(v.literal("marigold"), v.literal("rose"))),
    themePreference: v.optional(v.union(v.literal("light"), v.literal("dark"), v.literal("auto"))),
    sharedSong: v.optional(v.string()),
    autoRotateLittleWindow: v.optional(v.boolean()),
    soundsEnabled: v.optional(v.boolean()),
    hapticsEnabled: v.optional(v.boolean()),
    soundVolume: v.optional(v.number()),
    weatherOverride: v.optional(
      v.union(
        v.literal("auto"),
        v.literal("morning"),
        v.literal("afternoon"),
        v.literal("evening"),
        v.literal("night"),
      ),
    ),
    seasonTheme: v.optional(
      v.union(v.literal("auto"), v.literal("monsoon"), v.literal("winter"), v.literal("spring")),
    ),
    festivalGreetingsEnabled: v.optional(v.boolean()),
    lastSeenChatAt: v.optional(v.number()),
    lastViewedDaysAt: v.optional(v.number()),
    lastViewedMemoriesAt: v.optional(v.number()),
    lastViewedUsAt: v.optional(v.number()),
    lastViewedHomePinAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_user_space", ["userId", "spaceId"]),

  exports: defineTable({
    spaceId: v.id("spaces"),
    requestedBy: v.optional(v.id("users")),
    bucket: v.string(),
    r2Key: v.string(),
    status: v.union(v.literal("ready"), v.literal("failed")),
    bytes: v.number(),
    expiresAt: v.number(),
    createdAt: v.number(),
  }).index("by_space_created", ["spaceId", "createdAt"]),

  rateLimits: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
  }).index("by_key", ["key"]),

  surprisePopups: defineTable({
    spaceId: v.id("spaces"),
    createdBy: v.id("users"),
    targetRole: v.optional(v.union(v.literal("partner"), v.literal("creator"), v.literal("both"))),
    scheduledDateIso: v.string(), // YYYY-MM-DD
    title: v.string(),
    message: v.string(),
    photoR2Key: v.optional(v.string()),
    shownToUserIds: v.array(v.id("users")),
    createdAt: v.number(),
  }).index("by_space_date", ["spaceId", "scheduledDateIso"]),

  doodles: defineTable({
    spaceId: v.id("spaces"),
    title: v.string(),
    prompt: v.string(),
    backgroundR2Key: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("saved")),
    clearConfirmedBy: v.array(v.id("users")),
    savedMemoryId: v.optional(v.id("memories")),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_space_updated", ["spaceId", "updatedAt"]),

  doodleStrokes: defineTable({
    spaceId: v.id("spaces"),
    doodleId: v.id("doodles"),
    authorId: v.id("users"),
    color: v.string(),
    width: v.number(),
    isEraser: v.boolean(),
    points: v.array(v.object({ x: v.number(), y: v.number() })),
    sticker: v.optional(
      v.object({
        emoji: v.string(),
        x: v.number(),
        y: v.number(),
      }),
    ),
    createdAt: v.number(),
  }).index("by_doodle_created", ["doodleId", "createdAt"]),

  doodleCursors: defineTable({
    spaceId: v.id("spaces"),
    doodleId: v.id("doodles"),
    userId: v.id("users"),
    x: v.number(),
    y: v.number(),
    active: v.boolean(),
    updatedAt: v.number(),
  }).index("by_doodle_user", ["doodleId", "userId"]),

  diaryEntries: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    kind: v.union(
      v.literal("photo"),
      v.literal("clip"),
      v.literal("voice"),
      v.literal("text"),
      v.literal("doodle"),
      v.literal("ticket"),
      v.literal("note"),
    ),
    title: v.string(),
    caption: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    voiceR2Key: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    sticker: v.optional(v.string()),
    lovedByUserIds: v.optional(v.array(v.id("users"))),
    moodWeather: v.optional(v.string()),
    placeLabel: v.optional(v.string()),
    tags: v.array(v.string()),
    dateIso: v.string(), // YYYY-MM-DD
    createdAt: v.number(),
  })
    .index("by_space_date", ["spaceId", "dateIso"])
    .index("by_space_created", ["spaceId", "createdAt"]),

  homePins: defineTable({
    spaceId: v.id("spaces"),
    authorId: v.id("users"),
    body: v.string(),
    occasion: v.union(v.literal("note"), v.literal("birthday"), v.literal("anniversary")),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    voiceR2Key: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    showFromAt: v.number(),
    expiresAt: v.optional(v.number()),
    status: v.union(v.literal("active"), v.literal("archived")),
    lovedByUserIds: v.array(v.id("users")),
    notifiedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_space_status_show", ["spaceId", "status", "showFromAt"])
    .index("by_space_created", ["spaceId", "createdAt"]),

  usageBudgets: defineTable({
    monthKey: v.string(),
    totalEstimatedBytes: v.number(),
    opsCount: v.number(),
    updatedAt: v.number(),
  }).index("by_month", ["monthKey"]),
});
