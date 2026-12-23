import { getSystemTimezone } from "@/shared/date";
import type { StoredData } from "@/domain/types";
import type {
  LoadDataResult,
  LocalHabitStore,
} from "@/application/ports/habit-repository";
import {
  createDefaultStoredData,
  migrateStoredData,
  StorageSchemaError,
  storedDataSchema,
  themePreferenceSchema,
} from "./schema";

export const STORAGE_KEY = "sproutine:data";
export const DEVICE_THEME_STORAGE_KEY = "sproutine:theme";

export interface LocalStorageHabitStoreOptions {
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  storageKey?: string;
  defaultTimezone?: string;
}

export class LocalStorageHabitStore implements LocalHabitStore {
  private readonly storageOverride?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  private readonly storageKey: string;
  private readonly defaultTimezone: string;

  constructor(options: LocalStorageHabitStoreOptions = {}) {
    this.storageOverride = options.storage;
    this.storageKey = options.storageKey ?? STORAGE_KEY;
    this.defaultTimezone = options.defaultTimezone ?? getSystemTimezone();
  }

  private getStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
    if (this.storageOverride) return this.storageOverride;
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    return null;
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

  async saveData(data: StoredData): Promise<void> {
    const validated = storedDataSchema.parse(data);
    const storage = this.getStorage();
    if (!storage) {
      throw new Error("Local storage is not available in this environment.");
    }
    storage.setItem(this.storageKey, JSON.stringify(validated));
    storage.setItem(DEVICE_THEME_STORAGE_KEY, validated.settings.theme);
  }

  parseImportJson(rawJson: string): StoredData {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new StorageSchemaError("Imported file is not valid JSON.");
    }

    return migrateStoredData(parsed, this.defaultTimezone);
  }

  async resetData(timezone: string): Promise<StoredData> {
    const fresh = createDefaultStoredData(timezone);
    await this.saveData(fresh);
    const storage = this.getStorage();
    storage?.removeItem("sproutine:reminder");
    return fresh;
  }
}
