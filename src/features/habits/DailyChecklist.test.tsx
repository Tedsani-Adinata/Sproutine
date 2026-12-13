import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Completion, Habit } from "@/lib/domain/types";
import { DailyChecklist } from "./DailyChecklist";

const habits: Habit[] = [
  {
    id: "h-daily",
    name: "Drink water",
    plantId: "sunflower",
    schedule: { type: "daily" },
    startDate: "2026-03-01",
    archivedAt: null,
    createdAt: "2026-03-01T00:00:00.000Z",
  },
  {
    id: "h-mon",
    name: "Monday planning",
    plantId: "daisy",
    schedule: { type: "weekdays", days: [1] }, // Monday only
    startDate: "2026-03-01",
    archivedAt: null,
    createdAt: "2026-03-01T00:00:00.000Z",
  },
];

// 2026-03-10 is Tuesday, 2026-03-09 is Monday
const TODAY = "2026-03-10";

describe("<DailyChecklist />", () => {
  it("shows only habits scheduled for today and allows checking/unchecking", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn().mockResolvedValue(undefined);
    const completions: Completion[] = [
      {
        id: "c-1",
        habitId: "h-daily",
        date: "2026-03-09",
        createdAt: "2026-03-09T09:00:00.000Z",
      },
    ];

    const { rerender } = render(
      <DailyChecklist
        habits={habits}
        completions={completions}
        today={TODAY}
        onToggleCompletion={onToggle}
      />,
    );

    // Daily habit is shown, Monday-only habit is NOT shown on Tuesday
    expect(screen.getByText("Drink water")).toBeInTheDocument();
    expect(screen.queryByText("Monday planning")).not.toBeInTheDocument();
    expect(screen.getByText("1d streak")).toBeInTheDocument();
    expect(screen.getByText("Best 1d")).toBeInTheDocument();

    const toggleBtn = screen.getByRole("checkbox", { name: /Drink water/i });
    expect(toggleBtn).not.toBeChecked();

    await user.click(toggleBtn);
    expect(onToggle).toHaveBeenCalledWith("h-daily", "2026-03-10", true);

    // Rerender with today completed, then uncheck
    rerender(
      <DailyChecklist
        habits={habits}
        completions={[
          ...completions,
          {
            id: "c-2",
            habitId: "h-daily",
            date: "2026-03-10",
            createdAt: "2026-03-10T09:00:00.000Z",
          },
        ]}
        today={TODAY}
        onToggleCompletion={onToggle}
      />,
    );

    const checkedBtn = screen.getByRole("checkbox", { name: /Drink water/i });
    expect(checkedBtn).toBeChecked();
    expect(screen.getByText("2d streak")).toBeInTheDocument();

    await user.click(checkedBtn);
    expect(onToggle).toHaveBeenLastCalledWith("h-daily", "2026-03-10", false);
  });

  it("navigates to yesterday for backfill and shows yesterday's scheduled habits", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn().mockResolvedValue(undefined);

    render(
      <DailyChecklist
        habits={habits}
        completions={[]}
        today={TODAY}
        onToggleCompletion={onToggle}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Yesterday" }));

    // Both habits were scheduled on Monday 2026-03-09
    expect(screen.getByText("Drink water")).toBeInTheDocument();
    expect(screen.getByText("Monday planning")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: /Monday planning/i }));
    expect(onToggle).toHaveBeenCalledWith("h-mon", "2026-03-09", true);
  });

  it("renders a gentle rest-day message when no habits are scheduled on the selected day", () => {
    const monOnlyHabit = habits[1]!;
    render(
      <DailyChecklist
        habits={[monOnlyHabit]}
        completions={[]}
        today={TODAY}
        onToggleCompletion={vi.fn()}
      />,
    );

    expect(screen.getByText(/No habits scheduled for today/i)).toBeInTheDocument();
  });
});
