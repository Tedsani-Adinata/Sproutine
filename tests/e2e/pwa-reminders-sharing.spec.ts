import { expect, test } from "@playwright/test";

test.describe("PWA, reminders, and garden sharing", () => {
  test("exposes PWA manifest & service worker, runs offline in local mode, and exports PNG garden card", async ({
    context,
    page,
    request,
  }) => {
    // 1. Verify PWA manifest & service worker headers
    const manifestResp = await request.get("/manifest.webmanifest");
    expect(manifestResp.status()).toBe(200);
    const manifestJson = (await manifestResp.json()) as {
      short_name: string;
      display: string;
      icons: Array<{ sizes: string }>;
    };
    expect(manifestJson.short_name).toBe("Sproutine");
    expect(manifestJson.display).toBe("standalone");
    expect(manifestJson.icons.some((icon) => icon.sizes === "192x192")).toBe(true);
    expect(manifestJson.icons.some((icon) => icon.sizes === "512x512")).toBe(true);

    const swResp = await request.get("/sw.js");
    expect(swResp.status()).toBe(200);
    expect(swResp.headers()["cache-control"]).toContain("no-cache");

    // 2. Plant a habit locally, wait for SW control, and reload while offline
    await page.goto("/");
    await page.getByRole("button", { name: /Drink a glass of water/i }).click();
    await expect(page.getByRole("heading", { name: /Your Garden/i })).toBeVisible();

    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise<void>((resolve) => {
            navigator.serviceWorker.addEventListener(
              "controllerchange",
              () => resolve(),
              {
                once: true,
              },
            );
          });
        }
      }
    });
    // Reload once online so the controlled SW caches "/" and all JS/CSS bundles
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("Drink a glass of water").first()).toBeVisible();

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByRole("heading", { name: /Your Garden/i })).toBeVisible();
      await expect(page.getByText("Drink a glass of water").first()).toBeVisible();
    } finally {
      await context.setOffline(false);
    }

    // 3. Open Settings -> verify reminders UI + export PNG garden card
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Daily Reminders" })).toBeVisible();
    await expect(page.getByText("Platform notes (best effort)")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    const responsePromise = page.waitForResponse(
      (res) => res.url().endsWith("/share/card") && res.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Download Garden Card (PNG)" }).click();

    const cardResp = await responsePromise;
    expect(cardResp.status()).toBe(200);
    expect(cardResp.headers()["content-type"]).toContain("image/png");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^sproutine-garden-\d{4}-\d{2}-\d{2}\.png$/,
    );
    await expect(page.getByText("Garden card downloaded.")).toBeVisible();
  });
});

test.describe("Full-stack public garden and social preview", () => {
  test.skip(
    !process.env.RUN_FULLSTACK_E2E,
    "Set RUN_FULLSTACK_E2E=1 with PostgreSQL + Rust backend running on BACKEND_API_URL.",
  );

  test("publishes opt-in /g/[slug] page with OG image and hides it when opted out", async ({
    browser,
    page,
    request,
  }) => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
    const email = `public-${suffix}@example.com`;
    const slug = `sunny-${suffix}`.slice(0, 32);

    // Register account, create habit, complete today
    await page.goto("/settings");
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("sproutine-public-pass");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText(`Signed in as ${email}`, { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Habits" }).click();
    await page.getByRole("button", { name: "New Habit" }).first().click();
    await page.getByLabel("Habit name").fill("Morning meditation");
    await page.getByRole("button", { name: "Plant habit" }).click();

    await page.getByRole("link", { name: "Garden" }).click();
    await page.getByRole("checkbox", { name: /Morning meditation/i }).click();

    // Opt in to public garden with custom slug
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByLabel("Make my garden publicly visible").check();
    await page.getByLabel("Public URL slug").fill(slug);
    await page.getByRole("button", { name: "Save sharing settings" }).click();
    await expect(page.getByText("Public garden settings saved.")).toBeVisible();
    await expect(page.getByText(`/g/${slug}`)).toBeVisible();

    // Visit /g/[slug] as a completely unauthenticated guest in a fresh browser context
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    try {
      await guestPage.goto(`/g/${slug}`);
      await expect(
        guestPage.getByRole("heading", { name: `@${slug}'s Garden` }),
      ).toBeVisible();
      await expect(guestPage.getByText("Morning meditation")).toBeVisible();
      await expect(guestPage.getByText("1d streak")).toBeVisible();
      // Privacy check: owner's email must never appear on the public page
      await expect(guestPage.getByText(email)).toHaveCount(0);

      // Mobile 360px overflow check on public garden page
      await guestPage.setViewportSize({ width: 360, height: 740 });
      const hasOverflow = await guestPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow).toBe(false);

      // Dynamic OG image route returns valid PNG with no-store cache header
      const ogResp = await request.get(`/g/${slug}/opengraph-image`);
      expect(ogResp.status()).toBe(200);
      expect(ogResp.headers()["content-type"]).toContain("image/png");
      expect(ogResp.headers()["cache-control"]).toContain("no-store");
      const ogBytes = new Uint8Array(await ogResp.body());
      expect(Array.from(ogBytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    } finally {
      await guestContext.close();
    }

    // Opt back out -> /g/[slug] returns 404 immediately
    await page.getByLabel("Make my garden publicly visible").uncheck();
    await page.getByRole("button", { name: "Save sharing settings" }).click();
    await expect(page.getByText("Public garden settings saved.")).toBeVisible();

    const privateResp = await request.get(`/g/${slug}`);
    expect(privateResp.status()).toBe(404);

    const privateOgResp = await request.get(`/g/${slug}/opengraph-image`);
    expect(privateOgResp.status()).toBe(404);
    expect(privateOgResp.headers()["cache-control"]).toContain("no-store");
  });
});
