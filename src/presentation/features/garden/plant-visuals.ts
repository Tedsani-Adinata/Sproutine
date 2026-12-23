import type { PlantId } from "@/domain/types";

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

export const PLANT_VISUALS: Readonly<Record<PlantId, PlantVisualConfig>> = {
  sunflower: {
    stemColor: "#4f8a4b",
    leafColor: "#5ea155",
    leafShape: "oval",
    leafCount: 4,
    flowerShape: "rays",
    petalColor: "#f3c13a",
    petalAccentColor: "#e2a421",
    centerColor: "#5d3a1a",
    petalCount: 12,
    potAccentColor: "#c87d55",
  },
  daisy: {
    stemColor: "#549159",
    leafColor: "#6db06e",
    leafShape: "oval",
    leafCount: 4,
    flowerShape: "petals",
    petalColor: "#fffdf7",
    petalAccentColor: "#e8e3d5",
    centerColor: "#f0b429",
    petalCount: 10,
    potAccentColor: "#b98562",
  },
  lavender: {
    stemColor: "#5a8266",
    leafColor: "#6d987a",
    leafShape: "narrow",
    leafCount: 6,
    flowerShape: "spike",
    petalColor: "#9a7bd0",
    petalAccentColor: "#7857b4",
    centerColor: "#b89ee6",
    petalCount: 7,
    potAccentColor: "#a8836b",
  },
  cactus: {
    stemColor: "#468966",
    leafColor: "#5ba078",
    leafShape: "pad",
    leafCount: 2,
    flowerShape: "blossom",
    petalColor: "#f28585",
    petalAccentColor: "#d95d67",
    centerColor: "#f7d060",
    petalCount: 6,
    potAccentColor: "#c9744d",
  },
  rose: {
    stemColor: "#3e7849",
    leafColor: "#4f925b",
    leafShape: "oval",
    leafCount: 4,
    flowerShape: "rosette",
    petalColor: "#d95b72",
    petalAccentColor: "#b53c54",
    centerColor: "#8f273c",
    petalCount: 8,
    potAccentColor: "#b56c54",
  },
  lotus: {
    stemColor: "#47856f",
    leafColor: "#549c82",
    leafShape: "round",
    leafCount: 2,
    flowerShape: "cup",
    petalColor: "#f4a7c1",
    petalAccentColor: "#e27ea1",
    centerColor: "#f5cc5b",
    petalCount: 7,
    potAccentColor: "#6d9aa3",
  },
  cherry_blossom: {
    stemColor: "#755240",
    leafColor: "#5f965d",
    leafShape: "oval",
    leafCount: 5,
    flowerShape: "cluster",
    petalColor: "#f9c6d7",
    petalAccentColor: "#ee9ab8",
    centerColor: "#d96c8e",
    petalCount: 5,
    potAccentColor: "#8c6954",
  },
  bonsai: {
    stemColor: "#7a5841",
    leafColor: "#437d4f",
    leafShape: "canopy",
    leafCount: 3,
    flowerShape: "crown",
    petalColor: "#64a56f",
    petalAccentColor: "#396e44",
    centerColor: "#88c28d",
    petalCount: 5,
    potAccentColor: "#61727a",
  },
};

export function getPlantVisualById(id: PlantId): PlantVisualConfig {
  return PLANT_VISUALS[id];
}
