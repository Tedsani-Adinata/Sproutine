import { describe, expect, it } from "vitest";
import {
  countScheduledDatesInRange,
  DomainValidationError,
  getPreviousScheduledDate,
  isScheduledOnDate,
  isWithinBackfillWindow,
  recordCompletion,
  removeCompletion,
  validateCompletionMutation,
} from "./schedule";
import type { Completion, Habit } from "./types";

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit-1",
    name: "Drink water",
    plantId: "sunflower",
    schedule: { type: "daily" },
    startDate: "2026-03-01",
    archivedAt: null,
    createdAt: "2026-03-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeCompletion(habitId: string, date: string, id = `c-${date}`): Completion {
  return {
    id,
    habitId,
    date,
    createdAt: `${date}T08:00:00.000Z`,
  };
}

describe("schedule and completion rules", () => {
  describe("isScheduledOnDate", () => {
    it("matches daily schedules on or after startDate and rejects earlier dates", () => {
      const habit = makeHabit({ startDate: "2026-03-10" });
      expect(isScheduledOnDate(habit, "2026-03-09")).toBe(false);
      expect(isScheduledOnDate(habit, "2026-03-10")).toBe(true);
      expect(isScheduledOnDate(habit, "2026-03-15")).toBe(true);
    });

    it("matches weekday schedules using ISO weekdays (1=Mon..7=Sun)", () => {
      // 2026-03-09 is Monday (1), 2026-03-11 is Wednesday (3), 2026-03-15 is Sunday (7)
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });

      expect(isScheduledOnDate(habit, "2026-03-08")).toBe(false); // before startDate
      expect(isScheduledOnDate(habit, "2026-03-09")).toBe(true); // Mon
      expect(isScheduledOnDate(habit, "2026-03-10")).toBe(false); // Tue
      expect(isScheduledOnDate(habit, "2026-03-11")).toBe(true); // Wed
      expect(isScheduledOnDate(habit, "2026-03-13")).toBe(true); // Fri
      expect(isScheduledOnDate(habit, "2026-03-15")).toBe(false); // Sun
    });

    it("returns false when weekdays array is empty", () => {
      const habit = makeHabit({ schedule: { type: "weekdays", days: [] } });
      expect(isScheduledOnDate(habit, "2026-03-10")).toBe(false);
    });
  });

  describe("isWithinBackfillWindow", () => {
    it("allows today and yesterday only", () => {
      expect(isWithinBackfillWindow("2026-03-10", "2026-03-10")).toBe(true);
      expect(isWithinBackfillWindow("2026-03-09", "2026-03-10")).toBe(true);
      expect(isWithinBackfillWindow("2026-03-08", "2026-03-10")).toBe(false);
      expect(isWithinBackfillWindow("2026-03-11", "2026-03-10")).toBe(false);
    });

    it("handles month and leap-day boundaries for yesterday", () => {
      expect(isWithinBackfillWindow("2024-02-29", "2024-03-01")).toBe(true);
      expect(isWithinBackfillWindow("2024-02-28", "2024-03-01")).toBe(false);
    });
  });

  describe("validateCompletionMutation", () => {
    it("accepts scheduled today and yesterday for active habits", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      expect(validateCompletionMutation(habit, "2026-03-10", "2026-03-10")).toEqual({
        ok: true,
      });
      expect(validateCompletionMutation(habit, "2026-03-09", "2026-03-10")).toEqual({
        ok: true,
      });
    });

    it("rejects archived habits", () => {
      const habit = makeHabit({ archivedAt: "2026-03-05T10:00:00.000Z" });
      const result = validateCompletionMutation(habit, "2026-03-10", "2026-03-10");
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("ARCHIVED_HABIT");
      }
    });

    it("rejects dates outside the 1-day backfill window", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const tooOld = validateCompletionMutation(habit, "2026-03-08", "2026-03-10");
      const future = validateCompletionMutation(habit, "2026-03-11", "2026-03-10");

      expect(tooOld.ok).toBe(false);
      if (!tooOld.ok) expect(tooOld.code).toBe("OUTSIDE_BACKFILL_WINDOW");
      expect(future.ok).toBe(false);
      if (!future.ok) expect(future.code).toBe("OUTSIDE_BACKFILL_WINDOW");
    });

    it("rejects unscheduled days and dates before startDate", () => {
      const habit = makeHabit({
        startDate: "2026-03-10",
        schedule: { type: "weekdays", days: [2, 4] }, // Tue, Thu
      });
      // 2026-03-09 is yesterday, before startDate
      const beforeStart = validateCompletionMutation(habit, "2026-03-09", "2026-03-10");
      expect(beforeStart.ok).toBe(false);
      if (!beforeStart.ok) expect(beforeStart.code).toBe("NOT_SCHEDULED_DAY");

      // 2026-03-11 is Wednesday (not scheduled)
      const unscheduled = validateCompletionMutation(habit, "2026-03-11", "2026-03-11");
      expect(unscheduled.ok).toBe(false);
      if (!unscheduled.ok) expect(unscheduled.code).toBe("NOT_SCHEDULED_DAY");
    });
  });

  describe("getPreviousScheduledDate", () => {
    it("steps back one day for daily schedules until startDate", () => {
      const habit = makeHabit({ startDate: "2026-03-09" });
      expect(getPreviousScheduledDate(habit, "2026-03-11")).toBe("2026-03-10");
      expect(getPreviousScheduledDate(habit, "2026-03-10")).toBe("2026-03-09");
      expect(getPreviousScheduledDate(habit, "2026-03-09")).toBeNull();
    });

    it("skips unscheduled weekdays across week boundaries", () => {
      // Mon/Wed/Fri; 2026-03-09 is Mon, 2026-03-13 is Fri, 2026-03-16 is Mon
      const habit = makeHabit({
        startDate: "2026-03-09",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      expect(getPreviousScheduledDate(habit, "2026-03-16")).toBe("2026-03-13");
      expect(getPreviousScheduledDate(habit, "2026-03-13")).toBe("2026-03-11");
      expect(getPreviousScheduledDate(habit, "2026-03-11")).toBe("2026-03-09");
      expect(getPreviousScheduledDate(habit, "2026-03-09")).toBeNull();
    });
  });

  describe("countScheduledDatesInRange", () => {
    it("counts daily scheduled days clamped to startDate", () => {
      const habit = makeHabit({ startDate: "2026-03-05" });
      expect(countScheduledDatesInRange(habit, "2026-03-01", "2026-03-07")).toBe(3);
      expect(countScheduledDatesInRange(habit, "2026-03-08", "2026-03-07")).toBe(0);
    });

    it("counts weekday scheduled days accurately over multi-week ranges", () => {
      // 2026-03-09 (Mon) to 2026-03-22 (Sun) = 2 full weeks, Mon/Wed/Fri = 6 days
      const habit = makeHabit({
        startDate: "2026-03-01",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      });
      expect(countScheduledDatesInRange(habit, "2026-03-09", "2026-03-22")).toBe(6);
      // Mon Mar 9 to Thu Mar 12 -> Mon, Wed = 2 days
      expect(countScheduledDatesInRange(habit, "2026-03-09", "2026-03-12")).toBe(2);
    });
  });

  describe("recordCompletion and removeCompletion", () => {
    it("is idempotent when recording an already completed habit/date", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const existing = makeCompletion(habit.id, "2026-03-10", "c-existing");
      const first = recordCompletion([existing], habit, "2026-03-10", "2026-03-10", () =>
        makeCompletion(habit.id, "2026-03-10", "c-duplicate"),
      );

      expect(first).toHaveLength(1);
      expect(first[0]?.id).toBe("c-existing");
    });

    it("adds a completion for valid scheduled date within backfill window", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const result = recordCompletion([], habit, "2026-03-09", "2026-03-10", () =>
        makeCompletion(habit.id, "2026-03-09", "c-new"),
      );

      expect(result).toHaveLength(1);
      expect(result[0]?.date).toBe("2026-03-09");
    });

    it("throws DomainValidationError when recording outside rules", () => {
      const habit = makeHabit({
        startDate: "2026-03-01",
        schedule: { type: "weekdays", days: [1] }, // Mondays only
      });

      // 2026-03-10 is Tuesday
      expect(() =>
        recordCompletion([], habit, "2026-03-10", "2026-03-10", () =>
          makeCompletion(habit.id, "2026-03-10"),
        ),
      ).toThrow(DomainValidationError);

      // 2026-03-02 is Monday, outside backfill window on 2026-03-10
      expect(() =>
        recordCompletion([], habit, "2026-03-02", "2026-03-10", () =>
          makeCompletion(habit.id, "2026-03-02"),
        ),
      ).toThrow(DomainValidationError);
    });

    it("removes an existing completion and stays idempotent if already absent", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const c1 = makeCompletion(habit.id, "2026-03-10");
      const cOther = makeCompletion("habit-2", "2026-03-10", "c-other");

      const afterRemove = removeCompletion(
        [c1, cOther],
        habit,
        "2026-03-10",
        "2026-03-10",
      );
      expect(afterRemove).toEqual([cOther]);

      const afterSecondRemove = removeCompletion(
        afterRemove,
        habit,
        "2026-03-10",
        "2026-03-10",
      );
      expect(afterSecondRemove).toEqual([cOther]);
    });

    it("rejects removing a completion outside the backfill window", () => {
      const habit = makeHabit({ startDate: "2026-03-01" });
      const old = makeCompletion(habit.id, "2026-03-05");
      expect(() => removeCompletion([old], habit, "2026-03-05", "2026-03-10")).toThrow(
        DomainValidationError,
      );
    });
  });
});
