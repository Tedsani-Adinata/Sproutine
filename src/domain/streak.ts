import { compareLocalDates, type LocalDate } from "@/shared/date";
import { getPreviousScheduledDate, isScheduledOnDate } from "./schedule";
import type { Completion, Habit } from "./types";

export interface CompletionStreakEntry {
  date: LocalDate;
  streak: number;
}

type StreakHabit = Pick<Habit, "id" | "schedule" | "startDate">;

function getCompletedScheduledDates(
  habit: StreakHabit,
  completions: readonly Completion[],
  today: LocalDate,
): Set<LocalDate> {
  const dates = new Set<LocalDate>();

  for (const completion of completions) {
    if (completion.habitId !== habit.id) continue;
    if (compareLocalDates(completion.date, today) > 0) continue;
    if (!isScheduledOnDate(habit, completion.date)) continue;
    dates.add(completion.date);
  }

  return dates;
}

export function calculateCurrentStreak(
  habit: StreakHabit,
  completions: readonly Completion[],
  today: LocalDate,
): number {
  if (compareLocalDates(today, habit.startDate) < 0) {
    return 0;
  }

  const completedDates = getCompletedScheduledDates(habit, completions, today);
  if (completedDates.size === 0) {
    return 0;
  }

  let cursor: LocalDate | null =
    isScheduledOnDate(habit, today) && completedDates.has(today)
      ? today
      : getPreviousScheduledDate(habit, today);

  let streak = 0;
  while (cursor !== null && completedDates.has(cursor)) {
    streak += 1;
    cursor = getPreviousScheduledDate(habit, cursor);
  }

  return streak;
}

export function getCompletionStreaks(
  habit: StreakHabit,
  completions: readonly Completion[],
  today: LocalDate,
): CompletionStreakEntry[] {
  const sortedDates = [...getCompletedScheduledDates(habit, completions, today)].sort(
    compareLocalDates,
  );

  const entries: CompletionStreakEntry[] = [];
  let previousDate: LocalDate | null = null;
  let run = 0;

  for (const date of sortedDates) {
    const previousScheduled = getPreviousScheduledDate(habit, date);
    if (previousDate !== null && previousScheduled === previousDate) {
      run += 1;
    } else {
      run = 1;
    }
    entries.push({ date, streak: run });
    previousDate = date;
  }

  return entries;
}

export function calculateLongestStreak(
  habit: StreakHabit,
  completions: readonly Completion[],
  today: LocalDate,
): number {
  const entries = getCompletionStreaks(habit, completions, today);
  let longest = 0;
  for (const entry of entries) {
    if (entry.streak > longest) {
      longest = entry.streak;
    }
  }
  return longest;
}
