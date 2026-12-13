import { expect, test } from "@playwright/test";

test.describe("Collection and statistics", () => {
  test("celebrates a newly unlocked plant once, shows Collection & Stats, and persists Dark Mode", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-03-07T09:00:00.000Z") });
    await page.goto("/");

    // Seed a habit with 6 consecutive completions (Mar 1..6) so Day 7 unlocks Lavender
    const seed = {
      schemaVersion: 1,
      habits: [
        {
          id: "h-1",
          name: "Morning walk",
          plantId: "sunflower",
          schedule: { type: "daily" },
          startDate: "2026-03-01",
          archivedAt: null,
          createdAt: "2026-03-01T07:00:00.000Z",
        },
      ],
      completions: [
        "2026-03-01",
        "2026-03-02",
        "2026-03-03",
        "2026-03-04",
        "2026-03-05",
        "2026-03-06",
      ].map((date) => ({
        id: `c-${date}`,
        habitId: "h-1",
        date,
        createdAt: `${date}T08:00:00.000Z`,
      })),
      settings: {
        timezone: "UTC",
        theme: "system",
        seenUnlocks: [],
      },
    };

    await page.evaluate((payload) => {
      window.localStorage.setItem("sproutine:data", JSON.stringify(payload));
    }, seed);
    await page.reload();

    // No celebration modal before reaching 7-day streak
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Complete Day 7 -> triggers Lavender unlock celebration!
    await page.getByRole("checkbox", { name: /Morning walk/i }).click();
    const celebration = page.getByRole("dialog", { name: "New plant unlocked!" });
    await expect(celebration).toBeVisible();
    await expect(celebration.getByText("Lavender")).toBeVisible();

    await celebration.getByRole("button", { name: "Wonderful!" }).click();
    await expect(celebration).toBeHidden();

    // Reload -> celebration does NOT re-appear because seenUnlocks recorded Lavender
    await page.reload();
    await expect(page.getByRole("heading", { name: /Your Garden/i })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Collection page shows 3 of 8 unlocked and Rose progress
    await page.getByRole("link", { name: "Collection" }).click();
    await expect(page.getByRole("heading", { name: "Plant Collection" })).toBeVisible();
    await expect(page.getByText("3 of 8 species unlocked")).toBeVisible();
    await expect(page.getByText("7 / 14 day streak")).toBeVisible();

    // Stats page shows 100% 7-day rate and interactive 12-month heatmap
    await page.getByRole("link", { name: "Stats" }).click();
    await expect(page.getByRole("heading", { name: "Garden Stats" })).toBeVisible();
    await expect(page.getByText("100%").first()).toBeVisible();
    const todayCell = page.getByRole("button", {
      name: /2026-03-07: 1 of 1 scheduled habits completed/i,
    });
    await todayCell.click();
    await expect(page.locator("main").getByRole("status")).toContainText("2026-03-07");

    // Settings Dark Mode toggle persists across reload
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("Collection and Stats pages stay free of horizontal overflow at 360px width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });

    for (const route of ["/collection", "/stats", "/settings"]) {
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow, `Horizontal overflow detected on ${route}`).toBe(false);
    }
  });
});
