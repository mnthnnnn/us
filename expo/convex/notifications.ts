import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, mutation, query } from "./_generated/server";
import { readConvexEnv } from "./lib/r2";
import { enforceAndTrackIoBudget, IO_WEIGHTS } from "./lib/ioBudget";
import {
  formatDateKey,
  getLocalHour,
  requireAuth,
  requireMember,
} from "./lib/security";

const DIRECT_BADGE_CATEGORIES = new Set(["message", "call", "letter_unlock"]);

export const getVapidPublicKey = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return readConvexEnv("VAPID_PUBLIC_KEY")?.trim() ?? null;
  },
});

export const registerPushToken = mutation({
  args: {
    spaceId: v.optional(v.id("spaces")),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android"), v.literal("web")),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const now = Date.now();
    const cleanToken = args.token.trim();
    if (!cleanToken) throw new Error("Push token cannot be empty.");

    const existing = await ctx.db
      .query("pushTokens")
      .withIndex("by_token", (q) => q.eq("token", cleanToken))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        userId,
        spaceId: args.spaceId,
        platform: args.platform,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("pushTokens", {
        userId,
        spaceId: args.spaceId,
        token: cleanToken,
        platform: args.platform,
        updatedAt: now,
      });
    }
    return { registered: true };
  },
});

export const saveWebPushSubscription = mutation({
  args: {
    spaceId: v.optional(v.id("spaces")),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgent: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const now = Date.now();
    const cleanEndpoint = args.endpoint.trim();
    if (!cleanEndpoint) throw new Error("Subscription endpoint is required.");

    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", cleanEndpoint))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        userId,
        spaceId: args.spaceId,
        p256dh: args.p256dh,
        auth: args.auth,
        userAgent: args.userAgent?.slice(0, 180),
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("pushSubscriptions", {
        userId,
        spaceId: args.spaceId,
        endpoint: cleanEndpoint,
        p256dh: args.p256dh,
        auth: args.auth,
        userAgent: args.userAgent?.slice(0, 180),
        updatedAt: now,
      });
    }
    return { subscribed: true };
  },
});

export const removeWebPushSubscription = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint.trim()))
      .unique();
    if (existing && existing.userId === userId) {
      await ctx.db.delete(existing._id);
    }
    return { removed: true };
  },
});

export const removeExpiredWebPushEndpoint = internalMutation({
  args: { endpoint: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
    return { removed: true };
  },
});

export const listNotifications = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    return ctx.db
      .query("notifications")
      .withIndex("by_recipient_created", (q) => q.eq("recipientId", userId))
      .order("desc")
      .paginate(args.paginationOpts);
  },
});

export const getDirectBadgeCount = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const recent = await ctx.db
      .query("notifications")
      .withIndex("by_recipient_created", (q) => q.eq("recipientId", userId))
      .order("desc")
      .take(40);
    return recent.filter((n) => !n.readAt && DIRECT_BADGE_CATEGORIES.has(n.category)).length;
  },
});

export const markNotificationsRead = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();
    const recent = await ctx.db
      .query("notifications")
      .withIndex("by_recipient_created", (q) => q.eq("recipientId", userId))
      .order("desc")
      .take(40);
    for (const n of recent) {
      if (!n.readAt) await ctx.db.patch(n._id, { readAt: now });
    }
    return { ok: true };
  },
});

/**
 * Single server-side notification budget:
 * Checks pause status -> per-category toggles -> quiet hours -> generic lock-screen payload,
 * writes the in-app notification row, computes direct-only badge count, and sends native Expo Push + Web Push (VAPID).
 */
export const dispatchMemberNotification = internalMutation({
  args: {
    spaceId: v.id("spaces"),
    recipientId: v.id("users"),
    category: v.string(),
    genericBody: v.string(),
    detailedBody: v.optional(v.string()),
    targetRoute: v.string(),
    isCall: v.optional(v.boolean()),
    callId: v.optional(v.id("calls")),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    if (args.callId) {
      const call = await ctx.db.get(args.callId);
      if (!call || call.status !== "ringing") {
        return { skipped: "call_no_longer_ringing" };
      }
    }
    const space = await ctx.db.get(args.spaceId);
    if (!space || space.status === "disconnected") return { skipped: "disconnected" };

    const isEssential = args.category === "security" || args.category === "export";
    if (space.status === "paused" && !isEssential && args.category !== "call") {
      return { skipped: "paused" };
    }

    const pref = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) =>
        q.eq("userId", args.recipientId).eq("spaceId", args.spaceId),
      )
      .unique();

    if (pref && !isEssential) {
      if (args.category === "daily_question" && !pref.dailyQuestionReminder) return { skipped: "category" };
      if (args.category === "little_window" && !pref.littleWindowUpdates) return { skipped: "category" };
      if ((args.category === "ping" || args.category === "heartbeat") && !pref.thinkingOfYouPing) return { skipped: "category" };
      if (args.category === "letter_unlock" && !pref.letterUnlocks) return { skipped: "category" };
      if (args.category === "plan_reminder" && !pref.importantDates) return { skipped: "category" };
      if (args.category === "goal_encouragement" && !pref.goalEncouragements) return { skipped: "category" };

      const localHour = getLocalHour(now, pref.timezone || "Asia/Kolkata");
      const inQuietHours =
        pref.quietHoursStartHour > pref.quietHoursEndHour
          ? localHour >= pref.quietHoursStartHour || localHour < pref.quietHoursEndHour
          : localHour >= pref.quietHoursStartHour && localHour < pref.quietHoursEndHour;

      if (inQuietHours) {
        if (!(args.category === "call" && pref.callsBreakQuietHours)) {
          return { skipped: "quiet_hours" };
        }
      }
    }

    const bodyForLockScreen =
      pref && !pref.lockScreenGenericOnly && args.detailedBody
        ? args.detailedBody
        : args.genericBody;

    await ctx.db.insert("notifications", {
      spaceId: args.spaceId,
      recipientId: args.recipientId,
      category: args.category,
      genericTitle: "Us",
      genericBody: bodyForLockScreen,
      targetRoute: args.targetRoute,
      createdAt: now,
    });

    const recentNotifs = await ctx.db
      .query("notifications")
      .withIndex("by_recipient_created", (q) => q.eq("recipientId", args.recipientId))
      .order("desc")
      .take(40);
    const badgeCount = recentNotifs.filter(
      (n) => !n.readAt && DIRECT_BADGE_CATEGORIES.has(n.category),
    ).length;

    const [expoTokens, webSubs] = await Promise.all([
      ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", args.recipientId))
        .take(5),
      ctx.db
        .query("pushSubscriptions")
        .withIndex("by_user", (q) => q.eq("userId", args.recipientId))
        .take(5),
    ]);

    if (expoTokens.length > 0) {
      await ctx.scheduler.runAfter(0, internal.notifications.sendExpoPush, {
        tokens: expoTokens.map((t) => t.token),
        title: "Us",
        body: bodyForLockScreen,
        route: args.targetRoute,
        isCall: Boolean(args.isCall || args.category === "call"),
        isHighPriority: args.category === "heartbeat",
      });
    }

    if (webSubs.length > 0) {
      await ctx.scheduler.runAfter(0, internal.webPushAction.sendWebPush, {
        subscriptions: webSubs.map((s) => ({
          endpoint: s.endpoint,
          p256dh: s.p256dh,
          auth: s.auth,
        })),
        title: "Us",
        body: bodyForLockScreen,
        route: args.targetRoute,
        badgeCount: DIRECT_BADGE_CATEGORIES.has(args.category) ? badgeCount : 0,
        isCall: Boolean(args.isCall || args.category === "call"),
        tag:
          args.category === "call"
            ? "us-incoming-call"
            : args.category === "heartbeat"
              ? "us-heartbeat"
              : `us-${args.category}`,
      });
    }

    return { dispatched: true };
  },
});

/**
 * Dispatches generic lock-screen push payloads via Expo Push API.
 */
export const sendExpoPush = internalAction({
  args: {
    tokens: v.array(v.string()),
    title: v.string(),
    body: v.string(),
    route: v.string(),
    isCall: v.optional(v.boolean()),
    isHighPriority: v.optional(v.boolean()),
    widgetType: v.optional(v.string()),
  },
  handler: async (_ctx, args) => {
    const expoTokens = args.tokens.filter(
      (t) => t.startsWith("ExponentPushToken[") || t.startsWith("ExpoPushToken["),
    );
    if (expoTokens.length === 0) return { sent: 0 };

    const messages = expoTokens.map((to) => ({
      to,
      title: args.title,
      body: args.body,
      data: {
        route: args.route,
        isCall: Boolean(args.isCall),
        ...(args.widgetType ? { type: args.widgetType } : {}),
      },
      sound: args.widgetType ? null : "default",
      priority: args.isCall || args.isHighPriority || args.widgetType ? "high" : "default",
      channelId: args.isCall ? "incoming-calls" : "default",
      categoryId: args.isCall ? "incoming-call" : undefined,
    }));

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const expoAccessToken = readConvexEnv("EXPO_ACCESS_TOKEN");
    if (expoAccessToken) {
      headers.Authorization = `Bearer ${expoAccessToken}`;
    }

    const res = await fetch("https://exp.push.network/api/v2/push/send", {
      method: "POST",
      headers,
      body: JSON.stringify(messages),
    });

    if (!res.ok) {
      console.warn("Expo push send failed:", res.status);
      return { sent: 0 };
    }
    return { sent: messages.length };
  },
});

export const sendGentleDailyReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const budget = await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.cronTick, { tier: "soft" });
    if (!budget.allowed) return { dispatched: 0, skippedForBudget: true };
    const now = Date.now();
    const prefsList = await ctx.db.query("preferences").take(200);
    let dispatched = 0;

    for (const pref of prefsList) {
      if (!pref.dailyQuestionReminder) continue;
      const space = await ctx.db.get(pref.spaceId);
      if (!space || space.status !== "active") continue;

      const tz = pref.timezone || "Asia/Kolkata";
      const localHour = getLocalHour(now, tz);
      const todayKey = formatDateKey(now, tz);

      if (localHour !== pref.dailyQuestionHour) continue;
      if (pref.dailyReminderLastDateKey === todayKey) continue;

      let question = await ctx.db
        .query("dailyQuestions")
        .withIndex("by_space_date", (q) => q.eq("spaceId", pref.spaceId).eq("dateKey", todayKey))
        .first();

      if (!question) {
        const qId = await ctx.db.insert("dailyQuestions", {
          spaceId: pref.spaceId,
          dateKey: todayKey,
          category: "thoughtful",
          prompt: "What small ordinary moment from today are you glad happened?",
          isCustom: false,
          createdAt: now,
        });
        question = await ctx.db.get(qId);
      }

      if (question) {
        const existingAns = await ctx.db
          .query("dailyAnswers")
          .withIndex("by_question_author", (q) =>
            q.eq("questionId", question._id).eq("authorId", pref.userId),
          )
          .unique();
        if (existingAns) {
          await ctx.db.patch(pref._id, { dailyReminderLastDateKey: todayKey });
          continue;
        }
      }

      await ctx.db.patch(pref._id, { dailyReminderLastDateKey: todayKey });
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: pref.spaceId,
        recipientId: pref.userId,
        category: "daily_question",
        genericBody: "Today's question is here whenever you are.",
        targetRoute: "/(tabs)/days",
      });

      dispatched += 1;
    }

    return { dispatched };
  },
});

export const sendPlanReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const budget = await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.cronTick, { tier: "soft" });
    if (!budget.allowed) return { sent: 0, skippedForBudget: true };
    const now = Date.now();
    const horizon = now + 24 * 60 * 60 * 1000;
    const plans = await ctx.db
      .query("plans")
      .withIndex("by_stage_starts", (q) =>
        q.eq("stage", "planned").gt("startsAt", now).lte("startsAt", horizon),
      )
      .take(100);

    let sent = 0;
    for (const plan of plans) {
      if (!plan.startsAt || plan.reminderSentAt) continue;
      if (plan.startsAt <= now || plan.startsAt > horizon) continue;

      const members = await ctx.db
        .query("spaceMembers")
        .withIndex("by_space_state", (q) =>
          q.eq("spaceId", plan.spaceId).eq("state", "active"),
        )
        .take(2);

      await ctx.db.patch(plan._id, { reminderSentAt: now });
      for (const m of members) {
        await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
          spaceId: plan.spaceId,
          recipientId: m.userId,
          category: "plan_reminder",
          genericBody: "A shared plan is coming up in Us.",
          detailedBody: `Coming up: ${plan.title}.`,
          targetRoute: "/us/plans",
        });
      }
      sent += 1;
    }
    return { sent };
  },
});

export const expirePresenceStatuses = internalMutation({
  args: {},
  handler: async (ctx) => {
    const budget = await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.cronTick, { tier: "soft" });
    if (!budget.allowed) return { updated: 0, skippedForBudget: true };
    const now = Date.now();
    const expired = await ctx.db
      .query("presence")
      .withIndex("by_expires", (q) => q.lte("expiresAt", now))
      .take(100);
    let updated = 0;
    for (const row of expired) {
      if (!row.hidden && row.expiresAt && row.expiresAt <= now) {
        await ctx.db.patch(row._id, {
          status: "Hidden",
          note: undefined,
          hidden: true,
          expiresAt: undefined,
          updatedAt: now,
        });
        updated += 1;
      }
    }
    return { updated };
  },
});
