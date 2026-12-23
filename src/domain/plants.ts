import type { PlantId, PlantSpecies } from "./types";

export const PLANT_SPECIES: readonly PlantSpecies[] = [
  {
    id: "sunflower",
    rarity: "common",
    unlockRequirement: { type: "starter" },
  },
  {
    id: "daisy",
    rarity: "common",
    unlockRequirement: { type: "starter" },
  },
  {
    id: "lavender",
    rarity: "common",
    unlockRequirement: { type: "streak", days: 7 },
  },
  {
    id: "cactus",
    rarity: "common",
    unlockRequirement: { type: "total_completions", count: 30 },
  },
  {
    id: "rose",
    rarity: "rare",
    unlockRequirement: { type: "streak", days: 14 },
  },
  {
    id: "lotus",
    rarity: "rare",
    unlockRequirement: { type: "streak", days: 30 },
  },
  {
    id: "cherry_blossom",
    rarity: "epic",
    unlockRequirement: { type: "total_completions", count: 100 },
  },
  {
    id: "bonsai",
    rarity: "epic",
    unlockRequirement: { type: "streak", days: 60 },
  },
];

export const PLANT_IDS: readonly PlantId[] = PLANT_SPECIES.map((plant) => plant.id);

const PLANT_SPECIES_BY_ID: Readonly<Record<PlantId, PlantSpecies>> = Object.fromEntries(
  PLANT_SPECIES.map((plant) => [plant.id, plant]),
) as Record<PlantId, PlantSpecies>;

export function isPlantId(value: string): value is PlantId {
  return Object.prototype.hasOwnProperty.call(PLANT_SPECIES_BY_ID, value);
}

export function getPlantSpeciesById(id: PlantId): PlantSpecies {
  return PLANT_SPECIES_BY_ID[id];
}
