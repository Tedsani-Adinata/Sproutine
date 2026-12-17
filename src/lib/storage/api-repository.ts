import { z } from "zod";
import { getSystemTimezone, type LocalDate } from "@/lib/date";
import type { Habit, Settings, StoredData, ThemePreference } from "@/lib/domain/types";
import {
  accountUserSchema,
  apiFetchJson,
  type AccountUser,
  type FetchLike,
} from "./auth-client";
import { DEVICE_THEME_STORAGE_KEY } from "./local-repository";
import type {
  CreateHabitInput,
  HabitRepository,
  LoadDataResult,
  UpdateHabitInput,
} from "@/lib/application/ports/habit-repository";
import {
  completionSchema,
  CURRENT_SCHEMA_VERSION,
  habitSchema,
  migrateStoredData,
  StorageSchemaError,
  storedDataSchema,
  themePreferenceSchema,
} from "./schema";

const habitsListSchema = z.object({ habits: z.array(habitSchema) });
const habitEnvelopeSchema = z.object({ habit: habitSchema });
const completionsListSchema = z.object({ completions: z.array(completionSchema) });
const userEnvelopeSchema = z.object({ user: accountUserSchema });
const importEnvelopeSchema = z.object({
  habits: z.array(habitSchema),
  completions: z.array(completionSchema),
  user: accountUserSchema,
});

export interface ApiHabitRepositoryOptions {
  fetchImpl?: FetchLike;
  themeStorage?: Pick<Storage, "getItem" | "setItem">;
  defaultTimezone?: string;
}

export class ApiHabitRepository implements HabitRepository {
  private readonly fetchImpl: FetchLike;
  private readonly themeStorage?: Pick<Storage, "getItem" | "setItem">;
  private readonly defaultTimezone: string;
  private lastUser: AccountUser | null = null;

  constructor(options: ApiHabitRepositoryOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.themeStorage = options.themeStorage;
    this.defaultTimezone = options.defaultTimezone ?? getSystemTimezone();
  }

  clearCachedUser(): void {
    this.lastUser = null;
  }

  private getThemeStorage(): Pick<Storage, "getItem" | "setItem"> | null {
    if (this.themeStorage) return this.themeStorage;
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    return null;
  }

  private readDeviceTheme(): ThemePreference {
    const storage = this.getThemeStorage();
    if (!storage) return "system";
    const raw = storage.getItem(DEVICE_THEME_STORAGE_KEY);
    const parsed = themePreferenceSchema.safeParse(raw);
    return parsed.success ? parsed.data : "system";
  }

  private writeDeviceTheme(theme: ThemePreference): void {
    const storage = this.getThemeStorage();
    if (!storage) return;
    storage.setItem(DEVICE_THEME_STORAGE_KEY, theme);
  }

  async loadData(): Promise<LoadDataResult> {
    const [meRaw, habitsRaw, completionsRaw] = await Promise.all([
      apiFetchJson<unknown>(this.fetchImpl, "/api/me", { method: "GET" }),
      apiFetchJson<unknown>(this.fetchImpl, "/api/habits", { method: "GET" }),
      apiFetchJson<unknown>(this.fetchImpl, "/api/completions", { method: "GET" }),
    ]);

    const user = userEnvelopeSchema.parse(meRaw).user;
    this.lastUser = user;
    const habits = habitsListSchema.parse(habitsRaw).habits;
    const completions = completionsListSchema.parse(completionsRaw).completions;

    const data = storedDataSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      habits,
      completions,
      settings: {
        timezone: user.timezone,
        theme: this.readDeviceTheme(),
        seenUnlocks: user.seenUnlocks,
      },
    });

    return { status: "ok", data };
  }

  async createHabit(input: CreateHabitInput, _today: LocalDate): Promise<Habit> {
    void _today;
    const raw = await apiFetchJson<unknown>(this.fetchImpl, "/api/habits", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return habitEnvelopeSchema.parse(raw).habit;
  }

  async updateHabit(
    id: string,
    input: UpdateHabitInput,
    _today: LocalDate,
  ): Promise<Habit> {
    void _today;
    const raw = await apiFetchJson<unknown>(
      this.fetchImpl,
      `/api/habits/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
    return habitEnvelopeSchema.parse(raw).habit;
  }

  async archiveHabit(id: string): Promise<Habit> {
    const raw = await apiFetchJson<unknown>(
      this.fetchImpl,
      `/api/habits/${encodeURIComponent(id)}/archive`,
      {
        method: "POST",
      },
    );
    return habitEnvelopeSchema.parse(raw).habit;
  }

  async setCompletion(
    habitId: string,
    date: LocalDate,
    completed: boolean,
    _today: LocalDate,
  ): Promise<StoredData> {
    void _today;
    const path = `/api/habits/${encodeURIComponent(habitId)}/completions/${encodeURIComponent(date)}`;
    await apiFetchJson<unknown>(this.fetchImpl, path, {
      method: completed ? "PUT" : "DELETE",
    });

    const refreshed = await this.loadData();
    if (refreshed.status === "corrupted") {
      throw new StorageSchemaError(refreshed.error.message);
    }
    return refreshed.data;
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    if (patch.theme !== undefined) {
      const parsedTheme = themePreferenceSchema.parse(patch.theme);
      this.writeDeviceTheme(parsedTheme);
    }

    const remotePatch: { timezone?: string; seenUnlocks?: string[] } = {};
    if (patch.timezone !== undefined) {
      remotePatch.timezone = patch.timezone;
    }
    if (patch.seenUnlocks !== undefined) {
      remotePatch.seenUnlocks = patch.seenUnlocks;
    }

    if (Object.keys(remotePatch).length === 0 && this.lastUser) {
      return {
        timezone: this.lastUser.timezone,
        theme: this.readDeviceTheme(),
        seenUnlocks: this.lastUser.seenUnlocks,
      };
    }

    const userRaw =
      Object.keys(remotePatch).length > 0
        ? await apiFetchJson<unknown>(this.fetchImpl, "/api/me", {
            method: "PATCH",
            body: JSON.stringify(remotePatch),
          })
        : await apiFetchJson<unknown>(this.fetchImpl, "/api/me", { method: "GET" });

    const user = userEnvelopeSchema.parse(userRaw).user;
    this.lastUser = user;

    return {
      timezone: user.timezone,
      theme: this.readDeviceTheme(),
      seenUnlocks: user.seenUnlocks,
    };
  }

  async exportJson(): Promise<string> {
    const loaded = await this.loadData();
    if (loaded.status === "corrupted") {
      throw new StorageSchemaError(loaded.error.message);
    }
    return JSON.stringify(loaded.data, null, 2);
  }

  async validateImportJson(rawJson: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new StorageSchemaError("Imported file is not valid JSON.");
    }
    migrateStoredData(parsed, this.defaultTimezone);
  }

  async importJson(rawJson: string): Promise<StoredData> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new StorageSchemaError("Imported file is not valid JSON.");
    }

    const migrated = migrateStoredData(parsed, this.defaultTimezone);
    const raw = await apiFetchJson<unknown>(this.fetchImpl, "/api/import", {
      method: "POST",
      body: JSON.stringify({
        habits: migrated.habits,
        completions: migrated.completions,
        settings: {
          timezone: migrated.settings.timezone,
          seenUnlocks: migrated.settings.seenUnlocks,
        },
      }),
    });

    const imported = importEnvelopeSchema.parse(raw);
    this.lastUser = imported.user;
    return storedDataSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      habits: imported.habits,
      completions: imported.completions,
      settings: {
        timezone: imported.user.timezone,
        theme: this.readDeviceTheme(),
        seenUnlocks: imported.user.seenUnlocks,
      },
    });
  }

  async resetAll(_timezone: string): Promise<StoredData> {
    void _timezone;
    throw new Error("Resetting local browser data is only available when signed out.");
  }
}
