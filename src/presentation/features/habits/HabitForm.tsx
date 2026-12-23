"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/presentation/components/Button";
import { Plant } from "@/presentation/features/garden/Plant";
import type { IsoWeekday } from "@/shared/date";
import { PLANT_SPECIES } from "@/domain/plants";
import type { Habit, PlantId, Schedule } from "@/domain/types";
import {
  formatUnlockHint,
  messages,
  PLANT_NAMES,
  WEEKDAY_FULL,
  WEEKDAY_SHORT,
} from "@/presentation/i18n/en";

const ALL_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];
const MAX_HABIT_NAME_LENGTH = 60;

export interface HabitFormValues {
  name: string;
  plantId: PlantId;
  schedule: Schedule;
}

export interface HabitFormProps {
  unlockedPlantIds: readonly PlantId[];
  initialHabit?: Habit;
  onSubmit: (values: HabitFormValues) => Promise<void> | void;
  onCancel: () => void;
}

export function HabitForm({
  unlockedPlantIds,
  initialHabit,
  onSubmit,
  onCancel,
}: HabitFormProps) {
  const nameInputId = useId();
  const [name, setName] = useState(initialHabit?.name ?? "");
  const [scheduleType, setScheduleType] = useState<"daily" | "weekdays">(
    initialHabit?.schedule.type ?? "daily",
  );
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>(
    initialHabit?.schedule.type === "weekdays" ? initialHabit.schedule.days : [1, 3, 5],
  );
  const [plantId, setPlantId] = useState<PlantId>(
    initialHabit?.plantId ?? unlockedPlantIds[0] ?? "sunflower",
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const unlockedSet = new Set(unlockedPlantIds);

  function toggleWeekday(day: IsoWeekday) {
    setWeekdays((prev) =>
      prev.includes(day)
        ? prev.filter((item) => item !== day)
        : [...prev, day].sort((a, b) => a - b),
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setError(messages.habits.form.errors.nameRequired);
      return;
    }
    if (trimmedName.length > MAX_HABIT_NAME_LENGTH) {
      setError(messages.habits.form.errors.nameTooLong);
      return;
    }

    let schedule: Schedule;
    if (scheduleType === "daily") {
      schedule = { type: "daily" };
    } else {
      const uniqueSortedDays = [...new Set(weekdays)].sort(
        (a, b) => a - b,
      ) as IsoWeekday[];
      if (uniqueSortedDays.length === 0) {
        setError(messages.habits.form.errors.weekdaysRequired);
        return;
      }
      schedule = { type: "weekdays", days: uniqueSortedDays };
    }

    const isAllowedPlant = unlockedSet.has(plantId) || initialHabit?.plantId === plantId;
    if (!isAllowedPlant) {
      setError(messages.habits.form.errors.plantLocked);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: trimmedName,
        plantId,
        schedule,
      });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : messages.habits.form.errors.saveFailed,
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[var(--surface-danger-soft)] px-3.5 py-2.5 text-sm text-[var(--ink-danger)]"
        >
          {error}
        </p>
      )}

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={nameInputId}
            className="text-sm font-medium text-[var(--ink-primary)]"
          >
            {messages.habits.form.nameLabel}
          </label>
          <span className="text-xs tabular-nums text-[var(--ink-muted)]">
            {name.trim().length} / {MAX_HABIT_NAME_LENGTH}
          </span>
        </div>
        <input
          id={nameInputId}
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={messages.habits.form.namePlaceholder}
          className="mt-1.5 w-full rounded-xl bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] shadow-[var(--shadow-input)] transition-colors placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface-input-focus)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--accent-leaf)]"
        />
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          {messages.habits.form.nameHint}
        </p>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-[var(--ink-primary)]">
          {messages.habits.form.scheduleLabel}
        </legend>
        <div className="flex flex-wrap gap-2.5">
          <label
            className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-sm transition-colors ${
              scheduleType === "daily"
                ? "bg-[var(--surface-done)] font-medium text-[var(--ink-healthy)]"
                : "bg-[var(--surface-card-subtle)] text-[var(--ink-primary)] hover:bg-[var(--surface-card-hover)]"
            }`}
          >
            <input
              type="radio"
              name="scheduleType"
              checked={scheduleType === "daily"}
              onChange={() => setScheduleType("daily")}
              className="accent-[var(--accent-leaf)]"
            />
            <span>{messages.habits.form.dailyOption}</span>
          </label>
          <label
            className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-sm transition-colors ${
              scheduleType === "weekdays"
                ? "bg-[var(--surface-done)] font-medium text-[var(--ink-healthy)]"
                : "bg-[var(--surface-card-subtle)] text-[var(--ink-primary)] hover:bg-[var(--surface-card-hover)]"
            }`}
          >
            <input
              type="radio"
              name="scheduleType"
              checked={scheduleType === "weekdays"}
              onChange={() => setScheduleType("weekdays")}
              className="accent-[var(--accent-leaf)]"
            />
            <span>{messages.habits.form.weekdaysOption}</span>
          </label>
        </div>

        {scheduleType === "weekdays" && (
          <div
            className="flex flex-wrap gap-1.5 pt-1"
            role="group"
            aria-label={messages.habits.form.weekdaysGroupAriaLabel}
          >
            {ALL_WEEKDAYS.map((day) => {
              const selected = weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-label={WEEKDAY_FULL[day]}
                  aria-pressed={selected}
                  onClick={() => toggleWeekday(day)}
                  className={`min-h-10 min-w-11 cursor-pointer rounded-xl px-2.5 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
                    selected
                      ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                      : "bg-[var(--surface-card-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-secondary-btn)]"
                  }`}
                >
                  {WEEKDAY_SHORT[day]}
                </button>
              );
            })}
          </div>
        )}

        {initialHabit && (
          <p className="text-xs text-[var(--ink-muted)]">
            {messages.habits.form.retroactiveNote}
          </p>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-[var(--ink-primary)]">
          {messages.habits.form.plantLabel}
        </legend>
        <p className="text-xs text-[var(--ink-muted)]">
          {messages.habits.form.plantHint}
        </p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PLANT_SPECIES.map((plant) => {
            const isUnlocked = unlockedSet.has(plant.id);
            const isKeptCurrent = !isUnlocked && initialHabit?.plantId === plant.id;
            const isSelectable = isUnlocked || isKeptCurrent;
            const isSelected = plantId === plant.id;

            return (
              <button
                key={plant.id}
                type="button"
                disabled={!isSelectable}
                aria-pressed={isSelected}
                onClick={() => setPlantId(plant.id)}
                className={`relative flex flex-col items-center rounded-2xl p-2.5 text-center transition-[background-color,box-shadow,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
                  isSelected
                    ? "bg-[var(--surface-done)] shadow-[var(--shadow-card)]"
                    : isSelectable
                      ? "cursor-pointer bg-[var(--surface-card-subtle)] hover:bg-[var(--surface-card-hover)]"
                      : "cursor-not-allowed bg-[var(--surface-card-muted)] opacity-55"
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-leaf)] text-white"
                  >
                    <svg width="11" height="11" viewBox="0 0 16 16">
                      <path
                        d="M3 8.5 L6.5 12 L13 4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                )}
                <Plant
                  species={plant.id}
                  stage="blooming"
                  condition={isSelectable ? "healthy" : "wilted"}
                  size={50}
                />
                <span
                  className={`mt-1 text-xs font-semibold ${
                    isSelected ? "text-[var(--ink-healthy)]" : "text-[var(--ink-primary)]"
                  }`}
                >
                  {PLANT_NAMES[plant.id]}
                </span>
                {!isUnlocked && (
                  <span className="mt-0.5 text-[11px] leading-tight text-[var(--ink-muted)]">
                    {isKeptCurrent
                      ? messages.habits.form.keptPlantHint
                      : `${messages.habits.form.lockedPlantHint} · ${formatUnlockHint(plant)}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {messages.habits.form.cancel}
        </Button>
        <Button type="submit" disabled={submitting}>
          {initialHabit
            ? messages.habits.form.submitUpdate
            : messages.habits.form.submitCreate}
        </Button>
      </div>
    </form>
  );
}
