import type { MutationCtx, QueryCtx } from "../_generated/server";

/**
 * Strict worst-case monthly Convex Database I/O safety budget (< 500 MB / month).
 * Soft-throttles crons & backups at 380 MB; hard-stops non-essential burst writes at 450 MB
 * so at least 550+ MB out of Convex Free's 1 GB monthly Database I/O stays safely unused.
 */
export const MONTHLY_IO_SOFT_THROTTLE_BYTES = 380 * 1024 * 1024;
export const MONTHLY_IO_HARD_CAP_BYTES = 450 * 1024 * 1024;

export const IO_WEIGHTS = {
  chatMessage: 14_000,
  mediaUpload: 22_000,
  doodleStroke: 18_000,
  diaryEntry: 18_000,
  heartbeatHold: 6_000,
  callSignal: 18_000,
  cronTick: 8_000,
  weeklyBackup: 250_000,
} as const;

export function currentMonthKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

export async function getMonthlyIoState(ctx: QueryCtx | MutationCtx, now = Date.now()) {
  const monthKey = currentMonthKey(now);
  const row = await ctx.db
    .query("usageBudgets")
    .withIndex("by_month", (q) => q.eq("monthKey", monthKey))
    .unique();
  const totalBytes = row?.totalEstimatedBytes ?? 0;
  return {
    monthKey,
    totalBytes,
    softCapBytes: MONTHLY_IO_SOFT_THROTTLE_BYTES,
    hardCapBytes: MONTHLY_IO_HARD_CAP_BYTES,
    isSoftThrottled: totalBytes >= MONTHLY_IO_SOFT_THROTTLE_BYTES,
    isHardCapped: totalBytes >= MONTHLY_IO_HARD_CAP_BYTES,
  };
}

/**
 * Records conservative estimated Database I/O bytes for the current month and rejects writes
 * if the 450 MB worst-case cap has been hit (protecting the 500 MB monthly ceiling at any cost).
 */
export async function enforceAndTrackIoBudget(
  ctx: MutationCtx,
  estimatedBytes: number,
  opts?: { tier?: "hard" | "soft" },
): Promise<{ allowed: boolean; totalBytes: number }> {
  const now = Date.now();
  const monthKey = currentMonthKey(now);
  const existing = await ctx.db
    .query("usageBudgets")
    .withIndex("by_month", (q) => q.eq("monthKey", monthKey))
    .unique();

  const currentTotal = existing?.totalEstimatedBytes ?? 0;
  const limit =
    opts?.tier === "soft" ? MONTHLY_IO_SOFT_THROTTLE_BYTES : MONTHLY_IO_HARD_CAP_BYTES;

  if (currentTotal + estimatedBytes > limit) {
    if (opts?.tier === "soft") {
      return { allowed: false, totalBytes: currentTotal };
    }
    throw new Error(
      "Monthly Database I/O safety cap (450 MB / 500 MB) reached so your free tier stays protected.",
    );
  }

  const nextTotal = currentTotal + estimatedBytes;
  if (existing) {
    await ctx.db.patch(existing._id, {
      totalEstimatedBytes: nextTotal,
      opsCount: existing.opsCount + 1,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert("usageBudgets", {
      monthKey,
      totalEstimatedBytes: nextTotal,
      opsCount: 1,
      updatedAt: now,
    });
  }
  return { allowed: true, totalBytes: nextTotal };
}
