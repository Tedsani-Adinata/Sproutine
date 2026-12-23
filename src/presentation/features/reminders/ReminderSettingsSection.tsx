"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/presentation/components/Button";
import type {
  NotificationGateway,
  NotificationPermissionState,
  ReminderSettingsStore,
} from "@/application/ports/reminders";
import {
  saveReminderPreference,
  sendTestReminderNotification,
} from "@/application/reminders";
import type { ReminderSettings } from "@/domain/reminders";
import { messages } from "@/presentation/i18n/en";
import {
  defaultNotificationGateway,
  defaultReminderStore,
} from "@/composition/reminders";

function getPermissionLabel(permission: NotificationPermissionState): string {
  switch (permission) {
    case "granted":
      return messages.reminders.permissionGranted;
    case "denied":
      return messages.reminders.permissionDenied;
    case "default":
      return messages.reminders.permissionDefault;
    case "unsupported":
      return messages.reminders.permissionUnsupported;
  }
}

export interface ReminderSettingsSectionProps {
  store?: ReminderSettingsStore;
  notifications?: NotificationGateway;
}

export function ReminderSettingsSection({
  store = defaultReminderStore,
  notifications = defaultNotificationGateway,
}: ReminderSettingsSectionProps = {}) {
  const persisted = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const permission = useSyncExternalStore(
    notifications.subscribePermission,
    notifications.getPermission,
    notifications.getServerPermission,
  );

  const [draft, setDraft] = useState<ReminderSettings | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const settings = draft ?? persisted;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    const result = await saveReminderPreference({ store, notifications }, settings);
    if (result.status === "invalid_time") {
      setFeedback({ kind: "error", text: messages.reminders.invalidTime });
      return;
    }

    setDraft(null);
    if (result.status === "permission_blocked") {
      setFeedback({
        kind: "error",
        text: messages.reminders.permissionBlockedAlert,
      });
      return;
    }

    setFeedback({ kind: "success", text: messages.reminders.savedNotice });
  }

  async function handleTestNotification() {
    setFeedback(null);
    const sent = await sendTestReminderNotification(
      { notifications },
      {
        title: messages.reminders.testNotificationTitle,
        body: messages.reminders.testNotificationBody,
      },
    );
    setFeedback(
      sent
        ? { kind: "success", text: messages.reminders.testSentNotice }
        : { kind: "error", text: messages.reminders.testFailedNotice },
    );
  }

  return (
    <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
            {messages.reminders.title}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {messages.reminders.description}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            permission === "granted"
              ? "bg-[var(--surface-badge-healthy)] text-[var(--ink-healthy)]"
              : permission === "denied"
                ? "bg-[var(--surface-danger-soft)] text-[var(--ink-danger)]"
                : "bg-[var(--surface-card-muted)] text-[var(--ink-muted)]"
          }`}
        >
          {getPermissionLabel(permission)}
        </span>
      </div>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-3 rounded-2xl px-3.5 py-2.5 text-sm ${
            feedback.kind === "error"
              ? "bg-[var(--surface-danger-soft)] text-[var(--ink-danger)]"
              : "bg-[var(--surface-done)] text-[var(--ink-healthy)]"
          }`}
        >
          {feedback.text}
        </p>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} className="mt-4 space-y-4">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-[var(--ink-primary)]">
          <input
            type="checkbox"
            checked={settings.enabled}
            disabled={permission === "unsupported"}
            onChange={(event) => setDraft({ ...settings, enabled: event.target.checked })}
            className="h-4 w-4 rounded accent-[var(--accent-leaf)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
          />
          <span>{messages.reminders.enableLabel}</span>
        </label>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="reminder-time"
              className="block text-sm font-medium text-[var(--ink-primary)]"
            >
              {messages.reminders.timeLabel}
            </label>
            <input
              id="reminder-time"
              type="time"
              value={settings.time}
              disabled={permission === "unsupported"}
              onChange={(event) => setDraft({ ...settings, time: event.target.value })}
              className="mt-1.5 min-h-11 rounded-xl bg-[var(--surface-input)] px-3.5 py-2 text-sm tabular-nums text-[var(--ink-primary)] shadow-[var(--shadow-input)] transition-colors focus:bg-[var(--surface-input-focus)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--accent-leaf)]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={permission === "unsupported"}>
              {messages.reminders.saveButton}
            </Button>
            {permission === "default" && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void notifications.requestPermission()}
              >
                {messages.reminders.requestPermissionButton}
              </Button>
            )}
            {permission === "granted" && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleTestNotification()}
              >
                {messages.reminders.testButton}
              </Button>
            )}
          </div>
        </div>
      </form>

      <div className="mt-4 rounded-2xl bg-[var(--surface-card-subtle)] p-4">
        <p className="text-xs font-semibold text-[var(--ink-secondary)]">
          {messages.reminders.platformCaveatsTitle}
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[var(--ink-muted)]">
          {messages.reminders.platformCaveats.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
