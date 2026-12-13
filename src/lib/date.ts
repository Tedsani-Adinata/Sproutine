import { addDays, format, getISODay } from "date-fns";

export type LocalDate = string;
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

interface ParsedDateParts {
  year: number;
  month: number;
  day: number;
}

function parseDateParts(value: string): ParsedDateParts | null {
  const match = LOCAL_DATE_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function assertDateParts(date: LocalDate): ParsedDateParts {
  const parts = parseDateParts(date);
  if (!parts) {
    throw new Error(`Invalid LocalDate: "${date}". Expected valid YYYY-MM-DD.`);
  }
  return parts;
}

function toLocalNoon(date: LocalDate): Date {
  const { year, month, day } = assertDateParts(date);
  // Noon local time avoids DST transitions that occur near midnight.
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function isValidLocalDate(value: string): value is LocalDate {
  return parseDateParts(value) !== null;
}

export function isValidTimezone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function getSystemTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimezone(tz)) {
      return tz;
    }
  } catch {
    // Fallback below
  }
  return "UTC";
}

export function toLocalDate(instant: Date, timezone: string): LocalDate {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(instant);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error(`Could not format date for timezone "${timezone}".`);
  }

  return `${year}-${month}-${day}`;
}

export function addDaysToLocalDate(date: LocalDate, amount: number): LocalDate {
  const shifted = addDays(toLocalNoon(date), amount);
  return format(shifted, "yyyy-MM-dd");
}

export function getPreviousLocalDate(date: LocalDate): LocalDate {
  return addDaysToLocalDate(date, -1);
}

export function getNextLocalDate(date: LocalDate): LocalDate {
  return addDaysToLocalDate(date, 1);
}

export function getIsoWeekday(date: LocalDate): IsoWeekday {
  return getISODay(toLocalNoon(date)) as IsoWeekday;
}

export function compareLocalDates(a: LocalDate, b: LocalDate): -1 | 0 | 1 {
  assertDateParts(a);
  assertDateParts(b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function diffLocalDays(later: LocalDate, earlier: LocalDate): number {
  const a = assertDateParts(later);
  const b = assertDateParts(earlier);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcA - utcB) / MS_PER_DAY);
}

export function getLocalDateMonthIndex(date: LocalDate): number {
  return assertDateParts(date).month - 1;
}

export function formatLocalDateDisplay(date: LocalDate): string {
  return format(toLocalNoon(date), "EEE, MMM d, yyyy");
}
