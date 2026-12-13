import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Modal } from "./Modal";

function ModalHarness() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <button type="button">Background action</button>

      <Modal open={open} title="Plant details" onClose={() => setOpen(false)}>
        <input aria-label="First field" />
        <button type="button" onClick={() => setOpen(false)}>
          Done
        </button>
      </Modal>
    </div>
  );
}

describe("<Modal /> keyboard accessibility", () => {
  it("moves focus into the dialog, traps Tab/Shift+Tab, and restores focus on close", async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);

    const trigger = screen.getByRole("button", { name: "Open dialog" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Plant details" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tabbing through all focusables inside the modal must wrap back inside the dialog
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    // Shift+Tab must also stay inside the dialog
    for (let i = 0; i < 4; i += 1) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    // Escape closes the modal and restores focus to the trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});
