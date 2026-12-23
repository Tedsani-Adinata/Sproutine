import {
  compareLocalDates,
  diffLocalDays,
  getIsoWeekday,
  getPreviousLocalDate,
  type IsoWeekday,
  type LocalDate,
} from "@/shared/date";
import type { Completion, Habit } from "./types";

export type CompletionValidationErrorCode =
  "ARCHIVED_HABIT" | "OUTSIDE_BACKFILL_WINDOW" | "NOT_SCHEDULED_DAY";

export type CompletionValidationResult =
  { ok: true } | { ok: false; code: CompletionValidationErrorCode; message: string };

export class DomainValidationError extends Error {
  readonly code: CompletionValidationErrorCode;

  constructor(code: CompletionValidationErrorCode, message: string) {
    super(message);
    this.name = "DomainValidationError";
    this.code = code;
  }
}

export function isScheduledOnDate(
  habit: Pick<Habit, "schedule" | "startDate">,
  date: LocalDate,
): boolean {
  if (compareLocalDates(date, habit.startDate) < 0) {
    return false;
  }

  if (habit.schedule.type === "daily") {
    return true;
  }

  if (habit.schedule.days.length === 0) {
    return false;
  }

  const weekday = getIsoWeekday(date);
  return habit.schedule.days.includes(weekday);
}

export function isWithinBackfillWindow(date: LocalDate, today: LocalDate): boolean {
  const yesterday = getPreviousLocalDate(today);
  return date === today || date === yesterday;
}

export function validateCompletionMutation(
  habit: Pick<Habit, "schedule" | "startDate" | "archivedAt">,
  date: LocalDate,
  today: LocalDate,
): CompletionValidationResult {
  if (habit.archivedAt !== null) {
    return {
      ok: false,
      code: "ARCHIVED_HABIT",
      message: "Cannot modify completions for an archived habit.",
    };
  }

  if (!isWithinBackfillWindow(date, today)) {
    return {
      ok: false,
      code: "OUTSIDE_BACKFILL_WINDOW",
      message: "Completions can only be changed for today or yesterday.",
    };
  }

  if (!isScheduledOnDate(habit, date)) {
    return {
      ok: false,
      code: "NOT_SCHEDULED_DAY",
      message:
        "Completions can only be recorded on scheduled days on or after the habit start date.",
    };
  }

  return { ok: true };
}

export function getPreviousScheduledDate(
  habit: Pick<Habit, "schedule" | "startDate">,
  beforeDate: LocalDate,
): LocalDate | null {
  if (compareLocalDates(beforeDate, habit.startDate) <= 0) {
    return null;
  }

  if (habit.schedule.type === "daily") {
    return getPreviousLocalDate(beforeDate);
  }

  if (habit.schedule.days.length === 0) {
    return null;
  }

  let cursor = getPreviousLocalDate(beforeDate);
  for (let step = 0; step < 7; step += 1) {
    if (compareLocalDates(cursor, habit.startDate) < 0) {
      return null;
    }
    if (isScheduledOnDate(habit, cursor)) {
      return cursor;
    }
    cursor = getPreviousLocalDate(cursor);
  }

  return null;
}

export function countScheduledDatesInRange(
  habit: Pick<Habit, "schedule" | "startDate">,
  start: LocalDate,
  end: LocalDate,
): number {
  const effectiveStart =
    compareLocalDates(start, habit.startDate) < 0 ? habit.startDate : start;

  if (compareLocalDates(effectiveStart, end) > 0) {
    return 0;
  }

  const totalDays = diffLocalDays(end, effectiveStart) + 1;

  if (habit.schedule.type === "daily") {
    return totalDays;
  }

  const scheduledDays = new Set<IsoWeekday>(habit.schedule.days);
  if (scheduledDays.size === 0) {
    return 0;
  }

  const fullWeeks = Math.floor(totalDays / 7);
  const remainder = totalDays % 7;
  let count = fullWeeks * scheduledDays.size;

  const startWeekday = getIsoWeekday(effectiveStart);
  for (let offset = 0; offset < remainder; offset += 1) {
    const weekday = (((startWeekday - 1 + offset) % 7) + 1) as IsoWeekday;
    if (scheduledDays.has(weekday)) {
      count += 1;
    }
  }

  return count;
}

export function recordCompletion(
  completions: readonly Completion[],
  habit: Habit,
  date: LocalDate,
  today: LocalDate,
  createCompletion: () => Completion,
): Completion[] {
  const validation = validateCompletionMutation(habit, date, today);
  if (!validation.ok) {
    throw new DomainValidationError(validation.code, validation.message);
  }

  const exists = completions.some(
    (entry) => entry.habitId === habit.id && entry.date === date,
  );
  if (exists) {
    return [...completions];
  }

  return [...completions, createCompletion()];
}

export function removeCompletion(
  completions: readonly Completion[],
  habit: Habit,
  date: LocalDate,
  today: LocalDate,
): Completion[] {
  const validation = validateCompletionMutation(habit, date, today);
  if (!validation.ok) {
    throw new DomainValidationError(validation.code, validation.message);
  }

  return completions.filter(
    (entry) => !(entry.habitId === habit.id && entry.date === date),
  );
}
