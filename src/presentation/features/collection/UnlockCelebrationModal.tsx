"use client";

import { useState } from "react";
import { Button } from "@/presentation/components/Button";
import { Modal } from "@/presentation/components/Modal";
import { Plant } from "@/presentation/features/garden/Plant";
import type { PlantId, PlantSpecies } from "@/domain/types";
import {
  formatUnlockRequirementLong,
  messages,
  PLANT_NAMES,
  RARITY_LABELS,
} from "@/presentation/i18n/en";

export interface UnlockCelebrationModalProps {
  unlocks: readonly PlantSpecies[];
  onDismiss: (plantIds: PlantId[]) => Promise<void> | void;
}

export function UnlockCelebrationModal({
  unlocks,
  onDismiss,
}: UnlockCelebrationModalProps) {
  const [locallyDismissedIds, setLocallyDismissedIds] = useState<readonly PlantId[]>([]);

  const visibleUnlocks = unlocks.filter(
    (plant) => !locallyDismissedIds.includes(plant.id),
  );

  if (visibleUnlocks.length === 0) return null;

  const title =
    visibleUnlocks.length === 1
      ? messages.collection.celebrationTitleSingle
      : messages.collection.celebrationTitleMultiple(visibleUnlocks.length);

  function handleDismiss() {
    const ids = visibleUnlocks.map((plant) => plant.id);
    setLocallyDismissedIds((prev) => [...new Set([...prev, ...ids])]);
    void Promise.resolve(onDismiss(ids)).catch(() => {
      // Keep modal dismissed locally even if network sync fails; sync banner reports error.
    });
  }

  return (
    <Modal open title={title} onClose={handleDismiss}>
      <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
        {messages.collection.celebrationSubtitle}
      </p>

      <ul className="mt-4 space-y-3">
        {visibleUnlocks.map((plant) => (
          <li
            key={plant.id}
            className="flex items-center gap-3.5 rounded-2xl bg-[var(--surface-done)] p-3.5"
          >
            <Plant
              species={plant.id}
              stage="blooming"
              condition="healthy"
              size={64}
              isLevelingUp
              className="shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-[var(--ink-primary)]">
                  {PLANT_NAMES[plant.id]}
                </span>
                <span className="rounded-full bg-[var(--surface-badge-stage)] px-2 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                  {RARITY_LABELS[plant.rarity]}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {formatUnlockRequirementLong(plant)}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex justify-end">
        <Button onClick={handleDismiss}>{messages.collection.celebrationAction}</Button>
      </div>
    </Modal>
  );
}
