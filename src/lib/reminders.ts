import { z } from "zod";
import { isValidLocalDate, type LocalDate } from "@/lib/date";

export const REMINDER_STORAGE_KEY = "sproutine:reminder";
export const REMINDER_CHANGE_EVENT = "sproutine:reminder-change";

const REMINDER_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const reminderSettingsSchema = z.object({
  enabled: z.boolean(),
  time: z.string().regex(REMINDER_TIME_REGEX, "Reminder time must be HH:MM."),
  lastNotifiedDate: z.string().refine(isValidLocalDate, "Invalid LocalDate.").nullable(),
});

export type ReminderSettings = {
  enabled: boolean;
  time: string;
  lastNotifiedDate: LocalDate | null;
};

export type NotificationPermissionState =
  "unsupported" | "default" | "granted" | "denied";

export function createDefaultReminderSettings(): ReminderSettings {
  return {
    enabled: false,
    time: "09:00",
    lastNotifiedDate: null,
  };
}

export function isValidReminderTime(value: string): boolean {
  return REMINDER_TIME_REGEX.test(value);
}

export function parseReminderMinutes(time: string): number | null {
  const match = REMINDER_TIME_REGEX.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

export function getLocalTimeMinutes(now: Date, timezone: string): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(now);
  const hourPart = parts.find((part) => part.type === "hour")?.value ?? "0";
  const minutePart = parts.find((part) => part.type === "minute")?.value ?? "0";
  const hours = Number(hourPart) % 24;
  const minutes = Number(minutePart);
  return hours * 60 + minutes;
}

export interface ReminderCheckInput {
  now: Date;
  today: LocalDate;
  timezone: string;
  pendingCount: number;
}

export function shouldFireReminder(
  settings: ReminderSettings,
  input: ReminderCheckInput,
): boolean {
  if (!settings.enabled) return false;
  if (input.pendingCount <= 0) return false;
  if (settings.lastNotifiedDate === input.today) return false;

  const targetMinutes = parseReminderMinutes(settings.time);
  if (targetMinutes === null) return false;

  return getLocalTimeMinutes(input.now, input.timezone) >= targetMinutes;
}

export function loadReminderSettings(
  storage?: Pick<Storage, "getItem">,
): ReminderSettings {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return createDefaultReminderSettings();

  const raw = store.getItem(REMINDER_STORAGE_KEY);
  if (!raw) return createDefaultReminderSettings();

  try {
    const parsed = reminderSettingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return createDefaultReminderSettings();
    return {
      enabled: parsed.data.enabled,
      time: parsed.data.time,
      lastNotifiedDate: parsed.data.lastNotifiedDate as LocalDate | null,
    };
  } catch {
    return createDefaultReminderSettings();
  }
}

export function saveReminderSettings(
  settings: ReminderSettings,
  storage?: Pick<Storage, "setItem">,
): ReminderSettings {
  const parsed = reminderSettingsSchema.parse(settings);
  const normalized: ReminderSettings = {
    enabled: parsed.enabled,
    time: parsed.time,
    lastNotifiedDate: parsed.lastNotifiedDate as LocalDate | null,
  };
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (store) {
    store.setItem(REMINDER_STORAGE_KEY, JSON.stringify(normalized));
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(REMINDER_CHANGE_EVENT));
  }
  return normalized;
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function dispatchBrowserNotification(
  title: string,
  body: string,
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return false;
  }

  const options: NotificationOptions = {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "sproutine-daily-reminder",
  };

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor below.
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
