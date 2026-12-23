import type {
  NotificationGateway,
  ReminderClock,
  ReminderSettingsStore,
} from "@/application/ports/reminders";
import {
  createBrowserNotificationGateway,
  createLocalStorageReminderStore,
  createSystemReminderClock,
} from "@/infrastructure/browser/reminders";

export {
  countPendingScheduledHabits,
  createDefaultReminderSettings,
  getLocalTimeMinutes,
  isValidReminderTime,
  parseReminderMinutes,
  shouldFireReminder,
  type ReminderCheckInput,
  type ReminderSettings,
} from "@/domain/reminders";
export type {
  NotificationGateway,
  NotificationPermissionState,
  ReminderClock,
  ReminderSettingsStore,
} from "@/application/ports/reminders";

export const defaultReminderStore: ReminderSettingsStore =
  createLocalStorageReminderStore();
export const defaultNotificationGateway: NotificationGateway =
  createBrowserNotificationGateway();
export const defaultReminderClock: ReminderClock = createSystemReminderClock();
