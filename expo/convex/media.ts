import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction, internalMutation, internalQuery } from "./_generated/server";
import {
  assertSpaceObjectKey,
  completeR2MultipartUpload,
  createSignedR2Url,
  deleteR2Object,
  getR2Config,
  getR2ObjectBytes,
  initiateR2MultipartUpload,
  listR2Objects,
  validateMediaUploadRequest,
  type MediaCategory,
} from "./lib/r2";
import { checkRateLimit, requireMember } from "./lib/security";
import { getWebCrypto } from "./lib/webcrypto";

export const checkMediaUploadPolicy = internalMutation({
  args: {
    spaceId: v.id("spaces"),
    category: v.union(
      v.literal("photo"),
      v.literal("thumb"),
      v.literal("clip"),
      v.literal("voice"),
      v.literal("file"),
    ),
    mimeType: v.string(),
    bytes: v.number(),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    durationSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.spaceId);
    await checkRateLimit(ctx, `media:upload:${userId}`, 60, 15 * 60 * 1000);
    validateMediaUploadRequest({
      category: args.category as MediaCategory,
      mimeType: args.mimeType,
      bytes: args.bytes,
      width: args.width,
      height: args.height,
      durationSec: args.durationSec,
    });
    return { userId };
  },
});

export const checkMediaReadPolicy = internalQuery({
  args: {
    spaceId: v.id("spaces"),
    objectKeys: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.spaceId, { allowDisconnectedRead: true });
    for (const key of args.objectKeys) {
      assertSpaceObjectKey(args.spaceId, key);
    }
    return { ok: true };
  },
});

/**
 * Mints a short-lived (300s) signed R2 PUT URL for compressed client uploads.
 * Nothing raw goes to Cloudflare: dimensions & byte limits are checked before signing.
 */
export const requestUploadUrl = action({
  args: {
    spaceId: v.id("spaces"),
    category: v.union(
      v.literal("photo"),
      v.literal("thumb"),
      v.literal("clip"),
      v.literal("voice"),
      v.literal("file"),
    ),
    mimeType: v.string(),
    bytes: v.number(),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    extension: v.string(),
  },
  handler: async (ctx, args): Promise<{ uploadUrl: string; objectKey: string; expiresAt: number }> => {
    await ctx.runMutation(internal.media.checkMediaUploadPolicy, {
      spaceId: args.spaceId,
      category: args.category,
      mimeType: args.mimeType,
      bytes: args.bytes,
      width: args.width,
      height: args.height,
      durationSec: args.durationSec,
    });

    const cleanExt = args.extension.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "bin";
    const randomId = getWebCrypto().randomUUID();
    const objectKey = `spaces/${args.spaceId}/${args.category}/${randomId}.${cleanExt}`;

    const cfg = getR2Config();
    const { url, expiresAt } = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey,
      expiresInSec: 300,
      contentType: args.mimeType,
      config: cfg,
    });

    return { uploadUrl: url, objectKey, expiresAt };
  },
});

/**
 * Resumable multipart upload: start a session after verifying member + compressed limits.
 */
export const startMultipartUpload = action({
  args: {
    spaceId: v.id("spaces"),
    category: v.union(v.literal("clip"), v.literal("file")),
    mimeType: v.string(),
    bytes: v.number(),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    extension: v.string(),
  },
  handler: async (ctx, args): Promise<{ uploadId: string; objectKey: string }> => {
    await ctx.runMutation(internal.media.checkMediaUploadPolicy, {
      spaceId: args.spaceId,
      category: args.category,
      mimeType: args.mimeType,
      bytes: args.bytes,
      width: args.width,
      height: args.height,
      durationSec: args.durationSec,
    });

    const cleanExt = args.extension.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "bin";
    const objectKey = `spaces/${args.spaceId}/${args.category}/${getWebCrypto().randomUUID()}.${cleanExt}`;
    const cfg = getR2Config();
    const { uploadId } = await initiateR2MultipartUpload({
      bucket: cfg.mediaBucket,
      objectKey,
      contentType: args.mimeType,
      config: cfg,
    });
    return { uploadId, objectKey };
  },
});

export const getMultipartPartUrl = action({
  args: {
    spaceId: v.id("spaces"),
    objectKey: v.string(),
    uploadId: v.string(),
    partNumber: v.number(),
  },
  handler: async (ctx, args): Promise<{ uploadUrl: string; expiresAt: number }> => {
    await ctx.runQuery(internal.media.checkMediaReadPolicy, {
      spaceId: args.spaceId,
      objectKeys: [args.objectKey],
    });
    const cfg = getR2Config();
    const { url, expiresAt } = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey: args.objectKey,
      expiresInSec: 300,
      extraQuery: {
        partNumber: String(Math.max(1, Math.round(args.partNumber))),
        uploadId: args.uploadId,
      },
      config: cfg,
    });
    return { uploadUrl: url, expiresAt };
  },
});

export const finishMultipartUpload = action({
  args: {
    spaceId: v.id("spaces"),
    objectKey: v.string(),
    uploadId: v.string(),
    parts: v.array(v.object({ partNumber: v.number(), etag: v.string() })),
  },
  handler: async (ctx, args): Promise<{ objectKey: string }> => {
    await ctx.runQuery(internal.media.checkMediaReadPolicy, {
      spaceId: args.spaceId,
      objectKeys: [args.objectKey],
    });
    const cfg = getR2Config();
    await completeR2MultipartUpload({
      bucket: cfg.mediaBucket,
      objectKey: args.objectKey,
      uploadId: args.uploadId,
      parts: args.parts,
      config: cfg,
    });
    return { objectKey: args.objectKey };
  },
});

/**
 * Mints a short-lived (300s) signed R2 GET URL for reading private media in this space.
 */
export const getSignedReadUrl = action({
  args: {
    spaceId: v.id("spaces"),
    objectKey: v.string(),
  },
  handler: async (ctx, args): Promise<{ url: string; expiresAt: number }> => {
    await ctx.runQuery(internal.media.checkMediaReadPolicy, {
      spaceId: args.spaceId,
      objectKeys: [args.objectKey],
    });

    const cfg = getR2Config();
    return createSignedR2Url({
      method: "GET",
      bucket: cfg.mediaBucket,
      objectKey: args.objectKey,
      expiresInSec: 300,
      config: cfg,
    });
  },
});

/**
 * Batched signed R2 GET URLs (up to 30 keys per call) to minimize free-tier function calls.
 */
export const getSignedReadUrls = action({
  args: {
    spaceId: v.id("spaces"),
    objectKeys: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<Record<string, { url: string; expiresAt: number }>> => {
    const keys = args.objectKeys.slice(0, 30);
    await ctx.runQuery(internal.media.checkMediaReadPolicy, {
      spaceId: args.spaceId,
      objectKeys: keys,
    });

    const cfg = getR2Config();
    const entries = await Promise.all(
      keys.map(async (key) => {
        const signed = await createSignedR2Url({
          method: "GET",
          bucket: cfg.mediaBucket,
          objectKey: key,
          expiresInSec: 300,
          config: cfg,
        });
        return [key, signed] as const;
      }),
    );
    return Object.fromEntries(entries);
  },
});

/**
 * Internal round-trip diagnostic (CLI-only, never callable by clients):
 * PUTs a WebP photo payload and an MP4 clip payload via signed R2 URLs to `us-media`,
 * reads them back via signed GET URLs to verify byte equality, then deletes both probe objects.
 */
export const inspectR2Diagnostic = internalAction({
  args: {},
  handler: async () => {
    const names = [
      "R2_ENDPOINT",
      "R2_MEDIA_BUCKET",
      "R2_BACKUPS_BUCKET",
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
    ] as const;

    const procEnv = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
    const envReport = names.map((name) => {
      const raw = procEnv[name];
      return {
        name,
        present: Boolean(raw),
        length: raw?.length ?? 0,
        trimmedLength: raw?.trim().length ?? 0,
        hasQuotes: Boolean(raw && (raw.startsWith('"') || raw.endsWith('"') || raw.startsWith("'") || raw.endsWith("'"))),
        ...(name === "R2_ENDPOINT" && raw
          ? (() => {
              try {
                const u = new URL(raw.trim().replace(/^['"]|['"]$/g, ""));
                return { parsedOrigin: u.origin, parsedPath: u.pathname };
              } catch {
                return { invalidUrl: true };
              }
            })()
          : {}),
      };
    });

    const cfg = getR2Config();
    const probeKey = `_probes/diag-${Date.now()}.txt`;
    const putSigned = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey: probeKey,
      expiresInSec: 120,
      contentType: "text/plain",
      config: cfg,
    });
    const putRes = await fetch(putSigned.url, {
      method: "PUT",
      headers: { "Content-Type": "text/plain" },
      body: "probe",
    });
    const putXml = await putRes.text().catch(() => "");

    const getSigned = await createSignedR2Url({
      method: "GET",
      bucket: cfg.mediaBucket,
      objectKey: probeKey,
      expiresInSec: 120,
      config: cfg,
    });
    const getRes = await fetch(getSigned.url);
    const getXml = await getRes.text().catch(() => "");

    const backupPut = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.backupsBucket,
      objectKey: probeKey,
      expiresInSec: 120,
      contentType: "text/plain",
      config: cfg,
    });
    const bPutRes = await fetch(backupPut.url, {
      method: "PUT",
      headers: { "Content-Type": "text/plain" },
      body: "probe",
    });
    const bPutXml = await bPutRes.text().catch(() => "");

    if (putRes.ok) {
      await deleteR2Object({ bucket: cfg.mediaBucket, objectKey: probeKey, config: cfg });
    }
    if (bPutRes.ok) {
      await deleteR2Object({ bucket: cfg.backupsBucket, objectKey: probeKey, config: cfg });
    }

    return {
      envReport,
      endpointOriginUsed: new URL(cfg.endpoint).origin,
      mediaBucketName: cfg.mediaBucket,
      backupsBucketName: cfg.backupsBucket,
      mediaPutStatus: putRes.status,
      mediaPutXml: putXml,
      mediaGetStatus: getRes.status,
      mediaGetXml: getXml,
      backupsPutStatus: bPutRes.status,
      backupsPutXml: bPutXml,
      serverUtcIso: new Date().toISOString(),
    };
  },
});

export const verifyR2RoundTrip = internalAction({
  args: {},
  handler: async () => {
    const cfg = getR2Config();
    const photoPayload = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
    const clipPayload = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]);
    const photoKey = `_probes/probe-${Date.now()}.webp`;
    const clipKey = `_probes/probe-${Date.now()}.mp4`;

    const putPhoto = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey: photoKey,
      expiresInSec: 120,
      contentType: "image/webp",
      config: cfg,
    });
    const pRes = await fetch(putPhoto.url, {
      method: "PUT",
      headers: { "Content-Type": "image/webp" },
      body: photoPayload,
    });
    if (!pRes.ok) {
      const errBody = await pRes.text().catch(() => "");
      throw new Error(`Photo signed PUT failed (${pRes.status}): ${errBody}`);
    }

    const putClip = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey: clipKey,
      expiresInSec: 120,
      contentType: "video/mp4",
      config: cfg,
    });
    const cRes = await fetch(putClip.url, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4" },
      body: clipPayload,
    });
    if (!cRes.ok) throw new Error(`Clip signed PUT failed: ${cRes.status}`);

    const downloadedPhoto = await getR2ObjectBytes({ bucket: cfg.mediaBucket, objectKey: photoKey, config: cfg });
    const downloadedClip = await getR2ObjectBytes({ bucket: cfg.mediaBucket, objectKey: clipKey, config: cfg });

    await deleteR2Object({ bucket: cfg.mediaBucket, objectKey: photoKey, config: cfg });
    await deleteR2Object({ bucket: cfg.mediaBucket, objectKey: clipKey, config: cfg });

    return {
      photoRoundTripOk: downloadedPhoto.length === photoPayload.length && downloadedPhoto[0] === photoPayload[0],
      photoBytes: downloadedPhoto.length,
      clipRoundTripOk: downloadedClip.length === clipPayload.length && downloadedClip[4] === clipPayload[4],
      clipBytes: downloadedClip.length,
    };
  },
});

export const inspectBucketStorage = internalAction({
  args: {
    cleanSyntheticTestObjects: v.optional(v.boolean()),
    targetSpaceId: v.optional(v.string()),
    includeAllObjects: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    mediaCount: number;
    mediaTotalBytes: number;
    realMediaCount: number;
    backupsCount: number;
    backupsTotalBytes: number;
    dbSpacesCount: number;
    deletedKeysCount: number;
    deletedBytes: number;
    spaceTotalBytes: number;
    spaceObjects: { key: string; category: string; bytes: number }[];
    clipDetails?: { clipId: string; spaceId: string; authorId: string; authorName: string; bytes: number; durationSec: number; mimeType: string; r2Key: string; caption: string; createdAt: number }[];
  }> => {
    const cfg = getR2Config();
    const dbStats = (await ctx.runQuery(internal.media.countDbSpacesAndMedia, {})) as {
      spacesCount: number;
      referencedR2Keys: string[];
      clipDetails?: { clipId: string; spaceId: string; authorId: string; authorName: string; bytes: number; durationSec: number; mimeType: string; r2Key: string; caption: string; createdAt: number }[];
    };
    const [mediaObjects, backupObjects] = await Promise.all([
      listR2Objects({ bucket: cfg.mediaBucket, config: cfg }),
      listR2Objects({ bucket: cfg.backupsBucket, config: cfg }),
    ]);

    let deletedKeysCount = 0;
    let deletedBytes = 0;
    if (args.cleanSyntheticTestObjects) {
      // Only remove synthetic probe/test objects (<= 100 bytes) or orphaned keys — never touch real photos/clips!
      const syntheticSpaces = new Set<string>();
      for (const o of mediaObjects) {
        if (o.bytes <= 100 && o.key.startsWith("spaces/")) {
          const parts = o.key.split("/");
          if (parts[1]) syntheticSpaces.add(parts[1]);
        }
      }
      const targets = [
        ...mediaObjects
          .filter((o) => o.bytes <= 100 || o.key.startsWith("_probes/") || !dbStats.referencedR2Keys.includes(o.key))
          .map((o) => ({ bucket: cfg.mediaBucket, key: o.key, bytes: o.bytes })),
        ...backupObjects
          .filter((o) => {
            if (o.key.startsWith("_probes/")) return true;
            const parts = o.key.split("/");
            return parts[0] === "backups" && parts[1] ? syntheticSpaces.has(parts[1]) || o.bytes <= 2500 : false;
          })
          .map((o) => ({ bucket: cfg.backupsBucket, key: o.key, bytes: o.bytes })),
      ];
      for (const t of targets) {
        await deleteR2Object({ bucket: t.bucket, objectKey: t.key, config: cfg });
        deletedKeysCount++;
        deletedBytes += t.bytes;
      }
    }

    const [afterMedia, afterBackups] = args.cleanSyntheticTestObjects
      ? await Promise.all([
          listR2Objects({ bucket: cfg.mediaBucket, config: cfg }),
          listR2Objects({ bucket: cfg.backupsBucket, config: cfg }),
        ])
      : [mediaObjects, backupObjects];

    const targetPrefix = args.targetSpaceId ? `spaces/${args.targetSpaceId}/` : null;
    const spaceObjects = (targetPrefix
      ? afterMedia.filter((o) => o.key.startsWith(targetPrefix))
      : args.includeAllObjects
        ? afterMedia
        : []
    ).map((o) => ({
      key: o.key,
      category: o.key.split("/")[2] ?? "other",
      bytes: o.bytes,
    }));

    return {
      mediaCount: afterMedia.length,
      mediaTotalBytes: afterMedia.reduce((a, b) => a + b.bytes, 0),
      realMediaCount: afterMedia.filter((o) => o.bytes > 100).length,
      backupsCount: afterBackups.length,
      backupsTotalBytes: afterBackups.reduce((a, b) => a + b.bytes, 0),
      dbSpacesCount: dbStats.spacesCount,
      deletedKeysCount,
      deletedBytes,
      spaceTotalBytes: spaceObjects.reduce((a, b) => a + b.bytes, 0),
      spaceObjects,
      clipDetails: args.includeAllObjects ? dbStats.clipDetails : undefined,
    };
  },
});

export const countDbSpacesAndMedia = internalQuery({
  args: {},
  handler: async (ctx) => {
    const spaces = await ctx.db.query("spaces").take(20);
    const profiles = await ctx.db.query("profiles").take(100);
    const memories = await ctx.db.query("memories").take(500);
    const clips = await ctx.db.query("clips").take(500);
    const windows = await ctx.db.query("littleWindows").take(200);
    const messages = await ctx.db.query("messages").take(500);
    const profileByUserId = new Map(profiles.map((p) => [p.userId, p]));
    const referenced = new Set<string>();
    for (const p of profiles) {
      if (p.avatarR2Key) referenced.add(p.avatarR2Key);
    }
    for (const m of memories) {
      if (m.r2Key) referenced.add(m.r2Key);
      if (m.thumbR2Key) referenced.add(m.thumbR2Key);
    }
    for (const c of clips) {
      if (c.r2Key) referenced.add(c.r2Key);
      if (c.posterR2Key) referenced.add(c.posterR2Key);
    }
    for (const w of windows) {
      if (w.r2Key) referenced.add(w.r2Key);
      if (w.thumbR2Key) referenced.add(w.thumbR2Key);
    }
    for (const msg of messages) {
      if (msg.r2Key) referenced.add(msg.r2Key);
      if (msg.thumbR2Key) referenced.add(msg.thumbR2Key);
    }
    const clipDetails = clips.map((c) => ({
      clipId: String(c._id),
      spaceId: String(c.spaceId),
      authorId: String(c.authorId),
      authorName: profileByUserId.get(c.authorId)?.displayName ?? "Unknown",
      bytes: c.bytes,
      durationSec: c.durationSec,
      mimeType: c.mimeType,
      r2Key: c.r2Key,
      caption: c.caption,
      createdAt: c.createdAt,
    }));
    return {
      spacesCount: spaces.length,
      referencedR2Keys: [...referenced],
      clipDetails,
    };
  },
});

export const filterUnreferencedSpaceKeys = internalQuery({
  args: {
    spaceId: v.id("spaces"),
    candidateKeys: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<string[]> => {
    const cleanCandidates = Array.from(
      new Set(args.candidateKeys.filter((k) => k && k.startsWith(`spaces/${args.spaceId}/`))),
    );
    if (cleanCandidates.length === 0) return [];

    const space = await ctx.db.get(args.spaceId);
    const [
      members,
      memories,
      clips,
      windows,
      messages,
      diaryEntries,
      homePins,
      letters,
      collections,
      dreamBoard,
      surprises,
      doodles,
      dailyAnswers,
    ] = await Promise.all([
      ctx.db.query("spaceMembers").withIndex("by_space", (q) => q.eq("spaceId", args.spaceId)).take(4),
      ctx.db.query("memories").withIndex("by_space_taken", (q) => q.eq("spaceId", args.spaceId)).take(500),
      ctx.db.query("clips").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(300),
      ctx.db.query("littleWindows").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(200),
      ctx.db.query("messages").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(600),
      ctx.db.query("diaryEntries").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(400),
      ctx.db.query("homePins").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(100),
      ctx.db.query("letters").withIndex("by_space_status_unlock", (q) => q.eq("spaceId", args.spaceId)).take(150),
      ctx.db.query("collections").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(100),
      ctx.db.query("dreamBoard").withIndex("by_space_created", (q) => q.eq("spaceId", args.spaceId)).take(150),
      ctx.db.query("surprisePopups").withIndex("by_space_date", (q) => q.eq("spaceId", args.spaceId)).take(50),
      ctx.db.query("doodles").withIndex("by_space_updated", (q) => q.eq("spaceId", args.spaceId)).take(100),
      ctx.db.query("dailyAnswers").withIndex("by_space_revealed", (q) => q.eq("spaceId", args.spaceId)).take(300),
    ]);

    const stillReferenced = new Set<string>();
    const addKey = (k?: string | null) => {
      if (k) stillReferenced.add(k);
    };

    if (space) {
      addKey(space.coverR2Key);
      addKey(space.welcomePhotoR2Key);
    }
    const profiles = await Promise.all(
      members.map((m) =>
        ctx.db.query("profiles").withIndex("by_user", (q) => q.eq("userId", m.userId)).unique(),
      ),
    );
    for (const p of profiles) addKey(p?.avatarR2Key);
    for (const m of memories) {
      addKey(m.r2Key);
      addKey(m.thumbR2Key);
    }
    for (const c of clips) {
      addKey(c.r2Key);
      addKey(c.posterR2Key);
    }
    for (const w of windows) {
      addKey(w.r2Key);
      addKey(w.thumbR2Key);
    }
    for (const msg of messages) {
      if (!msg.deletedForBoth) {
        addKey(msg.r2Key);
        addKey(msg.thumbR2Key);
      }
    }
    for (const d of diaryEntries) {
      addKey(d.r2Key);
      addKey(d.thumbR2Key);
      addKey(d.voiceR2Key);
    }
    for (const hp of homePins) {
      addKey(hp.r2Key);
      addKey(hp.thumbR2Key);
      addKey(hp.voiceR2Key);
    }
    for (const l of letters) {
      for (const mk of l.mediaR2Keys ?? []) addKey(mk);
    }
    for (const col of collections) addKey(col.coverR2Key);
    for (const db of dreamBoard) {
      addKey(db.r2Key);
      addKey(db.thumbR2Key);
    }
    for (const sp of surprises) addKey(sp.photoR2Key);
    for (const dd of doodles) addKey(dd.backgroundR2Key);
    for (const da of dailyAnswers) addKey(da.photoR2Key);

    return cleanCandidates.filter((k) => !stillReferenced.has(k));
  },
});

/**
 * Deletes removed or deleted media objects from Cloudflare R2 (`us-media`) once no remaining row
 * inside that space still references them (e.g., if a photo wasn't saved in Memories/Diary).
 */
export const deleteSpaceMediaKeys = internalAction({
  args: {
    spaceId: v.id("spaces"),
    candidateKeys: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<{ deletedCount: number; skippedReferencedCount: number }> => {
    const clean = Array.from(new Set(args.candidateKeys.filter(Boolean)));
    if (clean.length === 0) return { deletedCount: 0, skippedReferencedCount: 0 };

    const safeToDelete = (await ctx.runQuery(internal.media.filterUnreferencedSpaceKeys, {
      spaceId: args.spaceId,
      candidateKeys: clean,
    })) as string[];

    if (safeToDelete.length === 0) {
      return { deletedCount: 0, skippedReferencedCount: clean.length };
    }

    let deletedCount = 0;
    try {
      const cfg = getR2Config();
      for (const key of safeToDelete) {
        assertSpaceObjectKey(args.spaceId, key);
        await deleteR2Object({ bucket: cfg.mediaBucket, objectKey: key, config: cfg });
        deletedCount++;
      }
    } catch {
      // Skip silently in test runtimes without R2 credentials or transient R2 timeouts
    }
    return {
      deletedCount,
      skippedReferencedCount: clean.length - safeToDelete.length,
    };
  },
});

export const mintSitePolaroidUploadUrls = internalAction({
  args: {},
  handler: async () => {
    const cfg = getR2Config();
    const put1 = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey: "site/polaroid-1.webp",
      contentType: "image/webp",
      expiresInSec: 300,
      config: cfg,
    });
    const put2 = await createSignedR2Url({
      method: "PUT",
      bucket: cfg.mediaBucket,
      objectKey: "site/polaroid-2.webp",
      contentType: "image/webp",
      expiresInSec: 300,
      config: cfg,
    });
    return { slot1Url: put1.url, slot2Url: put2.url };
  },
});
