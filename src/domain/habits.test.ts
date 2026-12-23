import { describe, expect, it } from "vitest";
import {
  applyCompletionChange,
  archiveHabitRecord,
  createHabitRecord,
  mergeSettings,
  normalizeHabitName,
  normalizeSchedule,
  updateHabitRecord,
} from "./habits";
import { DomainValidationError } from "./schedule";
import type { Habit, PlantId, StoredData } from "./types";

function makeBaseData(overrides: Partial<StoredData> = {}): StoredData {
  return {
    schemaVersion: 1,
    habits: [],
    completions: [],
    settings: {
      timezone: "UTC",
      theme: "system",
      seenUnlocks: [],
    },
    ...overrides,
  };
}

describe("domain habit rules", () => {
  it("normalizes habit names and schedules and rejects invalid inputs", () => {
    expect(normalizeHabitName("  Drink water  ")).toBe("Drink water");
    expect(() => normalizeHabitName("   ")).toThrow(/required/i);
    expect(() => normalizeHabitName("a".repeat(61))).toThrow(/60 characters/i);

    expect(normalizeSchedule({ type: "daily" })).toEqual({ type: "daily" });
    expect(normalizeSchedule({ type: "weekdays", days: [5, 1, 3, 1] })).toEqual({
      type: "weekdays",
      days: [1, 3, 5],
    });
    expect(() => normalizeSchedule({ type: "weekdays", days: [] })).toThrow(
      /at least one day/i,
    );
    expect(() =>
      normalizeSchedule({ type: "weekdays", days: [9 as unknown as 1] }),
    ).toThrow(/between 1/i);
  });

  it("creates, updates, and archives habits while enforcing plant unlock eligibility", () => {
    const empty = makeBaseData();

    expect(() =>
      createHabitRecord(
        empty,
        {
          name: "Run",
          plantId: "lavender",
          schedule: { type: "daily" },
          startDate: "2026-03-10",
        },
        "2026-03-10",
        () => ({ id: "h-1", createdAt: "2026-03-10T08:00:00.000Z" }),
      ),
    ).toThrow(/not unlocked/i);

    expect(() =>
      createHabitRecord(
        empty,
        {
          name: "Run",
          plantId: "oak" as PlantId,
          schedule: { type: "daily" },
          startDate: "2026-03-10",
        },
        "2026-03-10",
        () => ({ id: "h-1", createdAt: "2026-03-10T08:00:00.000Z" }),
      ),
    ).toThrow(/unknown plant/i);

    expect(() =>
      createHabitRecord(
        empty,
        {
          name: "Run",
          plantId: "sunflower",
          schedule: { type: "daily" },
          startDate: "2026-02-30",
        },
        "2026-03-10",
        () => ({ id: "h-1", createdAt: "2026-03-10T08:00:00.000Z" }),
      ),
    ).toThrow(/Invalid date/i);

    const created = createHabitRecord(
      empty,
      {
        name: "  Drink water  ",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
      () => ({ id: "h-1", createdAt: "2026-03-10T08:00:00.000Z" }),
    );
    expect(created.habit.name).toBe("Drink water");
    expect(created.habits).toHaveLength(1);

    const withLockedCurrent: Habit = { ...created.habit, plantId: "lavender" };
    // Retaining existing plant when editing name is allowed even if lavender isn't currently unlocked
    const keptPlant = updateHabitRecord(
      makeBaseData({ habits: [withLockedCurrent] }),
      "h-1",
      { name: "Hydrate" },
      "2026-03-10",
    );
    expect(keptPlant.habit.plantId).toBe("lavender");
    expect(keptPlant.habit.name).toBe("Hydrate");

    // Switching to another locked plant is rejected
    expect(() =>
      updateHabitRecord(
        makeBaseData({ habits: [withLockedCurrent] }),
        "h-1",
        { plantId: "rose" },
        "2026-03-10",
      ),
    ).toThrow(/not unlocked/i);

    expect(() =>
      updateHabitRecord(empty, "missing", { name: "X" }, "2026-03-10"),
    ).toThrow(/was not found/i);

    // Archiving sets timestamp once and is idempotent on repeated calls
    const archivedOnce = archiveHabitRecord(
      created.habits,
      "h-1",
      "2026-03-10T09:00:00.000Z",
    );
    expect(archivedOnce.habit.archivedAt).toBe("2026-03-10T09:00:00.000Z");

    const archivedTwice = archiveHabitRecord(
      archivedOnce.habits,
      "h-1",
      "2026-03-11T09:00:00.000Z",
    );
    expect(archivedTwice.habit.archivedAt).toBe("2026-03-10T09:00:00.000Z");

    expect(() =>
      archiveHabitRecord(created.habits, "missing", "2026-03-10T09:00:00.000Z"),
    ).toThrow(/was not found/i);
  });

  it("applies completion changes with schedule/backfill validation and merges settings", () => {
    const habit: Habit = {
      id: "h-1",
      name: "Read",
      plantId: "daisy",
      schedule: { type: "daily" },
      startDate: "2026-03-08",
      archivedAt: null,
      createdAt: "2026-03-08T08:00:00.000Z",
    };
    const data = makeBaseData({ habits: [habit] });

    const added = applyCompletionChange(
      data,
      "h-1",
      "2026-03-10",
      true,
      "2026-03-10",
      () => ({
        id: "c-1",
        habitId: "h-1",
        date: "2026-03-10",
        createdAt: "2026-03-10T08:00:00.000Z",
      }),
    );
    expect(added.completions).toHaveLength(1);

    const removed = applyCompletionChange(
      added,
      "h-1",
      "2026-03-10",
      false,
      "2026-03-10",
      () => {
        throw new Error("should not create");
      },
    );
    expect(removed.completions).toHaveLength(0);

    expect(() =>
      applyCompletionChange(data, "h-1", "2026-03-08", true, "2026-03-10", () => ({
        id: "c-old",
        habitId: "h-1",
        date: "2026-03-08",
        createdAt: "2026-03-10T08:00:00.000Z",
      })),
    ).toThrow(DomainValidationError);

    expect(() =>
      applyCompletionChange(data, "missing", "2026-03-10", true, "2026-03-10", () => ({
        id: "c-x",
        habitId: "missing",
        date: "2026-03-10",
        createdAt: "2026-03-10T08:00:00.000Z",
      })),
    ).toThrow(/was not found/i);

    const merged = mergeSettings(data.settings, {
      timezone: "Asia/Jakarta",
      theme: "dark",
      seenUnlocks: ["lavender", "lavender", "cactus"],
    });
    expect(merged).toEqual({
      timezone: "Asia/Jakarta",
      theme: "dark",
      seenUnlocks: ["lavender", "cactus"],
    });

    expect(() => mergeSettings(data.settings, { timezone: "Not/A_Zone" })).toThrow(
      /IANA timezone/i,
    );
    expect(() =>
      mergeSettings(data.settings, { theme: "neon" as unknown as "dark" }),
    ).toThrow(/theme/i);
  });
});
