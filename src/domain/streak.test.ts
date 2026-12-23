import { describe, expect, it } from "vitest";
import {
  calculateCurrentStreak,
  calculateLongestStreak,
  getCompletionStreaks,
} from "./streak";
import type { Completion, Habit } from "./types";

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit-1",
    name: "Read",
    plantId: "daisy",
    schedule: { type: "daily" },
    startDate: "2026-03-01",
    archivedAt: null,
    createdAt: "2026-03-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeCompletions(dates: string[], habitId = "habit-1"): Completion[] {
  return dates.map((date, index) => ({
    id: `c-${habitId}-${index}`,
    habitId,
    date,
    createdAt: `${date}T09:00:00.000Z`,
  }));
}

describe("streak calculations", () => {
  describe("calculateCurrentStreak (daily)", () => {
    it("returns 0 when there are no completions", () => {
      const habit = makeHabit();
      expect(calculateCurrentStreak(habit, [], "2026-03-10")).toBe(0);
    });

    it("returns 1 for a single completion on today", () => {
      const habit = makeHabit({ startDate: "2026-03-10" });
      const completions = makeCompletions(["2026-03-10"]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(1);
    });

    it("counts consecutive completed days including today", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions(["2026-03-08", "2026-03-09", "2026-03-10"]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(3);
    });

    it("does not break streak when today is scheduled but not yet completed", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions(["2026-03-07", "2026-03-08", "2026-03-09"]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(3);
    });

    it("breaks streak when yesterday was missed", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions(["2026-03-07", "2026-03-08"]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(0);
    });

    it("stops counting at a missed day in the middle", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions([
        "2026-03-05",
        "2026-03-06",
        // 2026-03-07 missed
        "2026-03-08",
        "2026-03-09",
        "2026-03-10",
      ]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(3);
    });

    it("does not count completions before startDate", () => {
      const habit = makeHabit({ startDate: "2026-03-09" });
      const completions = makeCompletions([
        "2026-03-07",
        "2026-03-08",
        "2026-03-09",
        "2026-03-10",
      ]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(2);
    });

    it("returns 0 when today is before startDate", () => {
      const habit = makeHabit({ startDate: "2026-03-15" });
      const completions = makeCompletions(["2026-03-10"]);
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(0);
    });

    it("ignores completions from other habits", () => {
      const habit = makeHabit({ id: "habit-1" });
      const completions = [
        ...makeCompletions(["2026-03-10"], "habit-1"),
        ...makeCompletions(["2026-03-08", "2026-03-09"], "habit-2"),
      ];
      expect(calculateCurrentStreak(habit, completions, "2026-03-10")).toBe(1);
    });
  });

  describe("calculateCurrentStreak (weekdays)", () => {
    it("skips unscheduled days without breaking or inflating streak", () => {
      // Mon/Wed/Fri: 2026-03-09 (Mon), 2026-03-11 (Wed), 2026-03-13 (Fri), 2026-03-16 (Mon)
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      const completions = makeCompletions(["2026-03-09", "2026-03-11"]);

      // On Thu 2026-03-12 (unscheduled): streak is still 2
      expect(calculateCurrentStreak(habit, completions, "2026-03-12")).toBe(2);
      // On Fri 2026-03-13 (scheduled, not yet completed): streak is still 2
      expect(calculateCurrentStreak(habit, completions, "2026-03-13")).toBe(2);
      // On Sat 2026-03-14 (Fri was missed): streak resets to 0
      expect(calculateCurrentStreak(habit, completions, "2026-03-14")).toBe(0);
    });

    it("ignores retroactive completions on days that are no longer scheduled", () => {
      // Schedule changed to Mon/Wed/Fri, but Tuesday 2026-03-10 has an old completion
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      const completions = makeCompletions(["2026-03-09", "2026-03-10", "2026-03-11"]);

      expect(calculateCurrentStreak(habit, completions, "2026-03-11")).toBe(2);
    });
  });

  describe("calculateLongestStreak and getCompletionStreaks", () => {
    it("tracks longest streak separately from current streak", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions([
        "2026-03-01",
        "2026-03-02",
        "2026-03-03",
        "2026-03-04",
        // gap on Mar 5
        "2026-03-06",
        "2026-03-07",
      ]);

      expect(calculateCurrentStreak(habit, completions, "2026-03-07")).toBe(2);
      expect(calculateLongestStreak(habit, completions, "2026-03-07")).toBe(4);
    });

    it("computes longest streak across weekday schedules and leap years", () => {
      // 2024-02-26 (Mon), 2024-02-28 (Wed), 2024-03-01 (Fri) — crosses Feb 29 (Thu)
      const habit = makeHabit({
        startDate: "2024-02-26",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      const completions = makeCompletions(["2024-02-26", "2024-02-28", "2024-03-01"]);

      expect(calculateLongestStreak(habit, completions, "2024-03-01")).toBe(3);
      expect(getCompletionStreaks(habit, completions, "2024-03-01")).toEqual([
        { date: "2024-02-26", streak: 1 },
        { date: "2024-02-28", streak: 2 },
        { date: "2024-03-01", streak: 3 },
      ]);
    });

    it("ignores completions in the future relative to today", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions([
        "2026-03-01",
        "2026-03-02",
        "2026-03-03",
        "2026-03-04",
      ]);
      expect(calculateLongestStreak(habit, completions, "2026-03-02")).toBe(2);
    });
  });
});
