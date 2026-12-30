import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { enforceAndTrackIoBudget, IO_WEIGHTS } from "./lib/ioBudget";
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
        const reactions =
          m.reactionsSummary !== undefined
            ? m.reactionsSummary
            : await ctx.db
                .query("messageReactions")
                .withIndex("by_message", (q) => q.eq("messageId", m._id))
                .take(4);

        let replySafe: { _id: typeof m._id; authorId: typeof m.authorId; body: string } | null =
          null;
        if (m.replyToId) {
          if (m.replyPreviewBody !== undefined && m.replyPreviewAuthorId !== undefined) {
            replySafe = m.replyPreviewBody
              ? { _id: m.replyToId, authorId: m.replyPreviewAuthorId, body: m.replyPreviewBody }
              : null;
          } else {
            const replyDoc = await ctx.db.get(m.replyToId);
            if (
              replyDoc &&
              replyDoc.spaceId === args.spaceId &&
              !replyDoc.deletedForBoth &&
              !(replyDoc.deletedForUserIds ?? []).includes(userId)
            ) {
              replySafe = {
                _id: replyDoc._id,
                authorId: replyDoc.authorId,
                body: replyDoc.body,
              };
            }
          }
        }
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
      // Skip redundant presence writes so typing doesn't re-trigger reactive queries on every keystroke.
      if (args.typing && existing.typingUntil && existing.typingUntil > now + 3500) {
        return { ok: true };
      }
      if (!args.typing && !existing.typingUntil) {
        return { ok: true };
      }
      await ctx.db.patch(existing._id, { typingUntil });
    } else if (args.typing) {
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
    await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.chatMessage);
    const now = Date.now();

    // Run duplicate check, partner lookup, and optional reply target fetch in parallel.
    const [existing, partnerId, replyDoc] = await Promise.all([
      ctx.db
        .query("messages")
        .withIndex("by_space_client_id", (q) =>
          q.eq("spaceId", args.spaceId).eq("clientId", args.clientId),
        )
        .unique(),
      getPartnerUserId(ctx, args.spaceId, userId),
      args.replyToId ? ctx.db.get(args.replyToId) : Promise.resolve(null),
    ]);
    if (existing) {
      return { id: existing._id, deduplicated: true };
    }

    const validReply =
      replyDoc && replyDoc.spaceId === args.spaceId && !replyDoc.deletedForBoth ? replyDoc : null;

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
      replyToId: validReply ? validReply._id : undefined,
      replyPreviewBody: validReply ? validReply.body.slice(0, 280) : undefined,
      replyPreviewAuthorId: validReply ? validReply.authorId : undefined,
      reactionsSummary: [],
      pinned: false,
      deliveredAt: now,
      createdAt: now,
    });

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

    let resultReaction: string | null = args.reaction;
    if (existing && existing.reaction === args.reaction) {
      await ctx.db.delete(existing._id);
      resultReaction = null;
    } else if (existing) {
      await ctx.db.patch(existing._id, { reaction: args.reaction });
    } else {
      await ctx.db.insert("messageReactions", {
        spaceId: args.spaceId,
        messageId: args.messageId,
        userId,
        reaction: args.reaction,
        createdAt: Date.now(),
      });
    }

    const allReactions = await ctx.db
      .query("messageReactions")
      .withIndex("by_message", (q) => q.eq("messageId", args.messageId))
      .take(4);
    await ctx.db.patch(args.messageId, {
      reactionsSummary: allReactions.map((r) => ({ userId: r.userId, reaction: r.reaction })),
    });
    return { reaction: resultReaction };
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
    const replies = await ctx.db
      .query("messages")
      .withIndex("by_reply", (q) => q.eq("replyToId", msg._id))
      .take(25);
    await Promise.all(
      replies.map((r) => ctx.db.patch(r._id, { replyPreviewBody: clean.slice(0, 280) })),
    );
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
    const replies = await ctx.db
      .query("messages")
      .withIndex("by_reply", (q) => q.eq("replyToId", msg._id))
      .take(25);
    await Promise.all(replies.map((r) => ctx.db.patch(r._id, { replyPreviewBody: "" })));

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
    const [prefs, recentNotifs] = await Promise.all([
      ctx.db
        .query("preferences")
        .withIndex("by_user_space", (q) => q.eq("userId", userId).eq("spaceId", args.spaceId))
        .unique(),
      ctx.db
        .query("notifications")
        .withIndex("by_recipient_created", (q) => q.eq("recipientId", userId))
        .order("desc")
        .take(10),
    ]);
    const canSendReceipt = !prefs || prefs.readReceiptsEnabled;
    const now = Date.now();
    let updated = 0;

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

      const fetchedTargets = await Promise.all(targetIds.map((id) => ctx.db.get(id)));
      const toPatch = fetchedTargets.filter(
        (m): m is NonNullable<typeof m> =>
          Boolean(m && m.spaceId === args.spaceId && m.authorId !== userId && !m.seenAt),
      );
      if (toPatch.length > 0) {
        await Promise.all(toPatch.map((m) => ctx.db.patch(m._id, { seenAt: now })));
        updated = toPatch.length;
      }
    }

    // Once messages are read in Chat, erase pending unread message notifications for this recipient.
    const unreadMsgNotifs = recentNotifs.filter(
      (n) => n.spaceId === args.spaceId && n.category === "message" && !n.readAt,
    );
    if (unreadMsgNotifs.length > 0) {
      await Promise.all(unreadMsgNotifs.map((n) => ctx.db.delete(n._id)));
    }

    // Only patch preferences.lastSeenChatAt when needed so reading an already-caught-up thread triggers 0 extra writes.
    let latestPartnerMsgAt = 0;
    if (args.markAllRead || updated > 0 || !prefs?.lastSeenChatAt) {
      const latestMsg = await ctx.db
        .query("messages")
        .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .first();
      if (latestMsg && latestMsg.authorId !== userId) {
        latestPartnerMsgAt = latestMsg.createdAt;
      }
    }

    const prevCutoff = prefs?.lastSeenChatAt ?? 0;
    const shouldAdvanceCutoff =
      !prefs ||
      updated > 0 ||
      unreadMsgNotifs.length > 0 ||
      latestPartnerMsgAt > prevCutoff ||
      (prevCutoff === 0 && Boolean(args.markAllRead));

    if (!prefs) {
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
    } else if (shouldAdvanceCutoff) {
      await ctx.db.patch(prefs._id, { lastSeenChatAt: now, updatedAt: now });
    }

    return { updated, lastSeenChatAt: shouldAdvanceCutoff ? now : prevCutoff };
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
