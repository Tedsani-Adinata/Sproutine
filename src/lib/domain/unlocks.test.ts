import { describe, expect, it } from "vitest";
import { addDaysToLocalDate } from "@/lib/date";
import { PLANT_CATALOG } from "@/data/plants";
import {
  calculateGlobalUnlockStats,
  getPlantUnlockProgressList,
  getSelectablePlantIds,
  getUnlockedPlantIds,
  getUnseenNewUnlocks,
  isPlantUnlocked,
} from "./unlocks";
import type { Completion, Habit } from "./types";

function makeHabit(id: string, overrides: Partial<Habit> = {}): Habit {
  return {
    id,
    name: `Habit ${id}`,
    plantId: "sunflower",
    schedule: { type: "daily" },
    startDate: "2026-01-01",
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeDailyCompletions(
  habitId: string,
  startDate: string,
  count: number,
): Completion[] {
  return Array.from({ length: count }, (_, index) => {
    const date = addDaysToLocalDate(startDate, index);
    return {
      id: `c-${habitId}-${date}`,
      habitId,
      date,
      createdAt: `${date}T08:00:00.000Z`,
    };
  });
}

describe("plant unlock rules", () => {
  it("unlocks only starter plants (sunflower, daisy) initially", () => {
    const unlocked = getUnlockedPlantIds([], [], "2026-03-01");
    expect(unlocked).toEqual(["sunflower", "daisy"]);
  });

  it("checks exact threshold boundaries for all streak-based and total-based plants", () => {
    const byId = Object.fromEntries(PLANT_CATALOG.map((plant) => [plant.id, plant]));

    // Lavender: streak 7
    expect(
      isPlantUnlocked(byId.lavender!, { totalCompletions: 6, longestStreakAny: 6 }),
    ).toBe(false);
    expect(
      isPlantUnlocked(byId.lavender!, { totalCompletions: 7, longestStreakAny: 7 }),
    ).toBe(true);

    // Cactus: 30 total completions
    expect(
      isPlantUnlocked(byId.cactus!, { totalCompletions: 29, longestStreakAny: 3 }),
    ).toBe(false);
    expect(
      isPlantUnlocked(byId.cactus!, { totalCompletions: 30, longestStreakAny: 3 }),
    ).toBe(true);

    // Rose: streak 14
    expect(
      isPlantUnlocked(byId.rose!, { totalCompletions: 13, longestStreakAny: 13 }),
    ).toBe(false);
    expect(
      isPlantUnlocked(byId.rose!, { totalCompletions: 14, longestStreakAny: 14 }),
    ).toBe(true);

    // Lotus: streak 30
    expect(
      isPlantUnlocked(byId.lotus!, { totalCompletions: 29, longestStreakAny: 29 }),
    ).toBe(false);
    expect(
      isPlantUnlocked(byId.lotus!, { totalCompletions: 30, longestStreakAny: 30 }),
    ).toBe(true);

    // Cherry Blossom: 100 total completions
    expect(
      isPlantUnlocked(byId.cherry_blossom!, {
        totalCompletions: 99,
        longestStreakAny: 5,
      }),
    ).toBe(false);
    expect(
      isPlantUnlocked(byId.cherry_blossom!, {
        totalCompletions: 100,
        longestStreakAny: 5,
      }),
    ).toBe(true);

    // Bonsai: streak 60
    expect(
      isPlantUnlocked(byId.bonsai!, { totalCompletions: 59, longestStreakAny: 59 }),
    ).toBe(false);
    expect(
      isPlantUnlocked(byId.bonsai!, { totalCompletions: 60, longestStreakAny: 60 }),
    ).toBe(true);
  });

  it("keeps plants unlocked even after a streak breaks", () => {
    const habit = makeHabit("h1", { startDate: "2026-01-01" });
    const completions = makeDailyCompletions("h1", "2026-01-01", 7);

    // Evaluated weeks later when current streak is 0, longestStreakAny is still 7
    const unlocked = getUnlockedPlantIds([habit], completions, "2026-03-01");
    expect(unlocked).toContain("lavender");
  });

  it("includes archived habits in global unlock stats", () => {
    const archivedHabit = makeHabit("h-archived", {
      startDate: "2026-01-01",
      archivedAt: "2026-02-01T00:00:00.000Z",
    });
    const activeHabit = makeHabit("h-active", { startDate: "2026-02-10" });
    const completions = [
      ...makeDailyCompletions("h-archived", "2026-01-01", 14),
      ...makeDailyCompletions("h-active", "2026-02-10", 16),
    ];

    const stats = calculateGlobalUnlockStats(
      [archivedHabit, activeHabit],
      completions,
      "2026-03-01",
    );
    expect(stats).toEqual({ totalCompletions: 30, longestStreakAny: 16 });

    const unlocked = getUnlockedPlantIds(
      [archivedHabit, activeHabit],
      completions,
      "2026-03-01",
    );
    expect(unlocked).toEqual(["sunflower", "daisy", "lavender", "cactus", "rose"]);
  });

  it("counts historical completions after a retroactive schedule change toward totalCompletions", () => {
    const habit = makeHabit("h1", {
      startDate: "2026-01-01",
      schedule: { type: "weekdays", days: [1] }, // Mondays only
    });
    // 30 daily completions historically recorded before changing schedule
    const completions = makeDailyCompletions("h1", "2026-01-01", 30);

    const stats = calculateGlobalUnlockStats([habit], completions, "2026-02-01");
    expect(stats.totalCompletions).toBe(30);
    expect(getUnlockedPlantIds([habit], completions, "2026-02-01")).toContain("cactus");
  });

  it("allows keeping a habit's current plant even if its unlock requirement dropped", () => {
    const selectable = getSelectablePlantIds([], [], "2026-03-01", "lavender");
    expect(selectable).toEqual(["sunflower", "daisy", "lavender"]);

    // Does not duplicate when current plant is already unlocked
    const selectableStarter = getSelectablePlantIds([], [], "2026-03-01", "sunflower");
    expect(selectableStarter).toEqual(["sunflower", "daisy"]);
  });

  it("computes per-species unlock progress with clamped percentages", () => {
    const habit = makeHabit("h1", { startDate: "2026-01-01" });
    const completions = makeDailyCompletions("h1", "2026-01-01", 10);

    const list = getPlantUnlockProgressList([habit], completions, "2026-01-10");
    const byId = Object.fromEntries(list.map((item) => [item.plant.id, item]));

    expect(byId.sunflower).toMatchObject({
      unlocked: true,
      current: 1,
      target: 1,
      percentage: 100,
    });
    expect(byId.lavender).toMatchObject({
      unlocked: true,
      current: 7,
      target: 7,
      percentage: 100,
    });
    expect(byId.rose).toMatchObject({
      unlocked: false,
      current: 10,
      target: 14,
      percentage: 71,
    });
    expect(byId.cactus).toMatchObject({
      unlocked: false,
      current: 10,
      target: 30,
      percentage: 33,
    });
  });

  it("returns only unseen non-starter unlocked species for celebration", () => {
    const habit = makeHabit("h1", { startDate: "2026-01-01" });

    // Starter plants never trigger unlock celebrations
    expect(getUnseenNewUnlocks([habit], [], [], "2026-01-01")).toEqual([]);

    // At 14-day streak: lavender (7) and rose (14) are unlocked
    const fourteenDays = makeDailyCompletions("h1", "2026-01-01", 14);
    const unseenAll = getUnseenNewUnlocks([habit], fourteenDays, [], "2026-01-14");
    expect(unseenAll.map((p) => p.id)).toEqual(["lavender", "rose"]);

    // Once lavender is seen, only rose remains unseen
    const unseenRemaining = getUnseenNewUnlocks(
      [habit],
      fourteenDays,
      ["lavender"],
      "2026-01-14",
    );
    expect(unseenRemaining.map((p) => p.id)).toEqual(["rose"]);

    // Once both are seen, nothing remains
    expect(
      getUnseenNewUnlocks([habit], fourteenDays, ["lavender", "rose"], "2026-01-14"),
    ).toEqual([]);
  });
});
