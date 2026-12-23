import type { LocalDate } from "@/shared/date";
import { calculatePlantCondition } from "@/domain/condition";
import { calculateGrowthProgress } from "@/domain/growth";
import { getPlantSpeciesById } from "@/domain/plants";
import type { Habit, PlantId, StoredData, ThemePreference } from "@/domain/types";
import type { AccountGateway, AccountUser } from "./ports/account-gateway";
import type {
  CloudHabitRepository,
  CreateHabitInput,
  HabitRepository,
  LoadDataResult,
  StorageCorruptedErrorInfo,
  UpdateHabitInput,
} from "./ports/habit-repository";

export type SyncStatus = "local" | "syncing" | "synced" | "error";

export interface HabitSessionState {
  status: "loading" | "ready" | "corrupted";
  data: StoredData;
  corruptedError: StorageCorruptedErrorInfo | null;
  accountMode: "local" | "cloud";
  accountUser: AccountUser | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  pendingMigration: StoredData | null;
}

export interface CompletionReactionResult {
  applied: boolean;
  reaction?: {
    levelingUp: boolean;
    recovering: boolean;
  };
}

export interface HabitSessionDeps {
  localRepo: HabitRepository;
  apiRepo: CloudHabitRepository;
  accountGateway: AccountGateway;
  createDefaultData: (timezone: string) => StoredData;
  hasExplicitRepo: boolean;
  getSystemTimezone: () => string;
  isOffline?: () => boolean;
  onDataLoaded?: () => void;
}

export interface HabitSessionController {
  getState(): HabitSessionState;
  subscribe(listener: () => void): () => void;
  bootstrap(isActive?: () => boolean): Promise<void>;
  createHabit(
    input: Omit<CreateHabitInput, "startDate">,
    today: LocalDate,
  ): Promise<Habit>;
  updateHabit(id: string, input: UpdateHabitInput, today: LocalDate): Promise<Habit>;
  archiveHabit(id: string): Promise<Habit>;
  setCompletion(
    habitId: string,
    date: LocalDate,
    completed: boolean,
    today: LocalDate,
  ): Promise<CompletionReactionResult>;
  updateTimezone(timezone: string): Promise<void>;
  updateTheme(theme: ThemePreference): Promise<void>;
  markUnlocksSeen(plantIds: readonly PlantId[]): Promise<void>;
  exportJson(): Promise<string>;
  validateImportJson(rawJson: string): Promise<void>;
  importJson(rawJson: string): Promise<void>;
  resetAll(): Promise<void>;
  register(email: string, password: string): Promise<AccountUser>;
  login(email: string, password: string): Promise<AccountUser>;
  logout(): Promise<void>;
  confirmLocalMigration(): Promise<{
    importedHabits: number;
    importedCompletions: number;
  }>;
  skipLocalMigration(): void;
  retrySync(): Promise<void>;
  dismissSyncError(): void;
  updatePublicGarden(input: {
    isPublic?: boolean;
    publicSlug?: string;
  }): Promise<AccountUser>;
}

export async function loadAccountTransition(
  localRepository: HabitRepository,
  cloudRepository: HabitRepository,
) {
  return Promise.all([localRepository.loadData(), cloudRepository.loadData()]);
}

export async function migrateLocalDataToAccount(
  gateway: AccountGateway,
  localRepository: HabitRepository,
  data: StoredData,
  theme: ThemePreference,
) {
  const result = await gateway.importLocalDataToAccount(data);
  await localRepository.resetAll(result.user.timezone);
  await localRepository.updateSettings({ theme });
  return result;
}

export function createHabitSessionController(
  deps: HabitSessionDeps,
): HabitSessionController {
  const {
    localRepo,
    apiRepo,
    accountGateway,
    createDefaultData,
    hasExplicitRepo,
    getSystemTimezone,
    isOffline = () => false,
    onDataLoaded,
  } = deps;

  let state: HabitSessionState = {
    status: "loading",
    data: createDefaultData("UTC"),
    corruptedError: null,
    accountMode: "local",
    accountUser: null,
    syncStatus: "local",
    syncError: null,
    pendingMigration: null,
  };

  let sessionEpoch = 0;
  let loadSeq = 0;
  let pendingMutations = 0;
  const listeners = new Set<() => void>();

  function setState(updater: (prev: HabitSessionState) => HabitSessionState): void {
    state = updater(state);
    for (const listener of listeners) {
      listener();
    }
  }

  function getActiveRepo(): HabitRepository {
    return state.accountMode === "cloud" ? apiRepo : localRepo;
  }

  function applyLoadResult(
    result: LoadDataResult,
    extra: Partial<HabitSessionState> = {},
  ): void {
    onDataLoaded?.();
    if (result.status === "corrupted") {
      setState((prev) => ({
        ...prev,
        ...extra,
        corruptedError: result.error,
        status: "corrupted",
      }));
      return;
    }

    setState((prev) => ({
      ...prev,
      ...extra,
      corruptedError: null,
      data: result.data,
      status: "ready",
    }));
  }

  function handleUnauthorizedSession(): void {
    const recoveryEpoch = ++sessionEpoch;
    const recoverySeq = ++loadSeq;
    pendingMutations = 0;
    apiRepo.clearCachedUser();
    setState((prev) => ({
      ...prev,
      accountMode: "local",
      accountUser: null,
      pendingMigration: null,
      syncStatus: "error",
      syncError: "Your session expired. Please sign in again.",
    }));

    void localRepo
      .loadData()
      .then((result) => {
        if (sessionEpoch !== recoveryEpoch || loadSeq !== recoverySeq) return;
        applyLoadResult(result);
      })
      .catch(() => {});
  }

  async function loadFromRepo(
    targetRepo: HabitRepository,
    mode: "local" | "cloud",
    expectedEpoch = sessionEpoch,
  ): Promise<void> {
    const seq = ++loadSeq;
    setState((prev) => ({
      ...prev,
      syncError: null,
      syncStatus: mode === "cloud" ? "syncing" : prev.syncStatus,
    }));

    try {
      const result = await targetRepo.loadData();
      if (sessionEpoch !== expectedEpoch || loadSeq !== seq) {
        return;
      }
      applyLoadResult(result, {
        syncStatus: mode === "cloud" ? "synced" : "local",
      });
    } catch (error) {
      if (sessionEpoch !== expectedEpoch) {
        return;
      }
      if (mode === "cloud") {
        const message =
          error instanceof Error ? error.message : "Could not sync data with the server.";
        setState((prev) => ({
          ...prev,
          syncStatus: "error",
          syncError: message,
        }));
      }
      throw error;
    }
  }

  async function runMutation<T>(
    operation: (
      epoch: number,
      targetRepo: HabitRepository,
      mode: "local" | "cloud",
    ) => Promise<T>,
  ): Promise<T> {
    const epoch = sessionEpoch;
    const mode = state.accountMode;
    const targetRepo = mode === "cloud" ? apiRepo : localRepo;

    if (mode === "cloud") {
      pendingMutations += 1;
      setState((prev) => ({
        ...prev,
        syncStatus: "syncing",
        syncError: null,
      }));
    }

    try {
      const result = await operation(epoch, targetRepo, mode);
      if (mode === "cloud" && sessionEpoch === epoch) {
        pendingMutations = Math.max(0, pendingMutations - 1);
        if (pendingMutations === 0) {
          setState((prev) => ({ ...prev, syncStatus: "synced" }));
        }
      }
      return result;
    } catch (error) {
      if (mode === "cloud" && sessionEpoch === epoch) {
        pendingMutations = Math.max(0, pendingMutations - 1);
        if (accountGateway.isUnauthorized(error)) {
          handleUnauthorizedSession();
        } else {
          setState((prev) => ({
            ...prev,
            syncStatus: "error",
            syncError:
              error instanceof Error
                ? error.message
                : "Could not sync changes with the server.",
          }));
        }
      }
      throw error;
    }
  }

  async function finishAuthTransition(user: AccountUser): Promise<void> {
    const nextEpoch = ++sessionEpoch;
    pendingMutations = 0;
    apiRepo.clearCachedUser();

    const [localCheck, cloudResult] = await loadAccountTransition(localRepo, apiRepo);
    if (sessionEpoch !== nextEpoch) return;

    const pendingMigration =
      localCheck.status === "ok" && localCheck.data.habits.length > 0
        ? localCheck.data
        : null;

    applyLoadResult(cloudResult, {
      pendingMigration,
      accountUser: user,
      accountMode: "cloud",
      syncError: null,
      syncStatus: "synced",
    });
  }

  return {
    getState() {
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async bootstrap(isActive = () => true) {
      const epoch = sessionEpoch;

      if (!hasExplicitRepo) {
        let user: AccountUser | null = null;
        if (!isOffline()) {
          try {
            user = await accountGateway.fetchCurrentUser();
          } catch {
            // Backend unavailable or offline — gracefully remain in local-only mode.
          }
        }

        if (!isActive() || sessionEpoch !== epoch) return;

        if (user) {
          setState((prev) => ({
            ...prev,
            accountUser: user,
            accountMode: "cloud",
            syncStatus: "syncing",
            syncError: null,
          }));
          try {
            const result = await apiRepo.loadData();
            if (!isActive() || sessionEpoch !== epoch) return;
            applyLoadResult(result, { syncStatus: "synced" });
          } catch (error) {
            if (!isActive() || sessionEpoch !== epoch) return;
            const message =
              error instanceof Error
                ? error.message
                : "Could not sync data with the server.";
            setState((prev) => ({
              ...prev,
              syncStatus: "error",
              syncError: message,
              status: "ready",
            }));
          }
          return;
        }
      }

      const result = await localRepo.loadData();
      if (!isActive() || sessionEpoch !== epoch) return;
      applyLoadResult(result, {
        accountUser: null,
        accountMode: "local",
        syncStatus: "local",
      });
    },

    async createHabit(input, today) {
      return runMutation(async (epoch, targetRepo, mode) => {
        const created = await targetRepo.createHabit(
          { ...input, startDate: today },
          today,
        );
        await loadFromRepo(targetRepo, mode, epoch);
        return created;
      });
    },

    async updateHabit(id, input, today) {
      return runMutation(async (epoch, targetRepo, mode) => {
        const updated = await targetRepo.updateHabit(id, input, today);
        await loadFromRepo(targetRepo, mode, epoch);
        return updated;
      });
    },

    async archiveHabit(id) {
      return runMutation(async (epoch, targetRepo, mode) => {
        const archived = await targetRepo.archiveHabit(id);
        await loadFromRepo(targetRepo, mode, epoch);
        return archived;
      });
    },

    async setCompletion(habitId, date, completed, today) {
      return runMutation(async (epoch, targetRepo) => {
        const seq = ++loadSeq;
        const snapshot = state.data;
        const targetHabit = snapshot.habits.find((habit) => habit.id === habitId);
        const previousStage = targetHabit
          ? calculateGrowthProgress(
              targetHabit,
              snapshot.completions,
              getPlantSpeciesById(targetHabit.plantId).rarity,
              today,
            ).stage
          : null;
        const previousCondition = targetHabit
          ? calculatePlantCondition(targetHabit, snapshot.completions, today)
          : null;

        const updatedData = await targetRepo.setCompletion(
          habitId,
          date,
          completed,
          today,
        );
        if (sessionEpoch !== epoch || loadSeq !== seq) {
          return { applied: false };
        }
        setState((prev) => ({ ...prev, data: updatedData }));

        if (completed && targetHabit) {
          const nextStage = calculateGrowthProgress(
            targetHabit,
            updatedData.completions,
            getPlantSpeciesById(targetHabit.plantId).rarity,
            today,
          ).stage;
          const nextCondition = calculatePlantCondition(
            targetHabit,
            updatedData.completions,
            today,
          );
          const levelingUp = previousStage !== null && nextStage !== previousStage;
          const recovering =
            (previousCondition === "thirsty" || previousCondition === "wilted") &&
            nextCondition === "healthy";
          return {
            applied: true,
            reaction: { levelingUp, recovering },
          };
        }

        return { applied: true };
      });
    },

    async updateTimezone(timezone) {
      await runMutation(async (epoch, targetRepo, mode) => {
        const updated = await targetRepo.updateSettings({ timezone });
        if (sessionEpoch !== epoch) return;
        setState((prev) => ({
          ...prev,
          data: { ...prev.data, settings: updated },
          accountUser:
            mode === "cloud" && prev.accountUser
              ? { ...prev.accountUser, timezone: updated.timezone }
              : prev.accountUser,
        }));
      });
    },

    async updateTheme(theme) {
      const updated = await getActiveRepo().updateSettings({ theme });
      setState((prev) => ({
        ...prev,
        data: { ...prev.data, settings: updated },
      }));
    },

    async markUnlocksSeen(plantIds) {
      if (plantIds.length === 0) return;
      await runMutation(async (epoch, targetRepo) => {
        const merged = [...new Set([...state.data.settings.seenUnlocks, ...plantIds])];
        const updated = await targetRepo.updateSettings({ seenUnlocks: merged });
        if (sessionEpoch !== epoch) return;
        setState((prev) => ({
          ...prev,
          data: { ...prev.data, settings: updated },
        }));
      });
    },

    async exportJson() {
      return getActiveRepo().exportJson();
    },

    async validateImportJson(rawJson) {
      return getActiveRepo().validateImportJson(rawJson);
    },

    async importJson(rawJson) {
      await runMutation(async (epoch, targetRepo) => {
        const imported = await targetRepo.importJson(rawJson);
        if (sessionEpoch !== epoch) return;
        setState((prev) => ({
          ...prev,
          corruptedError: null,
          data: imported,
          status: "ready",
        }));
      });
    },

    async resetAll() {
      const fresh = await localRepo.resetAll(getSystemTimezone());
      setState((prev) => ({
        ...prev,
        corruptedError: null,
        data: fresh,
        status: "ready",
      }));
    },

    async register(email, password) {
      const preferredTimezone =
        state.status === "ready" && state.data.settings.timezone
          ? state.data.settings.timezone
          : getSystemTimezone();
      const user = await accountGateway.registerAccount({
        email,
        password,
        timezone: preferredTimezone,
      });
      await finishAuthTransition(user);
      return user;
    },

    async login(email, password) {
      const user = await accountGateway.loginAccount({ email, password });
      await finishAuthTransition(user);
      return user;
    },

    async logout() {
      const nextEpoch = ++sessionEpoch;
      pendingMutations = 0;
      try {
        await accountGateway.logoutAccount();
      } catch {
        // Clear client session state even if server is temporarily unreachable.
      }
      apiRepo.clearCachedUser();
      setState((prev) => ({
        ...prev,
        accountUser: null,
        accountMode: "local",
        pendingMigration: null,
        syncError: null,
        syncStatus: "local",
      }));
      await loadFromRepo(localRepo, "local", nextEpoch);
    },

    async confirmLocalMigration() {
      const migrationData = state.pendingMigration;
      if (!migrationData) {
        return { importedHabits: 0, importedCompletions: 0 };
      }

      const epoch = sessionEpoch;
      const preservedTheme = state.data.settings.theme;
      setState((prev) => ({
        ...prev,
        syncStatus: "syncing",
        syncError: null,
      }));

      try {
        const result = await migrateLocalDataToAccount(
          accountGateway,
          localRepo,
          migrationData,
          preservedTheme,
        );
        if (sessionEpoch !== epoch) {
          return {
            importedHabits: result.importedHabits,
            importedCompletions: result.importedCompletions,
          };
        }
        setState((prev) => ({
          ...prev,
          accountUser: result.user,
          pendingMigration: null,
        }));
        await loadFromRepo(apiRepo, "cloud", epoch);
        return {
          importedHabits: result.importedHabits,
          importedCompletions: result.importedCompletions,
        };
      } catch (error) {
        if (sessionEpoch === epoch) {
          setState((prev) => ({
            ...prev,
            syncStatus: "error",
            syncError:
              error instanceof Error
                ? error.message
                : "Could not import your local data right now.",
          }));
        }
        throw error;
      }
    },

    skipLocalMigration() {
      setState((prev) => ({ ...prev, pendingMigration: null }));
    },

    dismissSyncError() {
      setState((prev) => ({
        ...prev,
        syncError: null,
        syncStatus: prev.accountMode === "local" ? "local" : prev.syncStatus,
      }));
    },

    async retrySync() {
      const epoch = sessionEpoch;
      if (state.accountMode === "cloud") {
        await loadFromRepo(apiRepo, "cloud", epoch);
      } else {
        await loadFromRepo(localRepo, "local", epoch);
      }
    },

    async updatePublicGarden(input) {
      const epoch = sessionEpoch;
      const mode = state.accountMode;
      try {
        const updated = await accountGateway.updatePublicGardenSettings(input);
        if (sessionEpoch === epoch) {
          setState((prev) => ({ ...prev, accountUser: updated }));
        }
        return updated;
      } catch (error) {
        if (
          mode === "cloud" &&
          sessionEpoch === epoch &&
          accountGateway.isUnauthorized(error)
        ) {
          handleUnauthorizedSession();
        }
        throw error;
      }
    },
  };
}
