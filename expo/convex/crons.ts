import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Server-validated scheduled letter & time-capsule unlocks (every 30m to conserve Free quota; read queries still check unlockAt live).
crons.interval("unlock due letters", { minutes: 30 }, internal.letters.unlockDueLetters);

// Voluntary presence expiry cleanup (every 1h; getPresence checks expiry live on read).
crons.interval("expire voluntary presence", { hours: 1 }, internal.notifications.expirePresenceStatuses);

// Timezone-aware gentle daily question reminder (max 1/day, never re-nudges).
crons.interval("gentle daily question reminder", { hours: 1 }, internal.notifications.sendGentleDailyReminders);

// Gentle upcoming plan reminders (24h window, respects quiet hours & generic payloads).
crons.interval("gentle plan reminders", { hours: 1 }, internal.notifications.sendPlanReminders);

// Daily space JSON backup to private Cloudflare R2 `us-backups` bucket (21:00 UTC = 2:30 AM IST).
crons.daily(
  "daily space backup to R2",
  { hourUTC: 21, minuteUTC: 0 },
  internal.exports.runScheduledBackups,
);

export default crons;
