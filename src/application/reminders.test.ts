// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createDefaultReminderSettings, type ReminderSettings } from "@/domain/reminders";
import type { Habit } from "@/domain/types";
import type {
  NotificationGateway,
  NotificationPermissionState,
  ReminderSettingsStore,
} from "./ports/reminders";
import {
  checkAndSendDailyReminder,
  saveReminderPreference,
  sendTestReminderNotification,
} from "./reminders";

function makeInMemoryReminderStore(initial?: ReminderSettings): ReminderSettingsStore & {
  getState: () => ReminderSettings;
} {
  let state: ReminderSettings = initial ?? createDefaultReminderSettings();
  const serverSnapshot = createDefaultReminderSettings();
  const listeners = new Set<() => void>();
  return {
    getState: () => ({ ...state }),
    load: () => ({ ...state }),
    save: (next) => {
      state = { ...next };
      for (const listener of listeners) {
        listener();
      }
      return { ...state };
    },
    getSnapshot: () => state,
    getServerSnapshot: () => serverSnapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function makeFakeNotifications(options: {
  permission?: NotificationPermissionState;
  requestResult?: NotificationPermissionState;
  sendResult?: boolean;
}): NotificationGateway & {
  sent: Array<{ title: string; body: string }>;
  requestPermission: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} {
  let permission: NotificationPermissionState = options.permission ?? "granted";
  const sent: Array<{ title: string; body: string }> = [];
  const listeners = new Set<() => void>();
  const requestPermission = vi.fn(async () => {
    permission = options.requestResult ?? permission;
    for (const listener of listeners) {
      listener();
    }
    return permission;
  });
  const send = vi.fn(async (title: string, body: string) => {
    sent.push({ title, body });
    return options.sendResult ?? true;
  });

  return {
    sent,
    getPermission: () => permission,
    getServerPermission: () => "unsupported",
    subscribePermission: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    requestPermission,
    send,
  };
}

const sampleHabit: Habit = {
  id: "h-1",
  name: "Drink water",
  plantId: "sunflower",
  schedule: { type: "daily" },
  startDate: "2026-03-01",
  archivedAt: null,
  createdAt: "2026-03-01T00:00:00.000Z",
};

describe("reminder application use cases (without Notification API or localStorage)", () => {
  it("records lastNotifiedDate only after successful delivery and prevents duplicate sends on the same day", async () => {
    const store = makeInMemoryReminderStore({
      enabled: true,
      time: "09:00",
      lastNotifiedDate: null,
    });
    const notifications = makeFakeNotifications({
      permission: "granted",
      sendResult: true,
    });
    // 2026-03-10T02:05:00Z is 09:05 in Asia/Jakarta (UTC+7)
    const clock = { now: () => new Date("2026-03-10T02:05:00.000Z") };

    const first = await checkAndSendDailyReminder(
      { store, clock, notifications },
      {
        habits: [sampleHabit],
        completions: [],
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        formatNotification: (count) => ({
          title: "Reminder",
          body: `${count} pending`,
        }),
      },
    );

    expect(first).toEqual({
      status: "sent",
      pendingCount: 1,
      settings: { enabled: true, time: "09:00", lastNotifiedDate: "2026-03-10" },
    });
    expect(store.getState().lastNotifiedDate).toBe("2026-03-10");
    expect(notifications.sent).toEqual([{ title: "Reminder", body: "1 pending" }]);

    // Second check on the same local date does not re-send
    const second = await checkAndSendDailyReminder(
      { store, clock, notifications },
      {
        habits: [sampleHabit],
        completions: [],
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        formatNotification: (count) => ({
          title: "Reminder",
          body: `${count} pending`,
        }),
      },
    );
    expect(second).toEqual({ status: "skipped", reason: "not_due" });
    expect(notifications.send).toHaveBeenCalledTimes(1);
  });

  it("does NOT record lastNotifiedDate if notification delivery fails", async () => {
    const store = makeInMemoryReminderStore({
      enabled: true,
      time: "09:00",
      lastNotifiedDate: null,
    });
    const notifications = makeFakeNotifications({
      permission: "granted",
      sendResult: false,
    });
    const clock = { now: () => new Date("2026-03-10T09:05:00.000Z") };

    const result = await checkAndSendDailyReminder(
      { store, clock, notifications },
      {
        habits: [sampleHabit],
        completions: [],
        today: "2026-03-10",
        timezone: "UTC",
        formatNotification: (count) => ({ title: "Reminder", body: `${count}` }),
      },
    );

    expect(result).toEqual({ status: "failed", pendingCount: 1 });
    expect(store.getState().lastNotifiedDate).toBeNull();
  });

  it("respects timezone boundaries before target time and skips when permission is missing", async () => {
    const store = makeInMemoryReminderStore({
      enabled: true,
      time: "09:00",
      lastNotifiedDate: null,
    });
    const notifications = makeFakeNotifications({ permission: "granted" });
    // 2026-03-10T01:59:00Z is 08:59 in Asia/Jakarta -> not due yet
    const early = await checkAndSendDailyReminder(
      {
        store,
        clock: { now: () => new Date("2026-03-10T01:59:00.000Z") },
        notifications,
      },
      {
        habits: [sampleHabit],
        completions: [],
        today: "2026-03-10",
        timezone: "Asia/Jakarta",
        formatNotification: () => ({ title: "Reminder", body: "Pending" }),
      },
    );
    expect(early).toEqual({ status: "skipped", reason: "not_due" });

    const deniedNotifications = makeFakeNotifications({ permission: "denied" });
    const denied = await checkAndSendDailyReminder(
      {
        store,
        clock: { now: () => new Date("2026-03-10T10:00:00.000Z") },
        notifications: deniedNotifications,
      },
      {
        habits: [sampleHabit],
        completions: [],
        today: "2026-03-10",
        timezone: "UTC",
        formatNotification: () => ({ title: "Reminder", body: "Pending" }),
      },
    );
    expect(denied).toEqual({ status: "skipped", reason: "permission_not_granted" });
  });

  it("handles reminder preference saving, permission requests, and test notifications", async () => {
    const store = makeInMemoryReminderStore({
      enabled: false,
      time: "09:00",
      lastNotifiedDate: null,
    });
    const notifications = makeFakeNotifications({
      permission: "default",
      requestResult: "granted",
    });

    const invalid = await saveReminderPreference(
      { store, notifications },
      { enabled: true, time: "25:00", lastNotifiedDate: null },
    );
    expect(invalid).toEqual({ status: "invalid_time" });

    const saved = await saveReminderPreference(
      { store, notifications },
      { enabled: true, time: "20:15", lastNotifiedDate: null },
    );
    expect(saved).toEqual({
      status: "saved",
      settings: { enabled: true, time: "20:15", lastNotifiedDate: null },
    });
    expect(notifications.requestPermission).toHaveBeenCalledTimes(1);

    const testSent = await sendTestReminderNotification(
      { notifications },
      { title: "Test", body: "Body" },
    );
    expect(testSent).toBe(true);

    const deniedGateway = makeFakeNotifications({ permission: "denied" });
    const blocked = await saveReminderPreference(
      { store, notifications: deniedGateway },
      { enabled: true, time: "08:00", lastNotifiedDate: "2026-03-10" },
    );
    expect(blocked).toEqual({
      status: "permission_blocked",
      settings: { enabled: false, time: "08:00", lastNotifiedDate: null },
    });
    expect(store.getState().enabled).toBe(false);
  });
});
