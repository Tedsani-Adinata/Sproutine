import { PLANT_CATALOG } from "@/data/plants";
import { compareLocalDates, type LocalDate } from "@/lib/date";
import { calculateLongestStreak } from "./streak";
import type { Completion, Habit, PlantDefinition, PlantId } from "./types";

export interface GlobalUnlockStats {
  totalCompletions: number;
  longestStreakAny: number;
}

export interface PlantUnlockProgress {
  plant: PlantDefinition;
  unlocked: boolean;
  current: number;
  target: number;
  percentage: number;
}

export function calculateGlobalUnlockStats(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
): GlobalUnlockStats {
  const habitIds = new Set(habits.map((habit) => habit.id));
  const uniqueCompletionKeys = new Set<string>();

  for (const completion of completions) {
    if (!habitIds.has(completion.habitId)) continue;
    if (compareLocalDates(completion.date, today) > 0) continue;
    uniqueCompletionKeys.add(`${completion.habitId}:${completion.date}`);
  }

  let longestStreakAny = 0;
  for (const habit of habits) {
    const longest = calculateLongestStreak(habit, completions, today);
    if (longest > longestStreakAny) {
      longestStreakAny = longest;
    }
  }

  return {
    totalCompletions: uniqueCompletionKeys.size,
    longestStreakAny,
  };
}

export function isPlantUnlocked(
  plant: Pick<PlantDefinition, "unlockRequirement">,
  stats: GlobalUnlockStats,
): boolean {
  switch (plant.unlockRequirement.type) {
    case "starter":
      return true;
    case "streak":
      return stats.longestStreakAny >= plant.unlockRequirement.days;
    case "total_completions":
      return stats.totalCompletions >= plant.unlockRequirement.count;
  }
}

export function getUnlockedPlantIds(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
  catalog: readonly PlantDefinition[] = PLANT_CATALOG,
): PlantId[] {
  const stats = calculateGlobalUnlockStats(habits, completions, today);
  return catalog
    .filter((plant) => isPlantUnlocked(plant, stats))
    .map((plant) => plant.id);
}

export function getSelectablePlantIds(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
  currentPlantId?: PlantId,
  catalog: readonly PlantDefinition[] = PLANT_CATALOG,
): PlantId[] {
  const unlocked = getUnlockedPlantIds(habits, completions, today, catalog);
  if (currentPlantId && !unlocked.includes(currentPlantId)) {
    return [...unlocked, currentPlantId];
  }
  return unlocked;
}

function buildProgressEntry(
  plant: PlantDefinition,
  rawCurrent: number,
  target: number,
): PlantUnlockProgress {
  const current = Math.min(rawCurrent, target);
  return {
    plant,
    unlocked: rawCurrent >= target,
    current,
    target,
    percentage: Math.min(100, Math.round((current / target) * 100)),
  };
}

export function getPlantUnlockProgressList(
  habits: readonly Habit[],
  completions: readonly Completion[],
  today: LocalDate,
  catalog: readonly PlantDefinition[] = PLANT_CATALOG,
): PlantUnlockProgress[] {
  const stats = calculateGlobalUnlockStats(habits, completions, today);

  return catalog.map((plant) => {
    switch (plant.unlockRequirement.type) {
      case "starter":
        return buildProgressEntry(plant, 1, 1);
      case "streak":
        return buildProgressEntry(
          plant,
          stats.longestStreakAny,
          plant.unlockRequirement.days,
        );
      case "total_completions":
        return buildProgressEntry(
          plant,
          stats.totalCompletions,
          plant.unlockRequirement.count,
        );
    }
  });
}

export function getUnseenNewUnlocks(
  habits: readonly Habit[],
  completions: readonly Completion[],
  seenUnlocks: readonly PlantId[],
  today: LocalDate,
  catalog: readonly PlantDefinition[] = PLANT_CATALOG,
): PlantDefinition[] {
  const stats = calculateGlobalUnlockStats(habits, completions, today);
  const seenSet = new Set(seenUnlocks);

  return catalog.filter(
    (plant) =>
      plant.unlockRequirement.type !== "starter" &&
      isPlantUnlocked(plant, stats) &&
      !seenSet.has(plant.id),
  );
}
