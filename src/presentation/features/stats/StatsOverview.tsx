"use client";

import { useMemo } from "react";
import type { LocalDate } from "@/shared/date";
import {
  buildContributionHeatmap,
  calculateCompletionRate,
  calculateStreakSummary,
} from "@/domain/stats";
import type { Completion, Habit } from "@/domain/types";
import { messages } from "@/presentation/i18n/en";
import { ContributionHeatmap } from "./ContributionHeatmap";

export interface StatsOverviewProps {
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
}

export function StatsOverview({ habits, completions, today }: StatsOverviewProps) {
  const weeklyRate = useMemo(
    () => calculateCompletionRate(habits, completions, 7, today),
    [habits, completions, today],
  );
  const monthlyRate = useMemo(
    () => calculateCompletionRate(habits, completions, 30, today),
    [habits, completions, today],
  );
  const summary = useMemo(
    () => calculateStreakSummary(habits, completions, today),
    [habits, completions, today],
  );
  const heatmapWeeks = useMemo(
    () => buildContributionHeatmap(habits, completions, today),
    [habits, completions, today],
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
          {messages.stats.heading}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{messages.stats.subtitle}</p>
      </div>

      {/* Completion rates + streak summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl bg-[var(--surface-card)] p-4.5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {messages.stats.weeklyRateLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold tracking-[-0.02em] tabular-nums text-[var(--ink-primary)]">
            {weeklyRate.percentage}%
          </p>
          <p className="mt-1 text-xs tabular-nums text-[var(--ink-muted)]">
            {messages.stats.completedOfScheduled(
              weeklyRate.completed,
              weeklyRate.scheduled,
            )}
          </p>
        </article>

        <article className="rounded-2xl bg-[var(--surface-card)] p-4.5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {messages.stats.monthlyRateLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold tracking-[-0.02em] tabular-nums text-[var(--ink-primary)]">
            {monthlyRate.percentage}%
          </p>
          <p className="mt-1 text-xs tabular-nums text-[var(--ink-muted)]">
            {messages.stats.completedOfScheduled(
              monthlyRate.completed,
              monthlyRate.scheduled,
            )}
          </p>
        </article>

        <article className="rounded-2xl bg-[var(--surface-card)] p-4.5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {messages.stats.longestStreakLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold tracking-[-0.02em] tabular-nums text-[var(--ink-accent)]">
            {messages.stats.daysUnit(summary.longestStreakAny)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-[var(--ink-muted)]">
            {messages.stats.totalCheckInsLabel}: {summary.totalCompletions}
          </p>
        </article>

        <article className="rounded-2xl bg-[var(--surface-card)] p-4.5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {messages.stats.bestCurrentStreakLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold tracking-[-0.02em] tabular-nums text-[var(--ink-accent)]">
            {messages.stats.daysUnit(summary.bestCurrentStreak)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-[var(--ink-muted)]">
            {messages.stats.activeStreaksLabel(
              summary.activeStreaksCount,
              summary.activeHabitCount,
            )}
          </p>
        </article>
      </div>

      <ContributionHeatmap weeks={heatmapWeeks} />
    </div>
  );
}
