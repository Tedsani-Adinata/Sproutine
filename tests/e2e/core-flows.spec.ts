import fs from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.describe("Core habit flows", () => {
  test("creates a habit, levels up from seed to sprout, persists across reload, and exports/imports JSON", async ({
    page,
  }, testInfo) => {
    // Pin browser clock to Day 1 (2026-03-10 09:00 UTC)
    await page.clock.install({ time: new Date("2026-03-10T09:00:00.000Z") });
    await page.goto("/");

    // Empty onboarding state is visible on fresh browser
    await expect(
      page.getByRole("heading", { name: /Start your first garden plot/i }),
    ).toBeVisible();

    // Create a custom habit
    await page.getByRole("button", { name: /Create custom habit/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Habit name/i).fill("Morning walk");
    await dialog.getByRole("button", { name: /Sunflower/i }).click();
    await dialog.getByRole("button", { name: /Plant habit/i }).click();

    // Garden and checklist appear; plant starts at Seed stage
    await expect(page.getByRole("heading", { name: /Your Garden/i })).toBeVisible();
    const plantSvg = page.locator("svg[data-species='sunflower']").first();
    await expect(plantSvg).toHaveAttribute("data-stage", "seed");
    await expect(plantSvg).toHaveAttribute("data-condition", "healthy");

    // Day 1 check-in -> 1 point, still Seed
    await page.getByRole("checkbox", { name: /Morning walk/i }).click();
    await expect(page.getByText("1 / 3 pts")).toBeVisible();
    await expect(plantSvg).toHaveAttribute("data-stage", "seed");

    // Advance to Day 2 -> reload and check-in -> 2 points, still Seed
    await page.clock.setFixedTime(new Date("2026-03-11T09:00:00.000Z"));
    await page.reload();
    await expect(page.getByText("1 / 3 pts")).toBeVisible();
    await page.getByRole("checkbox", { name: /Morning walk/i }).click();
    await expect(page.getByText("2 / 3 pts")).toBeVisible();
    await expect(plantSvg).toHaveAttribute("data-stage", "seed");

    // Advance to Day 3 -> reload and check-in -> 3 points -> levels up to Sprout!
    await page.clock.setFixedTime(new Date("2026-03-12T09:00:00.000Z"));
    await page.reload();
    await page.getByRole("checkbox", { name: /Morning walk/i }).click();
    await expect(plantSvg).toHaveAttribute("data-stage", "sprout");
    await expect(page.getByText("3 / 10 pts")).toBeVisible();
    await expect(page.getByText("3d streak").first()).toBeVisible();

    // Persistence check after refresh
    await page.reload();
    await expect(plantSvg).toHaveAttribute("data-stage", "sprout");
    await expect(page.getByText("3 / 10 pts")).toBeVisible();

    // Navigate to Settings -> Export JSON
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const download = await downloadPromise;
    const backupPath = path.join(testInfo.outputDir, "sproutine-backup.json");
    await download.saveAs(backupPath);

    const backupContent = await fs.readFile(backupPath, "utf-8");
    const parsedBackup = JSON.parse(backupContent) as {
      schemaVersion: number;
      habits: unknown[];
      completions: unknown[];
    };
    expect(parsedBackup.schemaVersion).toBe(1);
    expect(parsedBackup.habits).toHaveLength(1);
    expect(parsedBackup.completions).toHaveLength(3);

    // Reset all data with confirmation
    await page.getByRole("button", { name: /Reset all data/i }).click();
    await page.getByRole("button", { name: /Yes, reset data/i }).click();
    await expect(page.getByText(/All local data has been reset/i)).toBeVisible();

    // Confirm Garden is back to onboarding empty state
    await page.getByRole("link", { name: "Garden" }).click();
    await expect(
      page.getByRole("heading", { name: /Start your first garden plot/i }),
    ).toBeVisible();

    // Import backup JSON back with confirmation
    await page.getByRole("link", { name: "Settings" }).click();
    await page.locator("input[type='file']").setInputFiles(backupPath);
    await page.getByRole("button", { name: "Replace data" }).click();
    await expect(page.getByText(/Garden data imported successfully/i)).toBeVisible();

    // Confirm habit and Sprout stage are restored
    await page.getByRole("link", { name: "Garden" }).click();
    const restoredSvg = page.locator("svg[data-species='sunflower']").first();
    await expect(restoredSvg).toHaveAttribute("data-stage", "sprout");
    await expect(page.getByText("3 / 10 pts")).toBeVisible();
  });

  test("renders without horizontal overflow at 360px mobile width", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");

    await page.getByRole("button", { name: /Drink a glass of water/i }).click();
    await expect(page.getByRole("heading", { name: /Your Garden/i })).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });
});
