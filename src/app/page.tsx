"use client";

import { useState } from "react";
import { Modal } from "@/presentation/components/Modal";
import { Garden } from "@/presentation/features/garden/Garden";
import { DailyChecklist } from "@/presentation/features/habits/DailyChecklist";
import {
  HabitForm,
  type HabitFormValues,
} from "@/presentation/features/habits/HabitForm";
import { OnboardingEmptyState } from "@/presentation/features/habits/OnboardingEmptyState";
import { useSproutine } from "@/composition/SproutineProvider";
import { messages, type StarterTemplate } from "@/presentation/i18n/en";

export default function HomePage() {
  const {
    status,
    data,
    activeHabits,
    unlockedPlantIds,
    today,
    reactions,
    createHabit,
    setCompletion,
  } = useSproutine();

  const [createModalOpen, setCreateModalOpen] = useState(false);

  async function handleSelectTemplate(template: StarterTemplate) {
    try {
      await createHabit({
        name: template.name,
        plantId: template.plantId,
        schedule: template.schedule,
      });
    } catch {
      // Sync error banner in AppShell surfaces backend failures.
    }
  }

  async function handleCreateHabit(values: HabitFormValues) {
    await createHabit(values);
    setCreateModalOpen(false);
  }

  if (status === "loading") {
    return (
      <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
        {messages.common.loading}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {activeHabits.length === 0 ? (
        <OnboardingEmptyState
          onSelectTemplate={handleSelectTemplate}
          onCreateCustom={() => setCreateModalOpen(true)}
        />
      ) : (
        <>
          <h1 className="sr-only">{messages.app.name}</h1>
          <Garden
            habits={activeHabits}
            completions={data.completions}
            today={today}
            reactions={reactions}
            onAddHabitClick={() => setCreateModalOpen(true)}
          />
          <DailyChecklist
            habits={activeHabits}
            completions={data.completions}
            today={today}
            onToggleCompletion={setCompletion}
          />
        </>
      )}

      <Modal
        open={createModalOpen}
        title={messages.habits.addNew}
        onClose={() => setCreateModalOpen(false)}
      >
        <HabitForm
          unlockedPlantIds={unlockedPlantIds}
          onSubmit={handleCreateHabit}
          onCancel={() => setCreateModalOpen(false)}
        />
      </Modal>
    </div>
  );
}
