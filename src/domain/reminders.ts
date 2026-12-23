import type { LocalDate } from "@/shared/date";
import { isScheduledOnDate } from "./schedule";
import type { Completion, Habit } from "./types";

export const REMINDER_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type ReminderSettings = {
  enabled: boolean;
  time: string;
  lastNotifiedDate: LocalDate | null;
};

export interface ReminderCheckInput {
  now: Date;
  today: LocalDate;
  timezone: string;
  pendingCount: number;
}

export function createDefaultReminderSettings(): ReminderSettings {
  return {
    enabled: false,
    time: "09:00",
    lastNotifiedDate: null,
  };
}

export function isValidReminderTime(value: string): boolean {
  return REMINDER_TIME_REGEX.test(value);
}

export function parseReminderMinutes(time: string): number | null {
  const match = REMINDER_TIME_REGEX.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

export function getLocalTimeMinutes(now: Date, timezone: string): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(now);
  const hourPart = parts.find((part) => part.type === "hour")?.value ?? "0";
  const minutePart = parts.find((part) => part.type === "minute")?.value ?? "0";
  const hours = Number(hourPart) % 24;
  const minutes = Number(minutePart);
  return hours * 60 + minutes;
}

export function countPendingScheduledHabits(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
): number {
  const completedHabitIds = new Set(
    completions
      .filter((completion) => completion.date === today)
      .map((completion) => completion.habitId),
  );

  let pendingCount = 0;
  for (const habit of habits) {
    if (habit.archivedAt !== null) continue;
    if (isScheduledOnDate(habit, today) && !completedHabitIds.has(habit.id)) {
      pendingCount += 1;
    }
  }
  return pendingCount;
}

export function shouldFireReminder(
  settings: ReminderSettings,
  input: ReminderCheckInput,
): boolean {
  if (!settings.enabled) return false;
  if (input.pendingCount <= 0) return false;
  if (settings.lastNotifiedDate === input.today) return false;

  const targetMinutes = parseReminderMinutes(settings.time);
  if (targetMinutes === null) return false;

  return getLocalTimeMinutes(input.now, input.timezone) >= targetMinutes;
}

export function resolveReminderSettingsForSave(
  current: ReminderSettings,
  draft: ReminderSettings,
): ReminderSettings {
  const timeChanged = draft.time !== current.time;
  return {
    enabled: draft.enabled,
    time: draft.time,
    lastNotifiedDate: draft.enabled && !timeChanged ? draft.lastNotifiedDate : null,
  };
}
