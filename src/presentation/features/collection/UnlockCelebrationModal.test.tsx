import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { getPlantSpeciesById } from "@/domain/plants";
import { UnlockCelebrationModal } from "./UnlockCelebrationModal";

describe("<UnlockCelebrationModal />", () => {
  it("renders nothing when there are no unseen unlocks", () => {
    render(<UnlockCelebrationModal unlocks={[]} onDismiss={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("celebrates a single new unlock and passes its ID when dismissed", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn().mockResolvedValue(undefined);
    const lavender = getPlantSpeciesById("lavender");

    render(<UnlockCelebrationModal unlocks={[lavender]} onDismiss={onDismiss} />);

    expect(
      screen.getByRole("dialog", { name: "New plant unlocked!" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Lavender")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Wonderful!" }));
    expect(onDismiss).toHaveBeenCalledWith(["lavender"]);
  });

  it("celebrates multiple unlocks together and marks all of them seen on close", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn().mockResolvedValue(undefined);
    const unlocks = [getPlantSpeciesById("lavender"), getPlantSpeciesById("cactus")];

    render(<UnlockCelebrationModal unlocks={unlocks} onDismiss={onDismiss} />);

    expect(
      screen.getByRole("dialog", { name: "2 new plants unlocked!" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Lavender")).toBeInTheDocument();
    expect(screen.getByText("Cactus")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(onDismiss).toHaveBeenCalledWith(["lavender", "cactus"]);
  });
});
