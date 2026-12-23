import type { LocalDate } from "@/shared/date";
import {
  applyCompletionChange,
  archiveHabitRecord,
  createHabitRecord,
  mergeSettings,
  updateHabitRecord,
} from "@/domain/habits";
import type { Habit, Settings, StoredData } from "@/domain/types";
import type {
  CreateHabitInput,
  HabitRepository,
  LocalHabitStore,
  UpdateHabitInput,
} from "./ports/habit-repository";

export interface LocalHabitUseCaseDeps {
  createId?: () => string;
  nowIso?: () => string;
}

function defaultCreateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultNowIso(): string {
  return new Date().toISOString();
}

async function loadValidDataOrThrow(store: LocalHabitStore): Promise<StoredData> {
  const result = await store.loadData();
  if (result.status === "corrupted") {
    throw new Error(result.error.message);
  }
  return result.data;
}

export async function createLocalHabit(
  store: LocalHabitStore,
  input: CreateHabitInput,
  today: LocalDate,
  deps: LocalHabitUseCaseDeps = {},
): Promise<Habit> {
  const createId = deps.createId ?? defaultCreateId;
  const nowIso = deps.nowIso ?? defaultNowIso;
  const data = await loadValidDataOrThrow(store);
  const { habit, habits } = createHabitRecord(data, input, today, () => ({
    id: createId(),
    createdAt: nowIso(),
  }));
  await store.saveData({ ...data, habits });
  return habit;
}

export async function updateLocalHabit(
  store: LocalHabitStore,
  id: string,
  input: UpdateHabitInput,
  today: LocalDate,
): Promise<Habit> {
  const data = await loadValidDataOrThrow(store);
  const { habit, habits } = updateHabitRecord(data, id, input, today);
  await store.saveData({ ...data, habits });
  return habit;
}

export async function archiveLocalHabit(
  store: LocalHabitStore,
  id: string,
  deps: LocalHabitUseCaseDeps = {},
): Promise<Habit> {
  const nowIso = deps.nowIso ?? defaultNowIso;
  const data = await loadValidDataOrThrow(store);
  const { habit, habits } = archiveHabitRecord(data.habits, id, nowIso());
  await store.saveData({ ...data, habits });
  return habit;
}

export async function setLocalCompletion(
  store: LocalHabitStore,
  habitId: string,
  date: LocalDate,
  completed: boolean,
  today: LocalDate,
  deps: LocalHabitUseCaseDeps = {},
): Promise<StoredData> {
  const createId = deps.createId ?? defaultCreateId;
  const nowIso = deps.nowIso ?? defaultNowIso;
  const data = await loadValidDataOrThrow(store);
  const nextData = applyCompletionChange(data, habitId, date, completed, today, () => ({
    id: createId(),
    habitId,
    date,
    createdAt: nowIso(),
  }));
  await store.saveData(nextData);
  return nextData;
}

export async function updateLocalSettings(
  store: LocalHabitStore,
  patch: Partial<Settings>,
): Promise<Settings> {
  const data = await loadValidDataOrThrow(store);
  const nextSettings = mergeSettings(data.settings, patch);
  await store.saveData({ ...data, settings: nextSettings });
  return nextSettings;
}

export async function exportLocalDataJson(store: LocalHabitStore): Promise<string> {
  const data = await loadValidDataOrThrow(store);
  return JSON.stringify(data, null, 2);
}

export async function validateLocalImportJson(
  store: LocalHabitStore,
  rawJson: string,
): Promise<void> {
  store.parseImportJson(rawJson);
}

export async function importLocalDataJson(
  store: LocalHabitStore,
  rawJson: string,
): Promise<StoredData> {
  const migrated = store.parseImportJson(rawJson);
  await store.saveData(migrated);
  return migrated;
}

export async function resetLocalData(
  store: LocalHabitStore,
  timezone: string,
): Promise<StoredData> {
  return store.resetData(timezone);
}

export function createLocalHabitRepository(
  store: LocalHabitStore,
  deps: LocalHabitUseCaseDeps = {},
): HabitRepository {
  return {
    loadData: () => store.loadData(),
    createHabit: (input, today) => createLocalHabit(store, input, today, deps),
    updateHabit: (id, input, today) => updateLocalHabit(store, id, input, today),
    archiveHabit: (id) => archiveLocalHabit(store, id, deps),
    setCompletion: (habitId, date, completed, today) =>
      setLocalCompletion(store, habitId, date, completed, today, deps),
    updateSettings: (patch) => updateLocalSettings(store, patch),
    exportJson: () => exportLocalDataJson(store),
    validateImportJson: (rawJson) => validateLocalImportJson(store, rawJson),
    importJson: (rawJson) => importLocalDataJson(store, rawJson),
    resetAll: (timezone) => resetLocalData(store, timezone),
  };
}
