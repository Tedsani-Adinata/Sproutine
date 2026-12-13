import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { addDaysToLocalDate } from "@/lib/date";
import type { Completion, Habit } from "@/lib/domain/types";
import { StatsOverview } from "./StatsOverview";

function makeDailyCompletions(
  habitId: string,
  startDate: string,
  count: number,
): Completion[] {
  return Array.from({ length: count }, (_, idx) => {
    const date = addDaysToLocalDate(startDate, idx);
    return {
      id: `c-${habitId}-${date}`,
      habitId,
      date,
      createdAt: `${date}T08:00:00.000Z`,
    };
  });
}

describe("<StatsOverview />", () => {
  it("renders weekly/monthly completion rates, streak summary, and 12-month heatmap", async () => {
    const user = userEvent.setup();
    const habit: Habit = {
      id: "h-1",
      name: "Read",
      plantId: "daisy",
      schedule: { type: "daily" },
      startDate: "2026-02-01",
      archivedAt: null,
      createdAt: "2026-02-01T00:00:00.000Z",
    };
    // 7 consecutive days ending 2026-03-10 -> 7/7 (100%) in 7d, 7/30 (23%) in 30d
    const completions = makeDailyCompletions("h-1", "2026-03-04", 7);

    render(
      <StatsOverview habits={[habit]} completions={completions} today="2026-03-10" />,
    );

    expect(screen.getByRole("heading", { name: "Garden Stats" })).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByText("7 / 7 scheduled")).toBeInTheDocument();
    expect(screen.getByText("23%")).toBeInTheDocument();
    expect(screen.getByText("7 / 30 scheduled")).toBeInTheDocument();
    expect(screen.getAllByText("7 days")).toHaveLength(2); // Longest & best active

    // Today's cell in the heatmap is rendered at level 4 and inspectable by click/keyboard
    const todayCell = screen.getByRole("button", {
      name: /2026-03-10: 1 of 1 scheduled habits completed/i,
    });
    expect(todayCell).toHaveAttribute("data-heatmap-level", "4");

    await user.click(todayCell);
    expect(screen.getByRole("status")).toHaveTextContent(
      "2026-03-10: 1 of 1 scheduled habits completed",
    );
  });

  it("handles empty history cleanly", () => {
    render(<StatsOverview habits={[]} completions={[]} today="2026-03-10" />);

    expect(screen.getAllByText("0%")).toHaveLength(2);
    expect(screen.getAllByText("0 days")).toHaveLength(2);
    expect(screen.getByText("12-Month Activity")).toBeInTheDocument();
  });
});
