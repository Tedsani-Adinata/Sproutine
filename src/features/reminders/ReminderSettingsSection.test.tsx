import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadReminderSettings } from "@/lib/reminders";
import { ReminderSettingsSection } from "./ReminderSettingsSection";

describe("<ReminderSettingsSection />", () => {
  const originalNotification = globalThis.Notification;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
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
    expect(loadReminderSettings(window.localStorage)).toEqual({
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
    expect(loadReminderSettings(window.localStorage).enabled).toBe(false);
  });
});
