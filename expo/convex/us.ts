import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { getMonthlyIoState } from "./lib/ioBudget";
import { assertSpaceObjectKey } from "./lib/r2";
import { checkRateLimit, formatDateKey, getPartnerUserId, requireMember, sanitizeLetterForMember } from "./lib/security";

const DIRECT_BADGE_CATS = new Set(["message", "ping", "call", "heartbeat", "letter_unlock", "memory", "clip"]);

// --- HOME SUMMARY (Ultra-lean global pulse: only tab badges, unread dot/count, & top alert payload) ---
export const getHomeSummary = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();

    const myPrefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const todayDateKey = formatDateKey(now, myPrefs?.timezone || "Asia/Kolkata");

    const [
      latestMemory,
      latestClip,
      recentNotifs,
      recentMessages,
      todayQuestion,
      latestPin,
      heartbeatStates,
    ] = await Promise.all([
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).order("desc").first(),
      ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").first(),
      ctx.db.query("notifications").withIndex("by_recipient_created", (q) => q.eq("recipientId", userId)).order("desc").take(8),
      ctx.db.query("messages").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(8),
      ctx.db.query("dailyQuestions").withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId).eq("dateKey", todayDateKey)).unique(),
      ctx.db.query("homePins").withIndex("by_space_status_show", (q) => q.eq("spaceId", args.spaceId).eq("status", "active").lte("showFromAt", now)).order("desc").first(),
      ctx.db.query("heartbeatStates").withIndex("by_space", (q) => q.eq("spaceId", args.spaceId)).take(2),
    ]);

    const todayAnswers = todayQuestion
      ? await ctx.db
          .query("dailyAnswers")
          .withIndex("by_question", (q) => q.eq("questionId", todayQuestion._id))
          .take(2)
      : [];

    const chatCutoff = myPrefs?.lastSeenChatAt ?? 0;
    const unreadChatCount = recentMessages.filter(
      (m) =>
        m.authorId !== userId &&
        !m.seenAt &&
        m.createdAt > chatCutoff &&
        !m.deletedForBoth &&
        !(m.deletedForUserIds ?? []).includes(userId),
    ).length;

    const partnerDayAnswer = todayAnswers.find((a) => a.authorId !== userId && !a.skipped) ?? null;
    const myDayAnswer = todayAnswers.find((a) => a.authorId === userId) ?? null;
    const partnerHeart = heartbeatStates.find((h) => h.userId !== userId) ?? null;
    const myHeart = heartbeatStates.find((h) => h.userId === userId) ?? null;
    const daysCutoff = myPrefs?.lastViewedDaysAt ?? 0;
    const partnerHeartbeatLive = Boolean(
      !myHeart?.pausedByMe &&
        ((partnerHeart?.holding && now - partnerHeart.lastPulseAt <= 25_000) ||
          (partnerHeart && partnerHeart.lastPulseAt > daysCutoff)),
    );
    const daysBadge = Boolean(
      partnerHeartbeatLive ||
        (partnerDayAnswer && (!myDayAnswer || partnerDayAnswer.updatedAt > daysCutoff)),
    );

    const memoriesCutoff = myPrefs?.lastViewedMemoriesAt ?? 0;
    const memoriesBadge = Boolean(
      (latestMemory && latestMemory.authorId !== userId && latestMemory.createdAt > memoriesCutoff) ||
        (latestClip && latestClip.authorId !== userId && latestClip.createdAt > memoriesCutoff),
    );

    const usCutoff = myPrefs?.lastViewedUsAt ?? 0;
    const hasNewUsNotif = recentNotifs.some(
      (n) =>
        !n.readAt &&
        (n.category === "letter_unlock" ||
          n.category === "plan_reminder" ||
          n.category === "goal_encouragement") &&
        n.createdAt > usCutoff,
    );
    const usBadge = hasNewUsNotif;

    const homePinCutoff = myPrefs?.lastViewedHomePinAt ?? 0;
    const homeBadge = Boolean(
      latestPin &&
        latestPin.authorId !== userId &&
        (!latestPin.expiresAt || latestPin.expiresAt > now) &&
        latestPin.updatedAt > homePinCutoff,
    );

    const newestMsg = recentMessages[0] ?? null;
    const latestIncomingMessage =
      newestMsg && !newestMsg.deletedForBoth && !(newestMsg.deletedForUserIds ?? []).includes(userId)
        ? {
            _id: newestMsg._id,
            authorId: newestMsg.authorId,
            type: newestMsg.type,
            body: newestMsg.body,
            createdAt: newestMsg.createdAt,
            seenAt: newestMsg.seenAt,
          }
        : null;

    const unreadAlert = recentNotifs.find(
      (n) => !n.readAt && n.category !== "message" && n.category !== "call",
    );
    const directBadgeCount = recentNotifs.filter(
      (n) => !n.readAt && DIRECT_BADGE_CATS.has(n.category),
    ).length;

    return {
      latestClip,
      hasNewNotification: recentNotifs.some((n) => !n.readAt),
      directBadgeCount,
      latestIncomingMessage,
      latestUnreadNotification: unreadAlert
        ? {
            _id: unreadAlert._id,
            category: unreadAlert.category,
            genericBody: unreadAlert.genericBody,
            targetRoute: unreadAlert.targetRoute,
            createdAt: unreadAlert.createdAt,
          }
        : null,
      unreadChatCount,
      tabBadges: {
        home: homeBadge,
        days: daysBadge,
        chat: unreadChatCount,
        memories: memoriesBadge,
        us: usBadge,
      },
      counts: {
        letters: 0,
        goals: 0,
        plans: 0,
        music: 0,
        gratitude: 0,
        bucket: 0,
      },
    };
  },
});

// Subscribed ONLY on HomeScreen so Chat/Memories updates never trigger heavy Home feed scans globally.
export const getHomeFeed = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();
    const monthDayKey = new Date(now).toISOString().slice(5, 10);

    const [plans, onThisDay, latestMemory, latestClip, letters, goals] = await Promise.all([
      ctx.db.query("plans").withIndex("by_space_starts", (q) => q.eq("spaceId", args.spaceId)).order("asc").take(4),
      ctx.db.query("memories").withIndex("by_space_date_key", (q) => q.eq("spaceId", args.spaceId).eq("dateKey", monthDayKey)).take(1),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).order("desc").first(),
      ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").first(),
      ctx.db.query("letters").withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(4),
      ctx.db.query("futureGoals").withIndex("by_space_status", (q) => q.eq("spaceId", args.spaceId).eq("status", "active")).take(4),
    ]);

    const safeLetters = letters
      .filter((l) => l.status !== "cancelled")
      .map((l) => sanitizeLetterForMember(l, userId, now))
      .filter((l): l is NonNullable<typeof l> => l !== null);
    const visibleGoals = goals.filter(
      (g) => g.kind === "shared" || g.supportVisibility === "shared" || g.ownerId === userId,
    );

    return {
      nextPlan: plans.find((p) => p.stage !== "done" && p.stage !== "cancelled") ?? null,
      resurfacedMemory: onThisDay[0] ?? latestMemory ?? null,
      latestClip,
      featuredLetter: safeLetters.find((l) => l.status === "opened" || l.status === "sealed") ?? null,
      featuredGoal: visibleGoals[0] ?? null,
    };
  },
});

export const getMonthlyIoUsage = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    return getMonthlyIoState(ctx);
  },
});

export const getUsageAndLimitsSummary = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const [io, mems, clips, msgs, windows, diaryRows] = await Promise.all([
      getMonthlyIoState(ctx),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).take(250),
      ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(100),
      ctx.db.query("messages").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(250),
      ctx.db.query("littleWindows").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(50),
      ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
    ]);

    const r2BytesStored =
      mems.reduce((sum, m) => sum + (m.bytes ?? 0), 0) +
      clips.reduce((sum, c) => sum + (c.bytes ?? 0), 0) +
      msgs.reduce((sum, m) => sum + (m.bytes ?? 0), 0) +
      windows.reduce((sum, w) => sum + (w.bytes ?? 0), 0);

    // Conservative text/metadata estimate per row in Convex DB (~550 bytes avg doc + index overhead).
    const sampledDocCount = mems.length + clips.length + msgs.length + windows.length + diaryRows.length;
    const estimatedConvexDbKb = Math.max(12, Math.round((sampledDocCount * 620) / 1024));

    const r2CapBytes = 10 * 1024 * 1024 * 1024; // 10 GB Cloudflare R2 free tier
    const avgCompressedPhotoBytes = 75 * 1024; // ~75 KB target compressed WebP + thumb
    const estimatedRemainingPhotos = Math.max(
      0,
      Math.floor((r2CapBytes - r2BytesStored) / avgCompressedPhotoBytes),
    );

    return {
      convex: {
        monthlyIoBytes: io.totalBytes,
        monthlyIoCapBytes: io.hardCapBytes,
        monthlyIoPct: Math.min(100, Math.round((io.totalBytes / io.hardCapBytes) * 100)),
        estimatedDbKb: estimatedConvexDbKb,
        dbCapKb: 500 * 1024,
        isSoftThrottled: io.isSoftThrottled,
        isHardCapped: io.isHardCapped,
      },
      r2: {
        bytesStored: r2BytesStored,
        capBytes: r2CapBytes,
        pctUsed: Math.min(100, Number(((r2BytesStored / r2CapBytes) * 100).toFixed(2))),
        estimatedRemainingPhotos,
        photoCount: mems.length + msgs.filter((m) => m.type === "photo").length,
        clipCount: clips.length,
      },
    };
  },
});

// Scoped counts loaded ONLY on the Us hub & Export screens so everyday Chat/Home updates don't re-read Music/Gratitude/Bucket tables.
export const getUsCounts = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();
    const [plans, letters, goals, music, gratitude, bucket] = await Promise.all([
      ctx.db.query("plans").withIndex("by_space_stage", (q) => q.eq("spaceId", args.spaceId)).take(50),
      ctx.db.query("letters").withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId)).take(50),
      ctx.db.query("futureGoals").withIndex("by_space_status", (q) => q.eq("spaceId", args.spaceId).eq("status", "active")).take(50),
      ctx.db.query("musicItems").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(50),
      ctx.db.query("gratitude").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(50),
      ctx.db.query("bucketList").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(50),
    ]);
    const safeLetters = letters
      .filter((l) => l.status !== "cancelled")
      .map((l) => sanitizeLetterForMember(l, userId, now))
      .filter((l): l is NonNullable<typeof l> => l !== null);
    const visibleGoals = goals.filter(
      (g) => g.kind === "shared" || g.supportVisibility === "shared" || g.ownerId === userId,
    );
    return {
      letters: safeLetters.length,
      goals: visibleGoals.length,
      plans: plans.length,
      music: music.length,
      gratitude: gratitude.length,
      bucket: bucket.length,
    };
  },
});

export const markTabViewed = mutation({
  args: {
    spaceId: v.id("spaces"),
    tab: v.union(
      v.literal("home"),
      v.literal("days"),
      v.literal("chat"),
      v.literal("memories"),
      v.literal("us"),
    ),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const existing = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();

    const fieldPatch =
      args.tab === "chat"
        ? { lastSeenChatAt: now }
        : args.tab === "days"
          ? { lastViewedDaysAt: now }
          : args.tab === "memories"
            ? { lastViewedMemoriesAt: now }
            : args.tab === "us"
              ? { lastViewedUsAt: now }
              : { lastViewedHomePinAt: now };

    if (existing) {
      await ctx.db.patch(existing._id, { ...fieldPatch, updatedAt: now });
    } else {
      await ctx.db.insert("preferences", {
        spaceId: args.spaceId,
        userId,
        timezone: "Asia/Kolkata",
        readReceiptsEnabled: true,
        typingIndicatorEnabled: true,
        keepOriginalQuality: false,
        dailyQuestionReminder: true,
        dailyQuestionHour: 20,
        quietHoursStartHour: 0,
        quietHoursEndHour: 0,
        lockScreenGenericOnly: true,
        littleWindowUpdates: true,
        thinkingOfYouPing: true,
        letterUnlocks: true,
        importantDates: true,
        callsBreakQuietHours: true,
        goalEncouragements: true,
        ...fieldPatch,
        updatedAt: now,
      });
    }

    // Clear unread notification records associated with the tab just opened.
    const catSet =
      args.tab === "chat"
        ? new Set(["message"])
        : args.tab === "days"
          ? new Set(["daily_question"])
          : args.tab === "memories"
            ? new Set(["memory", "clip"])
            : args.tab === "us"
              ? new Set(["letter_unlock", "plan_reminder", "goal_encouragement"])
              : new Set(["pin"]);

    const recent = await ctx.db
      .query("notifications")
      .withIndex("by_recipient_created", (q) => q.eq("recipientId", userId))
      .order("desc")
      .take(40);
    for (const n of recent) {
      if (n.spaceId === args.spaceId && !n.readAt && catSet.has(n.category)) {
        await ctx.db.patch(n._id, { readAt: now });
      }
    }
    return { viewedAt: now };
  },
});

export const getWidgetSnapshot = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();

    const [space, prefs, windows, plans, letters, importantDates, homePins] = await Promise.all([
      ctx.db.get(args.spaceId),
      ctx.db
        .query("preferences")
        .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
        .unique(),
      ctx.db
        .query("littleWindows")
        .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .take(8),
      ctx.db
        .query("plans")
        .withIndex("by_space_starts", (q) => q.eq("spaceId", args.spaceId))
        .order("asc")
        .take(8),
      ctx.db
        .query("letters")
        .withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .take(8),
      ctx.db
        .query("importantDates")
        .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
        .take(10),
      ctx.db
        .query("homePins")
        .withIndex("by_space_status_show", (q) =>
          q.eq("spaceId", args.spaceId).eq("status", "active").lte("showFromAt", now),
        )
        .order("desc")
        .take(4),
    ]);

    const lockRedacted = Boolean(prefs?.appLockEnabled && !prefs?.widgetShowPhotoWhenLocked);
    const activePartnerWin = windows.find(
      (w) => w.authorId !== userId && (!w.expiresAt || w.expiresAt > now),
    );
    const activeHomePin = homePins.find((p) => !p.expiresAt || p.expiresAt > now) ?? null;
    const nextPlan = plans.find((p) => p.stage !== "done" && p.stage !== "cancelled") ?? null;
    const nextLetter = letters
      .map((l) => sanitizeLetterForMember(l, userId, now))
      .find((l) => l && l.status === "sealed");

    return {
      lockRedacted,
      daysStartDate: space?.daysStartDate ?? "2026-06-29",
      moodWeather:
        space?.moodWeatherMood && space.moodWeatherExpiresAt && space.moodWeatherExpiresAt > now
          ? {
              mood: space.moodWeatherMood,
              expiresAt: space.moodWeatherExpiresAt,
              authorId: space.moodWeatherAuthorId,
            }
          : null,
      partnerWindow: lockRedacted
        ? null
        : activePartnerWin
          ? {
              _id: activePartnerWin._id,
              caption: activePartnerWin.caption,
              r2Key: activePartnerWin.r2Key,
              thumbR2Key: activePartnerWin.thumbR2Key,
              createdAt: activePartnerWin.createdAt,
              lovedByMe: (activePartnerWin.reactionByUserIds ?? []).includes(userId),
            }
          : null,
      pinnedMessage: lockRedacted
        ? null
        : activeHomePin
          ? {
              _id: activeHomePin._id,
              authorId: activeHomePin.authorId,
              body: activeHomePin.body,
              occasion: activeHomePin.occasion,
              createdAt: activeHomePin.showFromAt || activeHomePin.createdAt,
            }
          : null,
      nextCountdown: nextPlan
        ? { kind: "plan" as const, title: nextPlan.title, targetTs: nextPlan.startsAt }
        : nextLetter
          ? { kind: "letter" as const, title: "Sealed letter", targetTs: nextLetter.unlockAt }
          : importantDates[0]
            ? {
                kind: "date" as const,
                title: importantDates[0].title,
                dateIso:
                  /anniversary/i.test(importantDates[0].title) &&
                  importantDates[0].dateIso.endsWith("-01-10")
                    ? "2026-08-12"
                    : importantDates[0].dateIso,
              }
            : null,
    };
  },
});

// --- IMPORTANT DATES (Anniversaries & Birthdays) ---
export const listImportantDates = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const rows = await ctx.db
      .query("importantDates")
      .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
      .take(30);
    return rows.map((r) =>
      /anniversary/i.test(r.title) && r.dateIso.endsWith("-01-10")
        ? { ...r, dateIso: "2026-08-12" }
        : r,
    );
  },
});

export const addImportantDate = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.string(),
    dateIso: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const cleanTitle = args.title.trim().slice(0, 100);
    if (!cleanTitle) throw new Error("Title is required.");
    const id = await ctx.db.insert("importantDates", {
      spaceId: args.spaceId,
      createdBy: userId,
      title: cleanTitle,
      dateIso: args.dateIso.trim().slice(0, 32),
      enabled: true,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const toggleImportantDate = mutation({
  args: {
    spaceId: v.id("spaces"),
    importantDateId: v.id("importantDates"),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const row = await ctx.db.get(args.importantDateId);
    if (!row || row.spaceId !== args.spaceId) throw new Error("Important date not found.");
    await ctx.db.patch(row._id, { enabled: !row.enabled });
    return { enabled: !row.enabled };
  },
});

// --- PLANS & CALENDAR ---
export const listPlans = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("plans")
      .withIndex("by_space_starts", (q) => q.eq("spaceId", args.spaceId))
      .order("asc")
      .paginate(args.paginationOpts);
  },
});

export const addPlan = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.string(),
    notes: v.string(),
    startsAt: v.optional(v.number()),
    placeLabel: v.optional(v.string()),
    importantDate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const cleanTitle = args.title.trim().slice(0, 140);
    if (!cleanTitle) throw new Error("Plan title is required.");
    const id = await ctx.db.insert("plans", {
      spaceId: args.spaceId,
      createdBy: userId,
      title: cleanTitle,
      notes: args.notes.trim().slice(0, 1000),
      startsAt: args.startsAt,
      placeLabel: args.placeLabel?.trim().slice(0, 120),
      stage: "idea",
      importantDate: args.importantDate,
      createdAt: Date.now(),
    });
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "plan_reminder",
        genericBody: "A new plan in Us.",
        targetRoute: "/us/plans",
      });
    }
    return { id };
  },
});

export const updatePlanStage = mutation({
  args: {
    spaceId: v.id("spaces"),
    planId: v.id("plans"),
    stage: v.union(v.literal("idea"), v.literal("planned"), v.literal("done"), v.literal("cancelled")),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const plan = await ctx.db.get(args.planId);
    if (!plan || plan.spaceId !== args.spaceId) throw new Error("Plan not found.");
    await ctx.db.patch(plan._id, { stage: args.stage });
    return { stage: args.stage };
  },
});

// --- MUSIC CARDS (Official links only, never re-hosted audio) ---
export const listMusic = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("musicItems")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .paginate(args.paginationOpts);
  },
});

export const addMusicItem = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.string(),
    artist: v.string(),
    album: v.optional(v.string()),
    platform: v.union(v.literal("Spotify"), v.literal("Apple Music"), v.literal("YouTube Music")),
    url: v.string(),
    note: v.string(),
    listName: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const id = await ctx.db.insert("musicItems", {
      spaceId: args.spaceId,
      addedBy: userId,
      title: args.title.trim().slice(0, 140),
      artist: args.artist.trim().slice(0, 140),
      album: args.album?.trim().slice(0, 140),
      platform: args.platform,
      url: args.url.trim().slice(0, 500),
      note: args.note.trim().slice(0, 500),
      listName: args.listName.trim().slice(0, 80) || "Shared songs",
      createdAt: Date.now(),
    });
    return { id };
  },
});

// --- SHARE-SHEET IMPORTS ---
export const listImports = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("imports")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(25);
  },
});

export const addShareImport = mutation({
  args: {
    spaceId: v.id("spaces"),
    url: v.string(),
    title: v.string(),
    note: v.string(),
    destination: v.union(v.literal("chat"), v.literal("music"), v.literal("memories")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const cleanUrl = args.url.trim().slice(0, 500);
    const cleanTitle = args.title.trim().slice(0, 140);
    const cleanNote = args.note.trim().slice(0, 500);
    if (!cleanUrl || !cleanTitle) throw new Error("URL and title are required.");

    const id = await ctx.db.insert("imports", {
      spaceId: args.spaceId,
      sharedBy: userId,
      url: cleanUrl,
      title: cleanTitle,
      note: cleanNote,
      destination: args.destination,
      createdAt: now,
    });

    if (args.destination === "chat") {
      await ctx.db.insert("messages", {
        spaceId: args.spaceId,
        authorId: userId,
        clientId: `import-${id}`,
        type: "rich_card",
        body: cleanNote || "Saw this, thought of you.",
        cardRef: {
          kind: "clip",
          title: cleanTitle,
          subtitle: `Shared link · ${cleanUrl}`,
          route: "/(tabs)/memories",
        },
        pinned: false,
        deliveredAt: now,
        createdAt: now,
      });
    } else if (args.destination === "music") {
      const platform = cleanUrl.includes("music.apple")
        ? "Apple Music"
        : cleanUrl.includes("youtube") || cleanUrl.includes("youtu.be")
          ? "YouTube Music"
          : "Spotify";
      await ctx.db.insert("musicItems", {
        spaceId: args.spaceId,
        addedBy: userId,
        title: cleanTitle,
        artist: "Shared via import",
        platform,
        url: cleanUrl,
        note: cleanNote || "Shared with you.",
        listName: "Shared songs",
        createdAt: now,
      });
    } else {
      await ctx.db.insert("memories", {
        spaceId: args.spaceId,
        authorId: userId,
        kind: "link",
        title: cleanTitle,
        caption: cleanNote ? `${cleanNote} (${cleanUrl})` : cleanUrl,
        takenAt: now,
        dateKey: new Date(now).toISOString().slice(5, 10),
        tags: ["shared-link"],
        isFavourite: false,
        createdAt: now,
      });
    }

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.db.insert("notifications", {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "message",
        genericTitle: "Us",
        genericBody: "Something new in Us.",
        targetRoute:
          args.destination === "chat"
            ? "/(tabs)/chat"
            : args.destination === "music"
              ? "/us/music"
              : "/(tabs)/memories",
        createdAt: now,
      });
    }

    return { id };
  },
});

// --- MINI GAMES (All six modes, two-player realtime, zero leaderboards/scores) ---
export const listGameSessions = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const [sessions, games, recentMemories] = await Promise.all([
      ctx.db
        .query("gameSessions")
        .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .take(30),
      ctx.db
        .query("games")
        .withIndex("by_space_kind", (q) => q.eq("spaceId", args.spaceId))
        .take(50),
      ctx.db
        .query("memories")
        .withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .take(5),
    ]);

    const gameById = new Map(games.map((g) => [g._id, g]));
    const hydrated = sessions.map((s) => {
      const g = gameById.get(s.gameId);
      const revealed = s.state === "revealed" || s.state === "completed";
      return {
        _id: s._id,
        gameId: s.gameId,
        kind: g?.kind ?? "know_me",
        prompt: g?.prompt ?? "",
        options: g?.options ?? [],
        state: s.state,
        revealedAt: s.revealedAt,
        createdAt: s.createdAt,
        // Answers stay sealed until both submit.
        answers: revealed ? s.answers : s.answers.filter((a) => a.userId === userId),
        partnerAnswered: s.answers.some((a) => a.userId !== userId),
        myAnswer: s.answers.find((a) => a.userId === userId)?.body ?? null,
      };
    });

    return {
      sessions: hydrated,
      memoryQuizSeed: recentMemories.map((m) => ({
        title: m.title,
        placeLabel: m.placeLabel ?? "",
        dateKey: m.dateKey,
      })),
      customPool: games.filter((g) => g.kind === "custom_prompt").slice(0, 15),
    };
  },
});

export const createGamePrompt = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.string(),
    prompt: v.string(),
    options: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    await checkRateLimit(ctx, `game:create:${args.spaceId}`, 25, 60 * 60 * 1000, now);

    const gameId = await ctx.db.insert("games", {
      spaceId: args.spaceId,
      kind: args.kind,
      prompt: args.prompt.trim().slice(0, 300),
      options: args.options,
      authorId: userId,
      createdAt: now,
    });
    const sessionId = await ctx.db.insert("gameSessions", {
      spaceId: args.spaceId,
      gameId,
      state: "waiting",
      answers: [],
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "game",
        genericBody: "A little game is waiting, whenever.",
        targetRoute: "/us/games",
      });
    }

    return { gameId, sessionId };
  },
});

export const updateGameSessionState = mutation({
  args: {
    spaceId: v.id("spaces"),
    sessionId: v.id("gameSessions"),
    state: v.union(v.literal("waiting"), v.literal("paused"), v.literal("completed")),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.spaceId !== args.spaceId) throw new Error("Game session not found.");
    await ctx.db.patch(session._id, { state: args.state });
    return { state: args.state };
  },
});

export const submitGameAnswer = mutation({
  args: {
    spaceId: v.id("spaces"),
    sessionId: v.id("gameSessions"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.spaceId !== args.spaceId) throw new Error("Game session not found.");

    const now = Date.now();
    const filtered = session.answers.filter((a) => a.userId !== userId);
    const nextAnswers = [...filtered, { userId, body: args.body.trim().slice(0, 1000), submittedAt: now }];
    const revealed = nextAnswers.length >= 2;

    await ctx.db.patch(session._id, {
      answers: nextAnswers,
      state: revealed ? "revealed" : "waiting",
      ...(revealed ? { revealedAt: now } : {}),
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "game",
        genericBody: revealed ? "Game answers are ready in Us." : "Your partner took a turn in Games.",
        targetRoute: "/us/games",
      });
    }
    return { revealed };
  },
});

// --- GRATITUDE JAR ---
export const listGratitude = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("gratitude")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .paginate(args.paginationOpts);
  },
});

export const addGratitude = mutation({
  args: {
    spaceId: v.id("spaces"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clean = args.body.trim().slice(0, 1000);
    if (!clean) throw new Error("Gratitude note cannot be empty.");
    const id = await ctx.db.insert("gratitude", {
      spaceId: args.spaceId,
      authorId: userId,
      body: clean,
      isFavourite: false,
      createdAt: Date.now(),
    });
    return { id };
  },
});

// --- BUCKET LIST ---
export const listBucketList = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("bucketList")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(100);
  },
});

export const addBucketItem = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.string(),
    horizon: v.union(v.literal("Someday"), v.literal("This year"), v.literal("Our future")),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const id = await ctx.db.insert("bucketList", {
      spaceId: args.spaceId,
      addedBy: userId,
      title: args.title.trim().slice(0, 140),
      horizon: args.horizon,
      note: args.note.trim().slice(0, 500),
      status: "wish",
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const graduateBucketToPlan = mutation({
  args: {
    spaceId: v.id("spaces"),
    bucketId: v.id("bucketList"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const item = await ctx.db.get(args.bucketId);
    if (!item || item.spaceId !== args.spaceId) throw new Error("Bucket item not found.");
    if (item.planId) return { planId: item.planId };

    const planId = await ctx.db.insert("plans", {
      spaceId: args.spaceId,
      createdBy: userId,
      title: item.title,
      notes: item.note || "Graduated from Bucket List.",
      stage: "planned",
      createdAt: Date.now(),
    });

    await ctx.db.patch(item._id, { status: "planned", planId });
    return { planId };
  },
});

// --- OUR FUTURE: GOALS, STEPS, DREAM BOARD ---
export const listFutureGoals = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goals = await ctx.db
      .query("futureGoals")
      .withIndex("by_space_status", (q) => q.eq("spaceId", args.spaceId))
      .take(100);

    const visible = goals.filter(
      (g) => g.status !== "let_go" && (g.kind === "shared" || g.supportVisibility === "shared" || g.ownerId === userId),
    );
    return Promise.all(
      visible.map(async (g) => {
        const steps = await ctx.db
          .query("futureSteps")
          .withIndex("by_goal_created", (q) => q.eq("goalId", g._id))
          .take(50);
        return {
          ...g,
          stepsTotal: steps.length,
          stepsDone: steps.filter((s) => Boolean(s.doneAt)).length,
        };
      }),
    );
  },
});

export const listGoalSteps = query({
  args: { spaceId: v.id("spaces"), goalId: v.id("futureGoals") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("futureSteps")
      .withIndex("by_goal_created", (q) => q.eq("goalId", args.goalId))
      .order("asc")
      .take(50);
  },
});

export const addFutureGoal = mutation({
  args: {
    spaceId: v.id("spaces"),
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
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const id = await ctx.db.insert("futureGoals", {
      spaceId: args.spaceId,
      ownerId: userId,
      title: args.title.trim().slice(0, 140),
      category: args.category.trim().slice(0, 40),
      horizon: args.horizon,
      kind: args.kind,
      supportVisibility: args.supportVisibility,
      targetDate: args.targetDate?.trim().slice(0, 60),
      savingsTargetManual: args.savingsTargetManual,
      savingsSavedManual: args.savingsTargetManual ? 0 : undefined,
      status: "active",
      note: args.note.trim().slice(0, 1000),
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const addGoalStep = mutation({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
    title: v.string(),
    ownerLabel: v.union(v.literal("Manthan"), v.literal("Saee"), v.literal("Us")),
    optionalDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId) throw new Error("Goal not found.");
    if (goal.kind === "personal" && goal.ownerId !== userId) {
      throw new Error("Only the goal owner can edit steps on a personal goal.");
    }
    const id = await ctx.db.insert("futureSteps", {
      spaceId: args.spaceId,
      goalId: args.goalId,
      title: args.title.trim().slice(0, 200),
      ownerLabel: args.ownerLabel,
      optionalDate: args.optionalDate,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const toggleGoalStep = mutation({
  args: {
    spaceId: v.id("spaces"),
    stepId: v.id("futureSteps"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const step = await ctx.db.get(args.stepId);
    if (!step || step.spaceId !== args.spaceId) throw new Error("Step not found.");
    const goal = await ctx.db.get(step.goalId);
    if (!goal) throw new Error("Goal not found.");
    if (goal.kind === "personal" && goal.ownerId !== userId) {
      throw new Error("Only the goal owner can check steps on a personal goal.");
    }
    await ctx.db.patch(step._id, { doneAt: step.doneAt ? undefined : Date.now() });
    return { done: !step.doneAt };
  },
});

export const listDreamBoard = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("dreamBoard")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(50);
  },
});

export const addDreamBoardItem = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.string(),
    note: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    linkUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    const id = await ctx.db.insert("dreamBoard", {
      spaceId: args.spaceId,
      addedBy: userId,
      title: args.title.trim().slice(0, 140),
      note: args.note.trim().slice(0, 500),
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      linkUrl: args.linkUrl?.trim().slice(0, 500),
      createdAt: Date.now(),
    });
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.db.insert("notifications", {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "goal_encouragement",
        genericTitle: "Us",
        genericBody: "A new dream card in Us.",
        targetRoute: "/us/future/board",
        createdAt: Date.now(),
      });
    }
    return { id };
  },
});

export const toggleGratitudeFavourite = mutation({
  args: {
    spaceId: v.id("spaces"),
    gratitudeId: v.id("gratitude"),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const row = await ctx.db.get(args.gratitudeId);
    if (!row || row.spaceId !== args.spaceId) throw new Error("Gratitude note not found.");
    await ctx.db.patch(row._id, { isFavourite: !row.isFavourite });
    return { isFavourite: !row.isFavourite };
  },
});

export const deleteGratitude = mutation({
  args: {
    spaceId: v.id("spaces"),
    gratitudeId: v.id("gratitude"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const row = await ctx.db.get(args.gratitudeId);
    if (!row || row.spaceId !== args.spaceId) throw new Error("Gratitude note not found.");
    if (row.authorId !== userId) throw new Error("Forbidden: only the author can delete their own gratitude note.");
    await ctx.db.delete(row._id);
    return { deleted: true };
  },
});

export const updateBucketStatus = mutation({
  args: {
    spaceId: v.id("spaces"),
    bucketId: v.id("bucketList"),
    status: v.union(v.literal("wish"), v.literal("planned"), v.literal("done"), v.literal("let_go")),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const row = await ctx.db.get(args.bucketId);
    if (!row || row.spaceId !== args.spaceId) throw new Error("Bucket item not found.");
    await ctx.db.patch(row._id, { status: args.status });
    return { status: args.status };
  },
});

export const getFutureGoal = query({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId || goal.status === "let_go") {
      return null;
    }
    if (goal.kind === "personal" && goal.supportVisibility === "private" && goal.ownerId !== userId) {
      throw new Error("Forbidden: private personal goal.");
    }
    const [steps, encouragements] = await Promise.all([
      ctx.db.query("futureSteps").withIndex("by_goal_created", (q) => q.eq("goalId", goal._id)).order("asc").take(50),
      ctx.db.query("goalEncouragements").withIndex("by_goal_created", (q) => q.eq("goalId", goal._id)).order("asc").take(40),
    ]);
    return { goal, steps, encouragements };
  },
});

export const addGoalEncouragement = mutation({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId) throw new Error("Goal not found.");
    if (goal.kind === "personal" && goal.supportVisibility === "private" && goal.ownerId !== userId) {
      throw new Error("Forbidden: private personal goal.");
    }
    const clean = args.body.trim().slice(0, 500);
    if (!clean) throw new Error("Encouragement note cannot be empty.");
    const now = Date.now();
    const id = await ctx.db.insert("goalEncouragements", {
      spaceId: args.spaceId,
      goalId: args.goalId,
      authorId: userId,
      body: clean,
      createdAt: now,
    });
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "goal_encouragement",
        genericBody: "A little encouragement on your goal.",
        targetRoute: `/us/future/${args.goalId}`,
      });
    }
    return { id };
  },
});

export const updateGoalSavings = mutation({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
    savedAmount: v.number(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId) throw new Error("Goal not found.");
    if (goal.kind === "personal" && goal.ownerId !== userId) {
      throw new Error("Only the goal owner can update personal savings.");
    }
    await ctx.db.patch(goal._id, { savingsSavedManual: Math.max(0, Math.round(args.savedAmount)) });
    return { saved: true };
  },
});

export const setGoalStatus = mutation({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
    status: v.union(v.literal("active"), v.literal("resting"), v.literal("completed"), v.literal("let_go")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId) throw new Error("Goal not found.");
    if (goal.kind === "personal" && goal.ownerId !== userId) {
      throw new Error("Only the goal owner can change a personal goal status.");
    }
    await ctx.db.patch(goal._id, { status: args.status });
    return { status: args.status };
  },
});

export const saveGoalToMemories = mutation({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId) throw new Error("Goal not found.");
    if (goal.savedMemoryId) return { memoryId: goal.savedMemoryId };
    const now = Date.now();
    const memoryId = await ctx.db.insert("memories", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: "note",
      title: `Goal celebrated: ${goal.title}`,
      caption: goal.note || "A dream we walked toward together.",
      takenAt: now,
      dateKey: new Date(now).toISOString().slice(5, 10),
      tags: ["our-future"],
      isFavourite: false,
      createdAt: now,
    });
    await ctx.db.patch(goal._id, { savedMemoryId: memoryId, status: "completed" });
    return { memoryId };
  },
});

export const graduateGoalToPlan = mutation({
  args: {
    spaceId: v.id("spaces"),
    goalId: v.id("futureGoals"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const goal = await ctx.db.get(args.goalId);
    if (!goal || goal.spaceId !== args.spaceId) throw new Error("Goal not found.");
    if (goal.graduatedPlanId) return { planId: goal.graduatedPlanId };
    const planId = await ctx.db.insert("plans", {
      spaceId: args.spaceId,
      createdBy: userId,
      title: goal.title,
      notes: goal.note || `From Our Future · ${goal.horizon}`,
      stage: "planned",
      createdAt: Date.now(),
    });
    await ctx.db.patch(goal._id, { graduatedPlanId: planId });
    return { planId };
  },
});

// --- YEAR IN REVIEW (Opt-in, preview-first, exclude-anything) ---
export const getYearInReview = query({
  args: {
    spaceId: v.id("spaces"),
    year: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const year = args.year ?? new Date().getFullYear();
    const now = Date.now();

    const [reviewDoc, memories, letters, gratitude, plans, answers] = await Promise.all([
      ctx.db.query("yearReviews").withIndex("by_space_year", (q) => q.eq("spaceId", args.spaceId).eq("year", year)).unique(),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(200),
      ctx.db.query("letters").withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId).eq("status", "opened")).take(100),
      ctx.db.query("gratitude").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
      ctx.db.query("plans").withIndex("by_space_stage", (q) => q.eq("spaceId", args.spaceId).eq("stage", "done")).take(100),
      ctx.db.query("dailyAnswers").withIndex("by_space_revealed", (q) => q.eq("spaceId", args.spaceId)).take(200),
    ]);

    const excludedSet = new Set(reviewDoc?.excludedIds ?? []);
    const optedIn = reviewDoc ? reviewDoc.optedInUserIds.includes(userId) : true;
    const openedLetters = letters.filter((l) => l.unlockAt <= now && !excludedSet.has(l._id));
    const includedMemories = memories.filter((m) => !excludedSet.has(m._id));
    const includedGratitude = gratitude.filter((g) => !excludedSet.has(g._id));
    const includedPlans = plans.filter((p) => !excludedSet.has(p._id));
    const revealedAnswersCount = answers.filter((a) => Boolean(a.revealedAt) && !a.skipped).length;

    return {
      year,
      optedIn,
      finalisedAt: reviewDoc?.finalisedAt ?? null,
      excludedIds: reviewDoc?.excludedIds ?? [],
      memories: memories.map((m) => ({
        _id: m._id,
        title: m.title,
        takenAt: m.takenAt,
        included: !excludedSet.has(m._id),
      })),
      counts: {
        memories: includedMemories.length,
        openedLetters: openedLetters.length,
        gratitude: includedGratitude.length,
        plansDone: includedPlans.length,
        revealedAnswers: Math.floor(revealedAnswersCount / 2),
      },
    };
  },
});

export const updateYearInReview = mutation({
  args: {
    spaceId: v.id("spaces"),
    year: v.optional(v.number()),
    optIn: v.optional(v.boolean()),
    toggleExcludeId: v.optional(v.string()),
    finalise: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const year = args.year ?? new Date().getFullYear();
    const now = Date.now();
    const existing = await ctx.db
      .query("yearReviews")
      .withIndex("by_space_year", (q) => q.eq("spaceId", args.spaceId).eq("year", year))
      .unique();

    let optedInUserIds = existing?.optedInUserIds ?? [userId];
    let excludedIds = existing?.excludedIds ?? [];
    let finalisedAt = existing?.finalisedAt;

    if (args.optIn !== undefined) {
      optedInUserIds = args.optIn
        ? Array.from(new Set([...optedInUserIds, userId]))
        : optedInUserIds.filter((id) => id !== userId);
    }
    if (args.toggleExcludeId) {
      const target = args.toggleExcludeId;
      excludedIds = excludedIds.includes(target)
        ? excludedIds.filter((x) => x !== target)
        : [...excludedIds, target];
    }
    if (args.finalise) {
      finalisedAt = now;
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        optedInUserIds,
        excludedIds,
        finalisedAt,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("yearReviews", {
        spaceId: args.spaceId,
        year,
        optedInUserIds,
        excludedIds,
        finalisedAt,
        updatedAt: now,
      });
    }
    return { updated: true };
  },
});

// --- UNIFIED GLOBAL SEARCH (Respects two-member boundary, sealed letters & private moods) ---
export const searchSpace = query({
  args: {
    spaceId: v.id("spaces"),
    queryText: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const qLower = args.queryText.trim().toLowerCase();
    const qClean = args.queryText.trim();
    if (!qClean) return [];
    const now = Date.now();

    const [msgHits, memHits, letterHits, answerHits, planHits, musicHits, goals] = await Promise.all([
      ctx.db.query("messages").withSearchIndex("search_body", (q) => q.search("body", qClean).eq("spaceId", args.spaceId)).take(15),
      ctx.db.query("memories").withSearchIndex("search_caption", (q) => q.search("caption", qClean).eq("spaceId", args.spaceId)).take(15),
      ctx.db.query("letters").withSearchIndex("search_body", (q) => q.search("body", qClean).eq("spaceId", args.spaceId).eq("status", "opened")).take(15),
      ctx.db.query("dailyAnswers").withSearchIndex("search_body", (q) => q.search("body", qClean).eq("spaceId", args.spaceId)).take(15),
      ctx.db.query("plans").withSearchIndex("search_title", (q) => q.search("title", qClean).eq("spaceId", args.spaceId)).take(15),
      ctx.db.query("musicItems").withSearchIndex("search_title", (q) => q.search("title", qClean).eq("spaceId", args.spaceId)).take(15),
      ctx.db.query("futureGoals").withIndex("by_space_status", (q) => q.eq("spaceId", args.spaceId)).take(50),
    ]);

    const hits: { id: string; kind: string; title: string; snippet: string; route: string }[] = [];

    for (const m of msgHits) {
      if (m.deletedForBoth || (m.deletedForUserIds ?? []).includes(userId)) continue;
      hits.push({
        id: m._id,
        kind: "Chat",
        title: m.cardRef?.title ?? m.body,
        snippet: new Date(m.createdAt).toLocaleDateString(),
        route: "/(tabs)/chat",
      });
    }
    for (const m of memHits) {
      hits.push({
        id: m._id,
        kind: "Memory",
        title: m.title,
        snippet: m.caption,
        route: "/(tabs)/memories",
      });
    }
    // Sealed letters never appear in search results (status === "opened" && unlockAt <= now).
    for (const l of letterHits) {
      if (l.unlockAt > now) continue;
      hits.push({
        id: l._id,
        kind: "Unlocked letter",
        title: l.title,
        snippet: l.body.slice(0, 120),
        route: `/letters/${l._id}`,
      });
    }
    // Unrevealed answers and privateMood are strictly excluded.
    for (const a of answerHits) {
      if (!a.revealedAt || a.skipped) continue;
      hits.push({
        id: a._id,
        kind: "Day answer",
        title: a.body,
        snippet: "Revealed together",
        route: "/(tabs)/days",
      });
    }
    for (const p of planHits) {
      hits.push({
        id: p._id,
        kind: "Plan",
        title: p.title,
        snippet: p.notes || p.stage,
        route: "/us/plans",
      });
    }
    for (const s of musicHits) {
      hits.push({
        id: s._id,
        kind: "Music",
        title: `${s.title} — ${s.artist}`,
        snippet: s.note,
        route: "/us/music",
      });
    }
    for (const g of goals) {
      if (g.status === "let_go") continue;
      if (g.kind === "personal" && g.supportVisibility === "private" && g.ownerId !== userId) continue;
      if (g.title.toLowerCase().includes(qLower) || g.note.toLowerCase().includes(qLower)) {
        hits.push({
          id: g._id,
          kind: `Our Future · ${g.horizon}`,
          title: g.title,
          snippet: g.note,
          route: `/us/future/${g._id}`,
        });
      }
    }

    return hits;
  },
});
