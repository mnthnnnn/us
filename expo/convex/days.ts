import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import {
  checkRateLimit,
  formatDateKey,
  getPartnerUserId,
  requireMember,
} from "./lib/security";

export const getTodayState = query({
  args: {
    spaceId: v.id("spaces"),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const tz = args.timezone ?? "Asia/Kolkata";
    const dateKey = formatDateKey(Date.now(), tz);

    let question = await ctx.db
      .query("dailyQuestions")
      .withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId).eq("dateKey", dateKey))
      .first();

    if (!question) {
      question = await ctx.db
        .query("dailyQuestions")
        .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .first();
    }

    if (!question) return null;

    const answers = await ctx.db
      .query("dailyAnswers")
      .withIndex("by_question", (q) => q.eq("questionId", question._id))
      .take(2);

    const myAnswer = answers.find((a) => a.authorId === userId) ?? null;
    const partnerAnswer = answers.find((a) => a.authorId !== userId) ?? null;
    const isRevealed = Boolean(
      myAnswer?.revealedAt && partnerAnswer?.revealedAt && !myAnswer.skipped && !partnerAnswer.skipped,
    );

    const reactions = await ctx.db
      .query("dailyAnswerReactions")
      .withIndex("by_question", (q) => q.eq("questionId", question._id))
      .take(4);

    return {
      question,
      myAnswer: myAnswer
        ? {
            _id: myAnswer._id,
            body: myAnswer.body,
            skipped: myAnswer.skipped,
            privateMood: myAnswer.privateMood,
            photoR2Key: myAnswer.photoR2Key,
            revealedAt: myAnswer.revealedAt,
          }
        : null,
      // Server-sealed: partner answer text is NEVER returned before reveal.
      partnerStatus: {
        answered: Boolean(partnerAnswer && !partnerAnswer.skipped),
        skipped: Boolean(partnerAnswer?.skipped),
        body: isRevealed ? partnerAnswer?.body ?? null : null,
        photoR2Key: isRevealed ? partnerAnswer?.photoR2Key ?? null : null,
        revealedAt: partnerAnswer?.revealedAt ?? null,
      },
      reactions: isRevealed ? reactions : [],
      isRevealed,
    };
  },
});

const CURATED_DAILY_PROMPTS = [
  { category: "thoughtful" as const, prompt: "What small ordinary moment from this week felt unexpectedly warm?" },
  { category: "memory" as const, prompt: "What tiny detail from the last time we met do you still picture?" },
  { category: "appreciation" as const, prompt: "What is one quiet thing the other person does that makes hard days easier?" },
  { category: "fun" as const, prompt: "If we had a completely unscheduled Sunday tomorrow, what would we do by 4 pm?" },
  { category: "future" as const, prompt: "What is one small ritual you want us to keep even five years from now?" },
];

export const ensureTodayQuestion = mutation({
  args: {
    spaceId: v.id("spaces"),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const tz = args.timezone ?? "Asia/Kolkata";
    const dateKey = formatDateKey(now, tz);

    const existing = await ctx.db
      .query("dailyQuestions")
      .withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId).eq("dateKey", dateKey))
      .first();
    if (existing) return { id: existing._id, created: false };

    const dayIndex = Math.floor(now / 86_400_000) % CURATED_DAILY_PROMPTS.length;
    const chosen = CURATED_DAILY_PROMPTS[dayIndex]!;
    const id = await ctx.db.insert("dailyQuestions", {
      spaceId: args.spaceId,
      dateKey,
      category: chosen.category,
      prompt: chosen.prompt,
      isCustom: false,
      createdAt: now,
    });
    return { id, created: true };
  },
});

export const reactToTodayAnswer = mutation({
  args: {
    spaceId: v.id("spaces"),
    questionId: v.id("dailyQuestions"),
    reaction: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const question = await ctx.db.get(args.questionId);
    if (!question || question.spaceId !== args.spaceId) {
      throw new Error("Question not found.");
    }
    const existing = await ctx.db
      .query("dailyAnswerReactions")
      .withIndex("by_question_user", (q) =>
        q.eq("questionId", args.questionId).eq("userId", userId),
      )
      .unique();

    if (existing && existing.reaction === args.reaction) {
      await ctx.db.delete(existing._id);
      return { reaction: null };
    }
    if (existing) {
      await ctx.db.patch(existing._id, { reaction: args.reaction, createdAt: Date.now() });
      return { reaction: args.reaction };
    }
    await ctx.db.insert("dailyAnswerReactions", {
      spaceId: args.spaceId,
      questionId: args.questionId,
      userId,
      reaction: args.reaction,
      createdAt: Date.now(),
    });
    return { reaction: args.reaction };
  },
});

export const savePrivateMood = mutation({
  args: {
    spaceId: v.id("spaces"),
    questionId: v.id("dailyQuestions"),
    privateMood: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const existing = await ctx.db
      .query("dailyAnswers")
      .withIndex("by_question_author", (q) =>
        q.eq("questionId", args.questionId).eq("authorId", userId),
      )
      .unique();
    if (!existing) return { updated: false };
    await ctx.db.patch(existing._id, { privateMood: args.privateMood, updatedAt: Date.now() });
    return { updated: true };
  },
});

export const listHistory = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const page = await ctx.db
      .query("dailyQuestions")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .paginate(args.paginationOpts);

    const hydrated = await Promise.all(
      page.page.map(async (qDoc) => {
        const answers = await ctx.db
          .query("dailyAnswers")
          .withIndex("by_question", (q) => q.eq("questionId", qDoc._id))
          .take(2);
        const allRevealed =
          answers.length === 2 &&
          answers.every((a) => Boolean(a.revealedAt) || a.skipped);

        return {
          question: qDoc,
          revealed: allRevealed,
          answers: allRevealed
            ? answers.map((a) => ({
                authorId: a.authorId,
                body: a.skipped ? null : a.body,
                skipped: a.skipped,
              }))
            : [],
        };
      }),
    );

    return { ...page, page: hydrated };
  },
});

export const submitAnswer = mutation({
  args: {
    spaceId: v.id("spaces"),
    questionId: v.id("dailyQuestions"),
    body: v.string(),
    privateMood: v.optional(v.string()),
    photoR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.photoR2Key) assertSpaceObjectKey(args.spaceId, args.photoR2Key);
    const now = Date.now();
    const cleanBody = args.body.trim().slice(0, 4000);
    if (!cleanBody) throw new Error("Answer cannot be empty.");

    const question = await ctx.db.get(args.questionId);
    if (!question || question.spaceId !== args.spaceId) {
      throw new Error("Question not found in this space.");
    }

    const existing = await ctx.db
      .query("dailyAnswers")
      .withIndex("by_question_author", (q) =>
        q.eq("questionId", args.questionId).eq("authorId", userId),
      )
      .unique();

    if (existing?.revealedAt) {
      throw new Error("Already revealed as a keepsake and locked.");
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        body: cleanBody,
        privateMood: args.privateMood,
        photoR2Key: args.photoR2Key,
        skipped: false,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("dailyAnswers", {
        spaceId: args.spaceId,
        questionId: args.questionId,
        authorId: userId,
        body: cleanBody,
        privateMood: args.privateMood,
        photoR2Key: args.photoR2Key,
        skipped: false,
        updatedAt: now,
      });
    }

    // Check if both members have now answered -> compute reveal server-side!
    const allAnswers = await ctx.db
      .query("dailyAnswers")
      .withIndex("by_question", (q) => q.eq("questionId", args.questionId))
      .take(2);

    const activeAnswers = allAnswers.filter((a) => !a.skipped);
    if (activeAnswers.length === 2) {
      for (const ans of activeAnswers) {
        if (!ans.revealedAt) {
          await ctx.db.patch(ans._id, { revealedAt: now });
        }
      }
      const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
      if (partnerId) {
        await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
          spaceId: args.spaceId,
          recipientId: partnerId,
          category: "reveal",
          genericBody: "Your answers are ready, together.",
          targetRoute: "/(tabs)/days",
        });
      }
    }

    return { revealed: activeAnswers.length === 2 };
  },
});

export const skipToday = mutation({
  args: {
    spaceId: v.id("spaces"),
    questionId: v.id("dailyQuestions"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const existing = await ctx.db
      .query("dailyAnswers")
      .withIndex("by_question_author", (q) =>
        q.eq("questionId", args.questionId).eq("authorId", userId),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { skipped: true, body: "", updatedAt: now });
    } else {
      await ctx.db.insert("dailyAnswers", {
        spaceId: args.spaceId,
        questionId: args.questionId,
        authorId: userId,
        body: "",
        skipped: true,
        updatedAt: now,
      });
    }
    return { skipped: true };
  },
});

export const addCustomPrompt = mutation({
  args: {
    spaceId: v.id("spaces"),
    prompt: v.string(),
    category: v.union(
      v.literal("thoughtful"),
      v.literal("memory"),
      v.literal("appreciation"),
      v.literal("fun"),
      v.literal("future"),
    ),
    dateKey: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clean = args.prompt.trim().slice(0, 300);
    if (!clean) throw new Error("Prompt cannot be empty.");
    const id = await ctx.db.insert("dailyQuestions", {
      spaceId: args.spaceId,
      dateKey: args.dateKey,
      category: args.category,
      prompt: clean,
      authorId: userId,
      isCustom: true,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const getLittleWindows = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const recent = await ctx.db
      .query("littleWindows")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(10);

    return recent.filter((w) => !w.expiresAt || w.expiresAt > now);
  },
});

export const postLittleWindow = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.union(v.literal("photo"), v.literal("clip"), v.literal("voice"), v.literal("note")),
    caption: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    blurhash: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    bytes: v.optional(v.number()),
    expiresInHours: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    const now = Date.now();
    const expiresAt = args.expiresInHours ? now + args.expiresInHours * 60 * 60 * 1000 : undefined;

    const id = await ctx.db.insert("littleWindows", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: args.kind,
      caption: args.caption.trim().slice(0, 500),
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      blurhash: args.blurhash,
      mimeType: args.mimeType,
      bytes: args.bytes,
      expiresAt,
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "little_window",
        genericBody: "A new moment in Us.",
        targetRoute: "/little-window",
      });
      const partnerTokens = await ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", partnerId))
        .take(5);
      if (partnerTokens.length > 0) {
        await ctx.scheduler.runAfter(0, internal.notifications.sendExpoPush, {
          tokens: partnerTokens.map((t) => t.token),
          title: "Us",
          body: "Little Window updated",
          route: "/little-window",
          widgetType: "LITTLE_WINDOW_WIDGET_UPDATE",
        });
      }
    }

    return { id };
  },
});

export const reactToLittleWindow = mutation({
  args: {
    spaceId: v.id("spaces"),
    windowId: v.id("littleWindows"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const win = await ctx.db.get(args.windowId);
    if (!win || win.spaceId !== args.spaceId) {
      throw new Error("Little Window moment not found.");
    }
    const existing = win.reactionByUserIds ?? [];
    const loved = existing.includes(userId);
    const next = loved ? existing.filter((id) => id !== userId) : [...existing, userId];
    await ctx.db.patch(win._id, { reactionByUserIds: next });

    if (!loved && win.authorId !== userId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: win.authorId,
        category: "ping",
        genericBody: "A gentle heart on your Little Window.",
        targetRoute: "/little-window",
      });
    }
    return { loved: !loved };
  },
});

export const saveLittleWindowToMemories = mutation({
  args: {
    spaceId: v.id("spaces"),
    windowId: v.id("littleWindows"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const win = await ctx.db.get(args.windowId);
    if (!win || win.spaceId !== args.spaceId) {
      throw new Error("Little Window moment not found.");
    }
    if (win.savedToMemoryId) {
      return { memoryId: win.savedToMemoryId, alreadySaved: true };
    }
    const now = Date.now();
    const memoryId = await ctx.db.insert("memories", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: win.r2Key ? (win.kind === "clip" ? "clip" : "photo") : "note",
      title: "Saved from Little Window",
      caption: win.caption || "Kept quietly from Little Window.",
      r2Key: win.r2Key,
      thumbR2Key: win.thumbR2Key,
      blurhash: win.blurhash,
      mimeType: win.mimeType,
      bytes: win.bytes,
      takenAt: win.createdAt,
      dateKey: new Date(win.createdAt).toISOString().slice(5, 10),
      tags: ["little-window"],
      isFavourite: false,
      createdAt: now,
    });
    await ctx.db.patch(win._id, { savedToMemoryId: memoryId });
    return { memoryId, alreadySaved: false };
  },
});

export const sendPing = mutation({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    // Gently rate-limited: max 5 pings per 30 minutes, no count ever stored for UI.
    await checkRateLimit(ctx, `ping:${args.spaceId}:${userId}`, 5, 30 * 60 * 1000, now);

    await ctx.db.insert("pings", {
      spaceId: args.spaceId,
      senderId: userId,
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "ping",
        genericBody: "Someone is thinking of you.",
        targetRoute: "/(tabs)",
      });
    }

    return { sent: true };
  },
});

export const getPresence = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const rows = await ctx.db
      .query("presence")
      .withIndex("by_space_user", (q) => q.eq("spaceId", args.spaceId))
      .take(2);

    return rows.map((row) => {
      const expired = Boolean(row.expiresAt && row.expiresAt <= now);
      return {
        userId: row.userId,
        status: row.hidden || expired ? ("Hidden" as const) : row.status,
        note: row.hidden || expired ? undefined : row.note,
        updatedAt: row.updatedAt,
      };
    });
  },
});

export const updatePresence = mutation({
  args: {
    spaceId: v.id("spaces"),
    status: v.union(
      v.literal("Available"),
      v.literal("Up for a call"),
      v.literal("Busy"),
      v.literal("Sleeping"),
      v.literal("Hidden"),
    ),
    note: v.optional(v.string()),
    expiresInHours: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const now = Date.now();
    const hidden = args.status === "Hidden";
    const expiresAt =
      !hidden && args.expiresInHours ? now + args.expiresInHours * 60 * 60 * 1000 : undefined;

    const existing = await ctx.db
      .query("presence")
      .withIndex("by_space_user", (q) => q.eq("spaceId", args.spaceId).eq("userId", userId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        status: args.status,
        note: hidden ? undefined : args.note?.trim().slice(0, 120),
        expiresAt,
        hidden,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("presence", {
        spaceId: args.spaceId,
        userId,
        status: args.status,
        note: hidden ? undefined : args.note?.trim().slice(0, 120),
        expiresAt,
        hidden,
        updatedAt: now,
      });
    }
    return { updated: true };
  },
});
