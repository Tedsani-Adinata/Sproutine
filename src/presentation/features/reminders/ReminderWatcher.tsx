"use client";

import { useEffect, useRef } from "react";
import { useSproutine } from "@/composition/SproutineProvider";
import type {
  NotificationGateway,
  ReminderClock,
  ReminderSettingsStore,
} from "@/application/ports/reminders";
import { checkAndSendDailyReminder } from "@/application/reminders";
import { messages } from "@/presentation/i18n/en";
import {
  defaultNotificationGateway,
  defaultReminderClock,
  defaultReminderStore,
} from "@/composition/reminders";

export interface ReminderWatcherProps {
  store?: ReminderSettingsStore;
  clock?: ReminderClock;
  notifications?: NotificationGateway;
}

export function ReminderWatcher({
  store = defaultReminderStore,
  clock = defaultReminderClock,
  notifications = defaultNotificationGateway,
}: ReminderWatcherProps = {}) {
  const { status, data, activeHabits, today } = useSproutine();
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (status !== "ready" || typeof window === "undefined") return;

    const checkReminder = async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await checkAndSendDailyReminder(
          { store, clock, notifications },
          {
            habits: activeHabits,
            completions: data.completions,
            today,
            timezone: data.settings.timezone,
            formatNotification: (pendingCount) => ({
              title: messages.reminders.notificationTitle,
              body: messages.reminders.notificationBody(pendingCount),
            }),
          },
        );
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
    document.addEventListener("visibilitychange", handleVisibility);
    const unsubscribeStore = store.subscribe(() => {
      void checkReminder();
    });

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      unsubscribeStore();
    };
  }, [
    status,
    data.completions,
    data.settings.timezone,
    activeHabits,
    today,
    store,
    clock,
    notifications,
  ]);

  return null;
}
