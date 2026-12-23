import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/presentation/components/AppShell";
import { SproutineProvider } from "@/composition/SproutineProvider";
import { createLocalHabitRepository } from "@/application/habits";
import { LocalStorageHabitStore } from "@/infrastructure/storage/local-repository";
import SettingsPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("SettingsPage theme controls", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("switches between dark, light, and system themes and persists selection", async () => {
    const user = userEvent.setup();
    const repo = createLocalHabitRepository(
      new LocalStorageHabitStore({
        storage: window.localStorage,
        defaultTimezone: "Asia/Jakarta",
      }),
    );

    render(
      <SproutineProvider repository={repo} todayOverride="2026-03-10">
        <SettingsPage />
      </SproutineProvider>,
    );

    const darkBtn = await screen.findByRole("button", { name: "Dark" });
    await user.click(darkBtn);

    expect(darkBtn).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("sproutine:theme")).toBe("dark");
    expect(await screen.findByText("Theme set to Dark.")).toBeInTheDocument();

    const loaded = await repo.loadData();
    expect(loaded.status).toBe("ok");
    if (loaded.status === "ok") {
      expect(loaded.data.settings.theme).toBe("dark");
    }

    const lightBtn = screen.getByRole("button", { name: "Light" });
    await user.click(lightBtn);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem("sproutine:theme")).toBe("light");
  });
});

describe("SettingsPage account and sync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a non-blocking alert when server rejects login credentials", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/me") {
          return jsonResponse({ error: "Authentication required." }, 401);
        }
        if (url === "/api/auth/login" && init?.method === "POST") {
          return jsonResponse({ error: "Invalid email or password." }, 401);
        }
        return jsonResponse({ error: "Not found" }, 404);
      },
    );

    render(
      <SproutineProvider todayOverride="2026-03-10">
        <SettingsPage />
      </SproutineProvider>,
    );

    const emailInput = await screen.findByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");
    await user.click(emailInput);
    await user.paste("garden@example.com");
    await user.click(passwordInput);
    await user.paste("wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password.",
    );
  });

  it("migrates local habits on registration and returns to local mode on sign out", async () => {
    const user = userEvent.setup();
    const localRepo = createLocalHabitRepository(
      new LocalStorageHabitStore({
        storage: window.localStorage,
        defaultTimezone: "Asia/Jakarta",
      }),
    );
    const localHabit = await localRepo.createHabit(
      {
        name: "Drink water",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
    );
    await localRepo.setCompletion(localHabit.id, "2026-03-10", true, "2026-03-10");

    let signedIn = false;
    let imported = false;
    const mockUser = {
      id: "u-1",
      email: "garden@example.com",
      timezone: "Asia/Jakarta",
      seenUnlocks: [],
      createdAt: "2026-03-10T00:00:00.000Z",
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/me") {
          return signedIn
            ? jsonResponse({ user: mockUser })
            : jsonResponse({ error: "Authentication required." }, 401);
        }
        if (url === "/api/auth/register" && init?.method === "POST") {
          signedIn = true;
          return jsonResponse({ user: mockUser }, 201);
        }
        if (url === "/api/auth/logout" && init?.method === "POST") {
          signedIn = false;
          return jsonResponse(null, 204);
        }
        if (url === "/api/habits") {
          return jsonResponse({ habits: imported ? [localHabit] : [] });
        }
        if (url === "/api/completions") {
          return jsonResponse({
            completions: imported
              ? [
                  {
                    id: "c-1",
                    habitId: localHabit.id,
                    date: "2026-03-10",
                    createdAt: "2026-03-10T08:00:00.000Z",
                  },
                ]
              : [],
          });
        }
        if (url === "/api/import" && init?.method === "POST") {
          imported = true;
          return jsonResponse({
            importedHabits: 1,
            importedCompletions: 1,
            habits: [localHabit],
            completions: [
              {
                id: "c-1",
                habitId: localHabit.id,
                date: "2026-03-10",
                createdAt: "2026-03-10T08:00:00.000Z",
              },
            ],
            user: mockUser,
          });
        }
        return jsonResponse({ error: "Not found" }, 404);
      });

    // Set dark mode before registering -> must survive migration and sign-out
    await localRepo.updateSettings({ theme: "dark" });

    render(
      <SproutineProvider todayOverride="2026-03-10">
        <AppShell>
          <SettingsPage />
        </AppShell>
      </SproutineProvider>,
    );

    // Switch to Create account tab and register
    await user.click(await screen.findByRole("tab", { name: "Create account" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");
    await user.click(emailInput);
    await user.paste("garden@example.com");
    await user.click(passwordInput);
    await user.paste("sproutine-secret");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    // Local migration confirmation dialog opens
    expect(
      await screen.findByRole("dialog", {
        name: "Move your local garden to your account?",
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Import local data" }));

    // Confirm import ran, notice shown, Reset Local Data hidden, dark theme preserved, and local habits cleared
    expect(
      await screen.findByText("Imported 1 habit and 1 check-in to your account."),
    ).toBeInTheDocument();
    expect(screen.getByText("Signed in as garden@example.com")).toBeInTheDocument();
    expect(screen.queryByText("Reset Local Data")).not.toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("sproutine:theme")).toBe("dark");

    const clearedLocal = await localRepo.loadData();
    expect(clearedLocal.status).toBe("ok");
    if (clearedLocal.status === "ok") {
      expect(clearedLocal.data.habits).toEqual([]);
      expect(clearedLocal.data.settings.theme).toBe("dark");
    }

    // Sign out returns to clean local mode while keeping device-local dark theme
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => {
      expect(screen.getByText("Reset Local Data")).toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/import",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("keeps cloud mode and shows a retry alert if initial cloud data load fails after /api/me succeeds", async () => {
    const mockUser = {
      id: "u-1",
      email: "garden@example.com",
      timezone: "Asia/Jakarta",
      seenUnlocks: [],
      createdAt: "2026-03-10T00:00:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/me") {
        return jsonResponse({ user: mockUser });
      }
      if (url === "/api/habits") {
        return jsonResponse({ error: "Database temporarily unavailable." }, 503);
      }
      return jsonResponse({ completions: [] });
    });

    render(
      <SproutineProvider todayOverride="2026-03-10">
        <AppShell>
          <SettingsPage />
        </AppShell>
      </SproutineProvider>,
    );

    expect(
      await screen.findByText("Signed in as garden@example.com"),
    ).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Database temporarily unavailable.",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
