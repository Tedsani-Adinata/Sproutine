import type { LocalDate } from "@/shared/date";
import { getCompletionStreaks } from "./streak";
import type { Completion, GrowthStage, Habit, PlantRarity } from "./types";

export const BASE_STAGE_THRESHOLDS: Readonly<Record<GrowthStage, number>> = {
  seed: 0,
  sprout: 3,
  leafy: 10,
  blooming: 25,
};

export const RARITY_MULTIPLIERS: Readonly<Record<PlantRarity, number>> = {
  common: 1,
  rare: 1.5,
  epic: 2,
};

const STAGE_ORDER: readonly GrowthStage[] = ["seed", "sprout", "leafy", "blooming"];

export interface GrowthProgress {
  points: number;
  stage: GrowthStage;
  nextStage: GrowthStage | null;
  pointsToNextStage: number;
  thresholds: Record<GrowthStage, number>;
}

export function getPointsForStreak(streakOnDay: number): number {
  if (streakOnDay <= 0) return 0;
  if (streakOnDay <= 6) return 1;
  if (streakOnDay <= 29) return 2;
  return 3;
}

export function getStageThresholds(rarity: PlantRarity): Record<GrowthStage, number> {
  const multiplier = RARITY_MULTIPLIERS[rarity];
  return {
    seed: 0,
    sprout: Math.ceil(BASE_STAGE_THRESHOLDS.sprout * multiplier),
    leafy: Math.ceil(BASE_STAGE_THRESHOLDS.leafy * multiplier),
    blooming: Math.ceil(BASE_STAGE_THRESHOLDS.blooming * multiplier),
  };
}

export function calculateGrowthPoints(
  habit: Pick<Habit, "id" | "schedule" | "startDate">,
  completions: readonly Completion[],
  today: LocalDate,
): number {
  const entries = getCompletionStreaks(habit, completions, today);
  let total = 0;
  for (const entry of entries) {
    total += getPointsForStreak(entry.streak);
  }
  return total;
}

export function getGrowthStage(points: number, rarity: PlantRarity): GrowthStage {
  const thresholds = getStageThresholds(rarity);
  if (points >= thresholds.blooming) return "blooming";
  if (points >= thresholds.leafy) return "leafy";
  if (points >= thresholds.sprout) return "sprout";
  return "seed";
}

export function calculateGrowthProgress(
  habit: Pick<Habit, "id" | "schedule" | "startDate">,
  completions: readonly Completion[],
  rarity: PlantRarity,
  today: LocalDate,
): GrowthProgress {
  const points = calculateGrowthPoints(habit, completions, today);
  const thresholds = getStageThresholds(rarity);
  const stage = getGrowthStage(points, rarity);
  const currentIndex = STAGE_ORDER.indexOf(stage);
  const nextStage = STAGE_ORDER[currentIndex + 1] ?? null;
  const pointsToNextStage =
    nextStage === null ? 0 : Math.max(0, thresholds[nextStage] - points);

  return {
    points,
    stage,
    nextStage,
    pointsToNextStage,
    thresholds,
  };
}
