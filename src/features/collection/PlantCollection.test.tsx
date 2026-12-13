import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { addDaysToLocalDate } from "@/lib/date";
import type { Completion, Habit } from "@/lib/domain/types";
import { PlantCollection } from "./PlantCollection";

function makeDailyCompletions(
  habitId: string,
  startDate: string,
  count: number,
): Completion[] {
  return Array.from({ length: count }, (_, idx) => {
    const date = addDaysToLocalDate(startDate, idx);
    return {
      id: `c-${date}`,
      habitId,
      date,
      createdAt: `${date}T08:00:00.000Z`,
    };
  });
}

describe("<PlantCollection />", () => {
  it("renders all 8 species with unlock status, requirements, and progress bars", () => {
    const habit: Habit = {
      id: "h-1",
      name: "Walk",
      plantId: "sunflower",
      schedule: { type: "daily" },
      startDate: "2026-03-01",
      archivedAt: null,
      createdAt: "2026-03-01T00:00:00.000Z",
    };
    // 7-day streak -> Sunflower, Daisy, Lavender unlocked (3 of 8)
    const completions = makeDailyCompletions("h-1", "2026-03-01", 7);

    render(
      <PlantCollection habits={[habit]} completions={completions} today="2026-03-07" />,
    );

    expect(screen.getByText("3 of 8 species unlocked")).toBeInTheDocument();
    expect(screen.getByText("Sunflower")).toBeInTheDocument();
    expect(screen.getByText("Lavender")).toBeInTheDocument();
    expect(screen.getByText("Bonsai")).toBeInTheDocument();

    // 3 unlocked badges and 5 locked badges
    expect(screen.getAllByText("Unlocked")).toHaveLength(3);
    expect(screen.getAllByText("Locked")).toHaveLength(5);

    // Rose (14d streak) shows 7 / 14 progressbar
    expect(screen.getByText("7 / 14 day streak")).toBeInTheDocument();
    // Cactus (30 check-ins) shows 7 / 30 progress
    expect(screen.getByText("7 / 30 check-ins")).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar")).toHaveLength(5);
  });
});
