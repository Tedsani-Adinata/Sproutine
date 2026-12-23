import type { LocalDate } from "@/shared/date";
import type { Habit, PlantId, Schedule, Settings, StoredData } from "@/domain/types";

export interface CreateHabitInput {
  name: string;
  plantId: PlantId;
  schedule: Schedule;
  startDate: LocalDate;
}

export interface UpdateHabitInput {
  name?: string;
  plantId?: PlantId;
  schedule?: Schedule;
}

export interface StorageCorruptedErrorInfo {
  message: string;
  rawPayload: string | null;
}

export type LoadDataResult =
  | { status: "ok"; data: StoredData }
  | { status: "corrupted"; error: StorageCorruptedErrorInfo };

export interface LocalHabitStore {
  loadData(): Promise<LoadDataResult>;
  saveData(data: StoredData): Promise<void>;
  parseImportJson(rawJson: string): StoredData;
  resetData(timezone: string): Promise<StoredData>;
}

export interface HabitRepository {
  loadData(): Promise<LoadDataResult>;
  createHabit(input: CreateHabitInput, today: LocalDate): Promise<Habit>;
  updateHabit(id: string, input: UpdateHabitInput, today: LocalDate): Promise<Habit>;
  archiveHabit(id: string): Promise<Habit>;
  setCompletion(
    habitId: string,
    date: LocalDate,
    completed: boolean,
    today: LocalDate,
  ): Promise<StoredData>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  exportJson(): Promise<string>;
  validateImportJson(rawJson: string): Promise<void>;
  importJson(rawJson: string): Promise<StoredData>;
  resetAll(timezone: string): Promise<StoredData>;
}

export interface CloudHabitRepository extends HabitRepository {
  clearCachedUser(): void;
}
