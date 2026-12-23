import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { SproutineProvider } from "@/composition/SproutineProvider";
import { createLocalHabitRepository } from "@/application/habits";
import { LocalStorageHabitStore } from "@/infrastructure/storage/local-repository";
import HomePage from "./page";

describe("HomePage integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows onboarding templates when empty and plants a habit on click", async () => {
    const user = userEvent.setup();
    const repo = createLocalHabitRepository(
      new LocalStorageHabitStore({
        storage: window.localStorage,
        defaultTimezone: "Asia/Jakarta",
      }),
    );

    render(
      <SproutineProvider repository={repo} todayOverride="2026-03-10">
        <HomePage />
      </SproutineProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: /Start your first garden plot/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Drink a glass of water/i }));

    expect(
      await screen.findByRole("heading", { name: /Your Garden/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Today's Checklist/i }),
    ).toBeInTheDocument();

    const checkbox = screen.getByRole("checkbox", { name: /Drink a glass of water/i });
    await user.click(checkbox);

    expect(await screen.findByText("Watered")).toBeInTheDocument();
    expect(await screen.findAllByText("1d streak")).toHaveLength(2);
    expect(screen.getByText(/1 \/ 3 pts/i)).toBeInTheDocument();
  });
});
