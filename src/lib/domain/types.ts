import type { IsoWeekday, LocalDate } from "@/lib/date";

export type PlantId =
  | "sunflower"
  | "daisy"
  | "lavender"
  | "cactus"
  | "rose"
  | "lotus"
  | "cherry_blossom"
  | "bonsai";

export type PlantRarity = "common" | "rare" | "epic";

export type GrowthStage = "seed" | "sprout" | "leafy" | "blooming";

export type PlantCondition = "healthy" | "thirsty" | "wilted";

export type Schedule = { type: "daily" } | { type: "weekdays"; days: IsoWeekday[] };

export interface Habit {
  id: string;
  name: string;
  plantId: PlantId;
  schedule: Schedule;
  startDate: LocalDate;
  archivedAt: string | null;
  createdAt: string;
}

export interface Completion {
  id: string;
  habitId: string;
  date: LocalDate;
  createdAt: string;
}

export type ThemePreference = "light" | "dark" | "system";

export interface Settings {
  timezone: string;
  theme: ThemePreference;
  seenUnlocks: PlantId[];
}

export interface StoredData {
  schemaVersion: number;
  habits: Habit[];
  completions: Completion[];
  settings: Settings;
}

export type UnlockRequirement =
  | { type: "starter" }
  | { type: "streak"; days: number }
  | { type: "total_completions"; count: number };

export type LeafShape = "oval" | "narrow" | "round" | "pad" | "canopy";
export type FlowerShape =
  "rays" | "petals" | "spike" | "blossom" | "cup" | "rosette" | "cluster" | "crown";

export interface PlantVisualConfig {
  stemColor: string;
  leafColor: string;
  leafShape: LeafShape;
  leafCount: number;
  flowerShape: FlowerShape;
  petalColor: string;
  petalAccentColor: string;
  centerColor: string;
  petalCount: number;
  potAccentColor: string;
}

export interface PlantDefinition {
  id: PlantId;
  name: string;
  rarity: PlantRarity;
  unlockRequirement: UnlockRequirement;
  visual: PlantVisualConfig;
}
