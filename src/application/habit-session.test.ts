// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Habit, StoredData } from "@/domain/types";
import { createHabitSessionController } from "./habit-session";
import { createLocalHabitRepository } from "./habits";
import type { AccountGateway, AccountUser } from "./ports/account-gateway";
import type {
  CloudHabitRepository,
  LoadDataResult,
  LocalHabitStore,
} from "./ports/habit-repository";

function makeDefaultData(timezone = "UTC"): StoredData {
  return {
    schemaVersion: 1,
    habits: [],
    completions: [],
    settings: {
      timezone,
      theme: "system",
      seenUnlocks: [],
    },
  };
}

function makeHabit(id: string, name: string): Habit {
  return {
    id,
    name,
    plantId: "sunflower",
    schedule: { type: "daily" },
    startDate: "2026-03-10",
    archivedAt: null,
    createdAt: "2026-03-10T08:00:00.000Z",
  };
}

function makeUser(overrides: Partial<AccountUser> = {}): AccountUser {
  return {
    id: "user-1",
    email: "alice@example.com",
    timezone: "Asia/Jakarta",
    seenUnlocks: [],
    isPublic: false,
    publicSlug: null,
    createdAt: "2026-03-01T00:00:00.000Z",
    ...overrides,
  };
}

function createInMemoryLocalRepo(initialData?: StoredData) {
  let state: StoredData = structuredClone(initialData ?? makeDefaultData("Asia/Jakarta"));
  const store: LocalHabitStore = {
    async loadData(): Promise<LoadDataResult> {
      return { status: "ok", data: structuredClone(state) };
    },
    async saveData(data: StoredData): Promise<void> {
      state = structuredClone(data);
    },
    parseImportJson(rawJson: string): StoredData {
      return JSON.parse(rawJson) as StoredData;
    },
    async resetData(timezone: string): Promise<StoredData> {
      state = makeDefaultData(timezone);
      return structuredClone(state);
    },
  };

  let counter = 0;
  return {
    getState: () => structuredClone(state),
    repo: createLocalHabitRepository(store, {
      createId: () => `local-${++counter}`,
      nowIso: () => "2026-03-10T08:00:00.000Z",
    }),
  };
}

function createFakeCloudRepo(initialData?: StoredData): CloudHabitRepository & {
  setState: (next: StoredData) => void;
  clearCachedUser: ReturnType<typeof vi.fn>;
} {
  let state: StoredData = structuredClone(initialData ?? makeDefaultData("Asia/Jakarta"));
  const clearCachedUser = vi.fn();

  return {
    setState(next) {
      state = structuredClone(next);
    },
    clearCachedUser,
    async loadData() {
      return { status: "ok", data: structuredClone(state) };
    },
    async createHabit(input) {
      const habit: Habit = {
        id: "cloud-h-1",
        ...input,
        archivedAt: null,
        createdAt: "2026-03-10T08:00:00.000Z",
      };
      state = { ...state, habits: [...state.habits, habit] };
      return habit;
    },
    async updateHabit(id, input) {
      const existing = state.habits.find((h) => h.id === id);
      if (!existing) throw new Error("Not found");
      const updated = { ...existing, ...input };
      state = { ...state, habits: state.habits.map((h) => (h.id === id ? updated : h)) };
      return updated;
    },
    async archiveHabit(id) {
      const existing = state.habits.find((h) => h.id === id);
      if (!existing) throw new Error("Not found");
      const archived = { ...existing, archivedAt: "2026-03-10T09:00:00.000Z" };
      state = { ...state, habits: state.habits.map((h) => (h.id === id ? archived : h)) };
      return archived;
    },
    async setCompletion(habitId, date, completed) {
      state = {
        ...state,
        completions: completed
          ? [
              ...state.completions,
              {
                id: `c-${habitId}-${date}`,
                habitId,
                date,
                createdAt: "2026-03-10T08:00:00.000Z",
              },
            ]
          : state.completions.filter((c) => !(c.habitId === habitId && c.date === date)),
      };
      return structuredClone(state);
    },
    async updateSettings(patch) {
      state = { ...state, settings: { ...state.settings, ...patch } };
      return structuredClone(state.settings);
    },
    async exportJson() {
      return JSON.stringify(state);
    },
    async validateImportJson() {},
    async importJson(rawJson) {
      state = JSON.parse(rawJson) as StoredData;
      return structuredClone(state);
    },
    async resetAll() {
      throw new Error("Unsupported in cloud mode");
    },
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class UnauthorizedError extends Error {}

function createGateway(overrides: Partial<AccountGateway> = {}): AccountGateway {
  return {
    fetchCurrentUser: vi.fn(async () => null),
    registerAccount: vi.fn(async () => makeUser()),
    loginAccount: vi.fn(async () => makeUser()),
    logoutAccount: vi.fn(async () => undefined),
    importLocalDataToAccount: vi.fn(async () => ({
      importedHabits: 1,
      importedCompletions: 0,
      user: makeUser(),
    })),
    updatePublicGardenSettings: vi.fn(async (input) =>
      makeUser({
        isPublic: input.isPublic ?? false,
        publicSlug: input.publicSlug ?? null,
      }),
    ),
    isUnauthorized: (error) => error instanceof UnauthorizedError,
    ...overrides,
  };
}

describe("HabitSessionController (headless application workflow)", () => {
  it("bootstraps local mode when offline or unauthenticated, and cloud mode when signed in", async () => {
    const local = createInMemoryLocalRepo({
      ...makeDefaultData("Asia/Jakarta"),
      habits: [makeHabit("local-1", "Local water")],
    });
    const cloud = createFakeCloudRepo({
      ...makeDefaultData("Asia/Jakarta"),
      habits: [makeHabit("cloud-1", "Cloud walk")],
    });

    const offlineGateway = createGateway();
    const offlineController = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: offlineGateway,
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "Asia/Jakarta",
      isOffline: () => true,
    });

    await offlineController.bootstrap();
    expect(offlineGateway.fetchCurrentUser).not.toHaveBeenCalled();
    expect(offlineController.getState().accountMode).toBe("local");
    expect(offlineController.getState().data.habits[0]?.name).toBe("Local water");

    const signedInGateway = createGateway({
      fetchCurrentUser: vi.fn(async () => makeUser()),
    });
    const cloudController = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: signedInGateway,
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "Asia/Jakarta",
    });

    await cloudController.bootstrap();
    expect(cloudController.getState().accountMode).toBe("cloud");
    expect(cloudController.getState().syncStatus).toBe("synced");
    expect(cloudController.getState().data.habits[0]?.name).toBe("Cloud walk");
  });

  it("keeps cloud mode and exposes retrySync when initial cloud load fails after auth check", async () => {
    const local = createInMemoryLocalRepo();
    const cloud = createFakeCloudRepo({
      ...makeDefaultData("UTC"),
      habits: [makeHabit("cloud-1", "Recovered")],
    });
    const loadSpy = vi
      .spyOn(cloud, "loadData")
      .mockRejectedValueOnce(new Error("Database temporarily unavailable."));

    const controller = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: createGateway({
        fetchCurrentUser: vi.fn(async () => makeUser()),
      }),
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "UTC",
    });

    await controller.bootstrap();
    expect(controller.getState().accountMode).toBe("cloud");
    expect(controller.getState().status).toBe("ready");
    expect(controller.getState().syncStatus).toBe("error");
    expect(controller.getState().syncError).toBe("Database temporarily unavailable.");

    loadSpy.mockRestore();
    await controller.retrySync();
    expect(controller.getState().syncStatus).toBe("synced");
    expect(controller.getState().data.habits[0]?.name).toBe("Recovered");
  });

  it("preserves local data when migration fails and clears local habits only after import succeeds", async () => {
    const localHabit = makeHabit("local-1", "Drink water");
    const local = createInMemoryLocalRepo({
      ...makeDefaultData("Asia/Jakarta"),
      habits: [localHabit],
      settings: { timezone: "Asia/Jakarta", theme: "dark", seenUnlocks: [] },
    });
    const cloud = createFakeCloudRepo({
      ...makeDefaultData("Asia/Jakarta"),
      settings: { timezone: "Asia/Jakarta", theme: "dark", seenUnlocks: [] },
    });

    const importMock = vi
      .fn<AccountGateway["importLocalDataToAccount"]>()
      .mockRejectedValueOnce(new Error("Import server offline"))
      .mockImplementationOnce(async (data) => {
        cloud.setState({ ...data, settings: { ...data.settings, theme: "dark" } });
        return {
          importedHabits: data.habits.length,
          importedCompletions: data.completions.length,
          user: makeUser(),
        };
      });

    const controller = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: createGateway({
        importLocalDataToAccount: importMock,
      }),
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "Asia/Jakarta",
    });

    await controller.bootstrap();
    await controller.register("alice@example.com", "strong-pass-123");

    expect(controller.getState().accountMode).toBe("cloud");
    expect(controller.getState().pendingMigration?.habits).toHaveLength(1);

    // Failed migration MUST NOT lose local data or clear pendingMigration
    await expect(controller.confirmLocalMigration()).rejects.toThrow(
      "Import server offline",
    );
    expect(local.getState().habits).toHaveLength(1);
    expect(controller.getState().pendingMigration?.habits).toHaveLength(1);
    expect(controller.getState().syncStatus).toBe("error");

    // Retrying migration succeeds, clears local habits, preserves dark theme
    const imported = await controller.confirmLocalMigration();
    expect(imported).toEqual({ importedHabits: 1, importedCompletions: 0 });
    expect(controller.getState().pendingMigration).toBeNull();
    expect(controller.getState().syncStatus).toBe("synced");
    expect(local.getState().habits).toEqual([]);
    expect(local.getState().settings.theme).toBe("dark");
  });

  it("prevents stale responses from an earlier session epoch from overwriting newer state after logout", async () => {
    const local = createInMemoryLocalRepo({
      ...makeDefaultData("UTC"),
      habits: [makeHabit("local-1", "Local fresh")],
    });
    const cloud = createFakeCloudRepo({
      ...makeDefaultData("UTC"),
      habits: [makeHabit("cloud-1", "Cloud habit")],
    });

    const controller = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: createGateway({
        fetchCurrentUser: vi.fn(async () => makeUser()),
      }),
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "UTC",
    });

    await controller.bootstrap();
    expect(controller.getState().accountMode).toBe("cloud");

    // Start a slow cloud retrySync in epoch 0
    const slowCloudLoad = createDeferred<LoadDataResult>();
    vi.spyOn(cloud, "loadData").mockReturnValueOnce(slowCloudLoad.promise);
    const pendingSync = controller.retrySync();

    // Logout bumps epoch to 1 and loads local data immediately
    await controller.logout();
    expect(controller.getState().accountMode).toBe("local");
    expect(controller.getState().data.habits[0]?.name).toBe("Local fresh");

    // Now the stale cloud response from epoch 0 resolves -> MUST be ignored
    slowCloudLoad.resolve({
      status: "ok",
      data: {
        ...makeDefaultData("UTC"),
        habits: [makeHabit("stale-cloud", "Stale cloud overwrite")],
      },
    });
    await pendingSync;

    expect(controller.getState().accountMode).toBe("local");
    expect(controller.getState().syncStatus).toBe("local");
    expect(controller.getState().data.habits[0]?.name).toBe("Local fresh");
  });

  it("ignores out-of-order setCompletion responses within the same session", async () => {
    const habit = makeHabit("h-1", "Water");
    const local = createInMemoryLocalRepo({
      ...makeDefaultData("UTC"),
      habits: [habit],
    });
    const cloud = createFakeCloudRepo({
      ...makeDefaultData("UTC"),
      habits: [habit],
    });

    const firstDeferred = createDeferred<StoredData>();
    const secondDeferred = createDeferred<StoredData>();
    const setCompSpy = vi
      .spyOn(cloud, "setCompletion")
      .mockReturnValueOnce(firstDeferred.promise)
      .mockReturnValueOnce(secondDeferred.promise);

    const controller = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: createGateway({
        fetchCurrentUser: vi.fn(async () => makeUser()),
      }),
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "UTC",
    });
    await controller.bootstrap();

    const req1 = controller.setCompletion("h-1", "2026-03-10", true, "2026-03-10");
    const req2 = controller.setCompletion("h-1", "2026-03-10", false, "2026-03-10");

    // Second request resolves first (unchecked)
    secondDeferred.resolve({
      ...makeDefaultData("UTC"),
      habits: [habit],
      completions: [],
    });
    const res2 = await req2;
    expect(res2.applied).toBe(true);
    expect(controller.getState().data.completions).toHaveLength(0);

    // First (older) request resolves later (checked) -> MUST NOT overwrite newer state
    firstDeferred.resolve({
      ...makeDefaultData("UTC"),
      habits: [habit],
      completions: [
        {
          id: "c-stale",
          habitId: "h-1",
          date: "2026-03-10",
          createdAt: "2026-03-10T08:00:00.000Z",
        },
      ],
    });
    const res1 = await req1;
    expect(res1.applied).toBe(false);
    expect(controller.getState().data.completions).toHaveLength(0);
    expect(setCompSpy).toHaveBeenCalledTimes(2);
  });

  it("falls back to local mode with session-expired error on 401 unauthorized", async () => {
    const local = createInMemoryLocalRepo({
      ...makeDefaultData("UTC"),
      habits: [makeHabit("local-1", "Local fallback")],
    });
    const cloud = createFakeCloudRepo();
    vi.spyOn(cloud, "createHabit").mockRejectedValueOnce(new UnauthorizedError("401"));

    const controller = createHabitSessionController({
      localRepo: local.repo,
      apiRepo: cloud,
      accountGateway: createGateway({
        fetchCurrentUser: vi.fn(async () => makeUser()),
      }),
      createDefaultData: makeDefaultData,
      hasExplicitRepo: false,
      getSystemTimezone: () => "UTC",
    });

    await controller.bootstrap();
    expect(controller.getState().accountMode).toBe("cloud");

    await expect(
      controller.createHabit(
        { name: "Walk", plantId: "sunflower", schedule: { type: "daily" } },
        "2026-03-10",
      ),
    ).rejects.toThrow(UnauthorizedError);

    expect(controller.getState().accountMode).toBe("local");
    expect(controller.getState().accountUser).toBeNull();
    expect(controller.getState().syncError).toMatch(/session expired/i);
    expect(cloud.clearCachedUser).toHaveBeenCalled();

    // Flush recovery local load microtask
    await Promise.resolve();
    expect(controller.getState().data.habits[0]?.name).toBe("Local fallback");
  });
});
