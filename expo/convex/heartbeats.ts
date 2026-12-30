import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { computeDaysCounter, DEFAULT_DAYS_START_DATE } from "./lib/daysCounter";
import { checkRateLimit, formatDateKey, getPartnerUserId, requireMember } from "./lib/security";

const STALE_HOLD_MS = 25_000;
const MAX_HOLD_CAP_MS = 60_000;
const PUSH_COOLDOWN_MS = 30_000;

export const getState = query({
  args: {
    spaceId: v.id("spaces"),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();
    const space = await ctx.db.get(args.spaceId);
    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();

    const tz = args.timezone ?? prefs?.timezone ?? "Asia/Kolkata";
    const todayIso = formatDateKey(now, tz);

    const [states, todayMoments] = await Promise.all([
      ctx.db
        .query("heartbeatStates")
        .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
        .take(4),
      ctx.db
        .query("heartbeatMoments")
        .withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId).eq("dateIso", todayIso))
        .order("desc")
        .take(25),
    ]);

    const myState = states.find((s) => s.userId === userId) ?? null;
    const partnerState = states.find((s) => s.userId !== userId) ?? null;

    const myHolding = Boolean(
      myState?.holding && now - myState.lastPulseAt <= STALE_HOLD_MS,
    );
    const partnerHolding = Boolean(
      partnerState?.holding &&
        now - partnerState.lastPulseAt <= STALE_HOLD_MS &&
        !myState?.pausedByMe,
    );

    const bothHolding = myHolding && partnerHolding;
    const myLastSent = todayMoments.find((m) => m.senderId === userId) ?? null;
    const partnerLastSent = todayMoments.find((m) => m.senderId !== userId) ?? null;
    const latestMerge = todayMoments.find((m) => m.togetherMerge) ?? null;

    const daysInfo = computeDaysCounter(
      space?.daysStartDate ?? DEFAULT_DAYS_START_DATE,
      tz,
      now,
    );

    return {
      myHolding,
      myStartedAt: myHolding ? myState?.startedAt ?? now : null,
      partnerHolding,
      partnerStartedAt: partnerHolding ? partnerState?.startedAt ?? now : null,
      bothHolding,
      myPaused: Boolean(myState?.pausedByMe),
      partnerPaused: Boolean(partnerState?.pausedByMe),
      partnerLastPulseAt: partnerState?.lastPulseAt ?? null,
      myLastSentAt: myLastSent?.createdAt ?? null,
      partnerLastSentAt: partnerLastSent?.createdAt ?? null,
      latestMergeAt: latestMerge?.createdAt ?? null,
      todayCount: todayMoments.length,
      todayMoments: todayMoments.slice(0, 10),
      daysCount: daysInfo.days,
      todayIso,
    };
  },
});

export const startHold = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    await checkRateLimit(ctx, `hb:start:${userId}`, 30, 60_000);

    const states = await ctx.db
      .query("heartbeatStates")
      .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
      .take(4);

    const myState = states.find((s) => s.userId === userId) ?? null;
    const partnerState = states.find((s) => s.userId !== userId) ?? null;
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);

    if (myState) {
      await ctx.db.patch(myState._id, {
        holding: true,
        startedAt: now,
        lastPulseAt: now,
      });
    } else {
      await ctx.db.insert("heartbeatStates", {
        spaceId: args.spaceId,
        userId,
        holding: true,
        startedAt: now,
        lastPulseAt: now,
      });
    }

    const partnerActive = Boolean(
      partnerState?.holding && now - partnerState.lastPulseAt <= STALE_HOLD_MS,
    );
    const partnerMuted = Boolean(partnerState?.pausedByMe);

    // Send high-priority gentle push if partner app may be backgrounded/closed (with 30s cooldown)
    const canPush =
      Boolean(partnerId) &&
      !partnerMuted &&
      (!myState?.lastNotifiedAt || now - myState.lastNotifiedAt >= PUSH_COOLDOWN_MS);

    if (canPush && partnerId) {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      const senderName = profile?.displayName?.split(" ")[0] || "Your partner";

      const targetStateId =
        myState?._id ??
        (
          await ctx.db
            .query("heartbeatStates")
            .withIndex("by_space_user", (q) =>
              q.eq("spaceId", args.spaceId).eq("userId", userId),
            )
            .unique()
        )?._id;
      if (targetStateId) {
        await ctx.db.patch(targetStateId, { lastNotifiedAt: now });
      }

      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "heartbeat",
        genericBody: `${senderName}'s heartbeat is here`,
        detailedBody: `${senderName} is holding your heart right now — tap to feel it`,
        targetRoute: "/(tabs)/days",
      });
    }

    return { ok: true, bothHolding: partnerActive, startedAt: now };
  },
});

export const renewHold = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const myState = await ctx.db
      .query("heartbeatStates")
      .withIndex("by_space_user", (q) => q.eq("spaceId", args.spaceId).eq("userId", userId))
      .unique();
    if (!myState || !myState.holding) return { holding: false };

    const elapsed = now - (myState.startedAt ?? now);
    if (elapsed >= MAX_HOLD_CAP_MS) {
      await ctx.db.patch(myState._id, { holding: false, lastPulseAt: now });
      return { holding: false, capped: true };
    }
    await ctx.db.patch(myState._id, { lastPulseAt: now });
    return { holding: true };
  },
});

export const endHold = mutation({
  args: {
    spaceId: v.id("spaces"),
    durationMs: v.number(),
    clientMergeDetected: v.optional(v.boolean()),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const tz = args.timezone ?? prefs?.timezone ?? "Asia/Kolkata";
    const dateIso = formatDateKey(now, tz);

    const states = await ctx.db
      .query("heartbeatStates")
      .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
      .take(4);
    const myState = states.find((s) => s.userId === userId) ?? null;
    const partnerState = states.find((s) => s.userId !== userId) ?? null;

    const myStartedAt = myState?.startedAt ?? now - Math.max(0, args.durationMs);
    if (myState) {
      await ctx.db.patch(myState._id, {
        holding: false,
        lastPulseAt: now,
      });
    }

    const partnerWasHoldingNow = Boolean(
      partnerState?.holding && now - partnerState.lastPulseAt <= STALE_HOLD_MS,
    );
    const partnerStartedRecently = Boolean(
      partnerState?.startedAt &&
        partnerState.lastPulseAt >= myStartedAt &&
        partnerState.startedAt <= now,
    );
    const togetherMerge = Boolean(
      args.clientMergeDetected || partnerWasHoldingNow || partnerStartedRecently,
    );

    const safeDurationMs = Math.max(250, Math.min(MAX_HOLD_CAP_MS, Math.round(args.durationMs)));
    await ctx.db.insert("heartbeatMoments", {
      spaceId: args.spaceId,
      senderId: userId,
      durationMs: safeDurationMs,
      togetherMerge,
      dateIso,
      createdAt: now,
    });

    if (togetherMerge) {
      const recentDiary = await ctx.db
        .query("diaryEntries")
        .withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId).eq("dateIso", dateIso))
        .order("desc")
        .take(5);
      const duplicateMerge = recentDiary.some(
        (d) => d.tags.includes("heartbeat_merge") && now - d.createdAt < 15_000,
      );
      if (!duplicateMerge) {
        const sec = Math.max(1, Math.round(safeDurationMs / 1000));
        await ctx.db.insert("diaryEntries", {
          spaceId: args.spaceId,
          authorId: userId,
          kind: "note",
          title: "Your hearts beat together",
          caption: `${sec}s held together · Two hearts · One rhythm`,
          sticker: "💗",
          tags: ["heartbeat_merge", "us"],
          dateIso,
          createdAt: now,
        });
      }
    }

    return { ok: true, durationMs: safeDurationMs, togetherMerge };
  },
});

export const sendSinglePulse = mutation({
  args: {
    spaceId: v.id("spaces"),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    await checkRateLimit(ctx, `hb:pulse:${userId}`, 15, 60_000);

    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const tz = args.timezone ?? prefs?.timezone ?? "Asia/Kolkata";
    const dateIso = formatDateKey(now, tz);

    const states = await ctx.db
      .query("heartbeatStates")
      .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
      .take(4);
    const myState = states.find((s) => s.userId === userId) ?? null;
    const partnerState = states.find((s) => s.userId !== userId) ?? null;
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);

    if (myState) {
      await ctx.db.patch(myState._id, {
        holding: true,
        startedAt: now,
        lastPulseAt: now,
      });
    } else {
      await ctx.db.insert("heartbeatStates", {
        spaceId: args.spaceId,
        userId,
        holding: true,
        startedAt: now,
        lastPulseAt: now,
      });
    }

    await ctx.db.insert("heartbeatMoments", {
      spaceId: args.spaceId,
      senderId: userId,
      durationMs: 1600,
      togetherMerge: Boolean(
        partnerState?.holding && now - partnerState.lastPulseAt <= STALE_HOLD_MS,
      ),
      dateIso,
      createdAt: now,
    });

    if (partnerId && !partnerState?.pausedByMe) {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      const senderName = profile?.displayName?.split(" ")[0] || "Your partner";
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "heartbeat",
        genericBody: `${senderName}'s heartbeat is here`,
        detailedBody: `${senderName} sent you a warm heartbeat`,
        targetRoute: "/(tabs)/days",
      });
    }

    return { ok: true };
  },
});

export const setHeartbeatMute = mutation({
  args: {
    spaceId: v.id("spaces"),
    paused: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const myState = await ctx.db
      .query("heartbeatStates")
      .withIndex("by_space_user", (q) => q.eq("spaceId", args.spaceId).eq("userId", userId))
      .unique();
    if (myState) {
      await ctx.db.patch(myState._id, { pausedByMe: args.paused });
    } else {
      await ctx.db.insert("heartbeatStates", {
        spaceId: args.spaceId,
        userId,
        holding: false,
        lastPulseAt: now,
        pausedByMe: args.paused,
      });
    }
    return { paused: args.paused };
  },
});
