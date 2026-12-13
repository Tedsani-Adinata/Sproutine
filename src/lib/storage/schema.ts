import { z } from "zod";
import { PLANT_IDS } from "@/data/plants";
import {
  getSystemTimezone,
  isValidLocalDate,
  isValidTimezone,
  type IsoWeekday,
} from "@/lib/date";
import type { PlantId, StoredData } from "@/lib/domain/types";

export const CURRENT_SCHEMA_VERSION = 1;

export class StorageSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageSchemaError";
  }
}

const PLANT_ID_VALUES = [...PLANT_IDS] as [PlantId, ...PlantId[]];

export const plantIdSchema = z.enum(PLANT_ID_VALUES);

export const isoWeekdaySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

export const localDateSchema = z
  .string()
  .refine(isValidLocalDate, "Invalid date format (expected YYYY-MM-DD)");

const isoTimestampSchema = z
  .string()
  .min(1, "Timestamp is required")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid ISO timestamp");

export const habitNameSchema = z
  .string()
  .trim()
  .min(1, "Habit name is required")
  .max(60, "Habit name must be 60 characters or fewer");

export const scheduleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({
    type: z.literal("weekdays"),
    days: z
      .array(isoWeekdaySchema)
      .min(1, "Select at least one day of the week")
      .transform((days) => [...new Set(days)].sort((a, b) => a - b) as IsoWeekday[]),
  }),
]);

export const habitSchema = z.object({
  id: z.string().min(1),
  name: habitNameSchema,
  plantId: plantIdSchema,
  schedule: scheduleSchema,
  startDate: localDateSchema,
  archivedAt: isoTimestampSchema.nullable(),
  createdAt: isoTimestampSchema,
});

export const completionSchema = z.object({
  id: z.string().min(1),
  habitId: z.string().min(1),
  date: localDateSchema,
  createdAt: isoTimestampSchema,
});

export const themePreferenceSchema = z.enum(["light", "dark", "system"]);

export const settingsSchema = z.object({
  timezone: z.string().refine(isValidTimezone, "Invalid IANA timezone"),
  theme: themePreferenceSchema,
  seenUnlocks: z.array(plantIdSchema).transform((ids) => [...new Set(ids)]),
});

export const storedDataSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    habits: z.array(habitSchema),
    completions: z.array(completionSchema),
    settings: settingsSchema,
  })
  .superRefine((data, ctx) => {
    const habitIds = new Set<string>();
    for (let i = 0; i < data.habits.length; i += 1) {
      const habit = data.habits[i];
      if (!habit) continue;
      if (habitIds.has(habit.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["habits", i, "id"],
          message: `Duplicate habit ID: ${habit.id}`,
        });
      }
      habitIds.add(habit.id);
    }

    const completionKeys = new Set<string>();
    for (let i = 0; i < data.completions.length; i += 1) {
      const completion = data.completions[i];
      if (!completion) continue;
      const key = `${completion.habitId}:${completion.date}`;
      if (completionKeys.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["completions", i],
          message: `Duplicate completion for habit ${completion.habitId} on ${completion.date}`,
        });
      }
      completionKeys.add(key);
    }
  });

export const createHabitInputSchema = z.object({
  name: habitNameSchema,
  plantId: plantIdSchema,
  schedule: scheduleSchema,
  startDate: localDateSchema,
});

export const updateHabitInputSchema = z.object({
  name: habitNameSchema.optional(),
  plantId: plantIdSchema.optional(),
  schedule: scheduleSchema.optional(),
});

export function createDefaultStoredData(
  timezone: string = getSystemTimezone(),
): StoredData {
  const safeTimezone = isValidTimezone(timezone) ? timezone : "UTC";
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    habits: [],
    completions: [],
    settings: {
      timezone: safeTimezone,
      theme: "system",
      seenUnlocks: [],
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}

function migrateV0ToV1(
  raw: Record<string, unknown>,
  fallbackTimezone: string,
): Record<string, unknown> {
  if (!Array.isArray(raw.habits) || !Array.isArray(raw.completions)) {
    throw new StorageSchemaError(
      "Legacy stored data must include habits and completions arrays.",
    );
  }

  if (raw.settings !== undefined && !isRecord(raw.settings)) {
    throw new StorageSchemaError("Settings field must be an object when provided.");
  }

  const safeTimezone = isValidTimezone(fallbackTimezone) ? fallbackTimezone : "UTC";
  const rawHabits = raw.habits.map((item) =>
    isRecord(item)
      ? {
          ...item,
          archivedAt: item.archivedAt === undefined ? null : item.archivedAt,
        }
      : item,
  );

  const rawSettings = isRecord(raw.settings) ? raw.settings : {};

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    habits: rawHabits,
    completions: raw.completions,
    settings: {
      timezone:
        typeof rawSettings.timezone === "string" && isValidTimezone(rawSettings.timezone)
          ? rawSettings.timezone
          : safeTimezone,
      theme: rawSettings.theme ?? "system",
      seenUnlocks: Array.isArray(rawSettings.seenUnlocks) ? rawSettings.seenUnlocks : [],
    },
  };
}

export function migrateStoredData(
  raw: unknown,
  fallbackTimezone: string = getSystemTimezone(),
): StoredData {
  if (!isRecord(raw)) {
    throw new StorageSchemaError("Stored data must be a JSON object.");
  }

  const version = raw.schemaVersion;

  let candidate: unknown;
  if (version === undefined || version === 0) {
    candidate = migrateV0ToV1(raw, fallbackTimezone);
  } else if (typeof version === "number" && version === CURRENT_SCHEMA_VERSION) {
    candidate = raw;
  } else if (typeof version === "number" && version > CURRENT_SCHEMA_VERSION) {
    throw new StorageSchemaError(
      `Unsupported schema version ${version}. This app supports up to version ${CURRENT_SCHEMA_VERSION}.`,
    );
  } else {
    throw new StorageSchemaError("Invalid schemaVersion field in stored data.");
  }

  const parsed = storedDataSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new StorageSchemaError(
      `Stored data failed validation: ${formatZodIssues(parsed.error)}`,
    );
  }

  return parsed.data;
}
