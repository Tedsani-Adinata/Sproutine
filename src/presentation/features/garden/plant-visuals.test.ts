import { describe, expect, it } from "vitest";
import { PLANT_IDS } from "@/domain/plants";
import { PLANT_NAMES } from "@/presentation/i18n/en";
import { getPlantVisualById, PLANT_VISUALS } from "./plant-visuals";

describe("plant presentation visuals", () => {
  it("provides SVG visual parameters and display names for every domain PlantId", () => {
    expect(Object.keys(PLANT_VISUALS).sort()).toEqual([...PLANT_IDS].sort());

    for (const plantId of PLANT_IDS) {
      const visual = getPlantVisualById(plantId);
      expect(visual.stemColor).toMatch(/^#/);
      expect(visual.leafCount).toBeGreaterThan(0);
      expect(visual.petalCount).toBeGreaterThan(0);
      expect(PLANT_NAMES[plantId].length).toBeGreaterThan(0);
    }
  });
});
