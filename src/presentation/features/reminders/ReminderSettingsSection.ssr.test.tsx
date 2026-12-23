// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  defaultNotificationGateway,
  defaultReminderStore,
} from "@/composition/reminders";
import { ReminderSettingsSection } from "./ReminderSettingsSection";

describe("<ReminderSettingsSection /> server rendering (no window or localStorage)", () => {
  it("renders cleanly on the server without accessing window, localStorage, or Notification", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof Notification).toBe("undefined");

    const originalDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("Forbidden localStorage access during SSR!");
      },
    });

    try {
      const snap1 = defaultReminderStore.getServerSnapshot();
      const snap2 = defaultReminderStore.getServerSnapshot();
      expect(Object.is(snap1, snap2)).toBe(true);
      expect(snap1).toEqual({
        enabled: false,
        time: "09:00",
        lastNotifiedDate: null,
      });
      expect(defaultNotificationGateway.getServerPermission()).toBe("unsupported");

      const html = renderToString(<ReminderSettingsSection />);
      expect(html).toContain("Daily Reminders");
      expect(html).toContain("Notifications are not supported in this browser");
      expect(html).toContain('value="09:00"');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, "localStorage", originalDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, "localStorage");
      }
    }
  });
});
