"use client";

import { useEffect, useRef } from "react";
import { useSproutine } from "@/features/habits/SproutineProvider";
import { isScheduledOnDate } from "@/lib/domain/schedule";
import { messages } from "@/lib/i18n/en";
import {
  dispatchBrowserNotification,
  getNotificationPermissionState,
  loadReminderSettings,
  REMINDER_CHANGE_EVENT,
  saveReminderSettings,
  shouldFireReminder,
} from "@/lib/reminders";

export function ReminderWatcher() {
  const { status, data, activeHabits, today } = useSproutine();
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (status !== "ready" || typeof window === "undefined") return;

    const checkReminder = async () => {
      if (inFlightRef.current) return;
      if (getNotificationPermissionState() !== "granted") return;

      const settings = loadReminderSettings();
      if (!settings.enabled) return;

      const completedHabitIds = new Set(
        data.completions
          .filter((completion) => completion.date === today)
          .map((completion) => completion.habitId),
      );
      const pendingCount = activeHabits.filter(
        (habit) => isScheduledOnDate(habit, today) && !completedHabitIds.has(habit.id),
      ).length;

      if (
        !shouldFireReminder(settings, {
          now: new Date(),
          today,
          timezone: data.settings.timezone,
          pendingCount,
        })
      ) {
        return;
      }

      inFlightRef.current = true;
      try {
        const delivered = await dispatchBrowserNotification(
          messages.reminders.notificationTitle,
          messages.reminders.notificationBody(pendingCount),
        );
        if (delivered) {
          saveReminderSettings({ ...settings, lastNotifiedDate: today });
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    void checkReminder();
    const interval = window.setInterval(() => void checkReminder(), 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkReminder();
      }
    };
    const handleReminderChange = () => {
      void checkReminder();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener(REMINDER_CHANGE_EVENT, handleReminderChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener(REMINDER_CHANGE_EVENT, handleReminderChange);
    };
  }, [status, data.completions, data.settings.timezone, activeHabits, today]);

  return null;
}
