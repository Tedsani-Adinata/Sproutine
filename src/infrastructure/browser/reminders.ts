import { z } from "zod";
import { isValidLocalDate, type LocalDate } from "@/shared/date";
import {
  createDefaultReminderSettings,
  REMINDER_TIME_REGEX,
  type ReminderSettings,
} from "@/domain/reminders";
import type {
  NotificationGateway,
  NotificationPermissionState,
  ReminderClock,
  ReminderSettingsStore,
} from "@/application/ports/reminders";

export const REMINDER_STORAGE_KEY = "sproutine:reminder";
export const REMINDER_CHANGE_EVENT = "sproutine:reminder-change";
export const PERMISSION_CHANGE_EVENT = "sproutine:notification-permission-change";

const SERVER_REMINDER_SNAPSHOT: ReminderSettings = Object.freeze(
  createDefaultReminderSettings(),
);

export const reminderSettingsSchema = z.object({
  enabled: z.boolean(),
  time: z.string().regex(REMINDER_TIME_REGEX, "Reminder time must be HH:MM."),
  lastNotifiedDate: z.string().refine(isValidLocalDate, "Invalid LocalDate.").nullable(),
});

function parseReminderRaw(raw: string | null): ReminderSettings {
  if (!raw) return SERVER_REMINDER_SNAPSHOT;

  try {
    const parsed = reminderSettingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return SERVER_REMINDER_SNAPSHOT;
    return {
      enabled: parsed.data.enabled,
      time: parsed.data.time,
      lastNotifiedDate: parsed.data.lastNotifiedDate as LocalDate | null,
    };
  } catch {
    return SERVER_REMINDER_SNAPSHOT;
  }
}

export function loadReminderSettings(
  storage?: Pick<Storage, "getItem">,
): ReminderSettings {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return createDefaultReminderSettings();

  const parsed = parseReminderRaw(store.getItem(REMINDER_STORAGE_KEY));
  return { ...parsed };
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
  if (storage === undefined && typeof window !== "undefined") {
    window.dispatchEvent(new Event(REMINDER_CHANGE_EVENT));
  }
  return normalized;
}

export function createLocalStorageReminderStore(
  storage?: Pick<Storage, "getItem" | "setItem">,
): ReminderSettingsStore {
  let hasCached = false;
  let cachedRaw: string | null = null;
  let cachedSnapshot: ReminderSettings = SERVER_REMINDER_SNAPSHOT;
  const localListeners = new Set<() => void>();

  const resolveStorage = () =>
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);

  const getSnapshot = (): ReminderSettings => {
    const target = resolveStorage();
    if (!target) return SERVER_REMINDER_SNAPSHOT;

    const raw = target.getItem(REMINDER_STORAGE_KEY);
    if (hasCached && raw === cachedRaw) {
      return cachedSnapshot;
    }

    cachedRaw = raw;
    cachedSnapshot = parseReminderRaw(raw);
    hasCached = true;
    return cachedSnapshot;
  };

  return {
    load: () => loadReminderSettings(storage),
    save: (settings) => {
      const normalized = saveReminderSettings(settings, storage);
      cachedRaw = JSON.stringify(normalized);
      cachedSnapshot = normalized;
      hasCached = true;
      if (storage !== undefined) {
        for (const listener of localListeners) {
          listener();
        }
      }
      return normalized;
    },
    getSnapshot,
    getServerSnapshot: () => SERVER_REMINDER_SNAPSHOT,
    subscribe: (listener) => {
      if (storage !== undefined) {
        localListeners.add(listener);
        return () => {
          localListeners.delete(listener);
        };
      }
      if (typeof window === "undefined") {
        return () => {};
      }
      window.addEventListener(REMINDER_CHANGE_EVENT, listener);
      window.addEventListener("storage", listener);
      return () => {
        window.removeEventListener(REMINDER_CHANGE_EVENT, listener);
        window.removeEventListener("storage", listener);
      };
    },
  };
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  const result = await Notification.requestPermission();
  window.dispatchEvent(new Event(PERMISSION_CHANGE_EVENT));
  return result;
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

export function createBrowserNotificationGateway(): NotificationGateway {
  return {
    getPermission: getNotificationPermissionState,
    getServerPermission: () => "unsupported",
    subscribePermission: (listener) => {
      if (typeof window === "undefined") return () => {};
      window.addEventListener(PERMISSION_CHANGE_EVENT, listener);
      return () => {
        window.removeEventListener(PERMISSION_CHANGE_EVENT, listener);
      };
    },
    requestPermission: requestBrowserNotificationPermission,
    send: dispatchBrowserNotification,
  };
}

export function createSystemReminderClock(): ReminderClock {
  return {
    now: () => new Date(),
  };
}
