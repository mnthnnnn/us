import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { enforceAndTrackIoBudget, IO_WEIGHTS } from "./lib/ioBudget";
import { getPartnerUserId, requireMember } from "./lib/security";

export const listMemories = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
    favouritesOnly: v.optional(v.boolean()),
    collectionId: v.optional(v.id("collections")),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    let page;
    if (args.favouritesOnly) {
      page = await ctx.db
        .query("memories")
        .withIndex("by_space_favourite", (q) =>
          q.eq("spaceId", args.spaceId).eq("isFavourite", true),
        )
        .order("desc")
        .paginate(args.paginationOpts);
    } else if (args.collectionId) {
      page = await ctx.db
        .query("memories")
        .withIndex("by_space_collection", (q) =>
          q.eq("spaceId", args.spaceId).eq("collectionId", args.collectionId),
        )
        .order("desc")
        .paginate(args.paginationOpts);
    } else {
      page = await ctx.db
        .query("memories")
        .withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .paginate(args.paginationOpts);
    }

    const enriched = await Promise.all(
      page.page.map(async (m) => {
        const [reactions, comments] = await Promise.all([
          ctx.db
            .query("memoryReactions")
            .withIndex("by_memory", (q) => q.eq("memoryId", m._id))
            .take(4),
          ctx.db
            .query("memoryComments")
            .withIndex("by_memory_created", (q) => q.eq("memoryId", m._id))
            .order("asc")
            .take(20),
        ]);
        return { ...m, reactions, comments };
      }),
    );
    return { ...page, page: enriched };
  },
});

export const listOnThisDay = query({
  args: {
    spaceId: v.id("spaces"),
    monthDayKey: v.string(), // e.g. "12-29"
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("memories")
      .withIndex("by_space_date_key", (q) =>
        q.eq("spaceId", args.spaceId).eq("dateKey", args.monthDayKey),
      )
      .order("desc")
      .take(10);
  },
});

export const searchMemories = query({
  args: {
    spaceId: v.id("spaces"),
    queryText: v.string(),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const clean = args.queryText.trim();
    if (!clean) return [];
    return ctx.db
      .query("memories")
      .withSearchIndex("search_caption", (q) =>
        q.search("caption", clean).eq("spaceId", args.spaceId),
      )
      .take(25);
  },
});

export const listCollections = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    return ctx.db
      .query("collections")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(50);
  },
});

export const createCollection = mutation({
  args: {
    spaceId: v.id("spaces"),
    title: v.string(),
    kind: v.union(v.literal("trips"), v.literal("celebrations"), v.literal("everyday"), v.literal("custom")),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const clean = args.title.trim().slice(0, 80);
    if (!clean) throw new Error("Collection title is required.");
    const id = await ctx.db.insert("collections", {
      spaceId: args.spaceId,
      title: clean,
      kind: args.kind,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const addMemory = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.union(v.literal("photo"), v.literal("clip"), v.literal("note"), v.literal("link")),
    title: v.string(),
    caption: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    blurhash: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    bytes: v.optional(v.number()),
    takenAt: v.optional(v.number()),
    placeLabel: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    collectionId: v.optional(v.id("collections")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.mediaUpload);
    const now = Date.now();
    const taken = args.takenAt ?? now;
    const dateKey = new Date(taken).toISOString().slice(5, 10);

    const id = await ctx.db.insert("memories", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: args.kind,
      title: args.title.trim().slice(0, 140),
      caption: args.caption.trim().slice(0, 2000),
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      blurhash: args.blurhash,
      mimeType: args.mimeType,
      bytes: args.bytes,
      takenAt: taken,
      dateKey,
      placeLabel: args.placeLabel?.trim().slice(0, 100),
      tags: (args.tags ?? []).slice(0, 10),
      collectionId: args.collectionId,
      isFavourite: false,
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "memory",
        genericBody: "A new memory in Us.",
        targetRoute: "/(tabs)/memories",
      });
    }

    return { id };
  },
});

export const toggleMemoryFavourite = mutation({
  args: {
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const mem = await ctx.db.get(args.memoryId);
    if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
    await ctx.db.patch(mem._id, { isFavourite: !mem.isFavourite });
    return { isFavourite: !mem.isFavourite };
  },
});

export const listClips = query({
  args: {
    spaceId: v.id("spaces"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const [page, members] = await Promise.all([
      ctx.db
        .query("clips")
        .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
        .order("desc")
        .paginate(args.paginationOpts),
      ctx.db
        .query("spaceMembers")
        .withIndex("by_space", (q) => q.eq("spaceId", args.spaceId))
        .take(4),
    ]);

    const profiles = await Promise.all(
      members.map((m) =>
        ctx.db.query("profiles").withIndex("by_user", (q) => q.eq("userId", m.userId)).unique(),
      ),
    );
    const profileMap = new Map(
      profiles.filter((p): p is NonNullable<typeof p> => Boolean(p)).map((p) => [p.userId, p]),
    );

    const enriched = await Promise.all(
      page.page.map(async (clip) => {
        const comments = await ctx.db
          .query("clipComments")
          .withIndex("by_clip_created", (q) => q.eq("clipId", clip._id))
          .order("asc")
          .take(20);
        const authorProf = profileMap.get(clip.authorId);
        return {
          ...clip,
          authorName: authorProf?.displayName ?? null,
          authorAvatarR2Key: authorProf?.avatarR2Key ?? null,
          comments,
        };
      }),
    );
    return { ...page, page: enriched };
  },
});

export const addClip = mutation({
  args: {
    spaceId: v.id("spaces"),
    r2Key: v.string(),
    posterR2Key: v.string(),
    blurhash: v.optional(v.string()),
    mimeType: v.string(),
    bytes: v.number(),
    durationSec: v.number(),
    width: v.number(),
    height: v.number(),
    caption: v.string(),
    tags: v.optional(v.array(v.string())),
    collectionId: v.optional(v.id("collections")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    assertSpaceObjectKey(args.spaceId, args.r2Key);
    assertSpaceObjectKey(args.spaceId, args.posterR2Key);
    await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.mediaUpload);
    const now = Date.now();
    const id = await ctx.db.insert("clips", {
      spaceId: args.spaceId,
      authorId: userId,
      r2Key: args.r2Key,
      posterR2Key: args.posterR2Key,
      blurhash: args.blurhash,
      mimeType: args.mimeType,
      bytes: args.bytes,
      durationSec: args.durationSec,
      width: args.width,
      height: args.height,
      caption: args.caption.trim().slice(0, 1000),
      tags: (args.tags ?? []).slice(0, 10),
      collectionId: args.collectionId,
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "clip",
        genericBody: "A new clip in Us.",
        targetRoute: "/memories/clips",
      });
    }
    return { id };
  },
});

export const listClipComments = query({
  args: {
    spaceId: v.id("spaces"),
    clipId: v.id("clips"),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const clip = await ctx.db.get(args.clipId);
    if (!clip || clip.spaceId !== args.spaceId) throw new Error("Clip not found.");
    return ctx.db
      .query("clipComments")
      .withIndex("by_clip_created", (q) => q.eq("clipId", args.clipId))
      .order("asc")
      .paginate(args.paginationOpts);
  },
});

export const addClipComment = mutation({
  args: {
    spaceId: v.id("spaces"),
    clipId: v.id("clips"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clip = await ctx.db.get(args.clipId);
    if (!clip || clip.spaceId !== args.spaceId) throw new Error("Clip not found.");
    const clean = args.body.trim().slice(0, 1000);
    if (!clean) throw new Error("Comment cannot be empty.");
    const id = await ctx.db.insert("clipComments", {
      spaceId: args.spaceId,
      clipId: args.clipId,
      authorId: userId,
      body: clean,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const toggleMemoryReaction = mutation({
  args: {
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
    reaction: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const mem = await ctx.db.get(args.memoryId);
    if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
    const existing = await ctx.db
      .query("memoryReactions")
      .withIndex("by_memory_user", (q) => q.eq("memoryId", args.memoryId).eq("userId", userId))
      .unique();
    if (existing && existing.reaction === args.reaction) {
      await ctx.db.delete(existing._id);
      return { reaction: null };
    }
    if (existing) {
      await ctx.db.patch(existing._id, { reaction: args.reaction });
      return { reaction: args.reaction };
    }
    await ctx.db.insert("memoryReactions", {
      spaceId: args.spaceId,
      memoryId: args.memoryId,
      userId,
      reaction: args.reaction,
      createdAt: Date.now(),
    });
    return { reaction: args.reaction };
  },
});

export const addMemoryNote = mutation({
  args: {
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const mem = await ctx.db.get(args.memoryId);
    if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
    const clean = args.body.trim().slice(0, 1000);
    if (!clean) throw new Error("Note cannot be empty.");
    const id = await ctx.db.insert("memoryComments", {
      spaceId: args.spaceId,
      memoryId: args.memoryId,
      authorId: userId,
      body: clean,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const deleteMemory = mutation({
  args: {
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const mem = await ctx.db.get(args.memoryId);
    if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
    if (mem.authorId !== userId) {
      throw new Error("Forbidden: only the uploader can delete this memory.");
    }

    const candidateKeys = [mem.r2Key, mem.thumbR2Key].filter((k): k is string => Boolean(k));
    const [reactions, comments] = await Promise.all([
      ctx.db.query("memoryReactions").withIndex("by_memory", (q) => q.eq("memoryId", mem._id)).take(20),
      ctx.db.query("memoryComments").withIndex("by_memory_created", (q) => q.eq("memoryId", mem._id)).take(100),
    ]);
    await Promise.all([
      ...reactions.map((r) => ctx.db.delete(r._id)),
      ...comments.map((c) => ctx.db.delete(c._id)),
    ]);

    // If deleting a Reel/clip card from Memories, also clean up its linked clip row + R2 video key.
    if (mem.kind === "clip" && (mem.r2Key || mem.thumbR2Key)) {
      const [clips, diaryRows] = await Promise.all([
        ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
        ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
      ]);
      const matchedClips = clips.filter(
        (c) =>
          c.authorId === userId &&
          (c.posterR2Key === mem.r2Key || c.posterR2Key === mem.thumbR2Key || c.r2Key === mem.r2Key),
      );
      for (const c of matchedClips) {
        if (!candidateKeys.includes(c.r2Key)) candidateKeys.push(c.r2Key);
        if (!candidateKeys.includes(c.posterR2Key)) candidateKeys.push(c.posterR2Key);
        const cComments = await ctx.db
          .query("clipComments")
          .withIndex("by_clip_created", (q) => q.eq("clipId", c._id))
          .take(100);
        await Promise.all(cComments.map((cc) => ctx.db.delete(cc._id)));
        await ctx.db.delete(c._id);
      }
      const matchedDiary = diaryRows.filter(
        (d) =>
          d.kind === "clip" &&
          d.authorId === userId &&
          (d.thumbR2Key === mem.r2Key || d.r2Key === mem.r2Key),
      );
      await Promise.all(matchedDiary.map((d) => ctx.db.delete(d._id)));
    }

    await ctx.db.delete(mem._id);

    if (candidateKeys.length > 0) {
      await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
        spaceId: args.spaceId,
        candidateKeys,
      });
    }
    return { deleted: true };
  },
});

export const updateMemory = mutation({
  args: {
    spaceId: v.id("spaces"),
    memoryId: v.id("memories"),
    title: v.optional(v.string()),
    caption: v.optional(v.string()),
    placeLabel: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    takenAt: v.optional(v.number()),
    collectionId: v.optional(v.id("collections")),
    clearCollection: v.optional(v.boolean()),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const mem = await ctx.db.get(args.memoryId);
    if (!mem || mem.spaceId !== args.spaceId) {
      throw new Error("Memory not found.");
    }
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);

    if (args.collectionId) {
      const col = await ctx.db.get(args.collectionId);
      if (!col || col.spaceId !== args.spaceId) {
        throw new Error("Collection not found in this space.");
      }
    }

    const cleanTags = args.tags
      ? Array.from(new Set(args.tags.map((t) => t.trim().slice(0, 28)).filter(Boolean))).slice(0, 12)
      : undefined;

    const patch: Record<string, unknown> = {};
    if (args.title !== undefined) {
      patch.title = args.title.trim().slice(0, 140) || mem.title;
    }
    if (args.caption !== undefined) {
      patch.caption = args.caption.trim().slice(0, 2000);
    }
    if (args.placeLabel !== undefined) {
      const cleanPlace = args.placeLabel.trim().slice(0, 100);
      patch.placeLabel = cleanPlace || undefined;
    }
    if (cleanTags !== undefined) {
      patch.tags = cleanTags;
    }
    if (args.takenAt !== undefined && Number.isFinite(args.takenAt)) {
      patch.takenAt = args.takenAt;
      patch.dateKey = new Date(args.takenAt).toISOString().slice(5, 10);
    }
    if (args.clearCollection) {
      patch.collectionId = undefined;
    } else if (args.collectionId !== undefined) {
      patch.collectionId = args.collectionId;
    }
    if (args.r2Key !== undefined) patch.r2Key = args.r2Key;
    if (args.thumbR2Key !== undefined) patch.thumbR2Key = args.thumbR2Key;

    await ctx.db.patch(args.memoryId, patch);
    return { updated: true };
  },
});

export const updateClip = mutation({
  args: {
    spaceId: v.id("spaces"),
    clipId: v.id("clips"),
    caption: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    collectionId: v.optional(v.id("collections")),
    clearCollection: v.optional(v.boolean()),
    posterR2Key: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId);
    const clip = await ctx.db.get(args.clipId);
    if (!clip || clip.spaceId !== args.spaceId) {
      throw new Error("Clip not found.");
    }
    if (args.posterR2Key) assertSpaceObjectKey(args.spaceId, args.posterR2Key);
    if (args.collectionId) {
      const col = await ctx.db.get(args.collectionId);
      if (!col || col.spaceId !== args.spaceId) {
        throw new Error("Collection not found in this space.");
      }
    }

    const cleanTags = args.tags
      ? Array.from(new Set(args.tags.map((t) => t.trim().slice(0, 28)).filter(Boolean))).slice(0, 12)
      : undefined;

    const patch: Record<string, unknown> = {};
    if (args.caption !== undefined) {
      patch.caption = args.caption.trim().slice(0, 1000);
    }
    if (cleanTags !== undefined) {
      patch.tags = cleanTags;
    }
    if (args.clearCollection) {
      patch.collectionId = undefined;
    } else if (args.collectionId !== undefined) {
      patch.collectionId = args.collectionId;
    }
    if (args.posterR2Key !== undefined) {
      patch.posterR2Key = args.posterR2Key;
    }

    await ctx.db.patch(args.clipId, patch);
    return { updated: true };
  },
});

export const deleteClip = mutation({
  args: {
    spaceId: v.id("spaces"),
    clipId: v.id("clips"),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const clip = await ctx.db.get(args.clipId);
    if (!clip || clip.spaceId !== args.spaceId) throw new Error("Clip not found.");
    if (clip.authorId !== userId) {
      throw new Error("Forbidden: only the uploader can delete this clip.");
    }

    const candidateKeys = [clip.r2Key, clip.posterR2Key].filter((k): k is string => Boolean(k));
    const [comments, mems, diaryRows] = await Promise.all([
      ctx.db.query("clipComments").withIndex("by_clip_created", (q) => q.eq("clipId", clip._id)).take(100),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).take(300),
      ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(300),
    ]);

    const linkedMems = mems.filter(
      (m) =>
        m.kind === "clip" &&
        m.authorId === userId &&
        (m.r2Key === clip.r2Key || m.r2Key === clip.posterR2Key || m.thumbR2Key === clip.posterR2Key),
    );
    const linkedDiary = diaryRows.filter(
      (d) =>
        d.kind === "clip" &&
        d.authorId === userId &&
        (d.r2Key === clip.r2Key || d.thumbR2Key === clip.posterR2Key),
    );

    await Promise.all([
      ...comments.map((c) => ctx.db.delete(c._id)),
      ...linkedMems.map((m) => ctx.db.delete(m._id)),
      ...linkedDiary.map((d) => ctx.db.delete(d._id)),
    ]);
    await ctx.db.delete(clip._id);

    if (candidateKeys.length > 0) {
      await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
        spaceId: args.spaceId,
        candidateKeys,
      });
    }
    return { deleted: true };
  },
});

export const deleteOrphanEmptyClipMemories = internalMutation({
  args: {},
  handler: async (ctx) => {
    const allMemories = await ctx.db.query("memories").collect();
    const orphans = allMemories.filter((m) => m.kind === "clip" && !m.r2Key && !m.thumbR2Key);
    await Promise.all(orphans.map((m) => ctx.db.delete(m._id)));
    return { deletedCount: orphans.length };
  },
});
