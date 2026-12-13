import { beforeEach, describe, expect, it } from "vitest";
import {
  createDefaultReminderSettings,
  getLocalTimeMinutes,
  isValidReminderTime,
  loadReminderSettings,
  REMINDER_STORAGE_KEY,
  saveReminderSettings,
  shouldFireReminder,
} from "./reminders";

describe("reminders pure scheduling and persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("validates HH:MM 24-hour times and extracts local minutes across timezones", () => {
    expect(isValidReminderTime("09:00")).toBe(true);
    expect(isValidReminderTime("23:59")).toBe(true);
    expect(isValidReminderTime("00:00")).toBe(true);
    expect(isValidReminderTime("24:00")).toBe(false);
    expect(isValidReminderTime("9:00")).toBe(false);

    // 2026-03-10T02:30:00Z is 09:30 in Asia/Jakarta (UTC+7)
    const instant = new Date("2026-03-10T02:30:00.000Z");
    expect(getLocalTimeMinutes(instant, "UTC")).toBe(150);
    expect(getLocalTimeMinutes(instant, "Asia/Jakarta")).toBe(570);
  });

  it("fires reminder only when enabled, past target local time, pending habits exist, and not yet notified today", () => {
    const base = {
      enabled: true,
      time: "09:00",
      lastNotifiedDate: null,
    } as const;

    // 08:59 in Asia/Jakarta -> too early
    expect(
      shouldFireReminder(base, {
        now: new Date("2026-03-10T01:59:00.000Z"),
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        pendingCount: 2,
      }),
    ).toBe(false);

    // 09:00 in Asia/Jakarta with pending habits -> fires!
    expect(
      shouldFireReminder(base, {
        now: new Date("2026-03-10T02:00:00.000Z"),
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        pendingCount: 2,
      }),
    ).toBe(true);

    // Zero pending habits -> does not nag
    expect(
      shouldFireReminder(base, {
        now: new Date("2026-03-10T02:00:00.000Z"),
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        pendingCount: 0,
      }),
    ).toBe(false);

    // Already notified today -> does not fire twice
    expect(
      shouldFireReminder(
        { ...base, lastNotifiedDate: "2026-03-10" },
        {
          now: new Date("2026-03-10T05:00:00.000Z"),
          today: "2026-03-10",
          timezone: "Asia/Jakarta",
          pendingCount: 1,
        },
      ),
    ).toBe(false);

    // Disabled -> never fires
    expect(
      shouldFireReminder(
        { ...base, enabled: false },
        {
          now: new Date("2026-03-10T05:00:00.000Z"),
          today: "2026-03-10",
          timezone: "Asia/Jakarta",
          pendingCount: 1,
        },
      ),
    ).toBe(false);
  });

  it("persists and recovers safely from invalid reminder localStorage payloads", () => {
    expect(loadReminderSettings(window.localStorage)).toEqual(
      createDefaultReminderSettings(),
    );

    saveReminderSettings(
      { enabled: true, time: "18:30", lastNotifiedDate: "2026-03-09" },
      window.localStorage,
    );
    expect(loadReminderSettings(window.localStorage)).toEqual({
      enabled: true,
      time: "18:30",
      lastNotifiedDate: "2026-03-09",
    });

    window.localStorage.setItem(REMINDER_STORAGE_KEY, "{broken");
    expect(loadReminderSettings(window.localStorage)).toEqual(
      createDefaultReminderSettings(),
    );
  });
});
