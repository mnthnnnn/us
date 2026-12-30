import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { enforceAndTrackIoBudget, IO_WEIGHTS } from "./lib/ioBudget";
import { checkRateLimit, getPartnerUserId, requireMember } from "./lib/security";

const DOODLE_PROMPTS = [
  "Draw how today felt in two strokes",
  "Sketch where we should drink chai next",
  "Leave a tiny note in your own handwriting",
  "Draw something from our favourite evening",
];

export const getActiveDoodle = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const active = await ctx.db
      .query("doodles")
      .withIndex("by_space_updated", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .first();

    const doodle = active && active.status === "active" ? active : null;
    if (!doodle) {
      return {
        doodle: null,
        strokes: [],
        partnerCursor: null,
        clearWaitingForPartner: false,
      };
    }

    const [strokes, cursors] = await Promise.all([
      ctx.db
        .query("doodleStrokes")
        .withIndex("by_doodle_created", (q) => q.eq("doodleId", doodle._id))
        .order("asc")
        .take(100),
      ctx.db
        .query("doodleCursors")
        .withIndex("by_doodle_user", (q) => q.eq("doodleId", doodle._id))
        .take(4),
    ]);

    const partnerCursorRaw = cursors.find(
      (c) => c.userId !== userId && c.active && now - c.updatedAt < 6500,
    );

    return {
      doodle,
      strokes,
      partnerCursor: partnerCursorRaw
        ? { x: partnerCursorRaw.x, y: partnerCursorRaw.y, updatedAt: partnerCursorRaw.updatedAt }
        : null,
      clearWaitingForPartner:
        doodle.clearConfirmedBy.length === 1 && !doodle.clearConfirmedBy.includes(userId),
      iRequestedClear: doodle.clearConfirmedBy.includes(userId),
    };
  },
});

export const ensureActiveDoodle = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.optional(v.string()),
    backgroundR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.backgroundR2Key) assertSpaceObjectKey(args.spaceId, args.backgroundR2Key);
    const existing = await ctx.db
      .query("doodles")
      .withIndex("by_space_updated", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .first();

    if (existing && existing.status === "active") {
      if (args.backgroundR2Key !== undefined || args.title !== undefined) {
        await ctx.db.patch(existing._id, {
          ...(args.backgroundR2Key !== undefined ? { backgroundR2Key: args.backgroundR2Key } : {}),
          ...(args.title !== undefined ? { title: args.title.trim().slice(0, 120) } : {}),
          updatedAt: Date.now(),
        });
      }
      return { doodleId: existing._id };
    }

    const now = Date.now();
    const prompt = DOODLE_PROMPTS[new Date(now).getDate() % DOODLE_PROMPTS.length]!;
    const doodleId = await ctx.db.insert("doodles", {
      spaceId: args.spaceId,
      title: args.title?.trim().slice(0, 120) || "Canvas together",
      prompt,
      backgroundR2Key: args.backgroundR2Key,
      status: "active",
      clearConfirmedBy: [],
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });
    return { doodleId };
  },
});

export const addStroke = mutation({
  args: {
    spaceId: v.id("spaces"),
    doodleId: v.optional(v.id("doodles")),
    color: v.string(),
    width: v.number(),
    isEraser: v.optional(v.boolean()),
    points: v.array(v.object({ x: v.number(), y: v.number() })),
    sticker: v.optional(v.object({ emoji: v.string(), x: v.number(), y: v.number() })),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.doodleStroke);
    const now = Date.now();

    let doodleId = args.doodleId;
    if (!doodleId) {
      const latest = await ctx.db
        .query("doodles")
        .withIndex("by_space_updated", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .first();
      if (latest && latest.status === "active") {
        doodleId = latest._id;
      } else {
        doodleId = await ctx.db.insert("doodles", {
          spaceId: args.spaceId,
          title: "Canvas together",
          prompt: DOODLE_PROMPTS[new Date(now).getDate() % DOODLE_PROMPTS.length]!,
          status: "active",
          clearConfirmedBy: [],
          createdBy: userId,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const doodle = await ctx.db.get(doodleId);
    if (!doodle || doodle.spaceId !== args.spaceId) {
      throw new Error("Doodle not found.");
    }

    const clampedPoints = args.points.slice(0, 120).map((p) => ({
      x: Math.max(0, Math.min(1, p.x)),
      y: Math.max(0, Math.min(1, p.y)),
    }));

    const strokeId = await ctx.db.insert("doodleStrokes", {
      spaceId: args.spaceId,
      doodleId,
      authorId: userId,
      color: args.color.slice(0, 24),
      width: Math.max(1, Math.min(28, args.width)),
      isEraser: Boolean(args.isEraser),
      points: clampedPoints,
      sticker: args.sticker
        ? {
            emoji: args.sticker.emoji.slice(0, 8),
            x: Math.max(0, Math.min(1, args.sticker.x)),
            y: Math.max(0, Math.min(1, args.sticker.y)),
          }
        : undefined,
      createdAt: now,
    });

    await ctx.db.patch(doodleId, {
      updatedAt: now,
      clearConfirmedBy: [],
    });

    return { strokeId, doodleId };
  },
});

export const updateCursor = mutation({
  args: {
    spaceId: v.id("spaces"),
    doodleId: v.id("doodles"),
    x: v.number(),
    y: v.number(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const existing = await ctx.db
      .query("doodleCursors")
      .withIndex("by_doodle_user", (q) =>
        q.eq("doodleId", args.doodleId).eq("userId", userId),
      )
      .unique();
    const now = Date.now();
    const x = Math.max(0, Math.min(1, args.x));
    const y = Math.max(0, Math.min(1, args.y));
    if (existing) {
      await ctx.db.patch(existing._id, { x, y, active: args.active, updatedAt: now });
    } else {
      await ctx.db.insert("doodleCursors", {
        spaceId: args.spaceId,
        doodleId: args.doodleId,
        userId,
        x,
        y,
        active: args.active,
        updatedAt: now,
      });
    }
    return { ok: true };
  },
});

export const undoMyLastStroke = mutation({
  args: {
    spaceId: v.id("spaces"),
    doodleId: v.id("doodles"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const strokes = await ctx.db
      .query("doodleStrokes")
      .withIndex("by_doodle_created", (q) => q.eq("doodleId", args.doodleId))
      .order("desc")
      .take(100);
    const mine = strokes.find((s) => s.authorId === userId);
    if (!mine) return { removed: false };
    await ctx.db.delete(mine._id);
    return { removed: true };
  },
});

export const requestClearDoodle = mutation({
  args: {
    spaceId: v.id("spaces"),
    doodleId: v.id("doodles"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const doodle = await ctx.db.get(args.doodleId);
    if (!doodle || doodle.spaceId !== args.spaceId) {
      throw new Error("Doodle not found.");
    }

    const strokes = await ctx.db
      .query("doodleStrokes")
      .withIndex("by_doodle_created", (q) => q.eq("doodleId", args.doodleId))
      .take(250);
    const partnerDrew = strokes.some((s) => s.authorId !== userId);
    const confirmed = doodle.clearConfirmedBy.includes(userId)
      ? doodle.clearConfirmedBy
      : [...doodle.clearConfirmedBy, userId];

    // If only one person drew OR both members confirmed clear, wipe all strokes cleanly.
    if (!partnerDrew || confirmed.length >= 2) {
      for (const s of strokes) await ctx.db.delete(s._id);
      await ctx.db.patch(doodle._id, {
        clearConfirmedBy: [],
        updatedAt: Date.now(),
      });
      return { cleared: true, waitingForPartner: false };
    }

    await ctx.db.patch(doodle._id, { clearConfirmedBy: confirmed });
    return { cleared: false, waitingForPartner: true };
  },
});

export const invitePartnerToDoodle = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.doodleStroke);
    const now = Date.now();
    await checkRateLimit(ctx, `doodle:invite:${args.spaceId}:${userId}`, 6, 30 * 60 * 1000, now);
    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (!partnerId) return { sent: false };

    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    const who = profile?.displayName ?? "Your partner";
    await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
      spaceId: args.spaceId,
      recipientId: partnerId,
      category: "ping",
      genericBody: `${who} is doodling on your shared canvas — tap to draw together.`,
      targetRoute: "/us/doodle",
    });
    return { sent: true };
  },
});

export const saveDoodleToDiaryAndMemories = mutation({
  args: {
    spaceId: v.id("spaces"),
    doodleId: v.id("doodles"),
    title: v.optional(v.string()),
    caption: v.optional(v.string()),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);

    const doodle = await ctx.db.get(args.doodleId);
    if (!doodle || doodle.spaceId !== args.spaceId) {
      throw new Error("Doodle not found.");
    }

    const strokes = await ctx.db
      .query("doodleStrokes")
      .withIndex("by_doodle_created", (q) => q.eq("doodleId", args.doodleId))
      .take(250);

    const now = Date.now();
    const dateIso = new Date(now).toISOString().slice(0, 10);
    const title = args.title?.trim().slice(0, 120) || doodle.title || "Doodle together";
    const caption =
      args.caption?.trim().slice(0, 500) ||
      `Drawn together (${strokes.length} strokes) · "${doodle.prompt}"`;

    const memoryId = await ctx.db.insert("memories", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: args.r2Key ? "photo" : "note",
      title,
      caption,
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      takenAt: now,
      dateKey: dateIso.slice(5, 10),
      tags: ["doodle", "canvas"],
      isFavourite: false,
      createdAt: now,
    });

    const diaryId = await ctx.db.insert("diaryEntries", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: "doodle",
      title,
      caption,
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      tags: ["doodle"],
      dateIso,
      createdAt: now,
    });

    await ctx.db.insert("messages", {
      spaceId: args.spaceId,
      authorId: userId,
      clientId: `doodle-save-${args.doodleId}-${now}`,
      type: "rich_card",
      body: `Saved a shared doodle: ${title}`,
      cardRef: {
        kind: "memory",
        title,
        subtitle: caption.slice(0, 90),
        route: "/us/diary",
      },
      pinned: false,
      deliveredAt: now,
      createdAt: now,
    });

    await ctx.db.patch(doodle._id, {
      status: "saved",
      savedMemoryId: memoryId,
      updatedAt: now,
    });

    return { memoryId, diaryId };
  },
});
