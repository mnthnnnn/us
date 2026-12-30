import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { encodeUtf8, getWebCrypto } from "./webcrypto";

export const MAX_SPACE_MEMBERS = 2;

export type AnyDbCtx = QueryCtx | MutationCtx;

/**
 * Authenticates the caller via Convex Auth. Never falls back to client-supplied user IDs.
 */
export async function requireAuth(ctx: AnyDbCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new Error("Unauthorized: sign in required.");
  }
  return userId;
}

/**
 * Authenticates the caller AND verifies active membership in `spaceId`.
 * Every space-scoped query, mutation, and action must call this first.
 */
export async function requireMember(
  ctx: AnyDbCtx,
  spaceId: Id<"spaces">,
  options: { allowDisconnectedRead?: boolean } = {},
): Promise<{
  userId: Id<"users">;
  space: Doc<"spaces">;
  membership: Doc<"spaceMembers">;
}> {
  const userId = await requireAuth(ctx);

  const space = await ctx.db.get(spaceId);
  if (!space) {
    throw new Error("Forbidden: space not found or access denied.");
  }

  const membership = await ctx.db
    .query("spaceMembers")
    .withIndex("by_space_user", (q) => q.eq("spaceId", spaceId).eq("userId", userId))
    .unique();

  if (!membership || membership.state !== "active") {
    throw new Error("Forbidden: you are not an active member of this space.");
  }

  if (space.status === "disconnected" && !options.allowDisconnectedRead) {
    throw new Error("Space disconnected: live access has ended.");
  }

  return { userId, space, membership };
}

/**
 * Enforces the non-negotiable two-person boundary on the server.
 */
export async function enforceTwoMemberMax(ctx: AnyDbCtx, spaceId: Id<"spaces">): Promise<void> {
  const activeMembers = await ctx.db
    .query("spaceMembers")
    .withIndex("by_space_state", (q) => q.eq("spaceId", spaceId).eq("state", "active"))
    .take(MAX_SPACE_MEMBERS + 1);

  if (activeMembers.length >= MAX_SPACE_MEMBERS) {
    throw new Error("Forbidden: this space already has the maximum of two members.");
  }
}

/**
 * Returns the partner's userId in a two-member space, or null if the second person hasn't joined yet.
 */
export async function getPartnerUserId(
  ctx: AnyDbCtx,
  spaceId: Id<"spaces">,
  selfUserId: Id<"users">,
): Promise<Id<"users"> | null> {
  const members = await ctx.db
    .query("spaceMembers")
    .withIndex("by_space_state", (q) => q.eq("spaceId", spaceId).eq("state", "active"))
    .take(MAX_SPACE_MEMBERS);
  const partner = members.find((m) => m.userId !== selfUserId);
  return partner?.userId ?? null;
}

/**
 * SHA-256 hex digest using WebCrypto (works in Convex runtime & Node/Vitest).
 * Raw invite codes are hashed before storage and never persisted in clear text.
 */
export async function sha256Hex(value: string): Promise<string> {
  const bytes = encodeUtf8(value.trim());
  const digest = await getWebCrypto().subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Generates a high-entropy single-use invite code formatted for sharing.
 */
export function generateInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(12);
  getWebCrypto().getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `US-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/**
 * Simple fixed-window server rate limiter for auth, invites, uploads, and pings.
 */
export async function checkRateLimit(
  ctx: MutationCtx,
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): Promise<void> {
  const existing = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

  if (!existing || now - existing.windowStart >= windowMs) {
    if (existing) {
      await ctx.db.patch(existing._id, { windowStart: now, count: 1 });
    } else {
      await ctx.db.insert("rateLimits", { key, windowStart: now, count: 1 });
    }
    return;
  }

  if (existing.count >= limit) {
    throw new Error("Rate limit reached: please wait a moment and try again gently.");
  }

  await ctx.db.patch(existing._id, { count: existing.count + 1 });
}

/**
 * Zero-leak sanitizer for letters, secret drops, and time capsules.
 * Before server-validated unlockAt (and status === "opened"), title/body/mediaR2Keys
 * are strictly stripped for everyone except an author viewing their own draft/unopened item
 * (and even for recipients, NOTHING leaks before unlockAt).
 */
export function sanitizeLetterForMember(
  letter: Doc<"letters">,
  viewerUserId: Id<"users">,
  now = Date.now(),
) {
  const isAuthor = letter.authorId === viewerUserId;
  const serverUnlocked = letter.status === "opened" && letter.unlockAt <= now;

  // Drafts are strictly private to their author (never returned to recipient).
  if (letter.status === "draft") {
    if (!isAuthor) return null;
    return {
      _id: letter._id,
      spaceId: letter.spaceId,
      authorId: letter.authorId,
      recipientId: letter.recipientId,
      kind: letter.kind,
      status: letter.status,
      unlockAt: letter.unlockAt,
      timezone: letter.timezone,
      title: letter.title,
      body: letter.body,
      mediaR2Keys: letter.mediaR2Keys ?? [],
      openedAt: letter.openedAt,
      createdAt: letter.createdAt,
    };
  }

  // Sealed letters leak NOTHING (no title, no body, no media keys) to recipient before server unlockAt.
  if (!serverUnlocked && !isAuthor) {
    return {
      _id: letter._id,
      spaceId: letter.spaceId,
      authorId: letter.authorId,
      recipientId: letter.recipientId,
      kind: letter.kind,
      status: "sealed" as const,
      unlockAt: letter.unlockAt,
      timezone: letter.timezone,
      title: null,
      body: null,
      mediaR2Keys: [] as string[],
      openedAt: null,
      createdAt: letter.createdAt,
    };
  }

  // If author checks a sealed letter they wrote, they can edit/cancel before unlock;
  // or if serverUnlocked is true, both see full content.
  if (!serverUnlocked && isAuthor) {
    return {
      _id: letter._id,
      spaceId: letter.spaceId,
      authorId: letter.authorId,
      recipientId: letter.recipientId,
      kind: letter.kind,
      status: letter.status,
      unlockAt: letter.unlockAt,
      timezone: letter.timezone,
      title: letter.title,
      body: letter.body,
      mediaR2Keys: letter.mediaR2Keys ?? [],
      openedAt: letter.openedAt,
      createdAt: letter.createdAt,
    };
  }

  return {
    _id: letter._id,
    spaceId: letter.spaceId,
    authorId: letter.authorId,
    recipientId: letter.recipientId,
    kind: letter.kind,
    status: letter.status,
    unlockAt: letter.unlockAt,
    timezone: letter.timezone,
    title: letter.title,
    body: letter.body,
    mediaR2Keys: letter.mediaR2Keys ?? [],
    openedAt: letter.openedAt,
    createdAt: letter.createdAt,
  };
}

/**
 * Formats a timestamp into YYYY-MM-DD in the given IANA timezone (default Asia/Kolkata).
 */
export function formatDateKey(nowMs: number, timeZone = "Asia/Kolkata"): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(nowMs));
    const y = parts.find((p) => p.type === "year")?.value ?? "2026";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

export function getLocalHour(nowMs: number, timeZone = "Asia/Kolkata"): number {
  try {
    const hourStr = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hour12: false,
    }).format(new Date(nowMs));
    return Number.parseInt(hourStr, 10) % 24;
  } catch {
    return new Date(nowMs).getUTCHours();
  }
}
