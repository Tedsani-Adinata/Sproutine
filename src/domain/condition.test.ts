import { describe, expect, it } from "vitest";
import {
  calculateMissedScheduledDays,
  calculatePlantCondition,
  getPlantCondition,
} from "./condition";
import type { Completion, Habit } from "./types";

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit-1",
    name: "Meditate",
    plantId: "sunflower",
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
    createdAt: `${date}T08:00:00.000Z`,
  }));
}

describe("plant condition (wilt and recovery)", () => {
  describe("getPlantCondition thresholds", () => {
    it("maps 0-1 to healthy, 2-3 to thirsty, and 4+ to wilted", () => {
      expect(getPlantCondition(0)).toBe("healthy");
      expect(getPlantCondition(1)).toBe("healthy");
      expect(getPlantCondition(2)).toBe("thirsty");
      expect(getPlantCondition(3)).toBe("thirsty");
      expect(getPlantCondition(4)).toBe("wilted");
      expect(getPlantCondition(12)).toBe("wilted");
    });
  });

  describe("new habit with no completions (inclusive from startDate)", () => {
    const habit = makeHabit({ startDate: "2026-03-01" });

    it("stays healthy on startDate and after 1 missed day", () => {
      expect(calculateMissedScheduledDays(habit, [], "2026-03-01")).toBe(0);
      expect(calculatePlantCondition(habit, [], "2026-03-01")).toBe("healthy");

      expect(calculateMissedScheduledDays(habit, [], "2026-03-02")).toBe(1);
      expect(calculatePlantCondition(habit, [], "2026-03-02")).toBe("healthy");
    });

    it("becomes thirsty after 2 and 3 missed days and wilted at 4+", () => {
      expect(calculateMissedScheduledDays(habit, [], "2026-03-03")).toBe(2);
      expect(calculatePlantCondition(habit, [], "2026-03-03")).toBe("thirsty");

      expect(calculateMissedScheduledDays(habit, [], "2026-03-04")).toBe(3);
      expect(calculatePlantCondition(habit, [], "2026-03-04")).toBe("thirsty");

      expect(calculateMissedScheduledDays(habit, [], "2026-03-05")).toBe(4);
      expect(calculatePlantCondition(habit, [], "2026-03-05")).toBe("wilted");
    });

    it("stays healthy when today is before startDate", () => {
      expect(calculateMissedScheduledDays(habit, [], "2026-02-28")).toBe(0);
      expect(calculatePlantCondition(habit, [], "2026-02-28")).toBe("healthy");
    });
  });

  describe("habits with completion history", () => {
    it("does not count today as missed and transitions cleanly at 1/2/3/4 days", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const completions = makeCompletions(["2026-03-01"]);

      // On Mar 2, yesterday is Mar 1 (completed) -> 0 missed
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-02")).toBe(0);
      // On Mar 3, Mar 2 missed -> 1 -> healthy
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-03")).toBe(1);
      expect(calculatePlantCondition(habit, completions, "2026-03-03")).toBe("healthy");
      // On Mar 4, Mar 2 & 3 missed -> 2 -> thirsty
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-04")).toBe(2);
      expect(calculatePlantCondition(habit, completions, "2026-03-04")).toBe("thirsty");
      // On Mar 5, Mar 2, 3, 4 missed -> 3 -> thirsty
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-05")).toBe(3);
      expect(calculatePlantCondition(habit, completions, "2026-03-05")).toBe("thirsty");
      // On Mar 6, Mar 2, 3, 4, 5 missed -> 4 -> wilted
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-06")).toBe(4);
      expect(calculatePlantCondition(habit, completions, "2026-03-06")).toBe("wilted");
    });

    it("immediately recovers to healthy after a single new completion", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const wiltedHistory = makeCompletions(["2026-03-01"]);
      expect(calculatePlantCondition(habit, wiltedHistory, "2026-03-10")).toBe("wilted");

      const recoveredToday = makeCompletions(["2026-03-01", "2026-03-10"]);
      expect(calculateMissedScheduledDays(habit, recoveredToday, "2026-03-10")).toBe(0);
      expect(calculatePlantCondition(habit, recoveredToday, "2026-03-10")).toBe(
        "healthy",
      );

      const recoveredYesterday = makeCompletions(["2026-03-01", "2026-03-09"]);
      expect(calculateMissedScheduledDays(habit, recoveredYesterday, "2026-03-10")).toBe(
        0,
      );
      expect(calculatePlantCondition(habit, recoveredYesterday, "2026-03-10")).toBe(
        "healthy",
      );
    });

    it("only counts scheduled days for weekday habits", () => {
      // Mon/Wed/Fri: 2026-03-09 (Mon), 2026-03-11 (Wed), 2026-03-13 (Fri), 2026-03-16 (Mon), 2026-03-18 (Wed)
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      const completions = makeCompletions(["2026-03-09"]);

      // On Wed Mar 11: yesterday is Tue (unscheduled) -> 0 missed
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-11")).toBe(0);
      // On Thu Mar 12: missed Wed Mar 11 -> 1 -> healthy
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-12")).toBe(1);
      // On Sat Mar 14: missed Wed Mar 11, Fri Mar 13 -> 2 -> thirsty
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-14")).toBe(2);
      expect(calculatePlantCondition(habit, completions, "2026-03-14")).toBe("thirsty");
      // On Thu Mar 19: missed Wed 11, Fri 13, Mon 16, Wed 18 -> 4 -> wilted
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-19")).toBe(4);
      expect(calculatePlantCondition(habit, completions, "2026-03-19")).toBe("wilted");
    });

    it("ignores historical completions on days no longer scheduled after a schedule edit", () => {
      // Schedule changed to Mon/Wed/Fri (1,3,5).
      // Completed Mon Mar 9, plus an old Tue Mar 10 completion from before schedule edit.
      // Missed Wed Mar 11 and Fri Mar 13 -> by Sat Mar 14, 2 scheduled days missed (thirsty).
      // Even with an unscheduled Thu Mar 12 completion, Wed Mar 11 and Fri Mar 13 were still missed.
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      const completions = makeCompletions(["2026-03-09", "2026-03-12"]);

      expect(calculateMissedScheduledDays(habit, completions, "2026-03-14")).toBe(2);
      expect(calculatePlantCondition(habit, completions, "2026-03-14")).toBe("thirsty");
    });

    it("ignores completions from other habits and future dates", () => {
      const habit = makeHabit({ id: "habit-1", startDate: "2026-03-01" });
      const completions = [
        ...makeCompletions(["2026-03-05"], "habit-2"),
        ...makeCompletions(["2026-03-10"], "habit-1"),
      ];

      // On Mar 5, the Mar 10 completion is in the future so it does not prevent wilting
      expect(calculateMissedScheduledDays(habit, completions, "2026-03-05")).toBe(4);
      expect(calculatePlantCondition(habit, completions, "2026-03-05")).toBe("wilted");
    });
  });
});
