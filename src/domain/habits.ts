import {
  isValidLocalDate,
  isValidTimezone,
  type IsoWeekday,
  type LocalDate,
} from "@/shared/date";
import { isPlantId } from "./plants";
import { recordCompletion, removeCompletion } from "./schedule";
import type {
  Completion,
  Habit,
  PlantId,
  Schedule,
  Settings,
  StoredData,
  ThemePreference,
} from "./types";
import { getSelectablePlantIds, getUnlockedPlantIds } from "./unlocks";

const MAX_HABIT_NAME_LENGTH = 60;
const VALID_WEEKDAYS = new Set<number>([1, 2, 3, 4, 5, 6, 7]);
const VALID_THEMES = new Set<ThemePreference>(["light", "dark", "system"]);

export interface CreateHabitParams {
  name: string;
  plantId: PlantId;
  schedule: Schedule;
  startDate: LocalDate;
}

export interface UpdateHabitParams {
  name?: string;
  plantId?: PlantId;
  schedule?: Schedule;
}

export function normalizeHabitName(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error("Habit name is required");
  }
  if (trimmed.length > MAX_HABIT_NAME_LENGTH) {
    throw new Error("Habit name must be 60 characters or fewer");
  }
  return trimmed;
}

export function normalizeSchedule(schedule: Schedule): Schedule {
  if (schedule.type === "daily") {
    return { type: "daily" };
  }

  if (schedule.days.length === 0) {
    throw new Error("Select at least one day of the week");
  }

  const normalizedDays: IsoWeekday[] = [];
  for (const day of schedule.days) {
    if (!VALID_WEEKDAYS.has(day)) {
      throw new Error("Weekday values must be between 1 (Mon) and 7 (Sun)");
    }
    if (!normalizedDays.includes(day)) {
      normalizedDays.push(day);
    }
  }

  normalizedDays.sort((a, b) => a - b);
  return { type: "weekdays", days: normalizedDays };
}

function assertValidPlantId(plantId: string): PlantId {
  if (!isPlantId(plantId)) {
    throw new Error(`Unknown plant species "${plantId}".`);
  }
  return plantId;
}

export function createHabitRecord(
  data: Pick<StoredData, "habits" | "completions">,
  input: CreateHabitParams,
  today: LocalDate,
  createMetadata: () => { id: string; createdAt: string },
): { habit: Habit; habits: Habit[] } {
  const name = normalizeHabitName(input.name);
  const plantId = assertValidPlantId(input.plantId);
  const schedule = normalizeSchedule(input.schedule);
  if (!isValidLocalDate(input.startDate)) {
    throw new Error("Invalid date format (expected YYYY-MM-DD)");
  }

  const unlocked = getUnlockedPlantIds(data.habits, data.completions, today);
  if (!unlocked.includes(plantId)) {
    throw new Error(`Plant "${plantId}" is not unlocked yet.`);
  }

  const metadata = createMetadata();
  const habit: Habit = {
    id: metadata.id,
    name,
    plantId,
    schedule,
    startDate: input.startDate,
    archivedAt: null,
    createdAt: metadata.createdAt,
  };

  return {
    habit,
    habits: [...data.habits, habit],
  };
}

export function updateHabitRecord(
  data: Pick<StoredData, "habits" | "completions">,
  id: string,
  input: UpdateHabitParams,
  today: LocalDate,
): { habit: Habit; habits: Habit[] } {
  const index = data.habits.findIndex((habit) => habit.id === id);
  if (index === -1) {
    throw new Error(`Habit "${id}" was not found.`);
  }

  const existing = data.habits[index]!;
  const nextName =
    input.name !== undefined ? normalizeHabitName(input.name) : existing.name;
  const nextPlantId =
    input.plantId !== undefined ? assertValidPlantId(input.plantId) : existing.plantId;
  const nextSchedule =
    input.schedule !== undefined ? normalizeSchedule(input.schedule) : existing.schedule;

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
    name: nextName,
    plantId: nextPlantId,
    schedule: nextSchedule,
  };

  const nextHabits = [...data.habits];
  nextHabits[index] = updated;

  return {
    habit: updated,
    habits: nextHabits,
  };
}

export function archiveHabitRecord(
  habits: readonly Habit[],
  id: string,
  archivedAt: string,
): { habit: Habit; habits: Habit[] } {
  const index = habits.findIndex((habit) => habit.id === id);
  if (index === -1) {
    throw new Error(`Habit "${id}" was not found.`);
  }

  const existing = habits[index]!;
  const archived: Habit = {
    ...existing,
    archivedAt: existing.archivedAt ?? archivedAt,
  };

  const nextHabits = [...habits];
  nextHabits[index] = archived;

  return {
    habit: archived,
    habits: nextHabits,
  };
}

export function applyCompletionChange(
  data: StoredData,
  habitId: string,
  date: LocalDate,
  completed: boolean,
  today: LocalDate,
  createCompletion: () => Completion,
): StoredData {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    throw new Error(`Habit "${habitId}" was not found.`);
  }

  const nextCompletions = completed
    ? recordCompletion(data.completions, habit, date, today, createCompletion)
    : removeCompletion(data.completions, habit, date, today);

  return {
    ...data,
    completions: nextCompletions,
  };
}

export function mergeSettings(current: Settings, patch: Partial<Settings>): Settings {
  const nextTimezone = patch.timezone ?? current.timezone;
  if (!isValidTimezone(nextTimezone)) {
    throw new Error("Invalid IANA timezone");
  }

  const nextTheme = patch.theme ?? current.theme;
  if (!VALID_THEMES.has(nextTheme)) {
    throw new Error("Invalid theme preference");
  }

  const rawSeenUnlocks = patch.seenUnlocks ?? current.seenUnlocks;
  const seenUnlocks: PlantId[] = [];
  for (const id of rawSeenUnlocks) {
    const validId = assertValidPlantId(id);
    if (!seenUnlocks.includes(validId)) {
      seenUnlocks.push(validId);
    }
  }

  return {
    timezone: nextTimezone,
    theme: nextTheme,
    seenUnlocks,
  };
}
