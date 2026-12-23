import { describe, expect, it } from "vitest";
import { addDaysToLocalDate } from "@/shared/date";
import {
  calculateGrowthPoints,
  calculateGrowthProgress,
  getGrowthStage,
  getPointsForStreak,
  getStageThresholds,
} from "./growth";
import type { Completion, Habit } from "./types";

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit-1",
    name: "Stretch",
    plantId: "sunflower",
    schedule: { type: "daily" },
    startDate: "2026-01-01",
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeDailyCompletions(
  startDate: string,
  count: number,
  habitId = "habit-1",
): Completion[] {
  return Array.from({ length: count }, (_, index) => {
    const date = addDaysToLocalDate(startDate, index);
    return {
      id: `c-${date}`,
      habitId,
      date,
      createdAt: `${date}T08:00:00.000Z`,
    };
  });
}

describe("growth points and stages", () => {
  describe("getPointsForStreak", () => {
    it("awards 1 point for streaks 1-6, 2 for 7-29, and 3 for 30+", () => {
      expect(getPointsForStreak(0)).toBe(0);
      expect(getPointsForStreak(1)).toBe(1);
      expect(getPointsForStreak(6)).toBe(1);
      expect(getPointsForStreak(7)).toBe(2);
      expect(getPointsForStreak(29)).toBe(2);
      expect(getPointsForStreak(30)).toBe(3);
      expect(getPointsForStreak(60)).toBe(3);
    });
  });

  describe("calculateGrowthPoints", () => {
    it("transitions point multipliers at streak 7 and 30", () => {
      const habit = makeHabit({ startDate: "2026-01-01" });

      // Days 1..6 => 6 * 1 = 6
      const sixDays = makeDailyCompletions("2026-01-01", 6);
      expect(calculateGrowthPoints(habit, sixDays, "2026-01-06")).toBe(6);

      // Day 7 => +2 => 8
      const sevenDays = makeDailyCompletions("2026-01-01", 7);
      expect(calculateGrowthPoints(habit, sevenDays, "2026-01-07")).toBe(8);

      // Days 1..29 => 6*1 + 23*2 = 52
      const twentyNineDays = makeDailyCompletions("2026-01-01", 29);
      expect(calculateGrowthPoints(habit, twentyNineDays, "2026-01-29")).toBe(52);

      // Day 30 => +3 => 55
      const thirtyDays = makeDailyCompletions("2026-01-01", 30);
      expect(calculateGrowthPoints(habit, thirtyDays, "2026-01-30")).toBe(55);
    });

    it("resets multiplier after a streak break without losing prior points", () => {
      const habit = makeHabit({ startDate: "2026-01-01" });
      // 7-day run (8 pts), miss Jan 8, resume Jan 9-10 (1 + 1 = 2 pts) => 10 pts
      const completions = [
        ...makeDailyCompletions("2026-01-01", 7),
        ...makeDailyCompletions("2026-01-09", 2),
      ];

      expect(calculateGrowthPoints(habit, completions, "2026-01-10")).toBe(10);
      // Points do not drop later even if the user misses many days
      expect(calculateGrowthPoints(habit, completions, "2026-02-20")).toBe(10);
    });

    it("ignores completions on unscheduled days after a retroactive schedule change", () => {
      // 2026-03-09 Mon, 2026-03-10 Tue (unscheduled), 2026-03-11 Wed
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      const completions = makeDailyCompletions("2026-03-09", 3);

      expect(calculateGrowthPoints(habit, completions, "2026-03-11")).toBe(2);
    });
  });

  describe("getStageThresholds and getGrowthStage", () => {
    it("applies rarity multipliers rounded up", () => {
      expect(getStageThresholds("common")).toEqual({
        seed: 0,
        sprout: 3,
        leafy: 10,
        blooming: 25,
      });
      expect(getStageThresholds("rare")).toEqual({
        seed: 0,
        sprout: 5,
        leafy: 15,
        blooming: 38,
      });
      expect(getStageThresholds("epic")).toEqual({
        seed: 0,
        sprout: 6,
        leafy: 20,
        blooming: 50,
      });
    });

    it("maps exact boundary points to growth stages for all rarities", () => {
      // common
      expect(getGrowthStage(0, "common")).toBe("seed");
      expect(getGrowthStage(2, "common")).toBe("seed");
      expect(getGrowthStage(3, "common")).toBe("sprout");
      expect(getGrowthStage(9, "common")).toBe("sprout");
      expect(getGrowthStage(10, "common")).toBe("leafy");
      expect(getGrowthStage(24, "common")).toBe("leafy");
      expect(getGrowthStage(25, "common")).toBe("blooming");

      // rare (ceil: 5, 15, 38)
      expect(getGrowthStage(4, "rare")).toBe("seed");
      expect(getGrowthStage(5, "rare")).toBe("sprout");
      expect(getGrowthStage(14, "rare")).toBe("sprout");
      expect(getGrowthStage(15, "rare")).toBe("leafy");
      expect(getGrowthStage(37, "rare")).toBe("leafy");
      expect(getGrowthStage(38, "rare")).toBe("blooming");

      // epic (x2: 6, 20, 50)
      expect(getGrowthStage(5, "epic")).toBe("seed");
      expect(getGrowthStage(6, "epic")).toBe("sprout");
      expect(getGrowthStage(19, "epic")).toBe("sprout");
      expect(getGrowthStage(20, "epic")).toBe("leafy");
      expect(getGrowthStage(49, "epic")).toBe("leafy");
      expect(getGrowthStage(50, "epic")).toBe("blooming");
    });

    it("computes remaining points to the next stage", () => {
      const habit = makeHabit({ startDate: "2026-01-01" });
      const progress = calculateGrowthProgress(
        habit,
        makeDailyCompletions("2026-01-01", 3),
        "common",
        "2026-01-03",
      );
      expect(progress).toEqual({
        points: 3,
        stage: "sprout",
        nextStage: "leafy",
        pointsToNextStage: 7,
        thresholds: { seed: 0, sprout: 3, leafy: 10, blooming: 25 },
      });

      const maxed = calculateGrowthProgress(
        habit,
        makeDailyCompletions("2026-01-01", 16),
        "common",
        "2026-01-16",
      );
      // 6*1 + 10*2 = 26 >= 25
      expect(maxed.stage).toBe("blooming");
      expect(maxed.nextStage).toBeNull();
      expect(maxed.pointsToNextStage).toBe(0);
    });
  });
});
