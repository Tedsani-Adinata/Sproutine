import { describe, expect, it, vi } from "vitest";
import { ApiHabitRepository } from "./api-repository";
import { ApiRequestError } from "./auth-client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ApiHabitRepository", () => {
  it("loads user, habits, and completions via same-origin /api endpoints and validates with Zod", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/me") {
        return jsonResponse({
          user: {
            id: "u-1",
            email: "alice@example.com",
            timezone: "Asia/Jakarta",
            seenUnlocks: ["lavender"],
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        });
      }
      if (url === "/api/habits") {
        return jsonResponse({
          habits: [
            {
              id: "h-1",
              name: "Drink water",
              plantId: "sunflower",
              schedule: { type: "daily" },
              startDate: "2026-03-01",
              archivedAt: null,
              createdAt: "2026-03-01T00:00:00.000Z",
            },
          ],
        });
      }
      if (url === "/api/completions") {
        return jsonResponse({
          completions: [
            {
              id: "c-1",
              habitId: "h-1",
              date: "2026-03-10",
              createdAt: "2026-03-10T08:00:00.000Z",
            },
          ],
        });
      }
      return jsonResponse({ error: "Not found" }, 404);
    });

    const repo = new ApiHabitRepository({ fetchImpl: fetchMock as typeof fetch });
    const result = await repo.loadData();

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data.habits).toHaveLength(1);
      expect(result.data.completions).toHaveLength(1);
      expect(result.data.settings.timezone).toBe("Asia/Jakarta");
      expect(result.data.settings.seenUnlocks).toEqual(["lavender"]);
    }
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/me",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("calls PUT/DELETE completion endpoints and surfaces structured network errors", async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.startsWith("/api/habits/h-1/completions/")) {
        return jsonResponse(
          init?.method === "DELETE"
            ? null
            : {
                completion: {
                  id: "c-1",
                  habitId: "h-1",
                  date: "2026-03-10",
                  createdAt: "2026-03-10T08:00:00.000Z",
                },
              },
          init?.method === "DELETE" ? 204 : 200,
        );
      }
      if (url === "/api/me") {
        return jsonResponse({
          user: {
            id: "u-1",
            email: "alice@example.com",
            timezone: "UTC",
            seenUnlocks: [],
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        });
      }
      if (url === "/api/habits") return jsonResponse({ habits: [] });
      return jsonResponse({ completions: [] });
    });

    const repo = new ApiHabitRepository({ fetchImpl: fetchMock as typeof fetch });
    await repo.setCompletion("h-1", "2026-03-10", true, "2026-03-10");
    await repo.setCompletion("h-1", "2026-03-10", false, "2026-03-10");

    expect(calls[0]).toEqual({
      url: "/api/habits/h-1/completions/2026-03-10",
      method: "PUT",
    });
    expect(calls[4]).toEqual({
      url: "/api/habits/h-1/completions/2026-03-10",
      method: "DELETE",
    });

    const offlineRepo = new ApiHabitRepository({
      fetchImpl: vi
        .fn()
        .mockRejectedValue(new TypeError("Failed to fetch")) as typeof fetch,
    });
    await expect(offlineRepo.loadData()).rejects.toMatchObject({
      name: "ApiRequestError",
      isNetworkError: true,
    } satisfies Partial<ApiRequestError>);
  });

  it("updates device-local theme without hitting /api/me once user is cached, and PATCHes remote settings", async () => {
    const store = new Map<string, string>();
    const themeStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method, body: init?.body as string | undefined });
      if (url === "/api/me" && init?.method === "PATCH") {
        const parsed = JSON.parse(String(init.body)) as {
          timezone?: string;
          seenUnlocks?: string[];
        };
        return jsonResponse({
          user: {
            id: "u-1",
            email: "alice@example.com",
            timezone: parsed.timezone ?? "Asia/Jakarta",
            seenUnlocks: parsed.seenUnlocks ?? ["lavender"],
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        });
      }
      if (url === "/api/me") {
        return jsonResponse({
          user: {
            id: "u-1",
            email: "alice@example.com",
            timezone: "Asia/Jakarta",
            seenUnlocks: [],
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        });
      }
      if (url === "/api/habits") return jsonResponse({ habits: [] });
      return jsonResponse({ completions: [] });
    });

    const repo = new ApiHabitRepository({
      fetchImpl: fetchMock as typeof fetch,
      themeStorage,
    });
    await repo.loadData();
    const callsAfterLoad = calls.length;

    const themeResult = await repo.updateSettings({ theme: "dark" });
    expect(themeResult.theme).toBe("dark");
    expect(store.get("sproutine:theme")).toBe("dark");
    expect(calls.length).toBe(callsAfterLoad);

    const tzResult = await repo.updateSettings({ timezone: "Asia/Tokyo" });
    expect(tzResult.timezone).toBe("Asia/Tokyo");
    expect(tzResult.theme).toBe("dark");
    expect(calls[calls.length - 1]).toEqual({
      url: "/api/me",
      method: "PATCH",
      body: JSON.stringify({ timezone: "Asia/Tokyo" }),
    });
  });

  it("supports habit CRUD and idempotent JSON import via /api/import", async () => {
    const sampleHabit = {
      id: "h-1",
      name: "Walk",
      plantId: "sunflower",
      schedule: { type: "daily" },
      startDate: "2026-03-10",
      archivedAt: null,
      createdAt: "2026-03-10T00:00:00.000Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/habits" && init?.method === "POST") {
        return jsonResponse({ habit: sampleHabit }, 201);
      }
      if (url === "/api/habits/h-1" && init?.method === "PATCH") {
        return jsonResponse({ habit: { ...sampleHabit, name: "Morning Walk" } });
      }
      if (url === "/api/habits/h-1/archive" && init?.method === "POST") {
        return jsonResponse({
          habit: { ...sampleHabit, archivedAt: "2026-03-11T00:00:00.000Z" },
        });
      }
      if (url === "/api/import" && init?.method === "POST") {
        return jsonResponse({
          importedHabits: 1,
          importedCompletions: 0,
          habits: [sampleHabit],
          completions: [],
          user: {
            id: "u-1",
            email: "alice@example.com",
            timezone: "Asia/Jakarta",
            seenUnlocks: [],
            createdAt: "2026-03-01T00:00:00.000Z",
          },
        });
      }
      return jsonResponse({ error: "Not found" }, 404);
    });

    const repo = new ApiHabitRepository({ fetchImpl: fetchMock as typeof fetch });
    const created = await repo.createHabit(
      {
        name: "Walk",
        plantId: "sunflower",
        schedule: { type: "daily" },
        startDate: "2026-03-10",
      },
      "2026-03-10",
    );
    expect(created.id).toBe("h-1");

    const updated = await repo.updateHabit("h-1", { name: "Morning Walk" }, "2026-03-10");
    expect(updated.name).toBe("Morning Walk");

    const archived = await repo.archiveHabit("h-1");
    expect(archived.archivedAt).toBe("2026-03-11T00:00:00.000Z");

    const imported = await repo.importJson(
      JSON.stringify({
        schemaVersion: 1,
        habits: [sampleHabit],
        completions: [],
        settings: { timezone: "Asia/Jakarta", theme: "system", seenUnlocks: [] },
      }),
    );
    expect(imported.habits).toHaveLength(1);
    expect(imported.settings.timezone).toBe("Asia/Jakarta");
  });
});
