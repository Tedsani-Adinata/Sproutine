import { z } from "zod";
import type { LocalDate } from "@/shared/date";
import { calculatePlantCondition } from "@/domain/condition";
import { calculateGrowthProgress } from "@/domain/growth";
import { plantIdSchema } from "@/domain/plant-id-schema";
import { getPlantSpeciesById, PLANT_SPECIES } from "@/domain/plants";
import { calculateCurrentStreak, calculateLongestStreak } from "@/domain/streak";
import type { Completion, Habit } from "@/domain/types";
import { getUnlockedPlantIds } from "@/domain/unlocks";

const growthStageSchema = z.enum(["seed", "sprout", "leafy", "blooming"]);
const plantConditionSchema = z.enum(["healthy", "thirsty", "wilted"]);

export const gardenCardPlantSchema = z.object({
  name: z.string().trim().min(1).max(60),
  plantId: plantIdSchema,
  stage: growthStageSchema,
  condition: plantConditionSchema,
  streak: z.number().int().min(0).max(100_000),
});

export const gardenCardPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(60),
    subtitle: z.string().trim().max(90).default("Every habit kept waters this garden."),
    totalCheckIns: z.number().int().min(0).max(10_000_000),
    bestStreak: z.number().int().min(0).max(100_000),
    unlockedCount: z.number().int().min(0).max(PLANT_SPECIES.length),
    totalSpecies: z.number().int().min(1).max(PLANT_SPECIES.length),
    totalActivePlants: z.number().int().min(0).max(10_000).optional(),
    plants: z.array(gardenCardPlantSchema).max(8),
  })
  .refine((data) => data.unlockedCount <= data.totalSpecies, {
    message: "unlockedCount cannot exceed totalSpecies.",
  });

export type GardenCardPlant = z.infer<typeof gardenCardPlantSchema>;
export type GardenCardPayload = z.infer<typeof gardenCardPayloadSchema>;

export interface BuildGardenCardParams {
  title: string;
  subtitle?: string;
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
}

export interface GardenCardRenderer {
  renderCardPng(payload: GardenCardPayload): Promise<Blob>;
}

export interface BinaryFileDownloader {
  downloadBlob(filename: string, blob: Blob): void;
}

export interface GardenCardExporter {
  exportGardenCard(params: BuildGardenCardParams): Promise<{ filename: string }>;
}

export function buildGardenCardPayload(params: BuildGardenCardParams): GardenCardPayload {
  const activeHabits = params.habits.filter((habit) => habit.archivedAt === null);
  const unlockedIds = getUnlockedPlantIds(
    params.habits,
    params.completions,
    params.today,
  );

  let bestStreak = 0;
  for (const habit of params.habits) {
    const longest = calculateLongestStreak(habit, params.completions, params.today);
    if (longest > bestStreak) {
      bestStreak = longest;
    }
  }

  const plants: GardenCardPlant[] = activeHabits.slice(0, 8).map((habit) => {
    const plantSpecies = getPlantSpeciesById(habit.plantId);
    const growth = calculateGrowthProgress(
      habit,
      params.completions,
      plantSpecies.rarity,
      params.today,
    );
    const condition = calculatePlantCondition(habit, params.completions, params.today);
    const streak = calculateCurrentStreak(habit, params.completions, params.today);
    return {
      name: habit.name,
      plantId: habit.plantId,
      stage: growth.stage,
      condition,
      streak,
    };
  });

  return {
    title: params.title,
    subtitle: params.subtitle ?? "Every habit kept waters this garden.",
    totalCheckIns: params.completions.length,
    bestStreak,
    unlockedCount: unlockedIds.length,
    totalSpecies: PLANT_SPECIES.length,
    totalActivePlants: activeHabits.length,
    plants,
  };
}

export function createGardenCardExporter(deps: {
  renderer: GardenCardRenderer;
  downloader: BinaryFileDownloader;
}): GardenCardExporter {
  return {
    async exportGardenCard(params) {
      const payload = buildGardenCardPayload(params);
      const blob = await deps.renderer.renderCardPng(payload);
      const filename = `sproutine-garden-${params.today}.png`;
      deps.downloader.downloadBlob(filename, blob);
      return { filename };
    },
  };
}
