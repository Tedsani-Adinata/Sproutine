import { describe, expect, it } from "vitest";
import {
  createDefaultStoredData,
  CURRENT_SCHEMA_VERSION,
  habitNameSchema,
  migrateStoredData,
  scheduleSchema,
  StorageSchemaError,
} from "./schema";

describe("storage schemas and migrations", () => {
  it("validates habit names (trimmed 1-60 chars)", () => {
    expect(habitNameSchema.parse("  Drink water  ")).toBe("Drink water");
    expect(() => habitNameSchema.parse("   ")).toThrow();
    expect(() => habitNameSchema.parse("")).toThrow();
    expect(() => habitNameSchema.parse("a".repeat(61))).toThrow();
    expect(habitNameSchema.parse("a".repeat(60))).toHaveLength(60);
  });

  it("validates schedules and deduplicates/sorts weekdays", () => {
    expect(scheduleSchema.parse({ type: "daily" })).toEqual({ type: "daily" });
    expect(scheduleSchema.parse({ type: "weekdays", days: [5, 1, 3, 1] })).toEqual({
      type: "weekdays",
      days: [1, 3, 5],
    });
    expect(() => scheduleSchema.parse({ type: "weekdays", days: [] })).toThrow();
    expect(() => scheduleSchema.parse({ type: "weekdays", days: [0] })).toThrow();
    expect(() => scheduleSchema.parse({ type: "weekdays", days: [8] })).toThrow();
  });

  it("creates valid default stored data at the current schema version", () => {
    const data = createDefaultStoredData("Asia/Jakarta");
    expect(data).toEqual({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      habits: [],
      completions: [],
      settings: {
        timezone: "Asia/Jakarta",
        theme: "system",
        seenUnlocks: [],
      },
    });
  });

  it("migrates legacy v0 payloads (missing schemaVersion and defaults) to v1", () => {
    const legacyPayload = {
      habits: [
        {
          id: "h-1",
          name: "Read",
          plantId: "daisy",
          schedule: { type: "daily" },
          startDate: "2026-03-01",
          createdAt: "2026-03-01T00:00:00.000Z",
        },
      ],
      completions: [
        {
          id: "c-1",
          habitId: "h-1",
          date: "2026-03-01",
          createdAt: "2026-03-01T09:00:00.000Z",
        },
      ],
    };

    const migrated = migrateStoredData(legacyPayload, "Asia/Jakarta");
    expect(migrated.schemaVersion).toBe(1);
    expect(migrated.habits[0]?.archivedAt).toBeNull();
    expect(migrated.settings).toEqual({
      timezone: "Asia/Jakarta",
      theme: "system",
      seenUnlocks: [],
    });
  });

  it("rejects empty objects and malformed unversioned payloads instead of resetting them", () => {
    expect(() => migrateStoredData({})).toThrow(StorageSchemaError);
    expect(() => migrateStoredData({ habits: "corrupted", completions: [] })).toThrow(
      StorageSchemaError,
    );
    expect(() => migrateStoredData({ habits: [], completions: "corrupted" })).toThrow(
      StorageSchemaError,
    );
    expect(() =>
      migrateStoredData({ habits: [], completions: [], settings: "bad" }),
    ).toThrow(StorageSchemaError);
  });

  it("rejects unsupported future schema versions and duplicate completions", () => {
    expect(() =>
      migrateStoredData({
        schemaVersion: 99,
        habits: [],
        completions: [],
        settings: { timezone: "UTC", theme: "system", seenUnlocks: [] },
      }),
    ).toThrow(StorageSchemaError);

    expect(() =>
      migrateStoredData({
        schemaVersion: 1,
        habits: [
          {
            id: "h-1",
            name: "Water",
            plantId: "sunflower",
            schedule: { type: "daily" },
            startDate: "2026-03-01",
            archivedAt: null,
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        ],
        completions: [
          {
            id: "c-1",
            habitId: "h-1",
            date: "2026-03-01",
            createdAt: "2026-03-01T08:00:00.000Z",
          },
          {
            id: "c-2",
            habitId: "h-1",
            date: "2026-03-01",
            createdAt: "2026-03-01T09:00:00.000Z",
          },
        ],
        settings: { timezone: "UTC", theme: "system", seenUnlocks: [] },
      }),
    ).toThrow(StorageSchemaError);
  });

  it("rejects invalid dates and unknown plant IDs", () => {
    expect(() =>
      migrateStoredData({
        schemaVersion: 1,
        habits: [
          {
            id: "h-1",
            name: "Walk",
            plantId: "oak_tree",
            schedule: { type: "daily" },
            startDate: "2025-02-29",
            archivedAt: null,
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        ],
        completions: [],
        settings: { timezone: "UTC", theme: "system", seenUnlocks: [] },
      }),
    ).toThrow(StorageSchemaError);
  });
});
