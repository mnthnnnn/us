import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Server-validated scheduled letter & time-capsule unlocks (every 2h; read queries enforce unlockAt live).
crons.interval("unlock due letters", { hours: 2 }, internal.letters.unlockDueLetters);

// Voluntary presence expiry cleanup (every 4h; getPresence filters expiry live on read).
crons.interval("expire voluntary presence", { hours: 4 }, internal.notifications.expirePresenceStatuses);

// Timezone-aware gentle daily question reminder (max 1/day, never re-nudges).
crons.interval("gentle daily question reminder", { hours: 1 }, internal.notifications.sendGentleDailyReminders);

// Gentle upcoming plan reminders (24h window checked every 3h, indexed).
crons.interval("gentle plan reminders", { hours: 3 }, internal.notifications.sendPlanReminders);

// Weekly Sunday space JSON backup to private Cloudflare R2 `us-backups` bucket (~4x/mo vs 30x/mo saves ~85% backup DB I/O).
crons.weekly(
  "weekly space backup to R2",
  { dayOfWeek: "sunday", hourUTC: 21, minuteUTC: 0 },
  internal.exports.runScheduledBackups,
);

export default crons;
