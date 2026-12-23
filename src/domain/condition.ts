import {
  compareLocalDates,
  getNextLocalDate,
  getPreviousLocalDate,
  type LocalDate,
} from "@/shared/date";
import { countScheduledDatesInRange, isScheduledOnDate } from "./schedule";
import type { Completion, Habit, PlantCondition } from "./types";

type ConditionHabit = Pick<Habit, "id" | "schedule" | "startDate">;

export function getPlantCondition(missedScheduledDays: number): PlantCondition {
  if (missedScheduledDays <= 1) return "healthy";
  if (missedScheduledDays <= 3) return "thirsty";
  return "wilted";
}

export function calculateMissedScheduledDays(
  habit: ConditionHabit,
  completions: readonly Completion[],
  today: LocalDate,
): number {
  const yesterday = getPreviousLocalDate(today);
  if (compareLocalDates(yesterday, habit.startDate) < 0) {
    return 0;
  }

  let lastCompletionDate: LocalDate | null = null;
  for (const completion of completions) {
    if (completion.habitId !== habit.id) continue;
    if (compareLocalDates(completion.date, today) > 0) continue;
    if (!isScheduledOnDate(habit, completion.date)) continue;
    if (
      lastCompletionDate === null ||
      compareLocalDates(completion.date, lastCompletionDate) > 0
    ) {
      lastCompletionDate = completion.date;
    }
  }

  const rangeStart =
    lastCompletionDate === null ? habit.startDate : getNextLocalDate(lastCompletionDate);

  return countScheduledDatesInRange(habit, rangeStart, yesterday);
}

export function calculatePlantCondition(
  habit: ConditionHabit,
  completions: readonly Completion[],
  today: LocalDate,
): PlantCondition {
  const missedDays = calculateMissedScheduledDays(habit, completions, today);
  return getPlantCondition(missedDays);
}
