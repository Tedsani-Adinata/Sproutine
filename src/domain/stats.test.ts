import { describe, expect, it } from "vitest";
import { addDaysToLocalDate, getIsoWeekday } from "@/shared/date";
import {
  buildContributionHeatmap,
  calculateCompletionRate,
  calculateStreakSummary,
  getHeatmapLevel,
} from "./stats";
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

function makeCompletions(habitId: string, dates: string[]): Completion[] {
  return dates.map((date, idx) => ({
    id: `c-${habitId}-${idx}`,
    habitId,
    date,
    createdAt: `${date}T08:00:00.000Z`,
  }));
}

describe("stats domain logic", () => {
  describe("calculateCompletionRate", () => {
    it("returns 0% when there are no active habits or scheduled days", () => {
      expect(calculateCompletionRate([], [], 7, "2026-03-10")).toEqual({
        completed: 0,
        scheduled: 0,
        percentage: 0,
      });

      const futureHabit = makeHabit("h1", { startDate: "2026-03-20" });
      expect(calculateCompletionRate([futureHabit], [], 7, "2026-03-10")).toEqual({
        completed: 0,
        scheduled: 0,
        percentage: 0,
      });
    });

    it("computes rolling 7-day and 30-day rates respecting startDate and schedules", () => {
      // Today = 2026-03-10 (Tuesday)
      // 7-day window: 2026-03-04 .. 2026-03-10
      const dailyHabit = makeHabit("h-daily", { startDate: "2026-03-06" }); // 5 scheduled days (Mar 6..10)
      const weekdayHabit = makeHabit("h-mwf", {
        startDate: "2026-01-01",
        schedule: { type: "weekdays", days: [1, 3, 5] }, // Mar 4 (Wed), Mar 6 (Fri), Mar 9 (Mon) = 3 days
      });
      const archivedHabit = makeHabit("h-arch", {
        startDate: "2026-01-01",
        archivedAt: "2026-03-01T00:00:00.000Z",
      });

      const completions = [
        // 3 valid completions for dailyHabit in window (plus 1 before startDate ignored)
        ...makeCompletions("h-daily", [
          "2026-03-05",
          "2026-03-06",
          "2026-03-08",
          "2026-03-10",
        ]),
        // 2 valid completions for weekdayHabit (plus 1 unscheduled Tue Mar 10 ignored)
        ...makeCompletions("h-mwf", ["2026-03-04", "2026-03-09", "2026-03-10"]),
        // Archived habit completions excluded from active completion rate
        ...makeCompletions("h-arch", ["2026-03-10"]),
      ];

      // Total scheduled = 5 + 3 = 8, completed = 3 + 2 = 5 -> round(5/8 * 100) = 63%
      expect(
        calculateCompletionRate(
          [dailyHabit, weekdayHabit, archivedHabit],
          completions,
          7,
          "2026-03-10",
        ),
      ).toEqual({
        completed: 5,
        scheduled: 8,
        percentage: 63,
      });
    });

    it("computes 30-day rolling completion rate across month boundaries", () => {
      const habit = makeHabit("h1", { startDate: "2026-01-01" });
      const dates = Array.from({ length: 15 }, (_, idx) =>
        addDaysToLocalDate("2026-03-10", -idx),
      );
      const completions = makeCompletions("h1", dates);

      expect(calculateCompletionRate([habit], completions, 30, "2026-03-10")).toEqual({
        completed: 15,
        scheduled: 30,
        percentage: 50,
      });
    });
  });

  describe("calculateStreakSummary", () => {
    it("summarizes active counts, best current streak, longest streak across all habits, and total completions", () => {
      const activeA = makeHabit("a", { startDate: "2026-03-01" });
      const activeB = makeHabit("b", { startDate: "2026-03-01" });
      const archived = makeHabit("c", {
        startDate: "2026-02-01",
        archivedAt: "2026-02-20T00:00:00.000Z",
      });

      const completions = [
        // activeA: current streak 3 (Mar 8, 9, 10)
        ...makeCompletions("a", ["2026-03-08", "2026-03-09", "2026-03-10"]),
        // activeB: streak broken (only Mar 5)
        ...makeCompletions("b", ["2026-03-05"]),
        // archived: had 5-day streak in Feb
        ...makeCompletions("c", [
          "2026-02-01",
          "2026-02-02",
          "2026-02-03",
          "2026-02-04",
          "2026-02-05",
        ]),
      ];

      expect(
        calculateStreakSummary([activeA, activeB, archived], completions, "2026-03-10"),
      ).toEqual({
        activeHabitCount: 2,
        activeStreaksCount: 1,
        bestCurrentStreak: 3,
        longestStreakAny: 5,
        totalCompletions: 9,
      });
    });
  });

  describe("getHeatmapLevel and buildContributionHeatmap", () => {
    it("maps completion ratios and counts cleanly to levels 0-4 including exact thirds", () => {
      expect(getHeatmapLevel(0, 4)).toBe(0);
      expect(getHeatmapLevel(1, 4)).toBe(1); // 25%
      expect(getHeatmapLevel(2, 4)).toBe(2); // 50%
      expect(getHeatmapLevel(3, 4)).toBe(3); // 75%
      expect(getHeatmapLevel(4, 4)).toBe(4); // 100%
      expect(getHeatmapLevel(1, 3)).toBe(2); // 33.3% -> level 2
      expect(getHeatmapLevel(2, 3)).toBe(3); // 66.7% -> level 3
      expect(getHeatmapLevel(3, 3)).toBe(4); // 100% -> level 4
      expect(getHeatmapLevel(2, 0)).toBe(2); // historical archived day fallback
      expect(getHeatmapLevel(6, 0)).toBe(4);
    });

    it("builds a 53-week ISO Monday-to-Sunday grid ending on the week of today", () => {
      // 2026-03-10 is Tuesday (ISO weekday 2)
      const h1 = makeHabit("h1", { startDate: "2025-01-01" });
      const h2 = makeHabit("h2", { startDate: "2025-01-01" });
      const completions = [
        ...makeCompletions("h1", ["2026-03-09", "2026-03-10"]),
        ...makeCompletions("h2", ["2026-03-10"]),
      ];

      const weeks = buildContributionHeatmap([h1, h2], completions, "2026-03-10");
      expect(weeks).toHaveLength(53);

      for (const week of weeks) {
        expect(week.days).toHaveLength(7);
        expect(getIsoWeekday(week.days[0]!.date)).toBe(1); // Monday
        expect(getIsoWeekday(week.days[6]!.date)).toBe(7); // Sunday
      }

      const lastWeek = weeks[weeks.length - 1]!;
      // Monday 2026-03-09: 1 of 2 -> level 2
      expect(lastWeek.days[0]).toEqual({
        date: "2026-03-09",
        completedCount: 1,
        scheduledCount: 2,
        level: 2,
        isFuture: false,
      });
      // Tuesday 2026-03-10 (today): 2 of 2 -> level 4
      expect(lastWeek.days[1]).toEqual({
        date: "2026-03-10",
        completedCount: 2,
        scheduledCount: 2,
        level: 4,
        isFuture: false,
      });
      // Wednesday 2026-03-11: future day
      expect(lastWeek.days[2]).toMatchObject({
        date: "2026-03-11",
        completedCount: 0,
        level: 0,
        isFuture: true,
      });
    });
  });
});
