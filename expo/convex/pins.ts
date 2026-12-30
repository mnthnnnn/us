import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { checkRateLimit, getPartnerUserId, requireMember } from "./lib/security";

export const getHomePinnedState = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();

    const rows = await ctx.db
      .query("homePins")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(40);

    // Zero-leak guarantee: partner's future scheduled pin NEVER leaves the server before showFromAt.
    const visibleActive = rows.filter(
      (p) =>
        p.status === "active" &&
        p.showFromAt <= now &&
        (!p.expiresAt || p.expiresAt > now),
    );

    const myUpcomingPin =
      rows.find(
        (p) =>
          p.authorId === userId &&
          p.status === "active" &&
          p.showFromAt > now &&
          (!p.expiresAt || p.expiresAt > now),
      ) ?? null;

    const history = rows
      .filter(
        (p) =>
          p.showFromAt <= now &&
          (p.status === "archived" || (p.expiresAt !== undefined && p.expiresAt <= now)),
      )
      .slice(0, 20);

    return {
      visiblePins: visibleActive.map((p) => ({
        ...p,
        isMine: p.authorId === userId,
        lovedByMe: p.lovedByUserIds.includes(userId),
        loveCount: p.lovedByUserIds.length,
      })),
      myUpcomingPin,
      history,
    };
  },
});

export const pinHomeMessage = mutation({
  args: {
    spaceId: v.id("spaces"),
    body: v.string(),
    occasion: v.optional(v.union(v.literal("note"), v.literal("birthday"), v.literal("anniversary"))),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    voiceR2Key: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    showFromAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    await checkRateLimit(ctx, `pin:${args.spaceId}`, 25, 60 * 60 * 1000, now);

    const body = args.body.trim().slice(0, 420);
    if (!body) throw new Error("Pinned message text cannot be empty.");

    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    if (args.voiceR2Key) assertSpaceObjectKey(args.spaceId, args.voiceR2Key);

    const showFromAt = args.showFromAt ?? now;
    if (args.expiresAt !== undefined && args.expiresAt <= showFromAt) {
      throw new Error("Auto-expire time must be after the show-from date.");
    }

    // Archive caller's existing active pin(s) into history rather than deleting them.
    const existingActive = await ctx.db
      .query("homePins")
      .withIndex("by_space_status_show", (q) =>
        q.eq("spaceId", args.spaceId).eq("status", "active"),
      )
      .take(10);

    for (const prev of existingActive) {
      if (prev.authorId === userId) {
        await ctx.db.patch(prev._id, { status: "archived", updatedAt: now });
      }
    }

    const isImmediate = showFromAt <= now;
    const pinId = await ctx.db.insert("homePins", {
      spaceId: args.spaceId,
      authorId: userId,
      body,
      occasion: args.occasion ?? "note",
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      voiceR2Key: args.voiceR2Key,
      voiceDurationSec: args.voiceDurationSec,
      showFromAt,
      expiresAt: args.expiresAt,
      status: "active",
      lovedByUserIds: [],
      notifiedAt: isImmediate ? now : undefined,
      createdAt: now,
      updatedAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      if (isImmediate) {
        const selfProfile = await ctx.db
          .query("profiles")
          .withIndex("by_user", (q) => q.eq("userId", userId))
          .unique();
        const senderName = selfProfile?.displayName ?? "Someone";
        await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
          spaceId: args.spaceId,
          recipientId: partnerId,
          category: "pin",
          genericBody: "Someone pinned a note for you.",
          detailedBody: `${senderName} pinned a message for you.`,
          targetRoute: "/(tabs)",
        });
      } else {
        await ctx.scheduler.runAt(showFromAt, internal.pins.notifyScheduledHomePin, {
          pinId,
        });
      }
    }

    return { id: pinId, scheduled: !isImmediate };
  },
});

export const updateHomePin = mutation({
  args: {
    spaceId: v.id("spaces"),
    pinId: v.id("homePins"),
    body: v.string(),
    occasion: v.optional(v.union(v.literal("note"), v.literal("birthday"), v.literal("anniversary"))),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    voiceR2Key: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    showFromAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    clearExpiresAt: v.optional(v.boolean()),
    clearMedia: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const pin = await ctx.db.get(args.pinId);
    if (!pin || pin.spaceId !== args.spaceId) {
      throw new Error("Pinned message not found.");
    }
    if (pin.authorId !== userId) {
      throw new Error("Forbidden: only the author can edit or replace this pinned message.");
    }

    const body = args.body.trim().slice(0, 420);
    if (!body) throw new Error("Pinned message text cannot be empty.");

    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    if (args.voiceR2Key) assertSpaceObjectKey(args.spaceId, args.voiceR2Key);

    const now = Date.now();
    const nextShowFrom = args.showFromAt ?? pin.showFromAt;
    const nextExpiresAt = args.clearExpiresAt ? undefined : args.expiresAt ?? pin.expiresAt;
    if (nextExpiresAt !== undefined && nextExpiresAt <= nextShowFrom) {
      throw new Error("Auto-expire time must be after the show-from date.");
    }

    const removedKeys: string[] = [];
    if (args.clearMedia) {
      if (pin.r2Key) removedKeys.push(pin.r2Key);
      if (pin.thumbR2Key) removedKeys.push(pin.thumbR2Key);
      if (pin.voiceR2Key) removedKeys.push(pin.voiceR2Key);
    } else {
      if (args.r2Key && pin.r2Key && args.r2Key !== pin.r2Key) removedKeys.push(pin.r2Key);
      if (args.thumbR2Key && pin.thumbR2Key && args.thumbR2Key !== pin.thumbR2Key) removedKeys.push(pin.thumbR2Key);
      if (args.voiceR2Key && pin.voiceR2Key && args.voiceR2Key !== pin.voiceR2Key) removedKeys.push(pin.voiceR2Key);
    }

    await ctx.db.patch(pin._id, {
      body,
      occasion: args.occasion ?? pin.occasion,
      r2Key: args.clearMedia ? undefined : args.r2Key ?? pin.r2Key,
      thumbR2Key: args.clearMedia ? undefined : args.thumbR2Key ?? pin.thumbR2Key,
      voiceR2Key: args.clearMedia ? undefined : args.voiceR2Key ?? pin.voiceR2Key,
      voiceDurationSec: args.clearMedia ? undefined : args.voiceDurationSec ?? pin.voiceDurationSec,
      showFromAt: nextShowFrom,
      expiresAt: nextExpiresAt,
      updatedAt: now,
    });

    if (removedKeys.length > 0) {
      await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
        spaceId: args.spaceId,
        candidateKeys: removedKeys,
      });
    }

    return { updated: true };
  },
});

export const unpinHomePin = mutation({
  args: {
    spaceId: v.id("spaces"),
    pinId: v.id("homePins"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const pin = await ctx.db.get(args.pinId);
    if (!pin || pin.spaceId !== args.spaceId) {
      throw new Error("Pinned message not found.");
    }
    if (pin.authorId !== userId) {
      throw new Error("Forbidden: only the author can unpin this message.");
    }

    await ctx.db.patch(pin._id, {
      status: "archived",
      updatedAt: Date.now(),
    });
    return { unpinned: true };
  },
});

export const reactToHomePin = mutation({
  args: {
    spaceId: v.id("spaces"),
    pinId: v.id("homePins"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const pin = await ctx.db.get(args.pinId);
    if (!pin || pin.spaceId !== args.spaceId || pin.showFromAt > now) {
      throw new Error("Pinned message not available.");
    }

    const exists = pin.lovedByUserIds.includes(userId);
    const next = exists
      ? pin.lovedByUserIds.filter((id) => id !== userId)
      : [...pin.lovedByUserIds, userId];

    await ctx.db.patch(pin._id, {
      lovedByUserIds: next,
      updatedAt: now,
    });

    if (!exists && pin.authorId !== userId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: pin.authorId,
        category: "pin",
        genericBody: "Warmth on your pinned note.",
        targetRoute: "/(tabs)",
      });
    }

    return { loved: !exists };
  },
});

export const notifyScheduledHomePin = internalMutation({
  args: { pinId: v.id("homePins") },
  handler: async (ctx, args) => {
    const pin = await ctx.db.get(args.pinId);
    const now = Date.now();
    if (
      !pin ||
      pin.status !== "active" ||
      pin.notifiedAt ||
      pin.showFromAt > now ||
      (pin.expiresAt !== undefined && pin.expiresAt <= now)
    ) {
      return { skipped: true };
    }

    const partnerId = await getPartnerUserId(ctx, pin.spaceId, pin.authorId);
    if (!partnerId) return { skipped: "no_partner" };

    const authorProfile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", pin.authorId))
      .unique();
    const senderName = authorProfile?.displayName ?? "Someone";

    await ctx.db.patch(pin._id, { notifiedAt: now });
    await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
      spaceId: pin.spaceId,
      recipientId: partnerId,
      category: "pin",
      genericBody: "Someone pinned a note for you.",
      detailedBody: `${senderName} pinned a message for you.`,
      targetRoute: "/(tabs)",
    });

    return { notified: true };
  },
});
