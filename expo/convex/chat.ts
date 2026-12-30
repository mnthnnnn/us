import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { getPartnerUserId, requireMember } from "./lib/security";

export const listMessages = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const page = await ctx.db
      .query("messages")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .paginate(args.paginationOpts);

    const filtered = page.page.filter((m) => !(m.deletedForUserIds ?? []).includes(userId));
    const enriched = await Promise.all(
      filtered.map(async (m) => {
        const reactions = await ctx.db
          .query("messageReactions")
          .withIndex("by_message", (q) => q.eq("messageId", m._id))
          .take(4);
        const replyDoc = m.replyToId ? await ctx.db.get(m.replyToId) : null;
        const replySafe =
          replyDoc &&
          replyDoc.spaceId === args.spaceId &&
          !replyDoc.deletedForBoth &&
          !(replyDoc.deletedForUserIds ?? []).includes(userId)
            ? { _id: replyDoc._id, authorId: replyDoc.authorId, body: replyDoc.body }
            : null;
        return { ...m, reactions, replyPreview: replySafe };
      }),
    );
    return { ...page, page: enriched };
  },
});

export const listChatMedia = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const recent = await ctx.db
      .query("messages")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(100);
    return recent.filter(
      (m) =>
        !m.deletedForBoth &&
        !(m.deletedForUserIds ?? []).includes(userId) &&
        (m.type === "photo" || m.type === "video" || m.type === "file" || m.type === "voice"),
    );
  },
});

export const setTyping = mutation({
  args: {
    spaceId: v.id("spaces"),
    typing: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    if (prefs && !prefs.typingIndicatorEnabled) {
      return { ok: false };
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("presence")
      .withIndex("by_space_user", (q) => q.eq("spaceId", args.spaceId).eq("userId", userId))
      .unique();
    const typingUntil = args.typing ? now + 6000 : undefined;
    if (existing) {
      await ctx.db.patch(existing._id, { typingUntil });
    } else {
      await ctx.db.insert("presence", {
        spaceId: args.spaceId,
        userId,
        status: "Hidden",
        hidden: true,
        typingUntil,
        updatedAt: now,
      });
    }
    return { ok: true };
  },
});

export const getPartnerTyping = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const myPrefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    if (myPrefs && !myPrefs.typingIndicatorEnabled) return { partnerTyping: false };

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (!partnerId) return { partnerTyping: false };

    const partnerPrefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", partnerId).eq("spaceId", args.spaceId))
      .unique();
    if (partnerPrefs && !partnerPrefs.typingIndicatorEnabled) return { partnerTyping: false };

    const row = await ctx.db
      .query("presence")
      .withIndex("by_space_user", (q) => q.eq("spaceId", args.spaceId).eq("userId", partnerId))
      .unique();
    return { partnerTyping: Boolean(row?.typingUntil && row.typingUntil > Date.now()) };
  },
});

export const listPinned = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_space_pinned", (q) => q.eq("spaceId", args.spaceId).eq("pinned", true))
      .take(50);
    return rows.filter((m) => !m.deletedForBoth && !(m.deletedForUserIds ?? []).includes(userId));
  },
});

export const searchMessages = query({
  args: { spaceId: v.id("spaces"), queryText: v.string() },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clean = args.queryText.trim();
    if (!clean) return [];
    const hits = await ctx.db
      .query("messages")
      .withSearchIndex("search_body", (q) =>
        q.search("body", clean).eq("spaceId", args.spaceId),
      )
      .take(25);
    return hits.filter((m) => !m.deletedForBoth && !(m.deletedForUserIds ?? []).includes(userId));
  },
});

export const sendMessage = mutation({
  args: {
    spaceId: v.id("spaces"),
    clientId: v.string(),
    type: v.union(
      v.literal("text"),
      v.literal("photo"),
      v.literal("video"),
      v.literal("file"),
      v.literal("voice"),
      v.literal("rich_card"),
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
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    const now = Date.now();

    // Idempotent offline-queue de-duplication via clientId.
    const existing = await ctx.db
      .query("messages")
      .withIndex("by_space_client_id", (q) =>
        q.eq("spaceId", args.spaceId).eq("clientId", args.clientId),
      )
      .unique();
    if (existing) {
      return { id: existing._id, deduplicated: true };
    }

    const id = await ctx.db.insert("messages", {
      spaceId: args.spaceId,
      authorId: userId,
      clientId: args.clientId,
      type: args.type,
      body: args.body.trim().slice(0, 8000),
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      mimeType: args.mimeType,
      bytes: args.bytes,
      durationSec: args.durationSec,
      waveform: args.waveform,
      cardRef: args.cardRef,
      replyToId: args.replyToId,
      pinned: false,
      deliveredAt: now,
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "message",
        genericBody: "Something new in Us.",
        targetRoute: "/(tabs)/chat",
      });
    }

    return { id, deduplicated: false };
  },
});

export const toggleReaction = mutation({
  args: {
    spaceId: v.id("spaces"),
    messageId: v.id("messages"),
    reaction: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const msg = await ctx.db.get(args.messageId);
    if (!msg || msg.spaceId !== args.spaceId) throw new Error("Message not found.");

    const existing = await ctx.db
      .query("messageReactions")
      .withIndex("by_message_user", (q) =>
        q.eq("messageId", args.messageId).eq("userId", userId),
      )
      .unique();

    if (existing && existing.reaction === args.reaction) {
      await ctx.db.delete(existing._id);
      return { reaction: null };
    }
    if (existing) {
      await ctx.db.patch(existing._id, { reaction: args.reaction });
      return { reaction: args.reaction };
    }
    await ctx.db.insert("messageReactions", {
      spaceId: args.spaceId,
      messageId: args.messageId,
      userId,
      reaction: args.reaction,
      createdAt: Date.now(),
    });
    return { reaction: args.reaction };
  },
});

export const editMessage = mutation({
  args: {
    spaceId: v.id("spaces"),
    messageId: v.id("messages"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const msg = await ctx.db.get(args.messageId);
    if (!msg || msg.spaceId !== args.spaceId) throw new Error("Message not found.");
    if (msg.authorId !== userId) throw new Error("Forbidden: only the author can edit.");
    const clean = args.body.trim().slice(0, 8000);
    if (!clean) throw new Error("Message cannot be empty.");
    await ctx.db.patch(msg._id, { body: clean, editedAt: Date.now() });
    return { edited: true };
  },
});

export const deleteMessage = mutation({
  args: {
    spaceId: v.id("spaces"),
    messageId: v.id("messages"),
    scope: v.union(v.literal("me"), v.literal("both")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const msg = await ctx.db.get(args.messageId);
    if (!msg || msg.spaceId !== args.spaceId) throw new Error("Message not found.");

    const candidateKeys = [msg.r2Key, msg.thumbR2Key].filter(
      (k): k is string => Boolean(k),
    );

    if (args.scope === "me") {
      const current = msg.deletedForUserIds ?? [];
      const nextDeleted = current.includes(userId) ? current : [...current, userId];

      const activeMembers = await ctx.db
        .query("spaceMembers")
        .withIndex("by_space_state", (q) =>
          q.eq("spaceId", args.spaceId).eq("state", "active"),
        )
        .take(2);
      const everyoneDeleted =
        activeMembers.length > 0 &&
        activeMembers.every((m) => nextDeleted.includes(m.userId));

      await ctx.db.patch(msg._id, {
        deletedForUserIds: nextDeleted,
        ...(everyoneDeleted
          ? {
              deletedForBoth: true,
              body: "Message deleted",
              r2Key: undefined,
              thumbR2Key: undefined,
              pinned: false,
            }
          : {}),
      });

      if (everyoneDeleted && candidateKeys.length > 0) {
        await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
          spaceId: args.spaceId,
          candidateKeys,
        });
      }
      return { deleted: everyoneDeleted ? "both" : "me" };
    }

    if (msg.authorId !== userId) {
      throw new Error("Forbidden: only the author can delete for both.");
    }
    await ctx.db.patch(msg._id, {
      deletedForBoth: true,
      body: "Message deleted",
      r2Key: undefined,
      thumbR2Key: undefined,
      pinned: false,
    });

    if (candidateKeys.length > 0) {
      await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
        spaceId: args.spaceId,
        candidateKeys,
      });
    }
    return { deleted: "both" };
  },
});

export const pinMessage = mutation({
  args: {
    spaceId: v.id("spaces"),
    messageId: v.id("messages"),
    pinned: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const msg = await ctx.db.get(args.messageId);
    if (!msg || msg.spaceId !== args.spaceId) throw new Error("Message not found.");
    await ctx.db.patch(msg._id, { pinned: args.pinned });
    return { pinned: args.pinned };
  },
});

export const markSeen = mutation({
  args: {
    spaceId: v.id("spaces"),
    messageIds: v.optional(v.array(v.id("messages"))),
    markAllRead: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const prefs = await ctx.db
      .query("preferences")
      .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
      .unique();
    const canSendReceipt = !prefs || prefs.readReceiptsEnabled;
    const now = Date.now();
    let updated = 0;

    // Persist per-user lastSeenChatAt on the server so unread badges stay accurate across restarts & read-receipt preferences.
    if (prefs) {
      await ctx.db.patch(prefs._id, { lastSeenChatAt: now, updatedAt: now });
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
        lastSeenChatAt: now,
        updatedAt: now,
      });
    }

    if (canSendReceipt) {
      const targetIds =
        args.messageIds && args.messageIds.length > 0
          ? args.messageIds.slice(0, 40)
          : args.markAllRead
            ? (
                await ctx.db
                  .query("messages")
                  .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
                  .order("desc")
                  .take(40)
              )
                .filter((m) => m.authorId !== userId && !m.seenAt)
                .map((m) => m._id)
            : [];

      for (const id of targetIds) {
        const msg = await ctx.db.get(id);
        if (msg && msg.spaceId === args.spaceId && msg.authorId !== userId && !msg.seenAt) {
          await ctx.db.patch(id, { seenAt: now });
          updated += 1;
        }
      }
    }

    // Once messages are read in Chat, erase pending unread message notifications for this recipient.
    const recentNotifs = await ctx.db
      .query("notifications")
      .withIndex("by_recipient_created", (q) => q.eq("recipientId", userId))
      .order("desc")
      .take(40);
    for (const notif of recentNotifs) {
      if (notif.spaceId === args.spaceId && notif.category === "message" && !notif.readAt) {
        await ctx.db.delete(notif._id);
      }
    }

    return { updated, lastSeenChatAt: now };
  },
});

export const getUnreadChatCount = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const [prefs, recentMsgs] = await Promise.all([
      ctx.db
        .query("preferences")
        .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
        .unique(),
      ctx.db
        .query("messages")
        .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .take(40),
    ]);
    const cutoff = prefs?.lastSeenChatAt ?? 0;
    return recentMsgs.filter(
      (m) =>
        m.authorId !== userId &&
        !m.seenAt &&
        m.createdAt > cutoff &&
        !m.deletedForBoth &&
        !(m.deletedForUserIds ?? []).includes(userId),
    ).length;
  },
});
