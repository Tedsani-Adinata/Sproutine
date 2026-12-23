import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SproutineProvider } from "@/composition/SproutineProvider";
import { createLocalHabitRepository } from "@/application/habits";
import type {
  LoadDataResult,
  LocalHabitStore,
} from "@/application/ports/habit-repository";
import type {
  NotificationGateway,
  NotificationPermissionState,
  ReminderSettingsStore,
} from "@/application/ports/reminders";
import { createDefaultReminderSettings, type ReminderSettings } from "@/domain/reminders";
import type { StoredData } from "@/domain/types";
import { REMINDER_STORAGE_KEY } from "@/infrastructure/browser/reminders";
import { defaultReminderStore } from "@/composition/reminders";
import { ReminderSettingsSection } from "./ReminderSettingsSection";
import { ReminderWatcher } from "./ReminderWatcher";

function createFakeReminderStore(initial?: ReminderSettings): ReminderSettingsStore & {
  push: (next: ReminderSettings) => void;
  getActiveListenerCount: () => number;
  saveSpy: ReturnType<typeof vi.fn>;
} {
  let state: ReminderSettings = initial ?? createDefaultReminderSettings();
  const serverSnapshot = Object.freeze(createDefaultReminderSettings());
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const saveSpy = vi.fn((next: ReminderSettings) => {
    state = { ...next };
    notify();
    return state;
  });

  return {
    push(next) {
      state = { ...next };
      notify();
    },
    getActiveListenerCount: () => listeners.size,
    saveSpy,
    load: () => ({ ...state }),
    save: saveSpy,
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

function createFakeNotificationGateway(options: {
  initialPermission?: NotificationPermissionState;
  requestResult?: NotificationPermissionState;
  sendResult?: boolean;
}): NotificationGateway & {
  setPermission: (next: NotificationPermissionState) => void;
  getActiveListenerCount: () => number;
  sendSpy: ReturnType<typeof vi.fn>;
  requestSpy: ReturnType<typeof vi.fn>;
} {
  let permission: NotificationPermissionState = options.initialPermission ?? "default";
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const requestSpy = vi.fn(async () => {
    permission = options.requestResult ?? permission;
    notify();
    return permission;
  });

  const sendSpy = vi.fn(async () => options.sendResult ?? true);

  return {
    setPermission(next) {
      permission = next;
      notify();
    },
    getActiveListenerCount: () => listeners.size,
    sendSpy,
    requestSpy,
    getPermission: () => permission,
    getServerPermission: () => "unsupported",
    subscribePermission: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    requestPermission: requestSpy,
    send: sendSpy,
  };
}

function createInMemoryHabitRepo(initial: StoredData) {
  let data: StoredData = structuredClone(initial);
  const store: LocalHabitStore = {
    async loadData(): Promise<LoadDataResult> {
      return { status: "ok", data: structuredClone(data) };
    },
    async saveData(next: StoredData): Promise<void> {
      data = structuredClone(next);
    },
    parseImportJson(rawJson: string): StoredData {
      return JSON.parse(rawJson) as StoredData;
    },
    async resetData(timezone: string): Promise<StoredData> {
      data = {
        schemaVersion: 1,
        habits: [],
        completions: [],
        settings: { timezone, theme: "system", seenUnlocks: [] },
      };
      return structuredClone(data);
    },
  };
  return createLocalHabitRepository(store);
}

describe("<ReminderSettingsSection />", () => {
  const originalNotification = globalThis.Notification;
  const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
    window,
    "localStorage",
  );

  beforeEach(() => {
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(window, "localStorage", originalLocalStorageDescriptor);
    }
    window.localStorage.clear();
  });

  afterEach(() => {
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(window, "localStorage", originalLocalStorageDescriptor);
    }
    if (originalNotification) {
      Object.defineProperty(globalThis, "Notification", {
        value: originalNotification,
        configurable: true,
        writable: true,
      });
    } else {
      Reflect.deleteProperty(globalThis, "Notification");
    }
    vi.restoreAllMocks();
  });

  it("requests permission, persists reminder settings, sends test notification, and explains platform caveats", async () => {
    const user = userEvent.setup();
    const instances: Array<{ title: string; options?: NotificationOptions }> = [];
    const requestPermission = vi.fn(async () => {
      MockNotification.permission = "granted";
      return "granted" as NotificationPermission;
    });

    class MockNotification {
      static permission: NotificationPermission = "default";
      static requestPermission = requestPermission;
      constructor(title: string, options?: NotificationOptions) {
        instances.push({ title, options });
      }
    }

    Object.defineProperty(globalThis, "Notification", {
      value: MockNotification,
      configurable: true,
      writable: true,
    });

    render(<ReminderSettingsSection />);

    expect(screen.getByText("Platform notes (best effort)")).toBeInTheDocument();
    expect(screen.getByText("Permission not yet requested")).toBeInTheDocument();

    await user.click(screen.getByLabelText("Enable daily reminder"));
    const timeInput = screen.getByLabelText(/Reminder time/i);
    await user.clear(timeInput);
    await user.type(timeInput, "20:15");
    await user.click(screen.getByRole("button", { name: "Save reminder" }));

    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Reminder preference saved.")).toBeInTheDocument();
    expect(defaultReminderStore.load()).toEqual({
      enabled: true,
      time: "20:15",
      lastNotifiedDate: null,
    });

    await user.click(screen.getByRole("button", { name: "Send test notification" }));
    expect(await screen.findByText("Test notification sent.")).toBeInTheDocument();
    expect(instances).toHaveLength(1);
    expect(instances[0]?.title).toBe("Sproutine test reminder");
  });

  it("warns and disables reminders if browser notification permission is denied", async () => {
    const user = userEvent.setup();

    class DeniedNotification {
      static permission: NotificationPermission = "denied";
      static requestPermission = vi.fn(async () => "denied" as NotificationPermission);
    }

    Object.defineProperty(globalThis, "Notification", {
      value: DeniedNotification,
      configurable: true,
      writable: true,
    });

    render(<ReminderSettingsSection />);

    await user.click(screen.getByLabelText("Enable daily reminder"));
    await user.click(screen.getByRole("button", { name: "Save reminder" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/blocked or not allowed/i);
    expect(defaultReminderStore.load().enabled).toBe(false);
  });

  it("updates browser-backed UI when a cross-tab storage event changes reminder settings", async () => {
    class GrantedNotification {
      static permission: NotificationPermission = "granted";
      static requestPermission = vi.fn(async () => "granted" as NotificationPermission);
    }

    Object.defineProperty(globalThis, "Notification", {
      value: GrantedNotification,
      configurable: true,
      writable: true,
    });

    render(<ReminderSettingsSection />);

    const timeInput = screen.getByLabelText(/Reminder time/i) as HTMLInputElement;
    expect(timeInput.value).toBe("09:00");

    act(() => {
      window.localStorage.setItem(
        REMINDER_STORAGE_KEY,
        JSON.stringify({
          enabled: true,
          time: "19:45",
          lastNotifiedDate: null,
        }),
      );
      window.dispatchEvent(new Event("storage"));
    });

    expect(timeInput.value).toBe("19:45");
    expect(screen.getByLabelText("Enable daily reminder")).toBeChecked();
  });

  it("reads, saves, receives external updates, and unsubscribes using an injected store even when window.localStorage throws", async () => {
    const user = userEvent.setup();

    // Sabotage real browser localStorage and remove Notification to detect any hidden access
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("Forbidden direct localStorage access!");
      },
    });
    Reflect.deleteProperty(globalThis, "Notification");

    const fakeStore = createFakeReminderStore({
      enabled: true,
      time: "08:45",
      lastNotifiedDate: null,
    });
    const fakeNotifications = createFakeNotificationGateway({
      initialPermission: "default",
      requestResult: "granted",
      sendResult: true,
    });

    const { unmount } = render(
      <ReminderSettingsSection store={fakeStore} notifications={fakeNotifications} />,
    );

    expect(fakeStore.getActiveListenerCount()).toBe(1);
    expect(fakeNotifications.getActiveListenerCount()).toBe(1);

    const checkbox = screen.getByLabelText("Enable daily reminder") as HTMLInputElement;
    const timeInput = screen.getByLabelText(/Reminder time/i) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(timeInput.value).toBe("08:45");
    expect(screen.getByText("Permission not yet requested")).toBeInTheDocument();

    // Saving through injected store requests permission via injected gateway and updates UI
    await user.clear(timeInput);
    await user.type(timeInput, "21:10");
    await user.click(screen.getByRole("button", { name: "Save reminder" }));

    expect(fakeNotifications.requestSpy).toHaveBeenCalledTimes(1);
    expect(fakeStore.saveSpy).toHaveBeenCalledWith({
      enabled: true,
      time: "21:10",
      lastNotifiedDate: null,
    });
    expect(await screen.findByText("Reminder preference saved.")).toBeInTheDocument();
    expect(screen.getByText("Notifications allowed")).toBeInTheDocument();

    // External update pushed by injected store updates rendered UI without touching localStorage
    act(() => {
      fakeStore.push({
        enabled: false,
        time: "07:15",
        lastNotifiedDate: "2026-03-10",
      });
    });

    expect(checkbox.checked).toBe(false);
    expect(timeInput.value).toBe("07:15");

    // External permission update reflected via injected gateway subscription
    act(() => {
      fakeNotifications.setPermission("denied");
    });
    expect(screen.getByText("Notifications blocked in browser")).toBeInTheDocument();

    // Unmount releases both subscriptions cleanly
    unmount();
    expect(fakeStore.getActiveListenerCount()).toBe(0);
    expect(fakeNotifications.getActiveListenerCount()).toBe(0);
  });

  it("drives <ReminderWatcher /> exclusively via injected store/clock/notifications without touching localStorage and unsubscribes on unmount", async () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("Forbidden direct localStorage access!");
      },
    });
    Reflect.deleteProperty(globalThis, "Notification");

    const fakeStore = createFakeReminderStore({
      enabled: true,
      time: "10:00",
      lastNotifiedDate: null,
    });
    const fakeNotifications = createFakeNotificationGateway({
      initialPermission: "granted",
      sendResult: true,
    });
    // 2026-03-10T02:30:00Z is 09:30 in Asia/Jakarta -> initially before 10:00
    const fakeClock = { now: () => new Date("2026-03-10T02:30:00.000Z") };

    const repo = createInMemoryHabitRepo({
      schemaVersion: 1,
      habits: [
        {
          id: "h-1",
          name: "Drink water",
          plantId: "sunflower",
          schedule: { type: "daily" },
          startDate: "2026-03-01",
          archivedAt: null,
          createdAt: "2026-03-01T00:00:00.000Z",
        },
      ],
      completions: [],
      settings: { timezone: "Asia/Jakarta", theme: "light", seenUnlocks: [] },
    });

    const { unmount } = render(
      <SproutineProvider repository={repo} todayOverride="2026-03-10">
        <ReminderWatcher
          store={fakeStore}
          clock={fakeClock}
          notifications={fakeNotifications}
        />
      </SproutineProvider>,
    );

    await waitFor(() => {
      expect(fakeStore.getActiveListenerCount()).toBe(1);
    });
    expect(fakeNotifications.sendSpy).not.toHaveBeenCalled();

    // Updating reminder time via injected store triggers subscription -> now due (09:00 <= 09:30)
    act(() => {
      fakeStore.push({
        enabled: true,
        time: "09:00",
        lastNotifiedDate: null,
      });
    });

    await waitFor(() => {
      expect(fakeNotifications.sendSpy).toHaveBeenCalledTimes(1);
    });
    expect(fakeStore.getSnapshot().lastNotifiedDate).toBe("2026-03-10");

    unmount();
    expect(fakeStore.getActiveListenerCount()).toBe(0);
  });
});
