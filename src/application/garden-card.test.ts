// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Completion, Habit } from "@/domain/types";
import {
  buildGardenCardPayload,
  createGardenCardExporter,
  type BinaryFileDownloader,
  type GardenCardRenderer,
} from "./garden-card";

const sampleHabit: Habit = {
  id: "h-1",
  name: "Drink water",
  plantId: "sunflower",
  schedule: { type: "daily" },
  startDate: "2026-03-08",
  archivedAt: null,
  createdAt: "2026-03-08T08:00:00.000Z",
};

const sampleCompletions: Completion[] = [
  {
    id: "c-1",
    habitId: "h-1",
    date: "2026-03-09",
    createdAt: "2026-03-09T08:00:00.000Z",
  },
  {
    id: "c-2",
    habitId: "h-1",
    date: "2026-03-10",
    createdAt: "2026-03-10T08:00:00.000Z",
  },
];

describe("garden card application exporter", () => {
  it("builds deterministic garden card payloads from habits and completions", () => {
    const payload = buildGardenCardPayload({
      title: "My Sproutine Garden",
      habits: [sampleHabit],
      completions: sampleCompletions,
      today: "2026-03-10",
    });

    expect(payload).toEqual({
      title: "My Sproutine Garden",
      subtitle: "Every habit kept waters this garden.",
      totalCheckIns: 2,
      bestStreak: 2,
      unlockedCount: 2,
      totalSpecies: 8,
      totalActivePlants: 1,
      plants: [
        {
          name: "Drink water",
          plantId: "sunflower",
          stage: "seed",
          condition: "healthy",
          streak: 2,
        },
      ],
    });
  });

  it("renders and downloads PNG using injected ports without fetch or DOM", async () => {
    const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
    const renderer: GardenCardRenderer = {
      renderCardPng: vi.fn(async () => pngBlob),
    };
    const downloader: BinaryFileDownloader = {
      downloadBlob: vi.fn(),
    };

    const exporter = createGardenCardExporter({ renderer, downloader });
    const result = await exporter.exportGardenCard({
      title: "@sunny's Garden",
      habits: [sampleHabit],
      completions: sampleCompletions,
      today: "2026-03-10",
    });

    expect(result).toEqual({ filename: "sproutine-garden-2026-03-10.png" });
    expect(renderer.renderCardPng).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "@sunny's Garden",
        totalCheckIns: 2,
        bestStreak: 2,
      }),
    );
    expect(downloader.downloadBlob).toHaveBeenCalledWith(
      "sproutine-garden-2026-03-10.png",
      pngBlob,
    );
  });
});
