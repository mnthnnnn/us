import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Server-validated scheduled letter & time-capsule unlocks (every 1h; read queries enforce unlockAt live).
crons.interval("unlock due letters", { hours: 1 }, internal.letters.unlockDueLetters);

// Voluntary presence expiry cleanup (every 2h; getPresence filters expiry live on read).
crons.interval("expire voluntary presence", { hours: 2 }, internal.notifications.expirePresenceStatuses);

// Timezone-aware gentle daily question reminder (max 1/day, never re-nudges).
crons.interval("gentle daily question reminder", { hours: 1 }, internal.notifications.sendGentleDailyReminders);

// Gentle upcoming plan reminders (24h window checked every 2h, indexed).
crons.interval("gentle plan reminders", { hours: 2 }, internal.notifications.sendPlanReminders);

// Daily space JSON backup to private Cloudflare R2 `us-backups` bucket (21:00 UTC = 2:30 AM IST).
crons.daily(
  "daily space backup to R2",
  { hourUTC: 21, minuteUTC: 0 },
  internal.exports.runScheduledBackups,
);

export default crons;
