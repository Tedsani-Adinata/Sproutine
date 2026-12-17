import { getSystemTimezone, type LocalDate } from "@/lib/date";
import { recordCompletion, removeCompletion } from "@/lib/domain/schedule";
import type { Habit, Settings, StoredData } from "@/lib/domain/types";
import { getSelectablePlantIds, getUnlockedPlantIds } from "@/lib/domain/unlocks";
import type {
  CreateHabitInput,
  HabitRepository,
  LoadDataResult,
  UpdateHabitInput,
} from "@/lib/application/ports/habit-repository";
import {
  createDefaultStoredData,
  createHabitInputSchema,
  migrateStoredData,
  settingsSchema,
  StorageSchemaError,
  storedDataSchema,
  themePreferenceSchema,
  updateHabitInputSchema,
} from "./schema";

export const STORAGE_KEY = "sproutine:data";
export const DEVICE_THEME_STORAGE_KEY = "sproutine:theme";

export interface LocalHabitRepositoryOptions {
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  storageKey?: string;
  defaultTimezone?: string;
  createId?: () => string;
  nowIso?: () => string;
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class LocalHabitRepository implements HabitRepository {
  private readonly storageOverride?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  private readonly storageKey: string;
  private readonly defaultTimezone: string;
  private readonly createId: () => string;
  private readonly nowIso: () => string;

  constructor(options: LocalHabitRepositoryOptions = {}) {
    this.storageOverride = options.storage;
    this.storageKey = options.storageKey ?? STORAGE_KEY;
    this.defaultTimezone = options.defaultTimezone ?? getSystemTimezone();
    this.createId = options.createId ?? generateId;
    this.nowIso = options.nowIso ?? (() => new Date().toISOString());
  }

  private getStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
    if (this.storageOverride) return this.storageOverride;
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    return null;
  }

  private writeData(data: StoredData): void {
    const validated = storedDataSchema.parse(data);
    const storage = this.getStorage();
    if (!storage) {
      throw new Error("Local storage is not available in this environment.");
    }
    storage.setItem(this.storageKey, JSON.stringify(validated));
    storage.setItem(DEVICE_THEME_STORAGE_KEY, validated.settings.theme);
  }

  private async loadValidOrThrow(): Promise<StoredData> {
    const result = await this.loadData();
    if (result.status === "corrupted") {
      throw new StorageSchemaError(result.error.message);
    }
    return result.data;
  }

  async loadData(): Promise<LoadDataResult> {
    const storage = this.getStorage();
    if (!storage) {
      return {
        status: "ok",
        data: createDefaultStoredData(this.defaultTimezone),
      };
    }

    const deviceThemeRaw = storage.getItem(DEVICE_THEME_STORAGE_KEY);
    const deviceThemeParsed = themePreferenceSchema.safeParse(deviceThemeRaw);
    const deviceTheme = deviceThemeParsed.success ? deviceThemeParsed.data : null;

    const raw = storage.getItem(this.storageKey);
    if (raw === null) {
      const defaults = createDefaultStoredData(this.defaultTimezone);
      return {
        status: "ok",
        data: deviceTheme
          ? { ...defaults, settings: { ...defaults.settings, theme: deviceTheme } }
          : defaults,
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      return {
        status: "corrupted",
        error: {
          message: "Saved Sproutine data is not valid JSON.",
          rawPayload: raw,
        },
      };
    }

    try {
      const migrated = migrateStoredData(parsedJson, this.defaultTimezone);
      return {
        status: "ok",
        data: deviceTheme
          ? { ...migrated, settings: { ...migrated.settings, theme: deviceTheme } }
          : migrated,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Saved Sproutine data is corrupted.";
      return {
        status: "corrupted",
        error: {
          message,
          rawPayload: raw,
        },
      };
    }
  }

  async createHabit(input: CreateHabitInput, today: LocalDate): Promise<Habit> {
    const parsedInput = createHabitInputSchema.parse(input);
    const data = await this.loadValidOrThrow();

    const unlocked = getUnlockedPlantIds(data.habits, data.completions, today);
    if (!unlocked.includes(parsedInput.plantId)) {
      throw new Error(`Plant "${parsedInput.plantId}" is not unlocked yet.`);
    }

    const habit: Habit = {
      id: this.createId(),
      name: parsedInput.name,
      plantId: parsedInput.plantId,
      schedule: parsedInput.schedule,
      startDate: parsedInput.startDate,
      archivedAt: null,
      createdAt: this.nowIso(),
    };

    this.writeData({
      ...data,
      habits: [...data.habits, habit],
    });

    return habit;
  }

  async updateHabit(
    id: string,
    input: UpdateHabitInput,
    today: LocalDate,
  ): Promise<Habit> {
    const parsedInput = updateHabitInputSchema.parse(input);
    const data = await this.loadValidOrThrow();

    const index = data.habits.findIndex((habit) => habit.id === id);
    if (index === -1) {
      throw new Error(`Habit "${id}" was not found.`);
    }

    const existing = data.habits[index]!;
    const nextPlantId = parsedInput.plantId ?? existing.plantId;
    const selectable = getSelectablePlantIds(
      data.habits,
      data.completions,
      today,
      existing.plantId,
    );
    if (!selectable.includes(nextPlantId)) {
      throw new Error(`Plant "${nextPlantId}" is not unlocked yet.`);
    }

    const updated: Habit = {
      ...existing,
      name: parsedInput.name ?? existing.name,
      plantId: nextPlantId,
      schedule: parsedInput.schedule ?? existing.schedule,
    };

    const nextHabits = [...data.habits];
    nextHabits[index] = updated;

    this.writeData({
      ...data,
      habits: nextHabits,
    });

    return updated;
  }

  async archiveHabit(id: string): Promise<Habit> {
    const data = await this.loadValidOrThrow();
    const index = data.habits.findIndex((habit) => habit.id === id);
    if (index === -1) {
      throw new Error(`Habit "${id}" was not found.`);
    }

    const existing = data.habits[index]!;
    const archived: Habit = {
      ...existing,
      archivedAt: existing.archivedAt ?? this.nowIso(),
    };

    const nextHabits = [...data.habits];
    nextHabits[index] = archived;

    this.writeData({
      ...data,
      habits: nextHabits,
    });

    return archived;
  }

  async setCompletion(
    habitId: string,
    date: LocalDate,
    completed: boolean,
    today: LocalDate,
  ): Promise<StoredData> {
    const data = await this.loadValidOrThrow();
    const habit = data.habits.find((entry) => entry.id === habitId);
    if (!habit) {
      throw new Error(`Habit "${habitId}" was not found.`);
    }

    const nextCompletions = completed
      ? recordCompletion(data.completions, habit, date, today, () => ({
          id: this.createId(),
          habitId: habit.id,
          date,
          createdAt: this.nowIso(),
        }))
      : removeCompletion(data.completions, habit, date, today);

    const nextData: StoredData = {
      ...data,
      completions: nextCompletions,
    };

    this.writeData(nextData);
    return nextData;
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const data = await this.loadValidOrThrow();
    const nextSettings = settingsSchema.parse({
      ...data.settings,
      ...patch,
    });

    this.writeData({
      ...data,
      settings: nextSettings,
    });

    return nextSettings;
  }

  async exportJson(): Promise<string> {
    const data = await this.loadValidOrThrow();
    return JSON.stringify(data, null, 2);
  }

  private parseAndMigrateImport(rawJson: string): StoredData {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new StorageSchemaError("Imported file is not valid JSON.");
    }

    return migrateStoredData(parsed, this.defaultTimezone);
  }

  async validateImportJson(rawJson: string): Promise<void> {
    this.parseAndMigrateImport(rawJson);
  }

  async importJson(rawJson: string): Promise<StoredData> {
    const migrated = this.parseAndMigrateImport(rawJson);
    this.writeData(migrated);
    return migrated;
  }

  async resetAll(timezone: string): Promise<StoredData> {
    const fresh = createDefaultStoredData(timezone);
    this.writeData(fresh);
    const storage = this.getStorage();
    storage?.removeItem("sproutine:reminder");
    return fresh;
  }
}
