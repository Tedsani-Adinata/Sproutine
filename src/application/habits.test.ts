// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DomainValidationError } from "@/domain/schedule";
import type { StoredData } from "@/domain/types";
import {
  archiveLocalHabit,
  createLocalHabit,
  createLocalHabitRepository,
  exportLocalDataJson,
  importLocalDataJson,
  resetLocalData,
  setLocalCompletion,
  updateLocalHabit,
  updateLocalSettings,
} from "./habits";
import type { LoadDataResult, LocalHabitStore } from "./ports/habit-repository";

function createInMemoryHabitStore(initialTimezone = "Asia/Jakarta"): LocalHabitStore & {
  getSnapshot: () => StoredData;
} {
  let state: StoredData = {
    schemaVersion: 1,
    habits: [],
    completions: [],
    settings: {
      timezone: initialTimezone,
      theme: "system",
      seenUnlocks: [],
    },
  };

  return {
    getSnapshot: () => structuredClone(state),
    async loadData(): Promise<LoadDataResult> {
      return { status: "ok", data: structuredClone(state) };
    },
    async saveData(data: StoredData): Promise<void> {
      state = structuredClone(data);
    },
    parseImportJson(rawJson: string): StoredData {
      const parsed = JSON.parse(rawJson) as StoredData;
      if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.habits)) {
        throw new Error("Invalid stored data.");
      }
      return parsed;
    },
    async resetData(timezone: string): Promise<StoredData> {
      state = {
        schemaVersion: 1,
        habits: [],
        completions: [],
        settings: {
          timezone,
          theme: "system",
          seenUnlocks: [],
        },
      };
      return structuredClone(state);
    },
  };
}

describe("local habit application use cases (in-memory, no browser)", () => {
  it("runs create, update, archive, and completion use cases without localStorage", async () => {
    let counter = 0;
    const deps = {
      createId: () => `id-${++counter}`,
      nowIso: () => "2026-03-10T08:00:00.000Z",
    };
    const store = createInMemoryHabitStore("Asia/Jakarta");

    // Rejects locked species on create
    await expect(
      createLocalHabit(
        store,
        {
          name: "Run",
          plantId: "lavender",
          schedule: { type: "daily" },
          startDate: "2026-03-10",
        },
        "2026-03-10",
        deps,
      ),
    ).rejects.toThrow(/not unlocked/i);

    const created = await createLocalHabit(
      store,
      {
        name: "  Drink water  ",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-08",
      },
      "2026-03-10",
      deps,
    );
    expect(created).toEqual({
      id: "id-1",
      name: "Drink water",
      plantId: "sunflower",
      schedule: { type: "daily" },
      startDate: "2026-03-08",
      archivedAt: null,
      createdAt: "2026-03-10T08:00:00.000Z",
    });

    const updated = await updateLocalHabit(
      store,
      created.id,
      {
        name: "Hydrate",
        plantId: "daisy",
        schedule: { type: "weekdays", days: [5, 1, 2] },
      },
      "2026-03-10",
    );
    expect(updated.name).toBe("Hydrate");
    expect(updated.plantId).toBe("daisy");
    expect(updated.schedule).toEqual({ type: "weekdays", days: [1, 2, 5] });

    // Tuesday 2026-03-10 is weekday 2 -> allowed; idempotent on repeat
    const afterCheck = await setLocalCompletion(
      store,
      created.id,
      "2026-03-10",
      true,
      "2026-03-10",
      deps,
    );
    expect(afterCheck.completions).toHaveLength(1);

    const afterRepeat = await setLocalCompletion(
      store,
      created.id,
      "2026-03-10",
      true,
      "2026-03-10",
      deps,
    );
    expect(afterRepeat.completions).toHaveLength(1);

    // 2 days ago rejected by domain backfill window
    await expect(
      setLocalCompletion(store, created.id, "2026-03-08", true, "2026-03-10", deps),
    ).rejects.toThrow(DomainValidationError);

    // Archiving prevents subsequent completions while keeping history
    const archived = await archiveLocalHabit(store, created.id, deps);
    expect(archived.archivedAt).toBe("2026-03-10T08:00:00.000Z");

    await expect(
      setLocalCompletion(store, created.id, "2026-03-10", false, "2026-03-10", deps),
    ).rejects.toThrow(DomainValidationError);
    expect(store.getSnapshot().completions).toHaveLength(1);
  });

  it("supports settings, export, import, reset, and HabitRepository facade in memory", async () => {
    let counter = 0;
    const store = createInMemoryHabitStore("UTC");
    const repo = createLocalHabitRepository(store, {
      createId: () => `id-${++counter}`,
      nowIso: () => "2026-03-10T08:00:00.000Z",
    });

    const habit = await repo.createHabit(
      {
        name: "Walk",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
    );
    await repo.setCompletion(habit.id, "2026-03-10", true, "2026-03-10");
    const settings = await updateLocalSettings(store, {
      theme: "dark",
      timezone: "Asia/Jakarta",
      seenUnlocks: ["lavender"],
    });
    expect(settings).toEqual({
      theme: "dark",
      timezone: "Asia/Jakarta",
      seenUnlocks: ["lavender"],
    });

    const exported = await exportLocalDataJson(store);
    await resetLocalData(store, "UTC");
    expect(store.getSnapshot().habits).toEqual([]);

    const imported = await importLocalDataJson(store, exported);
    expect(imported.habits).toHaveLength(1);
    expect(imported.completions).toHaveLength(1);
    expect(imported.settings.timezone).toBe("Asia/Jakarta");
  });
});
