import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HabitForm } from "./HabitForm";

describe("<HabitForm />", () => {
  it("validates blank names, names over 60 characters, and empty weekday selection", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <HabitForm
        unlockedPlantIds={["sunflower", "daisy"]}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    // Blank name rejected
    await user.click(screen.getByRole("button", { name: /Plant habit/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Habit name is required/i);
    expect(onSubmit).not.toHaveBeenCalled();

    // > 60 characters rejected
    const nameInput = screen.getByLabelText(/Habit name/i);
    await user.click(nameInput);
    await user.paste("a".repeat(61));
    await user.click(screen.getByRole("button", { name: /Plant habit/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/60 characters/i);
    expect(onSubmit).not.toHaveBeenCalled();

    // Valid name, switch to weekdays and uncheck default days -> error
    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste("Stretch");
    await user.click(screen.getByRole("radio", { name: /Specific days/i }));

    // Unselect any preselected weekday buttons
    const monBtn = screen.getByRole("button", { name: "Monday" });
    const wedBtn = screen.getByRole("button", { name: "Wednesday" });
    const friBtn = screen.getByRole("button", { name: "Friday" });
    await user.click(monBtn);
    await user.click(wedBtn);
    await user.click(friBtn);

    await user.click(screen.getByRole("button", { name: /Plant habit/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least one day/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("only allows selecting unlocked plants and submits trimmed valid payload", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <HabitForm
        unlockedPlantIds={["sunflower", "daisy"]}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    // Locked plant button is disabled
    expect(screen.getByRole("button", { name: /Lavender/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Daisy/i })).toBeEnabled();

    const nameInput = screen.getByLabelText(/Habit name/i);
    await user.click(nameInput);
    await user.paste("  Evening walk  ");
    await user.click(screen.getByRole("button", { name: /Daisy/i }));
    await user.click(screen.getByRole("button", { name: /Plant habit/i }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Evening walk",
      plantId: "daisy",
      schedule: { type: "daily" },
    });
  });

  it("allows keeping an existing habit's plant even if no longer unlocked", () => {
    render(
      <HabitForm
        unlockedPlantIds={["sunflower", "daisy"]}
        initialHabit={{
          id: "h-1",
          name: "Journal",
          plantId: "lavender",
          schedule: { type: "daily" },
          startDate: "2026-03-01",
          archivedAt: null,
          createdAt: "2026-03-01T00:00:00.000Z",
        }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /Lavender/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Rose/i })).toBeDisabled();
  });
});
