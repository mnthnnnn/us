export const DEFAULT_DAYS_START_DATE = "2026-06-29";
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Formats an instant into YYYY-MM-DD in a given IANA timezone (default Asia/Kolkata).
 */
export function formatLocalDateIso(nowMs = Date.now(), timeZone = DEFAULT_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatStartDateDisplay(startIso: string): string {
  const safe = isValidIsoDate(startIso) ? startIso : DEFAULT_DAYS_START_DATE;
  const [y, m, d] = safe.split("-").map(Number);
  return `${d} ${MONTH_NAMES[m - 1] ?? ""} ${y}`;
}

export interface DaysCounterSummary {
  days: number;
  startDateIso: string;
  startDateDisplay: string;
  todayIso: string;
  headline: string;
  caption: string;
  milestoneLabel: string | null;
}

/**
 * Computes exact whole calendar days between `startDateIso` (default 2026-06-29) and today in `timeZone`.
 * Never uses streak or guilt wording; surfaces gentle 100/200/365-day & monthly anniversary celebrations.
 */
export function computeDaysCounter(
  startDateIso?: string | null,
  timeZone = DEFAULT_TIMEZONE,
  nowMs = Date.now(),
): DaysCounterSummary {
  const cleanStart =
    startDateIso && isValidIsoDate(startDateIso.trim())
      ? startDateIso.trim()
      : DEFAULT_DAYS_START_DATE;
  const todayIso = formatLocalDateIso(nowMs, timeZone);

  const [sy, sm, sd] = cleanStart.split("-").map(Number);
  const [ty, tm, td] = todayIso.split("-").map(Number);

  const startUtc = Date.UTC(sy, sm - 1, sd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const days = Math.max(0, Math.round((todayUtc - startUtc) / (24 * 60 * 60 * 1000)));

  const startDateDisplay = formatStartDateDisplay(cleanStart);
  const headline = days === 1 ? "1 day of us" : `${days} days of us`;
  const caption = `since ${startDateDisplay}`;

  let milestoneLabel: string | null = null;
  if (days > 0 && days % 365 === 0) {
    const years = Math.round(days / 365);
    milestoneLabel = years === 1 ? "One year of us ♡" : `${years} years of us ♡`;
  } else if (days === 100 || days === 200 || (days > 0 && days % 100 === 0)) {
    milestoneLabel = `${days} days of us ♡`;
  } else if (days >= 28 && td === sd) {
    const months = (ty - sy) * 12 + (tm - sm);
    if (months > 0) {
      milestoneLabel = months === 1 ? "1 month of us ♡" : `${months} months of us ♡`;
    }
  }

  return {
    days,
    startDateIso: cleanStart,
    startDateDisplay,
    todayIso,
    headline,
    caption,
    milestoneLabel,
  };
}
