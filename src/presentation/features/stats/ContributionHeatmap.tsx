"use client";

import { useMemo, useState } from "react";
import { getLocalDateMonthIndex } from "@/shared/date";
import type { HeatmapCell, HeatmapLevel, HeatmapWeek } from "@/domain/stats";
import { messages, MONTH_SHORT, WEEKDAY_SHORT } from "@/presentation/i18n/en";

export interface ContributionHeatmapProps {
  weeks: readonly HeatmapWeek[];
}

const LEVEL_COLORS: Readonly<Record<HeatmapLevel, string>> = {
  0: "bg-[var(--heatmap-0)]",
  1: "bg-[var(--heatmap-1)]",
  2: "bg-[var(--heatmap-2)]",
  3: "bg-[var(--heatmap-3)]",
  4: "bg-[var(--heatmap-4)]",
};

const LEGEND_LEVELS: readonly HeatmapLevel[] = [0, 1, 2, 3, 4];

export function ContributionHeatmap({ weeks }: ContributionHeatmapProps) {
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  const monthLabels = useMemo(() => {
    const labels: Array<{ weekIndex: number; label: string }> = [];
    let lastMonth = -1;

    weeks.forEach((week, index) => {
      const month = getLocalDateMonthIndex(week.weekStart);
      if (month !== lastMonth) {
        const label = MONTH_SHORT[month];
        if (label) {
          const previous = labels[labels.length - 1];
          // Drop a tiny leading partial-month label at week 0 if month 2 starts within 2 cols
          if (previous && previous.weekIndex === 0 && index < 3) {
            labels.pop();
          }
          labels.push({ weekIndex: index, label });
        }
        lastMonth = month;
      }
    });

    return labels;
  }, [weeks]);

  return (
    <section
      aria-labelledby="heatmap-heading"
      className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2
            id="heatmap-heading"
            className="text-lg font-semibold text-[var(--ink-primary)]"
          >
            {messages.stats.heatmapHeading}
          </h2>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            {messages.stats.heatmapSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
          <span>{messages.stats.heatmapLegendLess}</span>
          {LEGEND_LEVELS.map((level) => (
            <span
              key={level}
              aria-hidden="true"
              className={`h-3 w-3 rounded-[3px] ${LEVEL_COLORS[level]}`}
            />
          ))}
          <span>{messages.stats.heatmapLegendMore}</span>
        </div>
      </div>

      {/* Scroll horizontally inside the card on small viewports without overflowing the page */}
      <div className="mt-4 overflow-x-auto pb-2">
        <div className="inline-block min-w-max">
          {/* Month headers */}
          <div
            aria-hidden="true"
            className="mb-1.5 flex pl-8 text-[11px] text-[var(--ink-muted)]"
          >
            <div className="relative h-4" style={{ width: `${weeks.length * 14}px` }}>
              {monthLabels.map((item) => (
                <span
                  key={`${item.label}-${item.weekIndex}`}
                  className="absolute top-0"
                  style={{ left: `${item.weekIndex * 14}px` }}
                >
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex gap-1.5">
            {/* Weekday axis labels (Mon, Wed, Fri) */}
            <div
              aria-hidden="true"
              className="grid w-6 grid-rows-7 gap-[3px] text-[10px] leading-[11px] text-[var(--ink-muted)]"
            >
              <span>{WEEKDAY_SHORT[1]}</span>
              <span />
              <span>{WEEKDAY_SHORT[3]}</span>
              <span />
              <span>{WEEKDAY_SHORT[5]}</span>
              <span />
              <span />
            </div>

            {/* Week columns */}
            <div className="flex gap-[3px]">
              {weeks.map((week) => (
                <div key={week.weekStart} className="grid grid-rows-7 gap-[3px]">
                  {week.days.map((cell) => {
                    if (cell.isFuture) {
                      return (
                        <span
                          key={cell.date}
                          aria-hidden="true"
                          data-heatmap-level={0}
                          className="h-[11px] w-[11px] rounded-[2px] bg-transparent"
                        />
                      );
                    }

                    const label = messages.stats.heatmapCellLabel(
                      cell.date,
                      cell.completedCount,
                      cell.scheduledCount,
                    );
                    const isSelected = selectedCell?.date === cell.date;

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        title={label}
                        aria-label={label}
                        data-heatmap-level={cell.level}
                        onClick={() => setSelectedCell(cell)}
                        onFocus={() => setSelectedCell(cell)}
                        className={`h-[11px] w-[11px] cursor-pointer rounded-[3px] transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent-leaf)] ${LEVEL_COLORS[cell.level]} ${
                          isSelected ? "scale-125 brightness-110 shadow-xs" : ""
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p role="status" className="mt-2 min-h-5 text-xs text-[var(--ink-muted)]">
        {selectedCell
          ? messages.stats.heatmapCellLabel(
              selectedCell.date,
              selectedCell.completedCount,
              selectedCell.scheduledCount,
            )
          : ""}
      </p>
    </section>
  );
}
