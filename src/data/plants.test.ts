import { describe, expect, it } from "vitest";
import { getPlantById, PLANT_CATALOG, PLANT_IDS } from "./plants";

describe("plant catalog", () => {
  it("contains all 8 PRD species with unique IDs", () => {
    expect(PLANT_CATALOG).toHaveLength(8);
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
  });

  it("looks up plants by ID with expected rarities and unlock rules", () => {
    expect(getPlantById("sunflower").rarity).toBe("common");
    expect(getPlantById("sunflower").unlockRequirement).toEqual({ type: "starter" });
    expect(getPlantById("daisy").unlockRequirement).toEqual({ type: "starter" });
    expect(getPlantById("lavender").unlockRequirement).toEqual({
      type: "streak",
      days: 7,
    });
    expect(getPlantById("cactus").unlockRequirement).toEqual({
      type: "total_completions",
      count: 30,
    });
    expect(getPlantById("rose")).toMatchObject({
      rarity: "rare",
      unlockRequirement: { type: "streak", days: 14 },
    });
    expect(getPlantById("lotus")).toMatchObject({
      rarity: "rare",
      unlockRequirement: { type: "streak", days: 30 },
    });
    expect(getPlantById("cherry_blossom")).toMatchObject({
      rarity: "epic",
      unlockRequirement: { type: "total_completions", count: 100 },
    });
    expect(getPlantById("bonsai")).toMatchObject({
      rarity: "epic",
      unlockRequirement: { type: "streak", days: 60 },
    });
  });
});
