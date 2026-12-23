"use client";

import { Plant } from "@/presentation/features/garden/Plant";
import type { LocalDate } from "@/shared/date";
import type { Completion, Habit, PlantRarity } from "@/domain/types";
import { getPlantUnlockProgressList } from "@/domain/unlocks";
import {
  formatUnlockProgressLabel,
  formatUnlockRequirementLong,
  messages,
  PLANT_NAMES,
  RARITY_LABELS,
} from "@/presentation/i18n/en";

export interface PlantCollectionProps {
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
}

const RARITY_STYLES: Readonly<Record<PlantRarity, string>> = {
  common: "bg-[var(--surface-badge-stage)] text-[var(--ink-secondary)]",
  rare: "bg-[var(--surface-badge-thirsty)] text-[var(--ink-thirsty)]",
  epic: "bg-[var(--surface-badge-healthy)] text-[var(--ink-healthy)]",
};

export function PlantCollection({ habits, completions, today }: PlantCollectionProps) {
  const progressList = getPlantUnlockProgressList(habits, completions, today);
  const unlockedCount = progressList.filter((item) => item.unlocked).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
            {messages.collection.heading}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {messages.collection.subtitle}
          </p>
        </div>
        <span className="rounded-full bg-[var(--surface-badge-healthy)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--ink-healthy)]">
          {messages.collection.unlockedCount(unlockedCount, progressList.length)}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {progressList.map((item) => {
          const { plant, unlocked, current, target, percentage } = item;
          const plantName = PLANT_NAMES[plant.id];

          return (
            <article
              key={plant.id}
              data-testid={`collection-card-${plant.id}`}
              className={`flex flex-col rounded-2xl p-4 transition-[box-shadow,transform] duration-200 ${
                unlocked
                  ? "bg-[var(--surface-card)] shadow-[var(--shadow-card)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]"
                  : "bg-[var(--surface-card-locked)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${RARITY_STYLES[plant.rarity]}`}
                >
                  {RARITY_LABELS[plant.rarity]}
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    unlocked
                      ? "bg-[var(--surface-badge-healthy)] text-[var(--ink-healthy)]"
                      : "bg-[var(--surface-badge-stage)] text-[var(--ink-muted)]"
                  }`}
                >
                  {unlocked ? (
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="M3 8.5 L6.5 12 L13 4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                      <rect
                        x="3.5"
                        y="7.5"
                        width="9"
                        height="6.5"
                        rx="1.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                      <path
                        d="M5.5 7.5 V5.5 A2.5 2.5 0 0 1 10.5 5.5 V7.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                    </svg>
                  )}
                  <span>
                    {unlocked
                      ? messages.collection.statusUnlocked
                      : messages.collection.statusLocked}
                  </span>
                </span>
              </div>

              <div className="my-3 flex justify-center">
                <Plant
                  species={plant.id}
                  stage="blooming"
                  condition={unlocked ? "healthy" : "wilted"}
                  size={96}
                  className={unlocked ? "" : "opacity-65"}
                />
              </div>

              <h2 className="text-center text-base font-semibold text-[var(--ink-primary)]">
                {plantName}
              </h2>
              <p className="mt-1 text-center text-xs text-[var(--ink-muted)]">
                {formatUnlockRequirementLong(plant)}
              </p>

              {!unlocked && (
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums text-[var(--ink-secondary)]">
                    <span>
                      {formatUnlockProgressLabel(
                        plant.unlockRequirement,
                        current,
                        target,
                      )}
                    </span>
                    <span>{percentage}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={plantName}
                    aria-valuemin={0}
                    aria-valuemax={target}
                    aria-valuenow={current}
                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-progress-track)]"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-leaf)] transition-all"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
