import { expect, test } from "@playwright/test";

test.describe("Full-stack account sync across devices", () => {
  test.skip(
    !process.env.RUN_FULLSTACK_E2E,
    "Set RUN_FULLSTACK_E2E=1 with PostgreSQL + Rust backend running on BACKEND_API_URL.",
  );

  test("migrates local guest habits on registration and syncs across two independent browser sessions", async ({
    browser,
    page,
  }) => {
    const uniqueEmail = `sync-${Date.now()}-${Math.floor(Math.random() * 10_000)}@example.com`;
    const password = "sproutine-e2e-password";

    // Device 1: start as local guest, plant a starter habit, and complete it today
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Start your first garden plot/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Drink a glass of water/i }).click();
    await expect(page.getByRole("heading", { name: /Your Garden/i })).toBeVisible();
    await page.getByRole("checkbox", { name: /Drink a glass of water/i }).click();
    await expect(page.getByRole("listitem").getByText("1d streak")).toBeVisible();

    // Register a new account in Settings -> migration confirmation dialog appears
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Email").fill(uniqueEmail);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    const migrationDialog = page.getByRole("dialog", {
      name: "Move your local garden to your account?",
    });
    await expect(migrationDialog).toBeVisible();
    await migrationDialog.getByRole("button", { name: "Import local data" }).click();

    await expect(
      page.getByText("Imported 1 habit and 1 check-in to your account."),
    ).toBeVisible();
    await expect(
      page.getByText(`Signed in as ${uniqueEmail}`, { exact: true }),
    ).toBeVisible();
    await expect(page.locator("header").getByRole("status")).toHaveText("Synced");

    // Create a second habit while in cloud sync mode and check it off
    await page.getByRole("link", { name: "Habits" }).click();
    await page.getByRole("button", { name: "New Habit" }).click();
    await page.getByLabel("Habit name").fill("Evening walk");
    await page.getByRole("button", { name: "Plant habit" }).click();
    await expect(page.getByText("Evening walk")).toBeVisible();

    await page.getByRole("link", { name: "Garden" }).click();
    await page.getByRole("checkbox", { name: /Evening walk/i }).click();
    await expect(page.getByRole("listitem").getByText("1d streak")).toHaveCount(2);

    // Device 2: brand-new isolated browser context (fresh cookies & localStorage)
    const secondContext = await browser.newContext();
    const device2 = await secondContext.newPage();
    try {
      await device2.goto("/settings");
      await device2.getByLabel("Email").fill(uniqueEmail);
      await device2.getByLabel("Password").fill(password);
      await device2.getByRole("button", { name: "Sign in" }).click();

      await expect(
        device2.getByText(`Signed in as ${uniqueEmail}`, { exact: true }),
      ).toBeVisible();
      await expect(device2.getByRole("dialog")).toHaveCount(0);

      await device2.getByRole("link", { name: "Garden" }).click();
      await expect(
        device2.getByRole("checkbox", { name: /Drink a glass of water/i }),
      ).toBeChecked();
      await expect(
        device2.getByRole("checkbox", { name: /Evening walk/i }),
      ).toBeChecked();
      await expect(device2.getByRole("listitem").getByText("1d streak")).toHaveCount(2);

      // Sign out on Device 2 -> returns cleanly to empty local mode
      await device2.getByRole("link", { name: "Settings" }).click();
      await device2.getByRole("button", { name: "Sign out" }).click();
      await expect(
        device2.getByText("Signed out. You are now in local browser mode."),
      ).toBeVisible();
      await device2.getByRole("link", { name: "Garden" }).click();
      await expect(
        device2.getByRole("heading", { name: /Start your first garden plot/i }),
      ).toBeVisible();
    } finally {
      await secondContext.close();
    }
  });
});
