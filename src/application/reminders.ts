import type { LocalDate } from "@/shared/date";
import {
  countPendingScheduledHabits,
  isValidReminderTime,
  resolveReminderSettingsForSave,
  shouldFireReminder,
  type ReminderSettings,
} from "@/domain/reminders";
import type { Completion, Habit } from "@/domain/types";
import type {
  NotificationGateway,
  ReminderClock,
  ReminderSettingsStore,
} from "./ports/reminders";

export interface DailyReminderDeps {
  store: ReminderSettingsStore;
  clock: ReminderClock;
  notifications: NotificationGateway;
}

export interface DailyReminderCheckParams {
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
  timezone: string;
  formatNotification: (pendingCount: number) => { title: string; body: string };
}

export type DailyReminderCheckResult =
  | {
      status: "skipped";
      reason: "permission_not_granted" | "disabled" | "not_due";
    }
  | {
      status: "failed";
      pendingCount: number;
    }
  | {
      status: "sent";
      pendingCount: number;
      settings: ReminderSettings;
    };

export async function checkAndSendDailyReminder(
  deps: DailyReminderDeps,
  params: DailyReminderCheckParams,
): Promise<DailyReminderCheckResult> {
  if (deps.notifications.getPermission() !== "granted") {
    return { status: "skipped", reason: "permission_not_granted" };
  }

  const settings = deps.store.load();
  if (!settings.enabled) {
    return { status: "skipped", reason: "disabled" };
  }

  const pendingCount = countPendingScheduledHabits(
    params.habits,
    params.completions,
    params.today,
  );

  if (
    !shouldFireReminder(settings, {
      now: deps.clock.now(),
      today: params.today,
      timezone: params.timezone,
      pendingCount,
    })
  ) {
    return { status: "skipped", reason: "not_due" };
  }

  const { title, body } = params.formatNotification(pendingCount);
  const delivered = await deps.notifications.send(title, body);
  if (!delivered) {
    return { status: "failed", pendingCount };
  }

  const saved = deps.store.save({
    ...settings,
    lastNotifiedDate: params.today,
  });

  return {
    status: "sent",
    pendingCount,
    settings: saved,
  };
}

export type SaveReminderPreferenceResult =
  | { status: "invalid_time" }
  | { status: "permission_blocked"; settings: ReminderSettings }
  | { status: "saved"; settings: ReminderSettings };

export async function saveReminderPreference(
  deps: {
    store: ReminderSettingsStore;
    notifications: NotificationGateway;
  },
  draft: ReminderSettings,
): Promise<SaveReminderPreferenceResult> {
  if (!isValidReminderTime(draft.time)) {
    return { status: "invalid_time" };
  }

  let effectivePermission = deps.notifications.getPermission();
  if (draft.enabled && effectivePermission === "default") {
    effectivePermission = await deps.notifications.requestPermission();
  }

  if (draft.enabled && effectivePermission !== "granted") {
    const disabledSettings = deps.store.save({
      ...draft,
      enabled: false,
      lastNotifiedDate: null,
    });
    return { status: "permission_blocked", settings: disabledSettings };
  }

  const current = deps.store.load();
  const nextSettings = resolveReminderSettingsForSave(current, draft);
  const saved = deps.store.save(nextSettings);
  return { status: "saved", settings: saved };
}

export async function sendTestReminderNotification(
  deps: { notifications: NotificationGateway },
  message: { title: string; body: string },
): Promise<boolean> {
  let permission = deps.notifications.getPermission();
  if (permission === "default") {
    permission = await deps.notifications.requestPermission();
  }
  if (permission !== "granted") {
    return false;
  }

  return deps.notifications.send(message.title, message.body);
}
