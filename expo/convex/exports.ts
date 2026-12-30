import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  query,
} from "./_generated/server";
import {
  createSignedR2Url,
  getR2Config,
  getR2ObjectBytes,
  putR2Object,
} from "./lib/r2";
import { generateScrapbookPdfBytes } from "./lib/pdf";
import { enforceAndTrackIoBudget, getMonthlyIoState, IO_WEIGHTS } from "./lib/ioBudget";
import { createZipArchive, type ZipEntryInput } from "./lib/zip";
import { requireMember, sanitizeLetterForMember } from "./lib/security";
import { encodeUtf8 } from "./lib/webcrypto";

export const listExports = query({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    return ctx.db
      .query("exports")
      .withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId))
      .order("desc")
      .take(20);
  },
});

export const buildSpaceBackupSnapshot = internalQuery({
  args: {
    spaceId: v.id("spaces"),
    viewerUserId: v.optional(v.id("users")),
    allowScheduledCron: v.optional(v.literal(true)),
  },
  handler: async (ctx, args) => {
    const space = await ctx.db.get(args.spaceId);
    if (!space) throw new Error("Space not found.");

    if (!args.allowScheduledCron) {
      if (!args.viewerUserId) {
        throw new Error("Forbidden: member authentication required.");
      }
      const membership = await ctx.db
        .query("spaceMembers")
        .withIndex("by_space_user", (q) =>
          q.eq("spaceId", args.spaceId).eq("userId", args.viewerUserId!),
        )
        .unique();
      if (!membership || membership.state !== "active") {
        throw new Error("Forbidden: not a member of this space.");
      }
    }

    const now = Date.now();
    const [
      members,
      questions,
      answers,
      memories,
      collections,
      clips,
      letters,
      plans,
      musicItems,
      gratitude,
      bucketList,
      futureGoals,
      dreamBoard,
      diaryEntries,
      homePins,
    ] = await Promise.all([
      ctx.db.query("spaceMembers").withIndex("by_space", (q) => q.eq("spaceId", args.spaceId)).take(4),
      ctx.db.query("dailyQuestions").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("dailyAnswers").withIndex("by_space_revealed", (q) => q.eq("spaceId", args.spaceId)).take(1000),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).take(2000),
      ctx.db.query("collections").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
      ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("letters").withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("plans").withIndex("by_space_stage", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("musicItems").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("gratitude").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(1000),
      ctx.db.query("bucketList").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("futureGoals").withIndex("by_space_status", (q) => q.eq("spaceId", args.spaceId)).take(200),
      ctx.db.query("dreamBoard").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(1000),
      ctx.db.query("homePins").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
    ]);
    const futureStepsByGoal = await Promise.all(
      futureGoals.map((goal) =>
        ctx.db
          .query("futureSteps")
          .withIndex("by_goal_created", (q) => q.eq("goalId", goal._id))
          .take(200),
      ),
    );
    const futureSteps = futureStepsByGoal.flat();

    // Never include private moods or sealed letter bodies before unlock.
    const revealedAnswers = answers
      .filter((a) => Boolean(a.revealedAt))
      .map(({ privateMood: _pm, ...rest }) => rest);

    const safeLetters = args.viewerUserId
      ? letters
          .map((l) => sanitizeLetterForMember(l, args.viewerUserId!, now))
          .filter(Boolean)
      : letters.filter((l) => l.status === "opened" && l.unlockAt <= now);

    // Scheduled home pins strictly excluded before their showFromAt unlock time.
    const visibleHomePins = homePins.filter((p) => (p.showFromAt ?? p.createdAt) <= now);

    return {
      schemaVersion: 1,
      exportedAt: new Date(now).toISOString(),
      space: { id: space._id, name: space.name, status: space.status },
      membersCount: members.filter((m) => m.state === "active").length,
      dailyQuestions: questions,
      revealedAnswers,
      memories,
      collections,
      clips,
      letters: safeLetters,
      plans,
      musicItems,
      gratitude,
      bucketList,
      futureGoals,
      futureSteps: futureSteps.filter((s) => s.spaceId === args.spaceId),
      dreamBoard,
      diaryEntries,
      homePins: visibleHomePins,
    };
  },
});

export const verifyMemberForBackup = internalQuery({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    return { userId };
  },
});

export const recordBackupResult = internalMutation({
  args: {
    spaceId: v.id("spaces"),
    requestedBy: v.optional(v.id("users")),
    bucket: v.string(),
    r2Key: v.string(),
    bytes: v.number(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    await enforceAndTrackIoBudget(ctx, IO_WEIGHTS.weeklyBackup, { tier: "soft" });
    return ctx.db.insert("exports", {
      spaceId: args.spaceId,
      requestedBy: args.requestedBy,
      bucket: args.bucket,
      r2Key: args.r2Key,
      status: "ready",
      bytes: args.bytes,
      expiresAt: args.expiresAt,
      createdAt: Date.now(),
    });
  },
});

export const listActiveSpaceIds = internalQuery({
  args: {},
  handler: async (ctx) => {
    const budget = await getMonthlyIoState(ctx);
    if (budget.isSoftThrottled) return [];
    const spaces = await ctx.db.query("spaces").take(100);
    const active: typeof spaces[number]["_id"][] = [];
    for (const s of spaces) {
      if (s.status === "disconnected") continue;
      const members = await ctx.db
        .query("spaceMembers")
        .withIndex("by_space_state", (q) => q.eq("spaceId", s._id).eq("state", "active"))
        .take(2);
      if (members.length < 2) continue;
      // Skip throwaway automated test spaces so scheduled backups only process real spaces.
      const users = await Promise.all(members.map((m) => ctx.db.get(m.userId)));
      const allSynthetic = users.every((u) => {
        const email = (u as { email?: string } | null)?.email ?? "";
        return email.endsWith("@example.com") || email.endsWith("@us.app");
      });
      if (!allSynthetic) active.push(s._id);
    }
    return active;
  },
});

/**
 * Exports space JSON snapshot directly to the private Cloudflare R2 `us-backups` bucket
 * and returns a short-lived signed download URL.
 */
export const runSpaceBackup = action({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args): Promise<{ r2Key: string; downloadUrl: string; bytes: number }> => {
    const { userId } = await ctx.runQuery(internal.exports.verifyMemberForBackup, {
      spaceId: args.spaceId,
    });

    const snapshot = await ctx.runQuery(internal.exports.buildSpaceBackupSnapshot, {
      spaceId: args.spaceId,
      viewerUserId: userId,
    });

    const payload = JSON.stringify(snapshot, null, 2);
    const bytes = encodeUtf8(payload).byteLength;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const r2Key = `backups/${args.spaceId}/us-backup-${timestamp}.json`;

    const cfg = getR2Config();
    await putR2Object({
      bucket: cfg.backupsBucket,
      objectKey: r2Key,
      body: payload,
      contentType: "application/json",
      config: cfg,
    });

    const signed = await createSignedR2Url({
      method: "GET",
      bucket: cfg.backupsBucket,
      objectKey: r2Key,
      expiresInSec: 900,
      config: cfg,
    });

    await ctx.runMutation(internal.exports.recordBackupResult, {
      spaceId: args.spaceId,
      requestedBy: userId,
      bucket: cfg.backupsBucket,
      r2Key,
      bytes,
      expiresAt: signed.expiresAt,
    });

    return { r2Key, downloadUrl: signed.url, bytes };
  },
});

export const runScheduledBackups = internalAction({
  args: {},
  handler: async (ctx) => {
    const cfg = getR2Config();
    const spaceIds = await ctx.runQuery(internal.exports.listActiveSpaceIds, {});
    let backedUp = 0;

    for (const spaceId of spaceIds) {
      const snapshot = await ctx.runQuery(internal.exports.buildSpaceBackupSnapshot, {
        spaceId,
        allowScheduledCron: true,
      });
      const payload = JSON.stringify(snapshot);
      const bytes = encodeUtf8(payload).byteLength;
      const dateStr = new Date().toISOString().slice(0, 10);
      const r2Key = `backups/${spaceId}/daily-${dateStr}.json`;

      await putR2Object({
        bucket: cfg.backupsBucket,
        objectKey: r2Key,
        body: payload,
        contentType: "application/json",
        config: cfg,
      });

      await ctx.runMutation(internal.exports.recordBackupResult, {
        spaceId,
        bucket: cfg.backupsBucket,
        r2Key,
        bytes,
        expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
      });
      backedUp += 1;
    }

    return { backedUp };
  },
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildStandaloneHtmlIndex(
  snapshot: {
    exportedAt: string;
    space: { name: string };
    memories: { _id: string; title: string; caption: string; takenAt: number; placeLabel?: string }[];
    letters: unknown[];
    plans: { title: string; notes: string; stage: string }[];
    gratitude: { body: string; createdAt: number }[];
    futureGoals: { title: string; horizon: string; note: string; status: string }[];
  },
  mediaPathMap: Record<string, string>,
): string {
  const memCards = snapshot.memories
    .map((m) => {
      const localPath = mediaPathMap[m._id];
      const imgTag = localPath
        ? `<img src="${escapeHtml(localPath)}" alt="${escapeHtml(m.title)}" style="width:100%;max-height:360px;object-fit:cover;border-radius:16px;margin-bottom:12px;" />`
        : "";
      return `<div class="card">${imgTag}<div class="meta">${new Date(m.takenAt).toDateString()}${m.placeLabel ? ` · ${escapeHtml(m.placeLabel)}` : ""}</div><h3>${escapeHtml(m.title)}</h3><p>${escapeHtml(m.caption)}</p></div>`;
    })
    .join("\n");

  const openedLetters = snapshot.letters
    .filter((l): l is { title?: string; body?: string; sealed?: boolean; status: string } => Boolean(l))
    .filter((l) => !l.sealed && l.status === "opened")
    .map(
      (l) =>
        `<div class="card"><h3>${escapeHtml(l.title ?? "Letter")}</h3><p>${escapeHtml(l.body ?? "")}</p></div>`,
    )
    .join("\n");

  const gratitudes = snapshot.gratitude
    .map((g) => `<div class="card"><div class="meta">${new Date(g.createdAt).toDateString()}</div><p>${escapeHtml(g.body)}</p></div>`)
    .join("\n");

  const goals = snapshot.futureGoals
    .map((g) => `<div class="card"><div class="meta">${escapeHtml(g.horizon)} · ${escapeHtml(g.status)}</div><h3>${escapeHtml(g.title)}</h3><p>${escapeHtml(g.note)}</p></div>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(snapshot.space.name)} — Archive</title>
  <style>
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:#FFF8F0; color:#3D1E3A; padding:32px 18px; }
    .wrap { max-width:680px; margin:0 auto; }
    h1,h2,h3 { font-family: Georgia, serif; font-weight:500; }
    h1 { font-size:34px; margin:8px 0; }
    h2 { font-size:24px; margin-top:40px; border-bottom:1px solid rgba(61,30,58,0.12); padding-bottom:8px; }
    .card { background:#FFFDF9; border-radius:20px; padding:20px; margin:16px 0; box-shadow:0 4px 20px rgba(180,110,130,0.08); }
    .meta { font-size:12px; letter-spacing:1px; text-transform:uppercase; opacity:0.62; margin-bottom:6px; }
    p { line-height:1.6; opacity:0.88; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="meta">US ARCHIVE · EXPORTED ${escapeHtml(snapshot.exportedAt)}</div>
    <h1>${escapeHtml(snapshot.space.name)}</h1>
    <p>Made by Manthan. Only for us. Open data.json in this folder for full structured records.</p>
    <h2>Memories (${snapshot.memories.length})</h2>
    ${memCards || "<p>No memories in this export.</p>"}
    <h2>Opened Letters</h2>
    ${openedLetters || "<p>No opened letters in this export.</p>"}
    <h2>Our Future (${snapshot.futureGoals.length})</h2>
    ${goals || "<p>No goals in this export.</p>"}
    <h2>Gratitude Jar (${snapshot.gratitude.length})</h2>
    ${gratitudes || "<p>No notes in this export.</p>"}
  </div>
</body>
</html>`;
}

/**
 * Generates a complete standalone ZIP archive (media + data.json + index.html) in private R2 `us-backups`
 * and returns a short-lived signed download URL.
 */
export const exportFullZipArchive = action({
  args: { spaceId: v.id("spaces") },
  handler: async (ctx, args): Promise<{ r2Key: string; downloadUrl: string; bytes: number; fileCount: number }> => {
    const { userId } = await ctx.runQuery(internal.exports.verifyMemberForBackup, {
      spaceId: args.spaceId,
    });

    const snapshot = await ctx.runQuery(internal.exports.buildSpaceBackupSnapshot, {
      spaceId: args.spaceId,
      viewerUserId: userId,
    });

    const cfg = getR2Config();
    const entries: ZipEntryInput[] = [];
    const mediaPathMap: Record<string, string> = {};

    // Package up to 80 compressed media objects cleanly into `media/`
    for (const mem of snapshot.memories.slice(0, 80)) {
      if (!mem.r2Key || !mem.r2Key.startsWith(`spaces/${args.spaceId}/`)) continue;
      try {
        const bytes = await getR2ObjectBytes({
          bucket: cfg.mediaBucket,
          objectKey: mem.r2Key,
          config: cfg,
        });
        const ext = mem.r2Key.split(".").pop() || "webp";
        const relPath = `media/${mem._id}.${ext}`;
        mediaPathMap[mem._id] = relPath;
        entries.push({ name: relPath, data: bytes });
      } catch {
        // Keep metadata even if an object is unreachable
      }
    }

    const html = buildStandaloneHtmlIndex(snapshot, mediaPathMap);
    const pdfBytes = generateScrapbookPdfBytes({
      spaceName: snapshot.space.name,
      coupleLabel: "Manthan & Saee",
      daysHeadline: `${Math.max(1, snapshot.memories.length)} keepsakes`,
      sinceLabel: "Since 29 June 2026",
      dateRangeLabel: `Up to ${snapshot.exportedAt.slice(0, 10)}`,
      pageSize: "a4",
      chapters: [
        {
          monthTitle: "Memories & Keepsakes",
          entries: snapshot.memories.slice(0, 60).map((m) => ({
            dateLabel: new Date(m.takenAt).toISOString().slice(0, 10),
            kindLabel: m.kind,
            title: m.title,
            caption: m.caption,
            author: "Us",
            placeLabel: m.placeLabel,
          })),
        },
      ],
    });
    entries.unshift(
      { name: "index.html", data: html },
      { name: "data.json", data: JSON.stringify(snapshot, null, 2) },
      { name: "scrapbook-print.pdf", data: pdfBytes },
    );

    const zipBytes = createZipArchive(entries);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const r2Key = `exports/${args.spaceId}/us-archive-${timestamp}.zip`;

    await putR2Object({
      bucket: cfg.backupsBucket,
      objectKey: r2Key,
      body: zipBytes,
      contentType: "application/zip",
      config: cfg,
    });

    const signed = await createSignedR2Url({
      method: "GET",
      bucket: cfg.backupsBucket,
      objectKey: r2Key,
      expiresInSec: 900,
      config: cfg,
    });

    await ctx.runMutation(internal.exports.recordBackupResult, {
      spaceId: args.spaceId,
      requestedBy: userId,
      bucket: cfg.backupsBucket,
      r2Key,
      bytes: zipBytes.byteLength,
      expiresAt: signed.expiresAt,
    });

    return {
      r2Key,
      downloadUrl: signed.url,
      bytes: zipBytes.byteLength,
      fileCount: entries.length,
    };
  },
});

/**
 * Automated restore drill mutation: restores a sanitized space snapshot into an active target space.
 */
export const restoreSpaceFromSnapshot = internalMutation({
  args: {
    targetSpaceId: v.id("spaces"),
    ownerUserId: v.id("users"),
    memories: v.array(
      v.object({
        title: v.string(),
        caption: v.string(),
        r2Key: v.optional(v.string()),
        thumbR2Key: v.optional(v.string()),
        takenAt: v.number(),
        dateKey: v.string(),
        tags: v.array(v.string()),
        isFavourite: v.boolean(),
      }),
    ),
    plans: v.array(
      v.object({
        title: v.string(),
        notes: v.string(),
        stage: v.union(v.literal("idea"), v.literal("planned"), v.literal("done"), v.literal("cancelled")),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const m of args.memories) {
      await ctx.db.insert("memories", {
        spaceId: args.targetSpaceId,
        authorId: args.ownerUserId,
        kind: m.r2Key ? "photo" : "note",
        title: m.title,
        caption: m.caption,
        r2Key: m.r2Key,
        thumbR2Key: m.thumbR2Key,
        takenAt: m.takenAt,
        dateKey: m.dateKey,
        tags: m.tags,
        isFavourite: m.isFavourite,
        createdAt: now,
      });
    }
    for (const p of args.plans) {
      await ctx.db.insert("plans", {
        spaceId: args.targetSpaceId,
        createdBy: args.ownerUserId,
        title: p.title,
        notes: p.notes,
        stage: p.stage,
        createdAt: now,
      });
    }
    return { restoredMemories: args.memories.length, restoredPlans: args.plans.length };
  },
});
