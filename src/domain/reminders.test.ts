import { describe, expect, it } from "vitest";
import {
  countPendingScheduledHabits,
  createDefaultReminderSettings,
  getLocalTimeMinutes,
  isValidReminderTime,
  parseReminderMinutes,
  resolveReminderSettingsForSave,
  shouldFireReminder,
} from "./reminders";
import type { Completion, Habit } from "./types";

describe("domain reminder rules", () => {
  it("validates HH:MM 24-hour times and extracts local minutes across timezones", () => {
    expect(createDefaultReminderSettings()).toEqual({
      enabled: false,
      time: "09:00",
      lastNotifiedDate: null,
    });
    expect(isValidReminderTime("09:00")).toBe(true);
    expect(isValidReminderTime("23:59")).toBe(true);
    expect(isValidReminderTime("00:00")).toBe(true);
    expect(isValidReminderTime("24:00")).toBe(false);
    expect(isValidReminderTime("9:00")).toBe(false);
    expect(parseReminderMinutes("bad")).toBeNull();
    expect(parseReminderMinutes("09:30")).toBe(570);

    const instant = new Date("2026-03-10T02:30:00.000Z");
    expect(getLocalTimeMinutes(instant, "UTC")).toBe(150);
    expect(getLocalTimeMinutes(instant, "Asia/Jakarta")).toBe(570);
  });

  it("counts only active scheduled uncompleted habits for today", () => {
    // 2026-03-10 is Tuesday (ISO weekday 2)
    const habits: Habit[] = [
      {
        id: "h-1",
        name: "Daily uncompleted",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-01",
        archivedAt: null,
        createdAt: "2026-03-01T00:00:00.000Z",
      },
      {
        id: "h-2",
        name: "Daily completed",
        plantId: "daisy",
        schedule: { type: "daily" },
        startDate: "2026-03-01",
        archivedAt: null,
        createdAt: "2026-03-01T00:00:00.000Z",
      },
      {
        id: "h-3",
        name: "Monday only",
        plantId: "daisy",
        schedule: { type: "weekdays", days: [1] },
        startDate: "2026-03-01",
        archivedAt: null,
        createdAt: "2026-03-01T00:00:00.000Z",
      },
      {
        id: "h-4",
        name: "Archived daily",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-01",
        archivedAt: "2026-03-09T00:00:00.000Z",
        createdAt: "2026-03-01T00:00:00.000Z",
      },
    ];
    const completions: Completion[] = [
      {
        id: "c-1",
        habitId: "h-2",
        date: "2026-03-10",
        createdAt: "2026-03-10T08:00:00.000Z",
      },
    ];

    expect(countPendingScheduledHabits(habits, completions, "2026-03-10")).toBe(1);
  });

  it("evaluates reminder firing eligibility and save normalization", () => {
    const base = { enabled: true, time: "09:00", lastNotifiedDate: null } as const;

    expect(
      shouldFireReminder(base, {
        now: new Date("2026-03-10T01:59:00.000Z"),
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        pendingCount: 2,
      }),
    ).toBe(false);

    expect(
      shouldFireReminder(base, {
        now: new Date("2026-03-10T02:00:00.000Z"),
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        pendingCount: 2,
      }),
    ).toBe(true);

    expect(
      shouldFireReminder(
        { enabled: true, time: "invalid", lastNotifiedDate: null },
        {
          now: new Date("2026-03-10T02:00:00.000Z"),
          today: "2026-03-10",
          timezone: "Asia/Jakarta",
          pendingCount: 2,
        },
      ),
    ).toBe(false);

    expect(
      resolveReminderSettingsForSave(
        { enabled: true, time: "09:00", lastNotifiedDate: "2026-03-10" },
        { enabled: true, time: "09:00", lastNotifiedDate: "2026-03-10" },
      ),
    ).toEqual({ enabled: true, time: "09:00", lastNotifiedDate: "2026-03-10" });

    expect(
      resolveReminderSettingsForSave(
        { enabled: true, time: "09:00", lastNotifiedDate: "2026-03-10" },
        { enabled: true, time: "10:00", lastNotifiedDate: "2026-03-10" },
      ),
    ).toEqual({ enabled: true, time: "10:00", lastNotifiedDate: null });

    expect(
      resolveReminderSettingsForSave(
        { enabled: true, time: "09:00", lastNotifiedDate: "2026-03-10" },
        { enabled: false, time: "09:00", lastNotifiedDate: "2026-03-10" },
      ),
    ).toEqual({ enabled: false, time: "09:00", lastNotifiedDate: null });
  });
});
