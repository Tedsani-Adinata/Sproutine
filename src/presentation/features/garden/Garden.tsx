"use client";

import Link from "next/link";
import type { LocalDate } from "@/shared/date";
import { calculatePlantCondition } from "@/domain/condition";
import { calculateGrowthProgress } from "@/domain/growth";
import { getPlantSpeciesById } from "@/domain/plants";
import { calculateCurrentStreak } from "@/domain/streak";
import type { Completion, Habit, PlantCondition } from "@/domain/types";
import {
  CONDITION_LABELS,
  messages,
  PLANT_NAMES,
  STAGE_LABELS,
} from "@/presentation/i18n/en";
import { Plant } from "./Plant";

export interface PlantReactionState {
  watering: boolean;
  levelingUp: boolean;
  recovering: boolean;
}

export interface GardenProps {
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
  reactions?: Readonly<Record<string, PlantReactionState>>;
  onAddHabitClick: () => void;
}

function ConditionBadge({ condition }: { condition: PlantCondition }) {
  const styles: Record<PlantCondition, string> = {
    healthy: "bg-[var(--surface-badge-healthy)] text-[var(--ink-healthy)]",
    thirsty: "bg-[var(--surface-badge-thirsty)] text-[var(--ink-thirsty)]",
    wilted: "bg-[var(--surface-badge-wilted)] text-[var(--ink-wilted)]",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[condition]}`}
    >
      {condition === "healthy" && (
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
      )}
      {condition === "thirsty" && (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M8 2 C8 2 3.5 7.2 3.5 10.2 A4.5 4.5 0 0 0 12.5 10.2 C12.5 7.2 8 2 8 2 Z"
            fill="currentColor"
          />
        </svg>
      )}
      {condition === "wilted" && (
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M8 13 L8 7 C8 4.5 10.5 3.5 13 4.5 M8 9 C6 7.5 4.5 8 3 9.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span>{CONDITION_LABELS[condition]}</span>
    </span>
  );
}

export function Garden({
  habits,
  completions,
  today,
  reactions = {},
  onAddHabitClick,
}: GardenProps) {
  return (
    <section
      aria-labelledby="garden-heading"
      className="rounded-3xl bg-[var(--surface-meadow)] p-5 shadow-[var(--shadow-meadow)] sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="garden-heading"
            className="text-xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
          >
            {messages.garden.heading}
          </h2>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            {messages.garden.subtitle}
          </p>
        </div>
        <Link
          href="/settings#share-garden"
          className="inline-flex min-h-9 items-center rounded-xl bg-[var(--surface-card)]/90 px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] shadow-[var(--shadow-card)] transition-[background-color,color,box-shadow] duration-150 hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
        >
          {messages.share.title}
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {habits.map((habit) => {
          const plant = getPlantSpeciesById(habit.plantId);
          const plantName = PLANT_NAMES[habit.plantId];
          const growth = calculateGrowthProgress(habit, completions, plant.rarity, today);
          const condition = calculatePlantCondition(habit, completions, today);
          const currentStreak = calculateCurrentStreak(habit, completions, today);
          const reaction = reactions[habit.id];
          const nextThreshold =
            growth.nextStage !== null ? growth.thresholds[growth.nextStage] : null;

          return (
            <article
              key={habit.id}
              data-testid={`garden-plot-${habit.id}`}
              className="flex flex-col items-center rounded-2xl bg-[var(--surface-card)] p-4 text-center shadow-[var(--shadow-card)] transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="rounded-full bg-[var(--surface-badge-stage)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                  {STAGE_LABELS[growth.stage]}
                </span>
                <ConditionBadge condition={condition} />
              </div>

              <div className="my-2 flex items-center justify-center">
                <Plant
                  species={habit.plantId}
                  stage={growth.stage}
                  condition={condition}
                  isWatering={Boolean(reaction?.watering)}
                  isLevelingUp={Boolean(reaction?.levelingUp)}
                  isRecovering={Boolean(reaction?.recovering)}
                />
              </div>

              <h3 className="w-full truncate text-base font-semibold text-[var(--ink-primary)]">
                {habit.name}
              </h3>
              <p className="mt-0.5 text-xs tabular-nums text-[var(--ink-muted)]">
                {plantName} ·{" "}
                {nextThreshold !== null
                  ? messages.garden.pointsProgress(growth.points, nextThreshold)
                  : messages.garden.maxStage(growth.points)}
              </p>

              <p className="mt-1.5 text-xs font-semibold tabular-nums text-[var(--ink-accent)]">
                {messages.checklist.currentStreak(currentStreak)}
              </p>

              {condition !== "healthy" && (
                <p
                  className={`mt-2.5 rounded-xl px-3 py-1.5 text-xs leading-snug ${
                    condition === "thirsty"
                      ? "bg-[var(--surface-badge-thirsty)] text-[var(--ink-thirsty)]"
                      : "bg-[var(--surface-badge-wilted)] text-[var(--ink-wilted)]"
                  }`}
                >
                  {messages.garden.conditionMessage(plantName, condition)}
                </p>
              )}
            </article>
          );
        })}

        {/* Empty plot inviting user to plant a new habit */}
        <button
          type="button"
          onClick={onAddHabitClick}
          className="group flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-2xl bg-[var(--surface-empty-plot)] p-5 text-center transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:bg-[var(--surface-card)] hover:shadow-[var(--shadow-card-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-badge-healthy)] text-2xl font-medium text-[var(--ink-healthy)] transition-transform duration-200 group-hover:scale-105">
            +
          </span>
          <span className="mt-3 text-sm font-semibold text-[var(--ink-primary)]">
            {messages.garden.plantNewTitle}
          </span>
          <span className="mt-1 max-w-[190px] text-xs leading-relaxed text-[var(--ink-muted)]">
            {messages.garden.plantNewHint}
          </span>
        </button>
      </div>
    </section>
  );
}
