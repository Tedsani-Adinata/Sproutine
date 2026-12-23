"use client";

import { useState } from "react";
import { Button } from "@/presentation/components/Button";
import { ConfirmDialog } from "@/presentation/components/ConfirmDialog";
import { Modal } from "@/presentation/components/Modal";
import { Plant } from "@/presentation/features/garden/Plant";
import {
  HabitForm,
  type HabitFormValues,
} from "@/presentation/features/habits/HabitForm";
import { useSproutine } from "@/composition/SproutineProvider";
import { calculatePlantCondition } from "@/domain/condition";
import { calculateGrowthProgress } from "@/domain/growth";
import { getPlantSpeciesById } from "@/domain/plants";
import { calculateCurrentStreak, calculateLongestStreak } from "@/domain/streak";
import type { Habit } from "@/domain/types";
import {
  formatScheduleSummary,
  messages,
  PLANT_NAMES,
  STAGE_LABELS,
} from "@/presentation/i18n/en";

export default function HabitsPage() {
  const {
    status,
    data,
    activeHabits,
    unlockedPlantIds,
    today,
    createHabit,
    updateHabit,
    archiveHabit,
  } = useSproutine();

  const [creating, setCreating] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [archivingHabit, setArchivingHabit] = useState<Habit | null>(null);
  const [archivingBusy, setArchivingBusy] = useState(false);

  async function handleCreate(values: HabitFormValues) {
    await createHabit(values);
    setCreating(false);
  }

  async function handleUpdate(values: HabitFormValues) {
    if (!editingHabit) return;
    await updateHabit(editingHabit.id, values);
    setEditingHabit(null);
  }

  async function handleArchiveConfirm() {
    if (!archivingHabit) return;
    setArchivingBusy(true);
    try {
      await archiveHabit(archivingHabit.id);
      setArchivingHabit(null);
    } catch {
      setArchivingHabit(null);
    } finally {
      setArchivingBusy(false);
    }
  }

  if (status === "loading") {
    return (
      <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
        {messages.common.loading}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
            {messages.habits.heading}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {messages.habits.subtitle}
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>{messages.habits.addNew}</Button>
      </div>

      {activeHabits.length === 0 ? (
        <section className="rounded-3xl bg-[var(--surface-card)] p-8 text-center shadow-[var(--shadow-card)]">
          <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
            {messages.habits.emptyTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {messages.habits.emptyDescription}
          </p>
          <div className="mt-4 flex justify-center">
            <Button onClick={() => setCreating(true)}>{messages.habits.addNew}</Button>
          </div>
        </section>
      ) : (
        <ul className="space-y-3">
          {activeHabits.map((habit) => {
            const plant = getPlantSpeciesById(habit.plantId);
            const plantName = PLANT_NAMES[habit.plantId];
            const growth = calculateGrowthProgress(
              habit,
              data.completions,
              plant.rarity,
              today,
            );
            const condition = calculatePlantCondition(habit, data.completions, today);
            const currentStreak = calculateCurrentStreak(habit, data.completions, today);
            const longestStreak = calculateLongestStreak(habit, data.completions, today);

            return (
              <li
                key={habit.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)] transition-shadow duration-200 hover:shadow-[var(--shadow-card-hover)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <Plant
                    species={habit.plantId}
                    stage={growth.stage}
                    condition={condition}
                    size={64}
                    className="shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-[var(--ink-primary)]">
                      {habit.name}
                    </h2>
                    <p className="mt-0.5 text-xs tabular-nums text-[var(--ink-muted)]">
                      {plantName} · {formatScheduleSummary(habit.schedule)} ·{" "}
                      {STAGE_LABELS[growth.stage]} (
                      {messages.habits.pointsLabel(growth.points)})
                    </p>
                    <p className="mt-1 text-xs font-semibold tabular-nums text-[var(--ink-accent)]">
                      {messages.checklist.currentStreak(currentStreak)} ·{" "}
                      <span className="font-normal text-[var(--ink-muted)]">
                        {messages.checklist.longestStreak(longestStreak)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditingHabit(habit)}
                  >
                    {messages.habits.editHabit}
                  </Button>
                  <Button
                    variant="dangerGhost"
                    size="sm"
                    onClick={() => setArchivingHabit(habit)}
                  >
                    {messages.habits.archiveHabit}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={creating}
        title={messages.habits.addNew}
        onClose={() => setCreating(false)}
      >
        <HabitForm
          unlockedPlantIds={unlockedPlantIds}
          onSubmit={handleCreate}
          onCancel={() => setCreating(false)}
        />
      </Modal>

      <Modal
        open={editingHabit !== null}
        title={messages.habits.editHabit}
        onClose={() => setEditingHabit(null)}
      >
        {editingHabit && (
          <HabitForm
            unlockedPlantIds={unlockedPlantIds}
            initialHabit={editingHabit}
            onSubmit={handleUpdate}
            onCancel={() => setEditingHabit(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={archivingHabit !== null}
        title={messages.habits.archiveConfirmTitle}
        description={
          archivingHabit ? messages.habits.archiveConfirmBody(archivingHabit.name) : ""
        }
        confirmLabel={messages.habits.archiveConfirmAction}
        busy={archivingBusy}
        onCancel={() => setArchivingHabit(null)}
        onConfirm={() => void handleArchiveConfirm()}
      />
    </div>
  );
}
