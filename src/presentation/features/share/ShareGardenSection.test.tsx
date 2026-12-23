import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SproutineProvider } from "@/composition/SproutineProvider";
import type { GardenCardExporter } from "@/application/garden-card";
import { createLocalHabitRepository } from "@/application/habits";
import { LocalStorageHabitStore } from "@/infrastructure/storage/local-repository";
import { ShareGardenSection } from "./ShareGardenSection";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("<ShareGardenSection />", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    window.localStorage.clear();
    URL.createObjectURL = vi.fn(() => "blob:garden-card");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("exports a PNG garden card in local guest mode and shows sign-in hint for public links", async () => {
    const user = userEvent.setup();
    const repo = createLocalHabitRepository(
      new LocalStorageHabitStore({
        storage: window.localStorage,
        defaultTimezone: "UTC",
      }),
    );
    await repo.createHabit(
      {
        name: "Drink water",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
    );

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );

    render(
      <SproutineProvider repository={repo} todayOverride="2026-03-10">
        <ShareGardenSection />
      </SproutineProvider>,
    );

    expect(
      await screen.findByText(/Sign in to an account above to publish/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download Garden Card (PNG)" }));

    expect(await screen.findByText("Garden card downloaded.")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/share/card",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("enables opt-in public garden link with custom slug when signed in", async () => {
    const user = userEvent.setup();
    let userState = {
      id: "u-1",
      email: "alice@example.com",
      timezone: "UTC",
      seenUnlocks: [],
      isPublic: false,
      publicSlug: null as string | null,
      createdAt: "2026-03-01T00:00:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/me" && init?.method === "PATCH") {
          const patch = JSON.parse(String(init.body)) as {
            isPublic?: boolean;
            publicSlug?: string;
          };
          userState = {
            ...userState,
            isPublic: patch.isPublic ?? userState.isPublic,
            publicSlug: patch.publicSlug ?? userState.publicSlug,
          };
          return jsonResponse({ user: userState });
        }
        if (url === "/api/me") {
          return jsonResponse({ user: userState });
        }
        if (url === "/api/habits") return jsonResponse({ habits: [] });
        if (url === "/api/completions") return jsonResponse({ completions: [] });
        return jsonResponse({ error: "Not found" }, 404);
      },
    );

    render(
      <SproutineProvider todayOverride="2026-03-10">
        <ShareGardenSection />
      </SproutineProvider>,
    );

    const toggle = await screen.findByLabelText("Make my garden publicly visible");
    await user.click(toggle);

    const slugInput = screen.getByLabelText("Public URL slug");
    await user.click(slugInput);
    await user.paste("sunny-plot");
    await user.click(screen.getByRole("button", { name: "Save sharing settings" }));

    expect(await screen.findByText("Public garden settings saved.")).toBeInTheDocument();
    expect(screen.getByText("/g/sunny-plot")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open public page" })).toHaveAttribute(
      "href",
      "/g/sunny-plot",
    );
  });

  it("supports an injected GardenCardExporter in UI tests without touching global fetch", async () => {
    const user = userEvent.setup();
    const repo = createLocalHabitRepository(
      new LocalStorageHabitStore({
        storage: window.localStorage,
        defaultTimezone: "UTC",
      }),
    );
    await repo.createHabit(
      {
        name: "Read 10 minutes",
        plantId: "daisy",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
    );

    const exportGardenCard = vi
      .fn<GardenCardExporter["exportGardenCard"]>()
      .mockResolvedValueOnce({ filename: "sproutine-garden-2026-03-10.png" })
      .mockRejectedValueOnce(new Error("Export service unavailable"));

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(
      <SproutineProvider repository={repo} todayOverride="2026-03-10">
        <ShareGardenSection cardExporter={{ exportGardenCard }} />
      </SproutineProvider>,
    );

    await user.click(
      await screen.findByRole("button", { name: "Download Garden Card (PNG)" }),
    );
    expect(await screen.findByText("Garden card downloaded.")).toBeInTheDocument();
    expect(exportGardenCard).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "My Sproutine Garden",
        today: "2026-03-10",
      }),
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Download Garden Card (PNG)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Export service unavailable",
    );
  });
});
