import fs from "node:fs";
import path from "node:path";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { buildStandaloneHtmlIndex } from "../convex/exports";
import { computeDaysCounter } from "../convex/lib/daysCounter";
import { resolveIceServers } from "../convex/calls";
import { generateScrapbookPdfBytes } from "../convex/lib/pdf";
import { assertSpaceObjectKey, createSignedR2Url, validateMediaUploadRequest } from "../convex/lib/r2";
import { createZipArchive } from "../convex/lib/zip";
import { MEDIA_CAPS, computeResizeDimensions } from "../lib/media/mediaCaps";
import {
  isAppLockSessionUnlocked,
  markAppLockSessionUnlocked,
  resetAppLockSession,
} from "../lib/appLockSession";

const modules = import.meta.glob("../convex/**/*.*s");

function createTestBackend() {
  const t = convexTest(schema, modules);
  registerCore(t, "auth");
  registerPassword(t, "authPassword");
  registerUsername(t, "authUsername");
  return t;
}

async function signUpUser(
  t: ReturnType<typeof createTestBackend>,
  email: string,
  password = "correct horse battery staple",
) {
  const res = await t.mutation(api.auth.signUpWithUsernamePassword, {
    username: email,
    password,
  });
  if (res.status !== "complete") {
    throw new Error(`Sign-up failed for ${email}: ${JSON.stringify(res)}`);
  }
  return t.withIdentity(sessionIdentity(res.tokens));
}

describe("US Step 2 — Security, Two-Member Lock, Sealed Letters, R2 & Media", () => {
  it("1. Enforces two-member lock: non-member cannot read/write another space via any function", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan@us.app");
    const saee = await signUpUser(t, "saee@us.app");
    const stranger = await signUpUser(t, "stranger@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, {
      displayName: "Manthan",
    });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, {
      inviteCode: rawCode,
      displayName: "Saee",
    });

    // Seed private records inside Space 1
    await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "m-1",
      type: "text",
      body: "Private note for Saee",
    });
    await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "note",
      title: "Terrace sunset",
      caption: "Only for us",
    });
    await manthan.mutation(api.us.addFutureGoal, {
      spaceId,
      title: "Monsoon hills week",
      category: "Travel",
      horizon: "This year",
      kind: "shared",
      supportVisibility: "shared",
      note: "Private goal",
    });

    // Stranger tries every read & write surface -> all must reject
    await expect(stranger.query(api.days.getTodayState, { spaceId })).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(api.chat.listMessages, { spaceId, paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.mutation(api.chat.sendMessage, {
        spaceId,
        clientId: "evil-1",
        type: "text",
        body: "Intrusion",
      }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(api.memories.listMemories, { spaceId, paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(api.letters.listLetters, { spaceId, paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toThrow(/Forbidden/);
    await expect(stranger.query(api.us.listFutureGoals, { spaceId })).rejects.toThrow(/Forbidden/);
    await expect(stranger.mutation(api.days.sendPing, { spaceId })).rejects.toThrow(/Forbidden/);
    await expect(stranger.mutation(api.calls.startCall, { spaceId, kind: "audio" })).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(api.notifications.listNotifications, { spaceId, paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(api.exports.listExports, { spaceId }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(internal.exports.verifyMemberForBackup, { spaceId }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      stranger.query(internal.exports.buildSpaceBackupSnapshot, { spaceId }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("2. Rejects a third member from joining an already full two-member space", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan@us.app");
    const saee = await signUpUser(t, "saee@us.app");
    const third = await signUpUser(t, "third@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, {
      displayName: "Manthan",
    });

    // Generate two pending invites while space has 1 member
    const inviteForSaee = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    const unusedInvite = await manthan.mutation(api.spaces.createInvitation, { spaceId });

    // Saee joins -> 2/2 seats occupied
    await saee.mutation(api.spaces.acceptInvitation, {
      inviteCode: inviteForSaee.rawCode,
      displayName: "Saee",
    });

    // Creating new invites once full must reject
    await expect(manthan.mutation(api.spaces.createInvitation, { spaceId })).rejects.toThrow(
      /maximum of two members/,
    );

    // Even using the previously issued unused invite, a 3rd person is rejected by server
    await expect(
      third.mutation(api.spaces.acceptInvitation, {
        inviteCode: unusedInvite.rawCode,
        displayName: "Third",
      }),
    ).rejects.toThrow(/maximum of two members/);
  });

  it("3. Rejects expired, used, and revoked invites and never stores raw invite codes", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan@us.app");
    const saee = await signUpUser(t, "saee@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, {
      displayName: "Manthan",
    });

    // Raw code must NOT exist anywhere in DB
    const { invitationId, rawCode } = await manthan.mutation(api.spaces.createInvitation, {
      spaceId,
    });
    const storedInvite = await t.run(async (ctx) => ctx.db.get(invitationId));
    expect(storedInvite).toBeTruthy();
    expect(storedInvite?.tokenHash).not.toBe(rawCode);
    expect(storedInvite?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(storedInvite)).not.toContain(rawCode);

    // Revoked invite is rejected
    await manthan.mutation(api.spaces.revokeInvitation, { spaceId, invitationId });
    await expect(
      saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" }),
    ).rejects.toThrow(/used or revoked/);

    // Expired invite is rejected
    const expiredInvite = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await t.run(async (ctx) => {
      await ctx.db.patch(expiredInvite.invitationId, { expiresAt: Date.now() - 10_000 });
    });
    await expect(
      saee.mutation(api.spaces.acceptInvitation, {
        inviteCode: expiredInvite.rawCode,
        displayName: "Saee",
      }),
    ).rejects.toThrow(/expired/);

    // Valid invite works once, then rejects replay
    const validInvite = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, {
      inviteCode: validInvite.rawCode,
      displayName: "Saee",
    });
    await expect(
      saee.mutation(api.spaces.acceptInvitation, {
        inviteCode: validInvite.rawCode,
        displayName: "Saee",
      }),
    ).rejects.toThrow(/used or revoked/);
  });

  it("4. Sealed letters leak nothing (no title/body/media) in queries, search, backups, or notifications before unlock", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan@us.app");
    const saee = await signUpUser(t, "saee@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    const futureUnlock = Date.now() + 24 * 60 * 60 * 1000;
    const { id: letterId, status } = await manthan.mutation(api.letters.createLetter, {
      spaceId,
      kind: "time_capsule",
      title: "SECRET_ANNIVERSARY_TITLE_XYZ",
      body: "SECRET_CAPSULE_BODY_DO_NOT_LEAK_ABC123",
      mediaR2Keys: [`spaces/${spaceId}/photo/secret-attachment.webp`],
      unlockAt: futureUnlock,
      timezone: "Asia/Kolkata",
    });
    expect(status).toBe("sealed");

    // Saee checks listLetters, getLetter, searchOpenedLetters, backup snapshot, and notifications
    const listRes = await saee.query(api.letters.listLetters, {
      spaceId,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(JSON.stringify(listRes)).not.toContain("SECRET_ANNIVERSARY_TITLE_XYZ");
    expect(JSON.stringify(listRes)).not.toContain("SECRET_CAPSULE_BODY_DO_NOT_LEAK_ABC123");
    expect(JSON.stringify(listRes)).not.toContain("secret-attachment.webp");

    const singleRes = await saee.query(api.letters.getLetter, { spaceId, letterId });
    expect(singleRes.status).toBe("sealed");
    expect(singleRes.title).toBeNull();
    expect(singleRes.body).toBeNull();
    expect(singleRes.mediaR2Keys).toEqual([]);

    const searchRes = await saee.query(api.letters.searchOpenedLetters, {
      spaceId,
      queryText: "SECRET_CAPSULE_BODY_DO_NOT_LEAK_ABC123",
    });
    expect(searchRes).toHaveLength(0);

    const backup = await t.query(internal.exports.buildSpaceBackupSnapshot, {
      spaceId,
      allowScheduledCron: true,
    });
    expect(JSON.stringify(backup)).not.toContain("SECRET_CAPSULE_BODY_DO_NOT_LEAK_ABC123");
    expect(JSON.stringify(backup)).not.toContain("SECRET_ANNIVERSARY_TITLE_XYZ");

    // Unlock time arrives on server -> cron unlocks it cleanly
    await t.run(async (ctx) => {
      await ctx.db.patch(letterId, { unlockAt: Date.now() - 1000 });
    });
    const unlockResult = await t.mutation(internal.letters.unlockDueLetters, {});
    expect(unlockResult.unlockedCount).toBe(1);

    const afterUnlock = await saee.query(api.letters.getLetter, { spaceId, letterId });
    expect(afterUnlock.status).toBe("opened");
    expect(afterUnlock.title).toBe("SECRET_ANNIVERSARY_TITLE_XYZ");
    expect(afterUnlock.body).toBe("SECRET_CAPSULE_BODY_DO_NOT_LEAK_ABC123");
  });

  it("5. Signed R2 URLs expire, validate size/dimensions, and cannot be minted by non-members", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan@us.app");
    const stranger = await signUpUser(t, "stranger@outside.app");
    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });

    // Non-member cannot pass media upload or read policy
    await expect(
      stranger.mutation(internal.media.checkMediaUploadPolicy, {
        spaceId,
        category: "photo",
        mimeType: "image/webp",
        bytes: 220_000,
        width: 1600,
        height: 1200,
      }),
    ).rejects.toThrow(/Forbidden/);

    await expect(
      stranger.query(internal.media.checkMediaReadPolicy, {
        spaceId,
        objectKeys: [`spaces/${spaceId}/photo/demo.webp`],
      }),
    ).rejects.toThrow(/Forbidden/);

    // Raw uncompressed > 2048px photo is rejected by upload policy
    expect(() =>
      validateMediaUploadRequest({
        category: "photo",
        mimeType: "image/webp",
        bytes: 300_000,
        width: 4000,
        height: 3000,
      }),
    ).toThrow(/2048px/);

    // Cross-space object key traversal is blocked
    expect(() => assertSpaceObjectKey(spaceId, "spaces/other-space/photo/a.webp")).toThrow(/Forbidden/);
    expect(() => assertSpaceObjectKey(spaceId, `spaces/${spaceId}/../secret.webp`)).toThrow(/Forbidden/);

    // Signed URL contains short-lived expiry (300s) & valid SigV4 params
    const now = new Date("2026-12-29T12:00:00.000Z");
    const signed = await createSignedR2Url({
      method: "GET",
      bucket: "us-media",
      objectKey: `spaces/${spaceId}/photo/test.webp`,
      expiresInSec: 300,
      now,
      config: {
        endpoint: "https://example.r2.cloudflarestorage.com",
        accessKeyId: "test-access-key",
        secretAccessKey: "test-secret-key",
        mediaBucket: "us-media",
        backupsBucket: "us-backups",
      },
    });
    expect(signed.url).toContain("X-Amz-Expires=300");
    expect(signed.url).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
    expect(signed.expiresAt).toBe(now.getTime() + 300_000);
  });

  it("6. Compresses a multi-megabyte photo into extreme micro-KB (<= 110 KB @ <= 1280px, Q>=0.52) + <= 18 KB @ <= 320px thumbnail with EXIF stripped", async () => {
    const samplePath = path.resolve(__dirname, "../assets/sample-memory.png");
    const rawBuffer = fs.readFileSync(samplePath);
    const rawMeta = await sharp(rawBuffer).metadata();

    let compressedMain = rawBuffer;
    for (const edge of MEDIA_CAPS.photo.fallbackEdgeSteps) {
      const targetMain = computeResizeDimensions(
        rawMeta.width ?? edge,
        rawMeta.height ?? edge,
        edge,
      );
      for (const q of [...MEDIA_CAPS.photo.qualitySteps, MEDIA_CAPS.photo.qualityFloor]) {
        compressedMain = await sharp(rawBuffer)
          .rotate() // preserves orientation before stripping EXIF
          .resize(targetMain.width, targetMain.height, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: Math.round(q * 100), effort: 5 })
          .toBuffer();
        if (compressedMain.byteLength <= MEDIA_CAPS.photo.targetMaxBytes) break;
      }
      if (compressedMain.byteLength <= MEDIA_CAPS.photo.hardMicroMaxBytes) break;
    }

    const mainMeta = await sharp(compressedMain).metadata();
    const targetThumb = computeResizeDimensions(
      mainMeta.width ?? MEDIA_CAPS.photo.thumbLongEdgePx,
      mainMeta.height ?? MEDIA_CAPS.photo.thumbLongEdgePx,
      MEDIA_CAPS.photo.thumbLongEdgePx,
    );

    const compressedThumb = await sharp(compressedMain)
      .resize(targetThumb.width, targetThumb.height, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: Math.round(MEDIA_CAPS.photo.thumbQuality * 100), effort: 5 })
      .toBuffer();

    const thumbMeta = await sharp(compressedThumb).metadata();

    expect(rawBuffer.byteLength).toBeGreaterThan(1_000_000);
    expect(compressedMain.byteLength).toBeLessThanOrEqual(MEDIA_CAPS.photo.hardMicroMaxBytes);
    expect(Math.max(mainMeta.width ?? 0, mainMeta.height ?? 0)).toBeLessThanOrEqual(1280);
    expect(mainMeta.exif).toBeUndefined();
    expect(compressedThumb.byteLength).toBeLessThanOrEqual(MEDIA_CAPS.photo.thumbTargetMaxBytes);
    expect(Math.max(thumbMeta.width ?? 0, thumbMeta.height ?? 0)).toBeLessThanOrEqual(320);

    // Server rejects bloated raw > 4 MB photos & > 12 MB clips before R2 storage is touched
    expect(() =>
      validateMediaUploadRequest({
        category: "photo",
        mimeType: "image/jpeg",
        bytes: 5 * 1024 * 1024,
        width: 1440,
        height: 1440,
      }),
    ).toThrow(/exceeds allowed limit/);
    expect(() =>
      validateMediaUploadRequest({
        category: "clip",
        mimeType: "video/mp4",
        bytes: 15 * 1024 * 1024,
        width: 540,
        height: 960,
        durationSec: 20,
      }),
    ).toThrow(/exceeds allowed limit/);
  });

  it("7. Enforces 720p clip limits, voice limits, and cross-space object key isolation on every write", async () => {
    const t = createTestBackend();
    const userA = await signUpUser(t, "a@us.app");
    const userB = await signUpUser(t, "b@us.app");
    const { spaceId: spaceA } = await userA.mutation(api.spaces.createSpace, { displayName: "A" });
    const { spaceId: spaceB } = await userB.mutation(api.spaces.createSpace, { displayName: "B" });

    // Reject 1080p clip
    expect(() =>
      validateMediaUploadRequest({
        category: "clip",
        mimeType: "video/mp4",
        bytes: 4_000_000,
        width: 1920,
        height: 1080,
        durationSec: 15,
      }),
    ).toThrow(/720p/);

    // Accept 720p clip
    expect(() =>
      validateMediaUploadRequest({
        category: "clip",
        mimeType: "video/mp4",
        bytes: 4_000_000,
        width: 720,
        height: 1280,
        durationSec: 15,
      }),
    ).not.toThrow();

    // Reject > 120s clip
    expect(() =>
      validateMediaUploadRequest({
        category: "clip",
        mimeType: "video/mp4",
        bytes: 4_000_000,
        width: 720,
        height: 1280,
        durationSec: 125,
      }),
    ).toThrow(/120/);

    // Accept 28kbps mono voice note
    expect(() =>
      validateMediaUploadRequest({
        category: "voice",
        mimeType: "audio/mp4",
        bytes: 84_000,
        durationSec: 24,
      }),
    ).not.toThrow();

    // Cross-space R2 key injection blocked on mutations
    const foreignKey = `spaces/${spaceB}/photo/stolen.webp`;
    await expect(
      userA.mutation(api.chat.sendMessage, {
        spaceId: spaceA,
        clientId: "cross-1",
        type: "photo",
        body: "hi",
        r2Key: foreignKey,
      }),
    ).rejects.toThrow(/Forbidden/);

    await expect(
      userA.mutation(api.memories.addMemory, {
        spaceId: spaceA,
        kind: "photo",
        title: "Stolen",
        caption: "No",
        r2Key: foreignKey,
      }),
    ).rejects.toThrow(/Forbidden/);

    await expect(
      userA.mutation(api.memories.addClip, {
        spaceId: spaceA,
        r2Key: `spaces/${spaceB}/clip/stolen.mp4`,
        posterR2Key: `spaces/${spaceA}/thumb/ok.webp`,
        mimeType: "video/mp4",
        bytes: 2_000_000,
        durationSec: 10,
        width: 720,
        height: 1280,
        caption: "Clip",
      }),
    ).rejects.toThrow(/Forbidden/);

    await expect(
      userA.mutation(api.days.postLittleWindow, {
        spaceId: spaceA,
        kind: "photo",
        caption: "stolen",
        r2Key: foreignKey,
      }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("8. Seals two-player mini-game answers until both reply and excludes sealed letters from unified search", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m2@us.app");
    const saee = await signUpUser(t, "s2@us.app");
    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Start game & submit Manthan's answer only
    const { sessionId } = await manthan.mutation(api.us.createGamePrompt, {
      spaceId,
      kind: "know_me",
      prompt: "Favorite evening drink?",
    });
    await manthan.mutation(api.us.submitGameAnswer, {
      spaceId,
      sessionId,
      body: "MANTHAN_SECRET_CHAI",
    });

    // Saee cannot see Manthan's answer until she submits too
    const beforeReveal = await saee.query(api.us.listGameSessions, { spaceId });
    expect(JSON.stringify(beforeReveal)).not.toContain("MANTHAN_SECRET_CHAI");

    await saee.mutation(api.us.submitGameAnswer, {
      spaceId,
      sessionId,
      body: "SAEE_WARM_COFFEE",
    });
    const afterReveal = await saee.query(api.us.listGameSessions, { spaceId });
    expect(JSON.stringify(afterReveal)).toContain("MANTHAN_SECRET_CHAI");
    expect(JSON.stringify(afterReveal)).toContain("SAEE_WARM_COFFEE");

    // Sealed letter excluded from unified searchSpace
    await manthan.mutation(api.letters.createLetter, {
      spaceId,
      kind: "time_capsule",
      title: "HIDDEN_CAPSULE_KEYWORD_99",
      body: "HIDDEN_CAPSULE_KEYWORD_99",
      unlockAt: Date.now() + 86_400_000,
    });
    const searchHits = await saee.query(api.us.searchSpace, {
      spaceId,
      queryText: "HIDDEN_CAPSULE_KEYWORD_99",
    });
    expect(searchHits).toHaveLength(0);
  });

  it("9. Enforces notification budget (category toggles, quiet hours, calls override) and direct-only badge count", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m3@us.app");
    const saee = await signUpUser(t, "s3@us.app");
    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Disable littleWindowUpdates & quiet-hours window covering all 24h for Saee
    await saee.mutation(api.spaces.updatePreferences, {
      spaceId,
      littleWindowUpdates: false,
      quietHoursStartHour: 0,
      quietHoursEndHour: 24,
      callsBreakQuietHours: true,
    });

    const saeeDoc = await saee.query(api.spaces.getMySpace, {});
    const saeeId = saeeDoc!.userId;

    // 1. Disabled category rejected
    const rCat = await t.mutation(internal.notifications.dispatchMemberNotification, {
      spaceId,
      recipientId: saeeId,
      category: "little_window",
      genericBody: "A new moment in Us.",
      targetRoute: "/little-window",
    });
    expect(rCat.skipped).toBe("category");

    // 2. Active category blocked during quiet hours
    const rQuiet = await t.mutation(internal.notifications.dispatchMemberNotification, {
      spaceId,
      recipientId: saeeId,
      category: "message",
      genericBody: "Something new in Us.",
      targetRoute: "/(tabs)/chat",
    });
    expect(rQuiet.skipped).toBe("quiet_hours");

    // 3. Call breaks quiet hours when enabled
    const rCall = await t.mutation(internal.notifications.dispatchMemberNotification, {
      spaceId,
      recipientId: saeeId,
      category: "call",
      genericBody: "Incoming call in Us.",
      targetRoute: "/calls/incoming?mode=audio",
      isCall: true,
    });
    expect(rCall.dispatched).toBe(true);

    // Clear quiet hours and send 1 non-direct (ping) + 1 direct (message) notification
    await saee.mutation(api.spaces.updatePreferences, {
      spaceId,
      quietHoursStartHour: 23,
      quietHoursEndHour: 23,
      thinkingOfYouPing: true,
    });
    await t.mutation(internal.notifications.dispatchMemberNotification, {
      spaceId,
      recipientId: saeeId,
      category: "ping",
      genericBody: "Someone is thinking of you.",
      targetRoute: "/(tabs)",
    });
    await t.mutation(internal.notifications.dispatchMemberNotification, {
      spaceId,
      recipientId: saeeId,
      category: "message",
      genericBody: "Something new in Us.",
      targetRoute: "/(tabs)/chat",
    });

    // Direct badge count counts call + message (2), NOT ping!
    const badgeCount = await saee.query(api.notifications.getDirectBadgeCount, { spaceId });
    expect(badgeCount).toBe(2);
  });

  it("10. Builds valid ZIP export (media + JSON + HTML index), passes restore drill, and blocks non-members from app lock & sessions", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m5@us.app");
    const saee = await signUpUser(t, "s5@us.app");
    const outsider = await signUpUser(t, "outsider5@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Seed data including a sealed capsule that must stay excluded
    await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "note",
      title: "Rainy evening chai",
      caption: "Balcony breeze",
    });
    await manthan.mutation(api.us.addPlan, {
      spaceId,
      title: "Bookstore Sunday",
      notes: "Browse paperbacks",
    });
    await manthan.mutation(api.letters.createLetter, {
      spaceId,
      kind: "time_capsule",
      title: "SEALED_EXPORT_SECRET_TITLE",
      body: "SEALED_EXPORT_SECRET_BODY",
      unlockAt: Date.now() + 86_400_000,
    });

    // App lock & device sessions security
    await manthan.mutation(api.spaces.setAppLockPin, { spaceId, pin: "2912" });
    const validRes = await manthan.mutation(api.spaces.verifyAppLockPin, { spaceId, pin: "2912" });
    const badRes = await manthan.mutation(api.spaces.verifyAppLockPin, { spaceId, pin: "0000" });
    expect(validRes.valid).toBe(true);
    expect(badRes.valid).toBe(false);

    // Outsider cannot probe app lock, sessions, TURN ICE config, or ZIP export
    await expect(
      outsider.mutation(api.spaces.verifyAppLockPin, { spaceId, pin: "2912" }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      outsider.query(api.spaces.listDeviceSessions, { spaceId }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      outsider.query(internal.calls.verifyMemberForCall, { spaceId }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      outsider.query(internal.exports.verifyMemberForBackup, { spaceId }),
    ).rejects.toThrow(/Forbidden/);

    // Build snapshot + standalone HTML + valid PK-header ZIP archive
    const snapshot = await manthan.query(internal.exports.buildSpaceBackupSnapshot, {
      spaceId,
      allowScheduledCron: true,
    });
    expect(JSON.stringify(snapshot)).not.toContain("SEALED_EXPORT_SECRET_BODY");
    expect(snapshot.memories).toHaveLength(1);
    expect(snapshot.plans).toHaveLength(1);

    const html = buildStandaloneHtmlIndex(snapshot, {});
    expect(html).toContain("Rainy evening chai");
    expect(html).not.toContain("SEALED_EXPORT_SECRET_BODY");

    const zipBytes = createZipArchive([
      { name: "index.html", data: html },
      { name: "data.json", data: JSON.stringify(snapshot) },
      { name: "media/sample.webp", data: new Uint8Array([0x52, 0x49, 0x46, 0x46]) },
    ]);
    // Standard ZIP local header signature PK\x03\x04 and End of Central Directory PK\x05\x06
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);
    expect(zipBytes.byteLength).toBeGreaterThan(200);

    // Automated Restore Drill into a fresh space
    const freshOwner = await signUpUser(t, "restore@us.app");
    const { spaceId: restoredSpaceId } = await freshOwner.mutation(api.spaces.createSpace, {
      displayName: "Manthan",
    });
    const freshSpace = await freshOwner.query(api.spaces.getMySpace, {});
    const restoreSummary = await t.mutation(internal.exports.restoreSpaceFromSnapshot, {
      targetSpaceId: restoredSpaceId,
      ownerUserId: freshSpace!.userId,
      memories: snapshot.memories.map((m) => ({
        title: m.title,
        caption: m.caption,
        takenAt: m.takenAt,
        dateKey: m.dateKey,
        tags: m.tags,
        isFavourite: m.isFavourite,
      })),
      plans: snapshot.plans.map((p) => ({
        title: p.title,
        notes: p.notes,
        stage: p.stage,
      })),
    });
    expect(restoreSummary.restoredMemories).toBe(1);
    expect(restoreSummary.restoredPlans).toBe(1);

    const restoredMemories = await freshOwner.query(api.memories.listMemories, {
      spaceId: restoredSpaceId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(restoredMemories.page[0]?.title).toBe("Rainy evening chai");
  });

  it("11. Enforces own-profile-only editing for both Saee and Manthan, shared settings tracking, and Days Counter calculation from 29 June 2026", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan-p@us.app");
    const saee = await signUpUser(t, "saee-p@us.app");
    const stranger = await signUpUser(t, "stranger-p@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, {
      displayName: "Manthan",
    });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, {
      inviteCode: rawCode,
      displayName: "Saee",
    });

    const manthanSpace = await manthan.query(api.spaces.getMySpace, {});
    const saeeSpace = await saee.query(api.spaces.getMySpace, {});
    expect(manthanSpace?.userId).toBeDefined();
    expect(saeeSpace?.userId).toBeDefined();

    // Saee updates her OWN profile -> succeeds & syncs cleanly to Manthan's space view
    await saee.mutation(api.spaces.updateProfile, {
      spaceId,
      displayName: "Saee",
      nickname: "Jaan",
      bio: "Evening tea & sunset walks",
      birthday: "2002-11-18",
      favoriteColor: "#E86A92",
      moodText: "Available for tea",
    });

    // Saee tries to edit Manthan's profile by targeting Manthan's userId -> REJECTED
    await expect(
      saee.mutation(api.spaces.updateProfile, {
        spaceId,
        targetUserId: manthanSpace!.userId,
        displayName: "Hijacked",
      }),
    ).rejects.toThrow(/Forbidden/);

    // Manthan updates his OWN profile -> succeeds & syncs cleanly to Saee's view
    await manthan.mutation(api.spaces.updateProfile, {
      spaceId,
      displayName: "Manthan",
      nickname: "Maan",
      favoriteColor: "#F2A93B",
    });

    const updatedManthanView = await manthan.query(api.spaces.getMySpace, {});
    expect(updatedManthanView?.partner?.nickname).toBe("Jaan");
    expect(updatedManthanView?.partner?.favoriteColor).toBe("#E86A92");
    expect(updatedManthanView?.profile?.nickname).toBe("Maan");

    // Shared settings: Saee edits start date & space name -> both see lastEditedByName
    await saee.mutation(api.spaces.updateSharedSettings, {
      spaceId,
      spaceName: "Manthan & Saee",
      daysStartDate: "2026-06-29",
    });
    const refreshedSaeeView = await saee.query(api.spaces.getMySpace, {});
    expect(refreshedSaeeView?.space?.name).toBe("Manthan & Saee");
    expect(refreshedSaeeView?.space?.daysStartDate).toBe("2026-06-29");
    expect(refreshedSaeeView?.space?.lastEditedByName).toBe("Saee");

    // Outsider cannot alter shared settings or themes
    await expect(
      stranger.mutation(api.spaces.updateSharedSettings, {
        spaceId,
        daysStartDate: "2020-01-01",
      }),
    ).rejects.toThrow(/Forbidden/);

    // Exact Days Counter verification from 29 June 2026 in Asia/Kolkata on Dec 29, 2026
    const todaySummary = computeDaysCounter("2026-06-29", "Asia/Kolkata", Date.UTC(2026, 11, 29, 12, 0));
    expect(todaySummary.days).toBe(183);
    expect(todaySummary.headline).toBe("183 days of us");
    expect(todaySummary.caption).toBe("since 29 June 2026");
    expect(todaySummary.milestoneLabel).toBe("6 months of us ♡");

    const day100Summary = computeDaysCounter("2026-06-29", "Asia/Kolkata", Date.UTC(2026, 9, 7, 12, 0));
    expect(day100Summary.days).toBe(100);
    expect(day100Summary.milestoneLabel).toBe("100 days of us ♡");
  });

  it("12. Enforces Doodle Together mutual clear, Our Diary zero sealed-letter leak, Mood Weather, Widget lock redaction & valid Print PDF", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m_art@us.app");
    const saee = await signUpUser(t, "s_art@us.app");
    const outsider = await signUpUser(t, "o_art@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Doodle Together: both draw -> single clear waits -> mutual clear succeeds -> outsider blocked
    const { doodleId } = await manthan.mutation(api.doodles.ensureActiveDoodle, { spaceId });
    await manthan.mutation(api.doodles.addStroke, {
      spaceId,
      doodleId,
      color: "#F2A93B",
      width: 5,
      points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }],
    });
    await saee.mutation(api.doodles.addStroke, {
      spaceId,
      doodleId,
      color: "#E86A92",
      width: 6,
      points: [{ x: 0.6, y: 0.2 }, { x: 0.8, y: 0.5 }],
    });
    const firstClear = await manthan.mutation(api.doodles.requestClearDoodle, { spaceId, doodleId });
    expect(firstClear.waitingForPartner).toBe(true);
    const secondClear = await saee.mutation(api.doodles.requestClearDoodle, { spaceId, doodleId });
    expect(secondClear.cleared).toBe(true);

    await expect(
      outsider.query(api.doodles.getActiveDoodle, { spaceId }),
    ).rejects.toThrow(/Forbidden/);

    // Our Diary: sealed future letter must never appear in unified diary
    await manthan.mutation(api.letters.createLetter, {
      spaceId,
      kind: "time_capsule",
      title: "Secret Anniversary Capsule",
      body: "Hidden private body 9921",
      unlockAt: Date.now() + 86_400_000,
      timezone: "Asia/Kolkata",
    });
    await saee.mutation(api.diary.addDiaryEntry, {
      spaceId,
      kind: "ticket",
      title: "Train tickets",
      caption: "Kept from our first trip.",
    });
    const saeeDiary = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(saeeDiary.some((e) => e.title === "Train tickets")).toBe(true);
    expect(JSON.stringify(saeeDiary)).not.toContain("Hidden private body 9921");

    // Widget privacy redaction & Little Window reaction
    const keyWin = `spaces/${spaceId}/photo/win-test.webp`;
    const { id: windowId } = await manthan.mutation(api.days.postLittleWindow, {
      spaceId,
      kind: "photo",
      caption: "Morning light",
      r2Key: keyWin,
      expiresInHours: 24,
    });
    const reactRes = await saee.mutation(api.days.reactToLittleWindow, { spaceId, windowId });
    expect(reactRes.loved).toBe(true);

    await saee.mutation(api.spaces.updatePreferences, {
      spaceId,
      appLockEnabled: true,
      widgetShowPhotoWhenLocked: false,
    });
    const lockedWidget = await saee.query(api.us.getWidgetSnapshot, { spaceId });
    expect(lockedWidget.lockRedacted).toBe(true);
    expect(lockedWidget.partnerWindow).toBeNull();

    await saee.mutation(api.spaces.updatePreferences, {
      spaceId,
      widgetShowPhotoWhenLocked: true,
    });
    const openWidget = await saee.query(api.us.getWidgetSnapshot, { spaceId });
    expect(openWidget.partnerWindow?.lovedByMe).toBe(true);

    // Mood Weather 1h set & clear
    const mw = await saee.mutation(api.spaces.setMoodWeather, {
      spaceId,
      mood: "rose",
      durationMinutes: 60,
    });
    expect(mw.expiresAt).toBeGreaterThan(Date.now());
    const clearedMw = await manthan.mutation(api.spaces.clearMoodWeather, { spaceId });
    expect(clearedMw.cleared).toBe(true);

    // Print Scrapbook PDF valid %PDF-1.4 output & A4/Square sizing
    const pdfA4 = generateScrapbookPdfBytes({
      spaceName: "US",
      coupleLabel: "Manthan & Saee",
      daysHeadline: "184 days of us",
      sinceLabel: "29 June 2026 onwards",
      dateRangeLabel: "2026-12",
      pageSize: "a4",
      chapters: [
        {
          monthTitle: "December 2026",
          entries: [
            {
              dateLabel: "2026-12-29",
              kindLabel: "diary",
              title: "Evening tea",
              caption: "Quietly kept together.",
              author: "Saee",
            },
          ],
        },
      ],
    });
    const header = String.fromCharCode(...pdfA4.slice(0, 8));
    expect(header).toBe("%PDF-1.4");
    expect(pdfA4.byteLength).toBeGreaterThan(400);
  });

  it("13. Home Pinned Message: two-member sync, author-only edit/unpin, scheduled zero-leak, Diary history & widget lock redaction", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m13@us.app");
    const saee = await signUpUser(t, "s13@us.app");
    const outsider = await signUpUser(t, "out13@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Non-member blocked
    await expect(
      outsider.query(api.pins.getHomePinnedState, { spaceId }),
    ).rejects.toThrow(/Forbidden/i);

    // Manthan pins an important message -> Saee sees it immediately + reacts
    const { id: pinId } = await manthan.mutation(api.pins.pinHomeMessage, {
      spaceId,
      body: "Dinner on the terrace at 8 pm",
      occasion: "anniversary",
    });

    const saeeState = await saee.query(api.pins.getHomePinnedState, { spaceId });
    expect(saeeState.visiblePins).toHaveLength(1);
    expect(saeeState.visiblePins[0].body).toBe("Dinner on the terrace at 8 pm");

    // Partner cannot edit or unpin Manthan's pin
    await expect(
      saee.mutation(api.pins.updateHomePin, {
        spaceId,
        pinId,
        body: "Hacked edit",
      }),
    ).rejects.toThrow(/Forbidden/i);
    await expect(
      saee.mutation(api.pins.unpinHomePin, { spaceId, pinId }),
    ).rejects.toThrow(/Forbidden/i);

    // Author edits + Partner loves + Widget exposes when unlocked & hides when App Lock is on
    await manthan.mutation(api.pins.updateHomePin, {
      spaceId,
      pinId,
      body: "Terrace candles lit for 8 pm",
    });
    const lovedRes = await saee.mutation(api.pins.reactToHomePin, { spaceId, pinId });
    expect(lovedRes.loved).toBe(true);

    const openWidget = await saee.query(api.us.getWidgetSnapshot, { spaceId });
    expect(openWidget.pinnedMessage?.body).toBe("Terrace candles lit for 8 pm");

    await saee.mutation(api.spaces.updatePreferences, {
      spaceId,
      appLockEnabled: true,
      widgetShowPhotoWhenLocked: false,
    });
    const lockedWidget = await saee.query(api.us.getWidgetSnapshot, { spaceId });
    expect(lockedWidget.lockRedacted).toBe(true);
    expect(lockedWidget.pinnedMessage).toBeNull();

    // Unpin moves pin to history + Diary preserves it
    await manthan.mutation(api.pins.unpinHomePin, { spaceId, pinId });
    const afterUnpin = await saee.query(api.pins.getHomePinnedState, { spaceId });
    expect(afterUnpin.visiblePins).toHaveLength(0);
    expect(afterUnpin.history).toHaveLength(1);
    expect(afterUnpin.history[0].body).toBe("Terrace candles lit for 8 pm");

    const diary = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(diary.some((d) => d.sourceKind === "pin" && d.caption === "Terrace candles lit for 8 pm")).toBe(true);

    // Scheduled future pin NEVER leaks to Saee before showFromAt
    await manthan.mutation(api.pins.pinHomeMessage, {
      spaceId,
      body: "SECRET_FUTURE_BDAY_PIN_99",
      occasion: "birthday",
      showFromAt: Date.now() + 86_400_000,
    });
    const saeeScheduled = await saee.query(api.pins.getHomePinnedState, { spaceId });
    expect(JSON.stringify(saeeScheduled)).not.toContain("SECRET_FUTURE_BDAY_PIN_99");
    const saeeDiaryBefore = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(JSON.stringify(saeeDiaryBefore)).not.toContain("SECRET_FUTURE_BDAY_PIN_99");
  });

  it("14. Tracks unread Chat count, per-tab badges, lastSeenChatAt even with read receipts off, and clears cleanly on open", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m14@us.app");
    const saee = await signUpUser(t, "s14@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Disable read receipts on Saee before she reads to ensure unread badge still clears cleanly via lastSeenChatAt
    await saee.mutation(api.spaces.updatePreferences, {
      spaceId,
      readReceiptsEnabled: false,
    });

    // 1. Manthan sends 2 chat messages, answers daily question, adds memory & pins Home note -> ONLY Saee gets badges!
    await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "badge-c1",
      type: "text",
      body: "Pending 1",
    });
    await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "badge-c2",
      type: "text",
      body: "Pending 2",
    });
    const todayM = await manthan.mutation(api.days.ensureTodayQuestion, { spaceId, timezone: "Asia/Kolkata" });
    await manthan.mutation(api.days.submitAnswer, {
      spaceId,
      questionId: todayM.id,
      body: "Answer from Manthan",
    });
    await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "note",
      title: "New sunset photo",
      caption: "Balcony",
    });
    await manthan.mutation(api.pins.pinHomeMessage, {
      spaceId,
      body: "Important pinned reminder",
      occasion: "note",
    });

    // Sender (Manthan) never gets unread badge for own messages/actions
    const mSum = await manthan.query(api.us.getHomeSummary, { spaceId });
    expect(mSum.unreadChatCount).toBe(0);
    expect(mSum.tabBadges.chat).toBe(0);
    expect(mSum.tabBadges.memories).toBe(false);
    expect(mSum.tabBadges.home).toBe(false);

    // Recipient (Saee) sees exact unreadChatCount = 2 + Days/Memories/Home badges!
    const sSum = await saee.query(api.us.getHomeSummary, { spaceId });
    expect(sSum.unreadChatCount).toBe(2);
    expect(sSum.tabBadges.chat).toBe(2);
    expect(sSum.tabBadges.days).toBe(true);
    expect(sSum.tabBadges.memories).toBe(true);
    expect(sSum.tabBadges.home).toBe(true);

    // 2. Saee opens Chat (even with readReceiptsEnabled: false) -> markSeen(markAllRead: true) clears badge to 0 via lastSeenChatAt!
    await saee.mutation(api.chat.markSeen, { spaceId, markAllRead: true });
    const sUnreadAfter = await saee.query(api.chat.getUnreadChatCount, { spaceId });
    expect(sUnreadAfter).toBe(0);
    const sSumAfterChat = await saee.query(api.us.getHomeSummary, { spaceId });
    expect(sSumAfterChat.unreadChatCount).toBe(0);

    // Verify Saee's privacy honored: Manthan's messages still have seenAt === undefined because readReceiptsEnabled was false
    const mChat = await manthan.query(api.chat.listMessages, {
      spaceId,
      paginationOpts: { numItems: 5, cursor: null },
    });
    expect(mChat.page.every((m) => m.seenAt === undefined)).toBe(true);

    // 3. Viewing Memories & Home clears those dots cleanly via markTabViewed
    await saee.mutation(api.us.markTabViewed, { spaceId, tab: "memories" });
    await saee.mutation(api.us.markTabViewed, { spaceId, tab: "home" });
    const sAfterViews = await saee.query(api.us.getHomeSummary, { spaceId });
    expect(sAfterViews.tabBadges.memories).toBe(false);
    expect(sAfterViews.tabBadges.home).toBe(false);
  });

  it("15. Enforces Diary & Scrapbook unified CRUD: photo/voice/sticker add, 4-chip filters, heart toggle, author-only edit/move-month/delete", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m15@us.app");
    const saee = await signUpUser(t, "s15@us.app");
    const outsider = await signUpUser(t, "o15@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Manthan adds a photo + voice + sticker diary entry
    const photoKey = `spaces/${spaceId}/photo/diary-p15.webp`;
    const voiceKey = `spaces/${spaceId}/voice/diary-v15.m4a`;
    const { id: diaryId } = await manthan.mutation(api.diary.addDiaryEntry, {
      spaceId,
      kind: "photo",
      title: "Marine Drive rain",
      caption: "First chai together after the storm.",
      r2Key: photoKey,
      thumbR2Key: photoKey,
      voiceR2Key: voiceKey,
      voiceDurationSec: 11,
      sticker: "☕",
      placeLabel: "Marine Drive",
      dateIso: "2026-12-20",
    });

    // 4-chip filter aliases: photos / moments include photo entry, letters excludes it
    const photosList = await saee.query(api.diary.listUnifiedDiary, {
      spaceId,
      filterKind: "photos",
    });
    expect(photosList.some((e) => e.rawId === diaryId && e.sticker === "☕")).toBe(true);
    const lettersList = await saee.query(api.diary.listUnifiedDiary, {
      spaceId,
      filterKind: "letters",
    });
    expect(lettersList.some((e) => e.rawId === diaryId)).toBe(false);

    // Permissions reflected cleanly in query payload
    const mView = await manthan.query(api.diary.listUnifiedDiary, { spaceId });
    const sView = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    const mItem = mView.find((e) => e.rawId === diaryId)!;
    const sItem = sView.find((e) => e.rawId === diaryId)!;
    expect(mItem.canEdit).toBe(true);
    expect(mItem.canDelete).toBe(true);
    expect(sItem.canEdit).toBe(false);
    expect(sItem.canDelete).toBe(false);

    // Partner loves the Polaroid; author edits caption & moves month
    const heartRes = await saee.mutation(api.diary.toggleDiaryHeart, {
      spaceId,
      entryId: diaryId,
      sourceTable: "diaryEntries",
    });
    expect(heartRes.loved).toBe(true);
    const lovedList = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(lovedList.find((e) => e.rawId === diaryId)?.lovedByMe).toBe(true);
    expect(lovedList.find((e) => e.rawId === diaryId)?.loveCount).toBe(1);

    // Partner and outsider blocked from editing or deleting Manthan's entry
    await expect(
      saee.mutation(api.diary.updateDiaryEntry, {
        spaceId,
        entryId: diaryId,
        sourceTable: "diaryEntries",
        caption: "Hijacked caption",
      }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      saee.mutation(api.diary.deleteDiaryEntry, {
        spaceId,
        entryId: diaryId,
      }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      outsider.mutation(api.diary.toggleDiaryHeart, {
        spaceId,
        entryId: diaryId,
        sourceTable: "diaryEntries",
      }),
    ).rejects.toThrow(/Forbidden/);

    // Manthan updates caption and moves Polaroid to October 2026
    await manthan.mutation(api.diary.updateDiaryEntry, {
      spaceId,
      entryId: diaryId,
      sourceTable: "diaryEntries",
      caption: "Moved to October memories.",
      dateIso: "2026-10-12",
    });
    const octList = await saee.query(api.diary.listUnifiedDiary, {
      spaceId,
      monthPrefix: "2026-10",
    });
    expect(octList.some((e) => e.rawId === diaryId && e.caption === "Moved to October memories.")).toBe(true);

    // Author deletes own entry -> vanishes cleanly for both
    await manthan.mutation(api.diary.deleteDiaryEntry, {
      spaceId,
      entryId: diaryId,
    });
    const afterDelete = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(afterDelete.some((e) => e.rawId === diaryId)).toBe(false);
  });

  it("16. Verifies backup snapshot includes Diary/visible HomePins while excluding scheduled pins & sealed letters, and enforces App Lock session cycle", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "m16@us.app");
    const saee = await signUpUser(t, "s16@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Seed Diary entry + visible Home pin + future scheduled Home pin + sealed capsule
    await manthan.mutation(api.diary.addDiaryEntry, {
      spaceId,
      kind: "note",
      title: "Rainy evening note",
      caption: "Kept inside Diary & Backups.",
    });
    await manthan.mutation(api.pins.pinHomeMessage, {
      spaceId,
      body: "Visible terrace reminder",
      occasion: "note",
    });
    await manthan.mutation(api.pins.pinHomeMessage, {
      spaceId,
      body: "SECRET_FUTURE_SCHEDULED_PIN_16",
      occasion: "birthday",
      showFromAt: Date.now() + 86_400_000,
    });
    await manthan.mutation(api.letters.createLetter, {
      spaceId,
      kind: "time_capsule",
      title: "Sealed Future 16",
      body: "SECRET_LETTER_BODY_16",
      unlockAt: Date.now() + 86_400_000,
      timezone: "Asia/Kolkata",
    });

    const userId = (await saee.query(api.spaces.getMySpace, {}))!.userId;
    const snap = await t.query(internal.exports.buildSpaceBackupSnapshot, {
      spaceId,
      viewerUserId: userId,
    });
    expect(snap.diaryEntries.some((d) => d.title === "Rainy evening note")).toBe(true);
    expect(snap.homePins.some((p) => p.body === "Visible terrace reminder")).toBe(true);
    expect(JSON.stringify(snap)).not.toContain("SECRET_FUTURE_SCHEDULED_PIN_16");
    expect(JSON.stringify(snap)).not.toContain("SECRET_LETTER_BODY_16");

    // App Lock cold-start / foreground session helper state cycle
    resetAppLockSession();
    expect(isAppLockSessionUnlocked()).toBe(false);
    markAppLockSessionUnlocked();
    expect(isAppLockSessionUnlocked()).toBe(true);
    resetAppLockSession();
    expect(isAppLockSessionUnlocked()).toBe(false);
  });

  it("17. Supports full audio/video call signaling, mid-call camera renegotiation offer/answer, and call event logging", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan-call@us.app");
    const saee = await signUpUser(t, "saee-call@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // 1) Manthan starts an audio call
    const { callId } = await manthan.mutation(api.calls.startCall, {
      spaceId,
      kind: "audio",
    });

    // 2) Saee sees incoming ringing call
    const active = await saee.query(api.calls.getActiveCall, { spaceId });
    expect(active?._id).toBe(callId);
    expect(active?.status).toBe("ringing");

    // 3) Offer, Answer, ICE exchange, Connected
    await manthan.mutation(api.calls.sendSignal, {
      spaceId,
      callId,
      offerSdp: JSON.stringify({ type: "offer", sdp: "v=0-audio" }),
    });
    await saee.mutation(api.calls.sendSignal, {
      spaceId,
      callId,
      answerSdp: JSON.stringify({ type: "answer", sdp: "v=0-audio-ans" }),
    });
    await manthan.mutation(api.calls.sendSignal, {
      spaceId,
      callId,
      iceCandidate: JSON.stringify({ candidate: "cand-1" }),
    });
    await saee.mutation(api.calls.updateCallState, {
      spaceId,
      callId,
      status: "connected",
    });

    // 4) Mid-call camera turned ON -> fresh renegotiation offer + answer
    await saee.mutation(api.calls.sendSignal, {
      spaceId,
      callId,
      offerSdp: JSON.stringify({ type: "offer", sdp: "v=0-audio-plus-video" }),
    });
    await manthan.mutation(api.calls.sendSignal, {
      spaceId,
      callId,
      answerSdp: JSON.stringify({ type: "answer", sdp: "v=0-audio-plus-video-ans" }),
    });

    const midCall = await manthan.query(api.calls.getCall, { spaceId, callId });
    expect(midCall?.offerSdp).toContain("v=0-audio-plus-video");
    expect(midCall?.answerSdp).toContain("v=0-audio-plus-video-ans");
    expect(midCall?.iceCandidates).toHaveLength(1);

    // 5) Hang up logs call history + chat call_event card
    await manthan.mutation(api.calls.updateCallState, {
      spaceId,
      callId,
      status: "ended",
      durationSec: 42,
    });
    const history = await saee.query(api.calls.listCallHistory, {
      spaceId,
      paginationOpts: { numItems: 5, cursor: null },
    });
    expect(history.page[0]?.status).toBe("ended");
    expect(history.page[0]?.durationSec).toBe(42);
  });

  it("18. Merges STUN + TURN providers together (Cloudflare, Metered, custom multi-transport) with auth enforcement", async () => {
    // STUN-only fallback preserves multi-region STUN servers
    const stunOnly = await resolveIceServers(() => undefined);
    expect(stunOnly.hasTurnRelay).toBe(false);
    expect(stunOnly.provider).toBe("stun-only");
    expect(stunOnly.iceServers.length).toBeGreaterThanOrEqual(2);

    // Cloudflare Realtime TURN merges WITH baseStun (never replaces STUN)
    const cfResult = await resolveIceServers(
      (k) => ({ TURN_KEY_ID: "cf-kid", TURN_KEY_API_TOKEN: "cf-tok" })[k],
      (async () => ({
        ok: true,
        json: async () => ({
          iceServers: [{ urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:5349?transport=tcp"], username: "u1", credential: "p1" }],
        }),
      })) as unknown as typeof fetch,
    );
    expect(cfResult.hasTurnRelay).toBe(true);
    expect(cfResult.provider).toBe("stun+cloudflare-turn");
    expect(cfResult.iceServers.some((s) => String(s.urls).startsWith("stun:"))).toBe(true);
    expect(cfResult.iceServers.some((s) => String(s.urls).includes("turn.cloudflare.com"))).toBe(true);

    // Custom comma-separated multi-transport TURN_URLS + Metered TURN merge cleanly
    const customResult = await resolveIceServers((k) => ({
      TURN_URLS: "turn:relay.us.app:3478?transport=udp, turns:relay.us.app:443?transport=tcp",
      TURN_USERNAME: "u2",
      TURN_CREDENTIAL: "p2",
    })[k]);
    expect(customResult.hasTurnRelay).toBe(true);
    expect(customResult.provider).toBe("stun+custom-turn");
    const customEntry = customResult.iceServers.find((s) => Array.isArray(s.urls));
    expect(customEntry?.urls).toEqual([
      "turn:relay.us.app:3478?transport=udp",
      "turns:relay.us.app:443?transport=tcp",
    ]);

    // Authenticated getCallNetworkStatus enforces space membership
    const t = createTestBackend();
    const a = await signUpUser(t, "net-a@us.app");
    const outsider = await signUpUser(t, "net-out@us.app");
    const { spaceId } = await a.mutation(api.spaces.createSpace, { displayName: "A" });
    const okStatus = await a.query(api.calls.getCallNetworkStatus, { spaceId });
    expect(okStatus.provider).toContain("STUN");
    await expect(outsider.query(api.calls.getCallNetworkStatus, { spaceId })).rejects.toThrow();
  });

  it("19. Enforces Two Heartbeats live hold/release, simultaneous merge to Diary, mute/pause, and non-member isolation", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "hb-m@us.app");
    const saee = await signUpUser(t, "hb-s@us.app");
    const outsider = await signUpUser(t, "hb-o@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Non-member rejected on all heartbeat endpoints
    await expect(outsider.query(api.heartbeats.getState, { spaceId })).rejects.toThrow();
    await expect(outsider.mutation(api.heartbeats.startHold, { spaceId })).rejects.toThrow();

    // Manthan holds -> Saee sees live hold immediately; release stops immediately
    await manthan.mutation(api.heartbeats.startHold, { spaceId });
    const sLive = await saee.query(api.heartbeats.getState, { spaceId });
    expect(sLive.partnerHolding).toBe(true);

    await manthan.mutation(api.heartbeats.endHold, { spaceId, durationMs: 2200 });
    const sAfter = await saee.query(api.heartbeats.getState, { spaceId });
    expect(sAfter.partnerHolding).toBe(false);

    // Reverse + simultaneous hold -> bothHolding + "Your hearts beat together" saved to Diary
    await saee.mutation(api.heartbeats.startHold, { spaceId });
    const mStart = await manthan.mutation(api.heartbeats.startHold, { spaceId });
    expect(mStart.bothHolding).toBe(true);

    const bothView = await saee.query(api.heartbeats.getState, { spaceId });
    expect(bothView.bothHolding).toBe(true);

    await manthan.mutation(api.heartbeats.endHold, {
      spaceId,
      durationMs: 3600,
      clientMergeDetected: true,
    });
    await saee.mutation(api.heartbeats.endHold, {
      spaceId,
      durationMs: 3800,
      clientMergeDetected: true,
    });

    const diary = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(diary.some((d) => d.title === "Your hearts beat together")).toBe(true);

    // Single widget pulse increments count
    await manthan.mutation(api.heartbeats.sendSinglePulse, { spaceId });
    await manthan.mutation(api.heartbeats.endHold, { spaceId, durationMs: 1600 });

    // Partner mute silences incoming partnerHolding gently
    await saee.mutation(api.heartbeats.setHeartbeatMute, { spaceId, paused: true });
    await manthan.mutation(api.heartbeats.startHold, { spaceId });
    const mutedView = await saee.query(api.heartbeats.getState, { spaceId });
    expect(mutedView.myPaused).toBe(true);
    expect(mutedView.partnerHolding).toBe(false);

    await saee.mutation(api.heartbeats.setHeartbeatMute, { spaceId, paused: false });
    await manthan.mutation(api.heartbeats.endHold, { spaceId, durationMs: 800 });

    // Past Daily Question query stays intact and preserved
    const history = await saee.query(api.days.listHistory, {
      spaceId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(Array.isArray(history.page)).toBe(true);
  });

  it("20. Deletes R2 media keys automatically when chat messages, diary entries, or replaced avatars are deleted, while protecting shared Memories", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "del-m@us.app");
    const saee = await signUpUser(t, "del-s@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    const photoKey = `spaces/${spaceId}/photo/chat-only.webp`;
    const thumbKey = `spaces/${spaceId}/thumb/chat-only.webp`;
    const voiceKey = `spaces/${spaceId}/voice/voice-only.m4a`;
    const sharedMemKey = `spaces/${spaceId}/photo/shared-mem.webp`;
    const diaryKey = `spaces/${spaceId}/photo/diary-only.webp`;

    // 1) Chat-only photo + thumb deleted for both -> eligible for R2 deletion
    const m1 = await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "del-1",
      type: "photo",
      body: "Photo",
      r2Key: photoKey,
      thumbR2Key: thumbKey,
    });
    // Still referenced before delete -> NOT eligible
    const preDel = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [photoKey, thumbKey],
    });
    expect(preDel).toEqual([]);

    await manthan.mutation(api.chat.deleteMessage, {
      spaceId,
      messageId: m1.id,
      scope: "both",
    });
    const postDel = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [photoKey, thumbKey],
    });
    expect(postDel).toEqual([photoKey, thumbKey]);

    // 2) Voice note deleted for "me" by Manthan first (still visible to Saee -> kept), then by Saee (both gone -> R2 cleanup!)
    const m2 = await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "del-2",
      type: "voice",
      body: "Voice note",
      r2Key: voiceKey,
      durationSec: 6,
    });
    await manthan.mutation(api.chat.deleteMessage, { spaceId, messageId: m2.id, scope: "me" });
    expect(
      await t.query(internal.media.filterUnreferencedSpaceKeys, {
        spaceId,
        candidateKeys: [voiceKey],
      }),
    ).toEqual([]);
    await saee.mutation(api.chat.deleteMessage, { spaceId, messageId: m2.id, scope: "me" });
    expect(
      await t.query(internal.media.filterUnreferencedSpaceKeys, {
        spaceId,
        candidateKeys: [voiceKey],
      }),
    ).toEqual([voiceKey]);

    // 3) Shared Memory photo shared into Chat: deleting Chat message does NOT mark Memory key for R2 deletion
    await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "photo",
      title: "Shared",
      caption: "Kept in Memories",
      r2Key: sharedMemKey,
    });
    const m3 = await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "del-3",
      type: "photo",
      body: "Shared memory",
      r2Key: sharedMemKey,
    });
    await manthan.mutation(api.chat.deleteMessage, { spaceId, messageId: m3.id, scope: "both" });
    expect(
      await t.query(internal.media.filterUnreferencedSpaceKeys, {
        spaceId,
        candidateKeys: [sharedMemKey],
      }),
    ).toEqual([]);

    // 4) Diary entry deletion frees its exclusive photo key
    const d1 = await saee.mutation(api.diary.addDiaryEntry, {
      spaceId,
      kind: "photo",
      title: "Temp page",
      caption: "Delete me",
      r2Key: diaryKey,
    });
    await saee.mutation(api.diary.deleteDiaryEntry, { spaceId, entryId: d1.id });
    expect(
      await t.query(internal.media.filterUnreferencedSpaceKeys, {
        spaceId,
        candidateKeys: [diaryKey],
      }),
    ).toEqual([diaryKey]);
  });

  it("21. Syncs avatars, DreamBoard photos, Doodle photo backdrops, and sealed-safe Letter photos with extreme micro-KB caps", async () => {
    expect(MEDIA_CAPS.photo.maxLongEdgePx).toBeLessThanOrEqual(1280);
    expect(MEDIA_CAPS.photo.targetMinBytes).toBe(40 * 1024);
    expect(MEDIA_CAPS.photo.targetMaxBytes).toBe(85 * 1024);
    expect(MEDIA_CAPS.photo.thumbLongEdgePx).toBe(320);
    expect(MEDIA_CAPS.photo.thumbTargetMaxBytes).toBe(18 * 1024);

    const t = createTestBackend();
    const manthan = await signUpUser(t, "av-m@us.app");
    const saee = await signUpUser(t, "av-s@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Owner updates own avatar -> partner reads live avatarR2Key immediately
    const mAvatarKey = `spaces/${spaceId}/photo/manthan-avatar.webp`;
    await manthan.mutation(api.spaces.updateProfile, {
      spaceId,
      displayName: "Manthan",
      avatarR2Key: mAvatarKey,
    });
    const saeeSpaceView = await saee.query(api.spaces.getMySpace, {});
    expect(saeeSpaceView?.partner?.avatarR2Key).toBe(mAvatarKey);

    // DreamBoard photo key syncs cleanly
    const dreamKey = `spaces/${spaceId}/photo/dream-kyoto.webp`;
    const dreamThumbKey = `spaces/${spaceId}/thumb/dream-kyoto.webp`;
    await saee.mutation(api.us.addDreamBoardItem, {
      spaceId,
      title: "Autumn Kyoto",
      note: "Golden temple morning",
      r2Key: dreamKey,
      thumbR2Key: dreamThumbKey,
    });
    const board = await manthan.query(api.us.listDreamBoard, { spaceId });
    expect(board[0]?.r2Key).toBe(dreamKey);
    expect(board[0]?.thumbR2Key).toBe(dreamThumbKey);

    // Doodle photo backdrop syncs cleanly
    const doodleBgKey = `spaces/${spaceId}/photo/doodle-bg.webp`;
    await manthan.mutation(api.doodles.ensureActiveDoodle, {
      spaceId,
      backgroundR2Key: doodleBgKey,
    });
    const doodlePartnerView = await saee.query(api.doodles.getActiveDoodle, { spaceId });
    expect(doodlePartnerView.doodle?.backgroundR2Key).toBe(doodleBgKey);

    // Sealed letter encloses photo key without leaking it before unlock
    const letterImgKey = `spaces/${spaceId}/photo/capsule-enclosed.webp`;
    const futureUnlock = Date.now() + 86_400_000;
    const { id: sealedId } = await manthan.mutation(api.letters.createLetter, {
      spaceId,
      kind: "time_capsule",
      title: "Secret Anniversary Note",
      body: "Surprise enclosed photo",
      unlockAt: futureUnlock,
      timezone: "Asia/Kolkata",
      mediaR2Keys: [letterImgKey],
    });
    const sealedPartnerRead = await saee.query(api.letters.getLetter, {
      spaceId,
      letterId: sealedId,
    });
    expect("mediaR2Keys" in sealedPartnerRead ? sealedPartnerRead.mediaR2Keys : []).toEqual([]);
  });

  it("22. Prevents cut/cancelled calls from being accepted on the partner device and batches call ICE signals cleanly", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "call-m@us.app");
    const saee = await signUpUser(t, "call-s@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // Caller places call -> both see ringing activeCall
    const { callId } = await manthan.mutation(api.calls.startCall, { spaceId, kind: "audio" });
    const ringingView = await saee.query(api.calls.getActiveCall, { spaceId });
    expect(ringingView?._id).toBe(callId);
    expect(ringingView?.status).toBe("ringing");

    // Caller cuts call immediately -> activeCall clears and scheduled call notification is aborted
    await manthan.mutation(api.calls.updateCallState, {
      spaceId,
      callId,
      status: "missed",
    });
    const afterCut = await saee.query(api.calls.getActiveCall, { spaceId });
    expect(afterCut).toBeNull();

    // Late Accept / sendSignal from partner cannot resurrect the cut call
    const lateAccept = await saee.mutation(api.calls.updateCallState, {
      spaceId,
      callId,
      status: "connecting",
    });
    expect(lateAccept.updated).toBe(false);
    expect(lateAccept.alreadyEnded).toBe(true);
    expect(lateAccept.status).toBe("missed");

    const lateSignal = await saee.mutation(api.calls.sendSignal, {
      spaceId,
      callId,
      answerSdp: '{"type":"answer","sdp":"v=0"}',
    });
    expect(lateSignal.ok).toBe(false);
    expect(lateSignal.ended).toBe(true);

    // Next fresh call supports batched ICE candidates cleanly
    const { callId: call2 } = await manthan.mutation(api.calls.startCall, { spaceId, kind: "video" });
    const batchRes = await saee.mutation(api.calls.sendSignal, {
      spaceId,
      callId: call2,
      iceCandidatesBatch: ['{"candidate":"c1"}', '{"candidate":"c2"}'],
    });
    expect(batchRes.ok).toBe(true);
    const call2Doc = await manthan.query(api.calls.getCall, { spaceId, callId: call2 });
    expect(call2Doc?.iceCandidates?.length).toBe(2);
  });

  it("23. Enforces author-only deletion on Memories, Clips, and Diary while freeing unreferenced R2 keys", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "del-m@us.app");
    const saee = await signUpUser(t, "del-s@us.app");
    const outsider = await signUpUser(t, "del-o@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    // 1. Photo Memory delete (author-only + frees R2 keys)
    const memKey = `spaces/${spaceId}/photo/mem-delete-1.webp`;
    const memThumbKey = `spaces/${spaceId}/thumb/mem-delete-1-t.webp`;
    const { id: memId } = await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "photo",
      title: "Evening chai",
      caption: "First test photo",
      r2Key: memKey,
      thumbR2Key: memThumbKey,
      mimeType: "image/webp",
      bytes: 120_000,
    });

    await expect(
      saee.mutation(api.memories.deleteMemory, { spaceId, memoryId: memId }),
    ).rejects.toThrow(/Forbidden/i);
    await expect(
      outsider.mutation(api.memories.deleteMemory, { spaceId, memoryId: memId }),
    ).rejects.toThrow(/Forbidden/i);

    const beforeMemClean = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [memKey, memThumbKey],
    });
    expect(beforeMemClean).toEqual([]);

    const delMemRes = await manthan.mutation(api.memories.deleteMemory, { spaceId, memoryId: memId });
    expect(delMemRes.deleted).toBe(true);

    const afterMemClean = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [memKey, memThumbKey],
    });
    expect(afterMemClean).toEqual([memKey, memThumbKey]);

    // 2. Clip delete removes clip + linked memories/diary copies + frees R2 video & poster keys
    const clipKey = `spaces/${spaceId}/clip/clip-delete-1.mp4`;
    const posterKey = `spaces/${spaceId}/thumb/clip-delete-1-p.jpg`;
    const { id: clipId } = await manthan.mutation(api.memories.addClip, {
      spaceId,
      r2Key: clipKey,
      posterR2Key: posterKey,
      mimeType: "video/mp4",
      bytes: 1_400_000,
      durationSec: 6,
      width: 720,
      height: 1280,
      caption: "Sunset reel",
    });
    const { id: linkedMemClipId } = await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "clip",
      title: "Sunset reel",
      caption: "Sunset reel",
      r2Key: clipKey,
      thumbR2Key: posterKey,
      mimeType: "video/mp4",
      bytes: 1_400_000,
    });
    const { id: linkedDiaryClipId } = await manthan.mutation(api.diary.addDiaryEntry, {
      spaceId,
      kind: "clip",
      title: "Sunset reel",
      caption: "Sunset reel",
      r2Key: clipKey,
      thumbR2Key: posterKey,
    });

    await expect(
      saee.mutation(api.memories.deleteClip, { spaceId, clipId }),
    ).rejects.toThrow(/Forbidden/i);
    await expect(
      saee.mutation(api.diary.deleteDiaryEntry, { spaceId, entryId: clipId }),
    ).rejects.toThrow(/Forbidden/i);

    const delClipRes = await manthan.mutation(api.memories.deleteClip, { spaceId, clipId });
    expect(delClipRes.deleted).toBe(true);

    const clipsRemaining = await saee.query(api.memories.listClips, {
      spaceId,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(clipsRemaining.page.some((c) => c._id === clipId)).toBe(false);

    const diaryAfterClipDel = await saee.query(api.diary.listUnifiedDiary, { spaceId });
    expect(
      diaryAfterClipDel.some(
        (d) => d.rawId === clipId || d.rawId === linkedMemClipId || d.rawId === linkedDiaryClipId,
      ),
    ).toBe(false);

    const afterClipClean = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [clipKey, posterKey],
    });
    expect(afterClipClean).toEqual([clipKey, posterKey]);

    // 2b. Deleting a clip's Memory card from Memories also deletes its paired clip row + frees R2 keys
    const clipMemKey = `spaces/${spaceId}/clip/clip-mem-1.mp4`;
    const posterMemKey = `spaces/${spaceId}/thumb/clip-mem-1-p.jpg`;
    const { id: clipViaMemClipId } = await manthan.mutation(api.memories.addClip, {
      spaceId,
      r2Key: clipMemKey,
      posterR2Key: posterMemKey,
      mimeType: "video/mp4",
      bytes: 1_200_000,
      durationSec: 5,
      width: 720,
      height: 1280,
      caption: "From memories delete",
    });
    const { id: memClipCardId } = await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "clip",
      title: "From memories delete",
      caption: "From memories delete",
      r2Key: posterMemKey,
      thumbR2Key: posterMemKey,
      mimeType: "image/webp",
      bytes: 12_000,
    });
    await manthan.mutation(api.memories.deleteMemory, { spaceId, memoryId: memClipCardId });
    const afterMemDelClips = await manthan.query(api.memories.listClips, {
      spaceId,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(afterMemDelClips.page.some((c) => c._id === clipViaMemClipId)).toBe(false);
    const unrefFromMemClip = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [clipMemKey, posterMemKey],
    });
    expect(unrefFromMemClip).toEqual([clipMemKey, posterMemKey]);

    // 3. Deleting a clip via Diary also deletes its clip record + frees R2 keys
    const clip2Key = `spaces/${spaceId}/clip/clip-delete-2.mp4`;
    const poster2Key = `spaces/${spaceId}/thumb/clip-delete-2-p.jpg`;
    const { id: clip2Id } = await saee.mutation(api.memories.addClip, {
      spaceId,
      r2Key: clip2Key,
      posterR2Key: poster2Key,
      mimeType: "video/mp4",
      bytes: 900_000,
      durationSec: 4,
      width: 720,
      height: 1280,
      caption: "From Diary",
    });
    const heartClip = await manthan.mutation(api.diary.toggleDiaryHeart, {
      spaceId,
      entryId: clip2Id,
      sourceTable: "clips",
    });
    expect(heartClip.loved).toBe(true);
    await expect(
      manthan.mutation(api.diary.updateDiaryEntry, {
        spaceId,
        entryId: clip2Id,
        sourceTable: "clips",
        caption: "Not my clip",
      }),
    ).rejects.toThrow(/Forbidden/i);
    const editClipOk = await saee.mutation(api.diary.updateDiaryEntry, {
      spaceId,
      entryId: clip2Id,
      sourceTable: "clips",
      caption: "Updated from Diary",
    });
    expect(editClipOk.updated).toBe(true);
    const delViaDiary = await saee.mutation(api.diary.deleteDiaryEntry, {
      spaceId,
      entryId: clip2Id,
    });
    expect(delViaDiary.deleted).toBe(true);
    const afterClip2Clean = await t.query(internal.media.filterUnreferencedSpaceKeys, {
      spaceId,
      candidateKeys: [clip2Key, poster2Key],
    });
    expect(afterClip2Clean).toEqual([clip2Key, poster2Key]);
  });

  it("24. Enforces strict <500 MB monthly Database I/O safety budget (380 MB soft cron pause + 450 MB hard write cap)", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "budget-m@us.app");
    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });

    // Normal message increments monthly usage cleanly
    await manthan.mutation(api.chat.sendMessage, {
      spaceId,
      clientId: "b-1",
      type: "text",
      body: "Checking monthly budget",
    });
    const initial = await manthan.query(api.us.getMonthlyIoUsage, { spaceId });
    expect(initial.totalBytes).toBeGreaterThan(0);
    expect(initial.isSoftThrottled).toBe(false);
    expect(initial.isHardCapped).toBe(false);

    // At 380 MB soft threshold: background crons skip without touching extra DB rows
    const monthKey = new Date().toISOString().slice(0, 7);
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("usageBudgets")
        .withIndex("by_month", (q) => q.eq("monthKey", monthKey))
        .unique();
      if (row) {
        await ctx.db.patch(row._id, { totalEstimatedBytes: 381 * 1024 * 1024 });
      }
    });
    const skippedCron = await t.mutation(internal.letters.unlockDueLetters, {});
    expect((skippedCron as { skippedForBudget?: boolean }).skippedForBudget).toBe(true);
    const activeSpacesWhenThrottled = await t.query(internal.exports.listActiveSpaceIds, {});
    expect(activeSpacesWhenThrottled).toEqual([]);

    // At 450 MB hard cap (50 MB safety cushion below 500 MB): burst writes fail cleanly
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("usageBudgets")
        .withIndex("by_month", (q) => q.eq("monthKey", monthKey))
        .unique();
      if (row) {
        await ctx.db.patch(row._id, { totalEstimatedBytes: 450 * 1024 * 1024 });
      }
    });
    await expect(
      manthan.mutation(api.chat.sendMessage, {
        spaceId,
        clientId: "b-2",
        type: "text",
        body: "Should halt before 500 MB",
      }),
    ).rejects.toThrow(/450 MB \/ 500 MB/);
  });

  it("25. Pre-filled partner seat before invite: Saee claims with own password, locks profile to owner-only, and blocks third member", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan-preset@us.app");
    const saee = await signUpUser(t, "saee-preset@us.app", "saee-own-secret-pass");
    const outsider = await signUpUser(t, "third@outside.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, {
      displayName: "Manthan",
      spaceName: "Us",
    });

    const avatarKey = `spaces/${spaceId}/photos/preset-saee.webp`;
    await manthan.mutation(api.spaces.presetPartnerSeat, {
      spaceId,
      displayName: "Saee",
      nickname: "S",
      bio: "Always warm",
      favoriteColor: "#E86A92",
      avatarR2Key: avatarKey,
    });

    // Pre-filled content before Saee joins
    await manthan.mutation(api.spaces.updateWelcomeConfig, {
      spaceId,
      welcomeTitle: "For Saee",
      welcomeBody: "I made a world only for us.",
    });
    const memAdded = await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "photo",
      title: "First evening",
      caption: "Warm sky",
      placeLabel: "Pune",
      tags: ["Us", "Trips"],
      r2Key: `spaces/${spaceId}/photos/m1.webp`,
      thumbR2Key: `spaces/${spaceId}/thumbs/m1.webp`,
      bytes: 72000,
    });

    const beforeJoin = await manthan.query(api.spaces.getMySpace, {});
    expect(beforeJoin?.partner).toBeNull();
    expect(beforeJoin?.partnerPreset?.avatarR2Key).toBe(avatarKey);

    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });

    // Saee joins using her own password-backed account + Manthan's invite code
    await saee.mutation(api.spaces.acceptInvitation, {
      inviteCode: rawCode,
      displayName: "Saee",
    });

    const saeeSpace = await saee.query(api.spaces.getMySpace, {});
    expect(saeeSpace?.memberCount).toBe(2);
    expect(saeeSpace?.profile?.avatarR2Key).toBe(avatarKey);
    expect(saeeSpace?.profile?.favoriteColor).toBe("#E86A92");
    expect(saeeSpace?.profile?.bio).toBe("Always warm");
    expect(saeeSpace?.partnerPreset).toBeNull();
    expect(saeeSpace?.space?.welcomeBody).toBe("I made a world only for us.");

    // Once Saee joined, Manthan can no longer overwrite her seat or profile
    await expect(
      manthan.mutation(api.spaces.presetPartnerSeat, { spaceId, displayName: "Hacked" }),
    ).rejects.toThrow(/Forbidden/);
    await expect(
      manthan.mutation(api.spaces.updateProfile, {
        spaceId,
        targetUserId: saeeSpace!.userId,
        displayName: "Edited by Manthan",
      }),
    ).rejects.toThrow(/Forbidden/);

    // Pre-filled memories appear immediately for Saee
    const saeeMems = await saee.query(api.memories.listMemories, {
      spaceId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(saeeMems.page.some((m) => m._id === memAdded.id)).toBe(true);

    // Third account trying an existing code AND creator generating a new invite are both blocked cleanly
    await expect(
      manthan.mutation(api.spaces.createInvitation, { spaceId }),
    ).rejects.toThrow(/maximum of two members/i);
    await expect(
      outsider.mutation(api.spaces.acceptInvitation, {
        inviteCode: rawCode,
        displayName: "Outsider",
      }),
    ).rejects.toThrow(/already been used/i);
  });

  it("26. Shared moment edits, custom space tags management, and storage usage telemetry work cleanly", async () => {
    const t = createTestBackend();
    const manthan = await signUpUser(t, "manthan-tags@us.app");
    const saee = await signUpUser(t, "saee-tags@us.app");

    const { spaceId } = await manthan.mutation(api.spaces.createSpace, { displayName: "Manthan" });
    const { rawCode } = await manthan.mutation(api.spaces.createInvitation, { spaceId });
    await saee.mutation(api.spaces.acceptInvitation, { inviteCode: rawCode, displayName: "Saee" });

    const { id: memId } = await manthan.mutation(api.memories.addMemory, {
      spaceId,
      kind: "photo",
      title: "Rain coffee",
      caption: "Chai by the window",
      tags: ["Trips", "Home"],
      r2Key: `spaces/${spaceId}/photos/rain.webp`,
      bytes: 68000,
    });

    // Saee edits the shared memory's caption, title & tags
    await saee.mutation(api.memories.updateMemory, {
      spaceId,
      memoryId: memId,
      title: "Monsoon coffee together",
      placeLabel: "Balcony",
      tags: ["Trips", "Monsoon"],
    });

    // Tag manager adds a custom tag & renames Trips -> Roadtrips across space & memories
    await manthan.mutation(api.spaces.updateSpaceTags, { spaceId, addTag: "Monsoon" });
    const renamed = await saee.mutation(api.spaces.updateSpaceTags, {
      spaceId,
      renameFrom: "Trips",
      renameTo: "Roadtrips",
    });
    expect(renamed.tags).toContain("Roadtrips");
    expect(renamed.tags).not.toContain("Trips");

    const listAfter = await manthan.query(api.memories.listMemories, {
      spaceId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(listAfter.page[0]?.title).toBe("Monsoon coffee together");
    expect(listAfter.page[0]?.tags).toContain("Roadtrips");

    // Author-only delete still prevents partner from deleting someone else's upload
    await expect(saee.mutation(api.memories.deleteMemory, { spaceId, memoryId: memId })).rejects.toThrow(
      /Forbidden/,
    );

    const usage = await saee.query(api.us.getUsageAndLimitsSummary, { spaceId });
    expect(usage.r2.bytesStored).toBeGreaterThanOrEqual(68000);
    expect(usage.r2.capBytes).toBe(10 * 1024 * 1024 * 1024);
    expect(usage.r2.estimatedRemainingPhotos).toBeGreaterThan(100000);
  });
});
