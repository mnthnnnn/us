import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { enforceAndTrackIoBudget, IO_WEIGHTS } from "./lib/ioBudget";
import {
  getPartnerUserId,
  requireMember,
  sanitizeLetterForMember,
} from "./lib/security";

export const listLetters = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();
    const page = await ctx.db
      .query("letters")
      .withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .paginate(args.paginationOpts);

    const sanitized = page.page
      .filter((l) => l.status !== "cancelled")
      .map((l) => sanitizeLetterForMember(l, userId, now))
      .filter((l): l is NonNullable<typeof l> => l !== null);

    return { ...page, page: sanitized };
  },
});

export const getLetter = query({
  args: {
    spaceId: v.id("spaces"),
    letterId: v.id("letters"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const letter = await ctx.db.get(args.letterId);
    if (!letter || letter.spaceId !== args.spaceId || letter.status === "cancelled") {
      throw new Error("Letter not found.");
    }
    const sanitized = sanitizeLetterForMember(letter, userId, Date.now());
    if (!sanitized) {
      throw new Error("Forbidden: draft is private to its author.");
    }
    return sanitized;
  },
});

/**
 * Search ONLY opened letters whose unlock time has passed on the server.
 * Sealed letters and drafts never appear in search results.
 */
export const searchOpenedLetters = query({
  args: {
    spaceId: v.id("spaces"),
    queryText: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clean = args.queryText.trim();
    if (!clean) return [];
    const now = Date.now();

    const hits = await ctx.db
      .query("letters")
      .withSearchIndex("search_body", (q) =>
        q.search("body", clean).eq("spaceId", args.spaceId).eq("status", "opened"),
      )
      .take(25);

    return hits
      .filter((l) => l.unlockAt <= now)
      .map((l) => sanitizeLetterForMember(l, userId, now))
      .filter((l): l is NonNullable<typeof l> => l !== null);
  },
});

export const createLetter = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.union(v.literal("letter"), v.literal("secret_drop"), v.literal("time_capsule")),
    title: v.string(),
    body: v.string(),
    mediaR2Keys: v.optional(v.array(v.string())),
    unlockAt: v.number(),
    timezone: v.optional(v.string()),
    asDraft: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    for (const k of args.mediaR2Keys ?? []) {
      assertSpaceObjectKey(args.spaceId, k);
    }
    const now = Date.now();
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    const recipientId = partnerId ?? userId;

    const cleanTitle = args.title.trim().slice(0, 140);
    const cleanBody = args.body.trim().slice(0, 20000);
    if (!cleanTitle) throw new Error("Title is required.");
    if (!args.asDraft && !cleanBody) throw new Error("Letter body cannot be empty.");

    const shouldSeal = !args.asDraft && args.unlockAt > now;
    const status = args.asDraft ? "draft" : shouldSeal ? "sealed" : "opened";

    const id = await ctx.db.insert("letters", {
      spaceId: args.spaceId,
      authorId: userId,
      recipientId,
      kind: args.kind,
      title: cleanTitle,
      body: cleanBody,
      mediaR2Keys: args.mediaR2Keys,
      unlockAt: args.unlockAt,
      timezone: args.timezone?.trim() || "Asia/Kolkata",
      status,
      openedAt: status === "opened" ? now : undefined,
      createdAt: now,
    });

    if (status === "opened" && partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "letter_unlock",
        genericBody: "A letter for you has opened.",
        targetRoute: `/letters/${id}`,
      });
    }

    return { id, status };
  },
});

export const cancelLetter = mutation({
  args: {
    spaceId: v.id("spaces"),
    letterId: v.id("letters"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const letter = await ctx.db.get(args.letterId);
    if (!letter || letter.spaceId !== args.spaceId) throw new Error("Letter not found.");
    if (letter.authorId !== userId) throw new Error("Forbidden: only the author can cancel.");
    if (letter.status === "opened") throw new Error("Opened letters are already keepsakes.");
    await ctx.db.patch(letter._id, { status: "cancelled" });
    return { cancelled: true };
  },
});

export const updateDraftLetter = mutation({
  args: {
    spaceId: v.id("spaces"),
    letterId: v.id("letters"),
    title: v.string(),
    body: v.string(),
    unlockAt: v.number(),
    timezone: v.optional(v.string()),
    sealNow: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const letter = await ctx.db.get(args.letterId);
    if (!letter || letter.spaceId !== args.spaceId) throw new Error("Letter not found.");
    if (letter.authorId !== userId) throw new Error("Forbidden: only the author can edit.");
    if (letter.status === "opened" || letter.status === "cancelled") {
      throw new Error("Opened or cancelled letters cannot be edited.");
    }
    const now = Date.now();
    const cleanTitle = args.title.trim().slice(0, 140);
    const cleanBody = args.body.trim().slice(0, 20000);
    if (!cleanTitle) throw new Error("Title is required.");

    let nextStatus: "draft" | "sealed" | "opened" = letter.status;
    let openedAt = letter.openedAt;
    if (args.sealNow) {
      if (!cleanBody) throw new Error("Letter body cannot be empty.");
      nextStatus = args.unlockAt > now ? "sealed" : "opened";
      if (nextStatus === "opened") openedAt = now;
    }

    await ctx.db.patch(letter._id, {
      title: cleanTitle,
      body: cleanBody,
      unlockAt: args.unlockAt,
      timezone: args.timezone?.trim() || letter.timezone,
      status: nextStatus,
      openedAt,
    });

    if (nextStatus === "opened") {
      const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
      if (partnerId) {
        await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
          spaceId: args.spaceId,
          recipientId: partnerId,
          category: "letter_unlock",
          genericBody: "A letter for you has opened.",
          targetRoute: `/letters/${letter._id}`,
        });
      }
    }
    return { status: nextStatus };
  },
});

export const openUnlockedLetter = mutation({
  args: {
    spaceId: v.id("spaces"),
    letterId: v.id("letters"),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const letter = await ctx.db.get(args.letterId);
    if (!letter || letter.spaceId !== args.spaceId || letter.status === "cancelled") {
      throw new Error("Letter not found.");
    }
    const now = Date.now();
    if (letter.unlockAt > now) {
      throw new Error("Locked: unlock time has not arrived on the server.");
    }
    if (letter.status === "sealed") {
      await ctx.db.patch(letter._id, { status: "opened", openedAt: now });
    }
    return { opened: true };
  },
});

/**
 * Scheduled cron mutation: validates server time and flips sealed letters to opened.
 * Phone clocks are never trusted.
 */
export const unlockDueLetters = internalMutation({
  args: {},
  handler: async (ctx) => {
    const budget = await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.cronTick, { tier: "soft" });
    if (!budget.allowed) return { unlockedCount: 0, skippedForBudget: true };
    const now = Date.now();
    const due = await ctx.db
      .query("letters")
      .withIndex("by_status_unlock", (q) => q.eq("status", "sealed").lte("unlockAt", now))
      .take(100);

    for (const letter of due) {
      const space = await ctx.db.get(letter.spaceId);
      if (!space || space.status === "disconnected") continue;

      await ctx.db.patch(letter._id, {
        status: "opened",
        openedAt: now,
      });

      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: letter.spaceId,
        recipientId: letter.recipientId,
        category: "letter_unlock",
        genericBody: "A letter for you has opened.",
        targetRoute: `/letters/${letter._id}`,
      });
    }
    return { unlockedCount: due.length };
  },
});
