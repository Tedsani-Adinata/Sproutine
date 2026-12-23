import {
  addDaysToLocalDate,
  compareLocalDates,
  getIsoWeekday,
  type LocalDate,
} from "@/shared/date";
import { countScheduledDatesInRange, isScheduledOnDate } from "./schedule";
import { calculateCurrentStreak } from "./streak";
import type { Completion, Habit } from "./types";
import { calculateGlobalUnlockStats } from "./unlocks";

export interface CompletionRate {
  completed: number;
  scheduled: number;
  percentage: number;
}

export interface StreakSummary {
  activeHabitCount: number;
  activeStreaksCount: number;
  bestCurrentStreak: number;
  longestStreakAny: number;
  totalCompletions: number;
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapCell {
  date: LocalDate;
  completedCount: number;
  scheduledCount: number;
  level: HeatmapLevel;
  isFuture: boolean;
}

export interface HeatmapWeek {
  weekStart: LocalDate;
  days: HeatmapCell[];
}

export function calculateCompletionRate(
  habits: readonly Habit[],
  completions: readonly Completion[],
  windowDays: number,
  today: LocalDate,
): CompletionRate {
  if (windowDays <= 0) {
    return { completed: 0, scheduled: 0, percentage: 0 };
  }

  const windowStart = addDaysToLocalDate(today, -(windowDays - 1));
  const activeHabits = habits.filter((habit) => habit.archivedAt === null);

  let scheduled = 0;
  let completed = 0;

  for (const habit of activeHabits) {
    scheduled += countScheduledDatesInRange(habit, windowStart, today);

    const uniqueDates = new Set<LocalDate>();
    for (const completion of completions) {
      if (completion.habitId !== habit.id) continue;
      if (compareLocalDates(completion.date, windowStart) < 0) continue;
      if (compareLocalDates(completion.date, today) > 0) continue;
      if (!isScheduledOnDate(habit, completion.date)) continue;
      uniqueDates.add(completion.date);
    }
    completed += uniqueDates.size;
  }

  const percentage = scheduled === 0 ? 0 : Math.round((completed / scheduled) * 100);
  return { completed, scheduled, percentage };
}

export function calculateStreakSummary(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
): StreakSummary {
  const globalStats = calculateGlobalUnlockStats(habits, completions, today);

  let activeHabitCount = 0;
  let activeStreaksCount = 0;
  let bestCurrentStreak = 0;

  for (const habit of habits) {
    if (habit.archivedAt !== null) continue;
    activeHabitCount += 1;
    const current = calculateCurrentStreak(habit, completions, today);
    if (current > 0) {
      activeStreaksCount += 1;
    }
    if (current > bestCurrentStreak) {
      bestCurrentStreak = current;
    }
  }

  return {
    activeHabitCount,
    activeStreaksCount,
    bestCurrentStreak,
    longestStreakAny: globalStats.longestStreakAny,
    totalCompletions: globalStats.totalCompletions,
  };
}

export function getHeatmapLevel(
  completedCount: number,
  scheduledCount: number,
): HeatmapLevel {
  if (completedCount <= 0) return 0;

  if (scheduledCount <= 0) {
    return Math.min(4, completedCount) as HeatmapLevel;
  }

  const ratio = completedCount / scheduledCount;
  if (ratio >= 1) return 4;
  if (ratio >= 2 / 3) return 3;
  if (ratio >= 1 / 3) return 2;
  return 1;
}

export function buildContributionHeatmap(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
  weeksCount = 53,
): HeatmapWeek[] {
  const todayWeekday = getIsoWeekday(today);
  const currentWeekMonday = addDaysToLocalDate(today, -(todayWeekday - 1));
  const gridStart = addDaysToLocalDate(currentWeekMonday, -(weeksCount - 1) * 7);

  const habitIds = new Set(habits.map((habit) => habit.id));
  const activeHabits = habits.filter((habit) => habit.archivedAt === null);

  const seenPerDay = new Set<string>();
  const completedByDate = new Map<LocalDate, number>();

  for (const completion of completions) {
    if (!habitIds.has(completion.habitId)) continue;
    if (compareLocalDates(completion.date, gridStart) < 0) continue;
    if (compareLocalDates(completion.date, today) > 0) continue;

    const dedupeKey = `${completion.habitId}:${completion.date}`;
    if (seenPerDay.has(dedupeKey)) continue;
    seenPerDay.add(dedupeKey);

    completedByDate.set(completion.date, (completedByDate.get(completion.date) ?? 0) + 1);
  }

  const weeks: HeatmapWeek[] = [];

  for (let weekIndex = 0; weekIndex < weeksCount; weekIndex += 1) {
    const weekStart = addDaysToLocalDate(gridStart, weekIndex * 7);
    const days: HeatmapCell[] = [];

    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const date = addDaysToLocalDate(weekStart, dayOffset);
      const isFuture = compareLocalDates(date, today) > 0;

      if (isFuture) {
        days.push({
          date,
          completedCount: 0,
          scheduledCount: 0,
          level: 0,
          isFuture: true,
        });
        continue;
      }

      const completedCount = completedByDate.get(date) ?? 0;
      let scheduledCount = 0;
      for (const habit of activeHabits) {
        if (isScheduledOnDate(habit, date)) {
          scheduledCount += 1;
        }
      }

      days.push({
        date,
        completedCount,
        scheduledCount,
        level: getHeatmapLevel(completedCount, scheduledCount),
        isFuture: false,
      });
    }

    weeks.push({ weekStart, days });
  }

  return weeks;
}
