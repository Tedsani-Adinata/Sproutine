"use client";

import { useState } from "react";
import { getPlantById } from "@/data/plants";
import { formatLocalDateDisplay, getPreviousLocalDate, type LocalDate } from "@/lib/date";
import { isScheduledOnDate } from "@/lib/domain/schedule";
import { calculateCurrentStreak, calculateLongestStreak } from "@/lib/domain/streak";
import type { Completion, Habit } from "@/lib/domain/types";
import { formatScheduleSummary, messages } from "@/lib/i18n/en";

export interface DailyChecklistProps {
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
  onToggleCompletion: (
    habitId: string,
    date: LocalDate,
    completed: boolean,
  ) => Promise<void>;
}

export function DailyChecklist({
  habits,
  completions,
  today,
  onToggleCompletion,
}: DailyChecklistProps) {
  const [view, setView] = useState<"today" | "yesterday">("today");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const yesterday = getPreviousLocalDate(today);
  const selectedDate = view === "today" ? today : yesterday;

  const scheduledHabits = habits.filter((habit) =>
    isScheduledOnDate(habit, selectedDate),
  );

  const completedHabitIds = new Set(
    completions
      .filter((completion) => completion.date === selectedDate)
      .map((completion) => completion.habitId),
  );

  async function handleToggle(habit: Habit, currentlyDone: boolean) {
    setErrorMessage(null);
    setPendingId(habit.id);
    try {
      await onToggleCompletion(habit.id, selectedDate, !currentlyDone);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : messages.checklist.toggleErrorFallback,
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section
      aria-labelledby="checklist-heading"
      className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="checklist-heading"
            className="text-xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
          >
            {view === "today"
              ? messages.checklist.headingToday
              : messages.checklist.headingYesterday}
          </h2>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            {formatLocalDateDisplay(selectedDate)}
            {view === "yesterday" ? ` · ${messages.checklist.backfillHint}` : ""}
          </p>
        </div>

        <div
          role="group"
          aria-label={messages.checklist.dayGroupAriaLabel}
          className="inline-flex rounded-xl bg-[var(--surface-card-muted)] p-1"
        >
          <button
            type="button"
            onClick={() => setView("yesterday")}
            aria-pressed={view === "yesterday"}
            className={`min-h-9 cursor-pointer rounded-lg px-3 py-1 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
              view === "yesterday"
                ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                : "text-[var(--ink-secondary)] hover:bg-[var(--surface-card-hover)]"
            }`}
          >
            {messages.checklist.viewYesterday}
          </button>
          <button
            type="button"
            onClick={() => setView("today")}
            aria-pressed={view === "today"}
            className={`min-h-9 cursor-pointer rounded-lg px-3 py-1 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
              view === "today"
                ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                : "text-[var(--ink-secondary)] hover:bg-[var(--surface-card-hover)]"
            }`}
          >
            {messages.checklist.viewToday}
          </button>
        </div>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-[var(--surface-danger-soft)] px-3.5 py-2.5 text-sm text-[var(--ink-danger)]"
        >
          {errorMessage}
        </p>
      )}

      {scheduledHabits.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-[var(--surface-card-muted)] px-4 py-6 text-center text-sm text-[var(--ink-muted)]">
          {view === "today"
            ? messages.checklist.emptyScheduledToday
            : messages.checklist.emptyScheduledYesterday}
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {scheduledHabits.map((habit) => {
            const isDone = completedHabitIds.has(habit.id);
            const isBusy = pendingId === habit.id;
            const currentStreak = calculateCurrentStreak(habit, completions, today);
            const longestStreak = calculateLongestStreak(habit, completions, today);
            const plant = getPlantById(habit.plantId);

            return (
              <li
                key={habit.id}
                className={`flex items-center justify-between gap-3 rounded-2xl p-3.5 transition-colors duration-150 ${
                  isDone
                    ? "bg-[var(--surface-done)] hover:bg-[var(--surface-done-hover)]"
                    : "bg-[var(--surface-card-subtle)] hover:bg-[var(--surface-card-hover)]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isDone}
                    aria-label={
                      isDone
                        ? messages.checklist.markUndone(habit.name)
                        : messages.checklist.markDone(habit.name)
                    }
                    disabled={isBusy}
                    onClick={() => void handleToggle(habit, isDone)}
                    className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-[background-color,color,box-shadow,transform] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] disabled:opacity-60 ${
                      isDone
                        ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                        : "bg-[var(--surface-checkbox)] text-[var(--ink-muted)]/35 hover:bg-[var(--surface-checkbox-hover)] hover:text-[var(--ink-accent)]"
                    }`}
                  >
                    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                      <path
                        d="M4.5 10.5 L8.2 14.2 L15.5 6.2"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={`break-words text-base leading-snug font-semibold ${
                          isDone
                            ? "text-[var(--ink-healthy)]"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {habit.name}
                      </span>
                      {isDone && (
                        <span className="rounded-full bg-[var(--surface-badge-healthy)] px-2 py-0.5 text-xs font-medium text-[var(--ink-healthy)]">
                          {messages.checklist.completedBadge}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {plant.name} · {formatScheduleSummary(habit.schedule)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5 text-right tabular-nums">
                  <span className="text-xs font-semibold text-[var(--ink-accent)]">
                    {messages.checklist.currentStreak(currentStreak)}
                  </span>
                  <span className="text-xs text-[var(--ink-muted)]">
                    {messages.checklist.longestStreak(longestStreak)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
