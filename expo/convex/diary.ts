import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { assertSpaceObjectKey } from "./lib/r2";
import { getPartnerUserId, requireMember, sanitizeLetterForMember } from "./lib/security";

export interface UnifiedDiaryEntry {
  id: string;
  rawId?: string;
  sourceTable?: "diaryEntries" | "memories" | "clips";
  sourceKind:
    | "diary"
    | "memory"
    | "clip"
    | "letter"
    | "doodle"
    | "plan"
    | "goal"
    | "gratitude"
    | "little_window"
    | "pinned_chat"
    | "pin"
    | "heartbeat";
  title: string;
  caption: string;
  authorId: string;
  dateIso: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  createdAt: number;
  r2Key?: string;
  thumbR2Key?: string;
  videoR2Key?: string;
  voiceR2Key?: string;
  voiceDurationSec?: number;
  sticker?: string;
  placeLabel?: string;
  moodWeather?: string;
  canEdit: boolean;
  canDelete: boolean;
  lovedByMe: boolean;
  loveCount: number;
}

function toIsoDay(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Single source of truth for both Our Diary & Curated Monthly Scrapbook.
 * Strictly respects space membership and never exposes sealed letters before unlock.
 */
export const listUnifiedDiary = query({
  args: {
    spaceId: v.id("spaces"),
    monthPrefix: v.optional(v.string()),
    filterKind: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    const now = Date.now();

    const [
      directEntries,
      memories,
      clips,
      letters,
      plans,
      goals,
      gratitudes,
      windows,
      pinnedMsgs,
      homePins,
      heartbeatMoments,
    ] = await Promise.all([
      ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(80),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(80),
      ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(40),
      ctx.db.query("letters").withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(40),
      ctx.db.query("plans").withIndex("by_space_starts", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(40),
      ctx.db.query("futureGoals").withIndex("by_space_status", (q) => q.eq("spaceId", args.spaceId).eq("status", "completed")).take(30),
      ctx.db.query("gratitude").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(40),
      ctx.db.query("littleWindows").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(20),
      ctx.db.query("messages").withIndex("by_space_pinned", (q) => q.eq("spaceId", args.spaceId).eq("pinned", true)).take(30),
      ctx.db.query("homePins").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(40),
      ctx.db.query("heartbeatMoments").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).order("desc").take(30),
    ]);

    const items: UnifiedDiaryEntry[] = [];

    for (const d of directEntries) {
      const lovedIds = d.lovedByUserIds ?? [];
      const isClip = d.kind === "clip";
      items.push({
        id: `diary-${d._id}`,
        rawId: d._id,
        sourceTable: "diaryEntries",
        sourceKind: d.kind === "doodle" ? "doodle" : isClip ? "clip" : "diary",
        title: d.title,
        caption: d.caption,
        authorId: d.authorId,
        dateIso: d.dateIso,
        monthKey: d.dateIso.slice(0, 7),
        createdAt: d.createdAt,
        r2Key: isClip ? d.thumbR2Key : d.r2Key,
        thumbR2Key: d.thumbR2Key,
        videoR2Key: isClip ? d.r2Key : undefined,
        voiceR2Key: d.voiceR2Key,
        voiceDurationSec: d.voiceDurationSec,
        sticker: d.sticker,
        placeLabel: d.placeLabel,
        moodWeather: d.moodWeather,
        canEdit: d.authorId === userId,
        canDelete: d.authorId === userId,
        lovedByMe: lovedIds.includes(userId),
        loveCount: lovedIds.length,
      });
    }

    for (const m of memories) {
      if (m.tags.includes("doodle") || m.kind === "clip") continue;
      const dateIso = toIsoDay(m.takenAt);
      items.push({
        id: `mem-${m._id}`,
        rawId: m._id,
        sourceTable: "memories",
        sourceKind: "memory",
        title: m.title,
        caption: m.caption,
        authorId: m.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: m.takenAt,
        r2Key: m.r2Key,
        thumbR2Key: m.thumbR2Key,
        placeLabel: m.placeLabel,
        canEdit: m.authorId === userId,
        canDelete: m.authorId === userId,
        lovedByMe: m.isFavourite,
        loveCount: m.isFavourite ? 1 : 0,
      });
    }

    for (const c of clips) {
      const dateIso = toIsoDay(c.createdAt);
      items.push({
        id: `clip-${c._id}`,
        rawId: c._id,
        sourceTable: "clips",
        sourceKind: "clip",
        title: c.caption || "Private Clip",
        caption: `Short clip · ${Math.round(c.durationSec)}s`,
        authorId: c.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: c.createdAt,
        r2Key: c.posterR2Key,
        thumbR2Key: c.posterR2Key,
        videoR2Key: c.r2Key,
        canEdit: c.authorId === userId,
        canDelete: c.authorId === userId,
        lovedByMe: (c.lovedByUserIds ?? []).includes(userId),
        loveCount: (c.lovedByUserIds ?? []).length,
      });
    }

    for (const l of letters) {
      const safe = sanitizeLetterForMember(l, userId, now);
      if (!safe || safe.status !== "opened" || safe.unlockAt > now) continue;
      const dateIso = toIsoDay(safe.openedAt ?? safe.createdAt);
      items.push({
        id: `letter-${safe._id}`,
        sourceKind: "letter",
        title: safe.title,
        caption: safe.body.slice(0, 260),
        authorId: safe.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: safe.openedAt ?? safe.createdAt,
        canEdit: false,
        canDelete: false,
        lovedByMe: false,
        loveCount: 0,
      });
    }

    for (const p of plans) {
      if (p.stage !== "done") continue;
      const ts = p.startsAt ?? p.createdAt;
      const dateIso = toIsoDay(ts);
      items.push({
        id: `plan-${p._id}`,
        sourceKind: "plan",
        title: p.title,
        caption: p.notes || "Completed together.",
        authorId: p.createdBy,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: ts,
        placeLabel: p.placeLabel,
        canEdit: false,
        canDelete: false,
        lovedByMe: false,
        loveCount: 0,
      });
    }

    for (const g of goals) {
      if (g.kind === "personal" && g.supportVisibility === "private" && g.ownerId !== userId) {
        continue;
      }
      const dateIso = toIsoDay(g.createdAt);
      items.push({
        id: `goal-${g._id}`,
        sourceKind: "goal",
        title: g.title,
        caption: g.note || "Dream milestone reached together.",
        authorId: g.ownerId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: g.createdAt,
        canEdit: false,
        canDelete: false,
        lovedByMe: false,
        loveCount: 0,
      });
    }

    for (const gr of gratitudes) {
      const dateIso = toIsoDay(gr.createdAt);
      items.push({
        id: `grat-${gr._id}`,
        sourceKind: "gratitude",
        title: "Gratitude jar note",
        caption: gr.body,
        authorId: gr.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: gr.createdAt,
        canEdit: false,
        canDelete: false,
        lovedByMe: gr.isFavourite,
        loveCount: gr.isFavourite ? 1 : 0,
      });
    }

    for (const w of windows) {
      const dateIso = toIsoDay(w.createdAt);
      items.push({
        id: `lw-${w._id}`,
        sourceKind: "little_window",
        title: "Little Window",
        caption: w.caption || "Quiet window moment",
        authorId: w.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: w.createdAt,
        r2Key: w.r2Key,
        thumbR2Key: w.thumbR2Key,
        canEdit: false,
        canDelete: false,
        lovedByMe: (w.reactionByUserIds ?? []).includes(userId),
        loveCount: (w.reactionByUserIds ?? []).length,
      });
    }

    for (const m of pinnedMsgs) {
      if (m.deletedForBoth || (m.deletedForUserIds ?? []).includes(userId)) continue;
      const dateIso = toIsoDay(m.createdAt);
      items.push({
        id: `pin-${m._id}`,
        sourceKind: "pinned_chat",
        title: "Pinned in Chat",
        caption: m.body,
        authorId: m.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: m.createdAt,
        r2Key: m.r2Key,
        thumbR2Key: m.thumbR2Key,
        canEdit: false,
        canDelete: false,
        lovedByMe: false,
        loveCount: 0,
      });
    }

    for (const hp of homePins) {
      // Never leak scheduled future pinned notes in Diary or Scrapbook before showFromAt.
      if (hp.showFromAt > now) continue;
      const ts = hp.showFromAt || hp.createdAt;
      const dateIso = toIsoDay(ts);
      const occasionLabel =
        hp.occasion === "birthday"
          ? "Birthday Pinned Note"
          : hp.occasion === "anniversary"
            ? "Anniversary Pinned Note"
            : "Pinned Home Note";
      items.push({
        id: `homepin-${hp._id}`,
        sourceKind: "pin",
        title: occasionLabel,
        caption: hp.body,
        authorId: hp.authorId,
        dateIso,
        monthKey: dateIso.slice(0, 7),
        createdAt: ts,
        r2Key: hp.r2Key,
        thumbR2Key: hp.thumbR2Key,
        canEdit: false,
        canDelete: false,
        lovedByMe: hp.lovedByUserIds.includes(userId),
        loveCount: hp.lovedByUserIds.length,
      });
    }

    for (const hb of heartbeatMoments) {
      const sec = Math.max(1, Math.round(hb.durationMs / 1000));
      items.push({
        id: `hb-${hb._id}`,
        sourceKind: "heartbeat",
        title: hb.togetherMerge ? "Your hearts beat together" : "Two Heartbeats pulse",
        caption: `${sec}s held · ${hb.togetherMerge ? "Held simultaneously" : "Sent live"}`,
        authorId: hb.senderId,
        dateIso: hb.dateIso,
        monthKey: hb.dateIso.slice(0, 7),
        createdAt: hb.createdAt,
        sticker: "💗",
        canEdit: false,
        canDelete: false,
        lovedByMe: hb.togetherMerge,
        loveCount: hb.togetherMerge ? 1 : 0,
      });
    }

    const fk = args.filterKind ?? "all";
    const matchesFilter = (kind: UnifiedDiaryEntry["sourceKind"]) => {
      if (fk === "all") return true;
      if (fk === "photos") return kind === "memory" || kind === "clip" || kind === "little_window" || kind === "diary";
      if (fk === "letters") return kind === "letter" || kind === "pin" || kind === "pinned_chat";
      if (fk === "moments") return kind === "plan" || kind === "goal" || kind === "gratitude" || kind === "doodle" || kind === "diary" || kind === "heartbeat";
      return kind === fk;
    };

    const filtered = items
      .filter((it) => !args.monthPrefix || it.monthKey === args.monthPrefix)
      .filter((it) => matchesFilter(it.sourceKind))
      .sort((a, b) => b.createdAt - a.createdAt);

    return filtered;
  },
});

export const addDiaryEntry = mutation({
  args: {
    spaceId: v.id("spaces"),
    kind: v.union(
      v.literal("photo"),
      v.literal("clip"),
      v.literal("voice"),
      v.literal("text"),
      v.literal("doodle"),
      v.literal("ticket"),
      v.literal("note"),
    ),
    title: v.string(),
    caption: v.string(),
    r2Key: v.optional(v.string()),
    thumbR2Key: v.optional(v.string()),
    voiceR2Key: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    sticker: v.optional(v.string()),
    placeLabel: v.optional(v.string()),
    moodWeather: v.optional(v.string()),
    dateIso: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.r2Key) assertSpaceObjectKey(args.spaceId, args.r2Key);
    if (args.thumbR2Key) assertSpaceObjectKey(args.spaceId, args.thumbR2Key);
    if (args.voiceR2Key) assertSpaceObjectKey(args.spaceId, args.voiceR2Key);

    const now = Date.now();
    const dateIso = args.dateIso?.trim() || new Date(now).toISOString().slice(0, 10);

    const id = await ctx.db.insert("diaryEntries", {
      spaceId: args.spaceId,
      authorId: userId,
      kind: args.kind,
      title: args.title.trim().slice(0, 140),
      caption: args.caption.trim().slice(0, 2000),
      r2Key: args.r2Key,
      thumbR2Key: args.thumbR2Key,
      voiceR2Key: args.voiceR2Key,
      voiceDurationSec: args.voiceDurationSec,
      sticker: args.sticker?.trim().slice(0, 32),
      lovedByUserIds: [],
      moodWeather: args.moodWeather,
      placeLabel: args.placeLabel?.trim().slice(0, 100),
      tags: [args.kind, "diary"],
      dateIso,
      createdAt: now,
    });

    const partnerId = await getPartnerUserId(ctx, args.spaceId, userId);
    if (partnerId) {
      await ctx.scheduler.runAfter(0, internal.notifications.dispatchMemberNotification, {
        spaceId: args.spaceId,
        recipientId: partnerId,
        category: "memory",
        genericBody: "A new page in Our Diary.",
        targetRoute: "/us/diary",
      });
    }
    return { id };
  },
});

export const updateDiaryEntry = mutation({
  args: {
    spaceId: v.id("spaces"),
    entryId: v.string(),
    sourceTable: v.union(v.literal("diaryEntries"), v.literal("memories"), v.literal("clips")),
    title: v.optional(v.string()),
    caption: v.optional(v.string()),
    dateIso: v.optional(v.string()),
    sticker: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.sourceTable === "diaryEntries") {
      const id = ctx.db.normalizeId("diaryEntries", args.entryId);
      if (!id) throw new Error("Diary entry not found.");
      const doc = await ctx.db.get(id);
      if (!doc || doc.spaceId !== args.spaceId) throw new Error("Diary entry not found.");
      if (doc.authorId !== userId) throw new Error("Forbidden: only the author can edit this page.");
      await ctx.db.patch(id, {
        ...(args.title !== undefined ? { title: args.title.trim().slice(0, 140) } : {}),
        ...(args.caption !== undefined ? { caption: args.caption.trim().slice(0, 2000) } : {}),
        ...(args.dateIso !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(args.dateIso)
          ? { dateIso: args.dateIso }
          : {}),
        ...(args.sticker !== undefined ? { sticker: args.sticker.trim().slice(0, 32) } : {}),
      });
      return { updated: true };
    }

    if (args.sourceTable === "clips") {
      const clipId = ctx.db.normalizeId("clips", args.entryId);
      if (!clipId) throw new Error("Clip not found.");
      const clip = await ctx.db.get(clipId);
      if (!clip || clip.spaceId !== args.spaceId) throw new Error("Clip not found.");
      if (clip.authorId !== userId) throw new Error("Forbidden: only the author can edit this video.");
      const nextCaption = (args.caption ?? args.title ?? clip.caption).trim().slice(0, 1000);
      await ctx.db.patch(clipId, { caption: nextCaption });
      return { updated: true };
    }

    const memId = ctx.db.normalizeId("memories", args.entryId);
    if (!memId) throw new Error("Memory not found.");
    const mem = await ctx.db.get(memId);
    if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
    if (mem.authorId !== userId) throw new Error("Forbidden: only the author can edit this memory.");
    let nextTakenAt = mem.takenAt;
    if (args.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(args.dateIso)) {
      const ts = Date.parse(`${args.dateIso}T12:00:00Z`);
      if (Number.isFinite(ts)) nextTakenAt = ts;
    }
    await ctx.db.patch(memId, {
      ...(args.title !== undefined ? { title: args.title.trim().slice(0, 140) } : {}),
      ...(args.caption !== undefined ? { caption: args.caption.trim().slice(0, 2000) } : {}),
      takenAt: nextTakenAt,
    });
    return { updated: true };
  },
});

export const deleteDiaryEntry = mutation({
  args: {
    spaceId: v.id("spaces"),
    entryId: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    const diaryId = ctx.db.normalizeId("diaryEntries", args.entryId);
    if (diaryId) {
      const doc = await ctx.db.get(diaryId);
      if (!doc || doc.spaceId !== args.spaceId) throw new Error("Diary entry not found.");
      if (doc.authorId !== userId) throw new Error("Forbidden: only the author can delete this entry.");
      const candidateKeys = [doc.r2Key, doc.thumbR2Key, doc.voiceR2Key].filter(
        (k): k is string => Boolean(k),
      );
      if (doc.kind === "clip" && doc.r2Key) {
        const linkedClips = await ctx.db
          .query("clips")
          .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
          .take(200);
        await Promise.all(
          linkedClips
            .filter((c) => c.authorId === userId && c.r2Key === doc.r2Key)
            .map((c) => ctx.db.delete(c._id)),
        );
      }
      await ctx.db.delete(diaryId);
      if (candidateKeys.length > 0) {
        await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
          spaceId: args.spaceId,
          candidateKeys,
        });
      }
      return { deleted: true };
    }

    const memId = ctx.db.normalizeId("memories", args.entryId);
    if (memId) {
      const mem = await ctx.db.get(memId);
      if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
      if (mem.authorId !== userId) throw new Error("Forbidden: only the author can delete this entry.");
      const candidateKeys = [mem.r2Key, mem.thumbR2Key].filter((k): k is string => Boolean(k));
      await ctx.db.delete(memId);
      if (candidateKeys.length > 0) {
        await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
          spaceId: args.spaceId,
          candidateKeys,
        });
      }
      return { deleted: true };
    }

    const clipId = ctx.db.normalizeId("clips", args.entryId);
    if (clipId) {
      const clip = await ctx.db.get(clipId);
      if (!clip || clip.spaceId !== args.spaceId) throw new Error("Clip not found.");
      if (clip.authorId !== userId) throw new Error("Forbidden: only the author can delete this entry.");
      const candidateKeys = [clip.r2Key, clip.posterR2Key].filter((k): k is string => Boolean(k));
      const [mems, diaryRows] = await Promise.all([
        ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).take(200),
        ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
      ]);
      await Promise.all([
        ...mems
          .filter((m) => m.kind === "clip" && m.authorId === userId && (m.r2Key === clip.r2Key || m.r2Key === clip.posterR2Key))
          .map((m) => ctx.db.delete(m._id)),
        ...diaryRows
          .filter((d) => d.kind === "clip" && d.authorId === userId && d.r2Key === clip.r2Key)
          .map((d) => ctx.db.delete(d._id)),
      ]);
      await ctx.db.delete(clipId);
      if (candidateKeys.length > 0) {
        await ctx.scheduler.runAfter(0, internal.media.deleteSpaceMediaKeys, {
          spaceId: args.spaceId,
          candidateKeys,
        });
      }
      return { deleted: true };
    }

    throw new Error("Diary entry not found.");
  },
});

export const toggleDiaryHeart = mutation({
  args: {
    spaceId: v.id("spaces"),
    entryId: v.string(),
    sourceTable: v.union(v.literal("diaryEntries"), v.literal("memories"), v.literal("clips")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    if (args.sourceTable === "diaryEntries") {
      const id = ctx.db.normalizeId("diaryEntries", args.entryId);
      if (!id) throw new Error("Diary entry not found.");
      const doc = await ctx.db.get(id);
      if (!doc || doc.spaceId !== args.spaceId) throw new Error("Diary entry not found.");
      const current = doc.lovedByUserIds ?? [];
      const exists = current.includes(userId);
      const next = exists ? current.filter((x) => x !== userId) : [...current, userId];
      await ctx.db.patch(id, { lovedByUserIds: next });
      return { loved: !exists };
    }
    if (args.sourceTable === "clips") {
      const clipId = ctx.db.normalizeId("clips", args.entryId);
      if (!clipId) throw new Error("Clip not found.");
      const clip = await ctx.db.get(clipId);
      if (!clip || clip.spaceId !== args.spaceId) throw new Error("Clip not found.");
      const current = clip.lovedByUserIds ?? [];
      const exists = current.includes(userId);
      const next = exists ? current.filter((x) => x !== userId) : [...current, userId];
      await ctx.db.patch(clipId, { lovedByUserIds: next });
      return { loved: !exists };
    }
    const memId = ctx.db.normalizeId("memories", args.entryId);
    if (!memId) throw new Error("Memory not found.");
    const mem = await ctx.db.get(memId);
    if (!mem || mem.spaceId !== args.spaceId) throw new Error("Memory not found.");
    const nextFav = !mem.isFavourite;
    await ctx.db.patch(memId, { isFavourite: nextFav });
    return { loved: nextFav };
  },
});
