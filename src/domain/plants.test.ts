import { describe, expect, it } from "vitest";
import { getPlantSpeciesById, isPlantId, PLANT_IDS, PLANT_SPECIES } from "./plants";

describe("domain plant species catalog", () => {
  it("contains all 8 species with unique IDs and pure business rules", () => {
    expect(PLANT_SPECIES).toHaveLength(8);
    expect(new Set(PLANT_IDS).size).toBe(8);
    expect(PLANT_IDS).toEqual([
      "sunflower",
      "daisy",
      "lavender",
      "cactus",
      "rose",
      "lotus",
      "cherry_blossom",
      "bonsai",
    ]);

    for (const species of PLANT_SPECIES) {
      expect("visual" in species).toBe(false);
    }
  });

  it("looks up species by ID with expected rarities and unlock rules", () => {
    expect(getPlantSpeciesById("sunflower")).toEqual({
      id: "sunflower",
      rarity: "common",
      unlockRequirement: { type: "starter" },
    });
    expect(getPlantSpeciesById("daisy").unlockRequirement).toEqual({ type: "starter" });
    expect(getPlantSpeciesById("lavender").unlockRequirement).toEqual({
      type: "streak",
      days: 7,
    });
    expect(getPlantSpeciesById("cactus").unlockRequirement).toEqual({
      type: "total_completions",
      count: 30,
    });
    expect(getPlantSpeciesById("rose")).toMatchObject({
      rarity: "rare",
      unlockRequirement: { type: "streak", days: 14 },
    });
    expect(getPlantSpeciesById("lotus")).toMatchObject({
      rarity: "rare",
      unlockRequirement: { type: "streak", days: 30 },
    });
    expect(getPlantSpeciesById("cherry_blossom")).toMatchObject({
      rarity: "epic",
      unlockRequirement: { type: "total_completions", count: 100 },
    });
    expect(getPlantSpeciesById("bonsai")).toMatchObject({
      rarity: "epic",
      unlockRequirement: { type: "streak", days: 60 },
    });

    expect(isPlantId("sunflower")).toBe(true);
    expect(isPlantId("oak_tree")).toBe(false);
    expect(isPlantId("toString")).toBe(false);
  });
});
