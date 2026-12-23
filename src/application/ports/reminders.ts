import type { ReminderSettings } from "@/domain/reminders";

export type NotificationPermissionState =
  "unsupported" | "default" | "granted" | "denied";

export interface ReminderSettingsStore {
  load(): ReminderSettings;
  save(settings: ReminderSettings): ReminderSettings;
  getSnapshot(): ReminderSettings;
  getServerSnapshot(): ReminderSettings;
  subscribe(listener: () => void): () => void;
}

export interface ReminderClock {
  now(): Date;
}

export interface NotificationGateway {
  getPermission(): NotificationPermissionState;
  getServerPermission(): NotificationPermissionState;
  subscribePermission(listener: () => void): () => void;
  requestPermission(): Promise<NotificationPermissionState>;
  send(title: string, body: string): Promise<boolean>;
}
