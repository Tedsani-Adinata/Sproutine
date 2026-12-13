import { beforeEach, describe, expect, it } from "vitest";
import { DomainValidationError } from "@/lib/domain/schedule";
import { LocalHabitRepository, STORAGE_KEY } from "./local-repository";
import { StorageSchemaError } from "./schema";

describe("LocalHabitRepository", () => {
  let repo: LocalHabitRepository;
  let idCounter: number;

  beforeEach(() => {
    window.localStorage.clear();
    idCounter = 0;
    repo = new LocalHabitRepository({
      storage: window.localStorage,
      defaultTimezone: "Asia/Jakarta",
      createId: () => `id-${++idCounter}`,
      nowIso: () => "2026-03-10T08:00:00.000Z",
    });
  });

  it("loads default empty data when storage is empty", async () => {
    const result = await repo.loadData();
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data.habits).toEqual([]);
      expect(result.data.completions).toEqual([]);
      expect(result.data.settings.timezone).toBe("Asia/Jakarta");
    }
  });

  it("creates, updates, and archives habits while enforcing plant unlocks", async () => {
    // Rejects locked plant on creation
    await expect(
      repo.createHabit(
        {
          name: "Run",
          plantId: "lavender",
          schedule: { type: "daily" },
          startDate: "2026-03-10",
        },
        "2026-03-10",
      ),
    ).rejects.toThrow(/unlocked/i);

    const created = await repo.createHabit(
      {
        name: "  Drink water  ",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
    );
    expect(created.name).toBe("Drink water");
    expect(created.archivedAt).toBeNull();

    const updated = await repo.updateHabit(
      created.id,
      {
        name: "Hydrate",
        plantId: "daisy",
        schedule: { type: "weekdays", days: [1, 3, 5] },
      },
      "2026-03-10",
    );
    expect(updated.name).toBe("Hydrate");
    expect(updated.plantId).toBe("daisy");
    expect(updated.schedule).toEqual({ type: "weekdays", days: [1, 3, 5] });

    const archived = await repo.archiveHabit(created.id);
    expect(archived.archivedAt).toBe("2026-03-10T08:00:00.000Z");
  });

  it("sets completions idempotently and enforces domain backfill/schedule rules", async () => {
    const habit = await repo.createHabit(
      {
        name: "Read",
        plantId: "daisy",
        schedule: { type: "daily" },
        startDate: "2026-03-08",
      },
      "2026-03-10",
    );

    const first = await repo.setCompletion(habit.id, "2026-03-10", true, "2026-03-10");
    expect(first.completions).toHaveLength(1);

    // Idempotent second check
    const second = await repo.setCompletion(habit.id, "2026-03-10", true, "2026-03-10");
    expect(second.completions).toHaveLength(1);

    // Backfill yesterday allowed
    const withYesterday = await repo.setCompletion(
      habit.id,
      "2026-03-09",
      true,
      "2026-03-10",
    );
    expect(withYesterday.completions).toHaveLength(2);

    // 2 days ago rejected
    await expect(
      repo.setCompletion(habit.id, "2026-03-08", true, "2026-03-10"),
    ).rejects.toThrow(DomainValidationError);

    // Uncheck today
    const unchecked = await repo.setCompletion(
      habit.id,
      "2026-03-10",
      false,
      "2026-03-10",
    );
    expect(unchecked.completions).toHaveLength(1);
    expect(unchecked.completions[0]?.date).toBe("2026-03-09");
  });

  it("exports, resets, and imports JSON replacing local data", async () => {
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

    const exported = await repo.exportJson();
    await repo.resetAll("UTC");

    const afterReset = await repo.loadData();
    expect(afterReset.status).toBe("ok");
    if (afterReset.status === "ok") {
      expect(afterReset.data.habits).toEqual([]);
      expect(afterReset.data.settings.timezone).toBe("UTC");
    }

    const imported = await repo.importJson(exported);
    expect(imported.habits).toHaveLength(1);
    expect(imported.completions).toHaveLength(1);
    expect(imported.settings.timezone).toBe("Asia/Jakarta");

    // Invalid JSON rejected without corrupting stored data
    await expect(repo.importJson("{not valid json")).rejects.toThrow(StorageSchemaError);
    const stillValid = await repo.loadData();
    expect(stillValid.status).toBe("ok");
    if (stillValid.status === "ok") {
      expect(stillValid.data.habits).toHaveLength(1);
    }
  });

  it("does not crash when localStorage contains corrupted JSON or invalid schema", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{broken json");
    const corruptJson = await repo.loadData();
    expect(corruptJson.status).toBe("corrupted");
    if (corruptJson.status === "corrupted") {
      expect(corruptJson.error.rawPayload).toBe("{broken json");
    }

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 99 }));
    const futureSchema = await repo.loadData();
    expect(futureSchema.status).toBe("corrupted");

    // Reset recovers cleanly
    const recovered = await repo.resetAll("Asia/Jakarta");
    expect(recovered.habits).toEqual([]);
    const afterReset = await repo.loadData();
    expect(afterReset.status).toBe("ok");
  });
});
