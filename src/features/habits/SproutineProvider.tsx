"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getPlantById } from "@/data/plants";
import type { PlantReactionState } from "@/features/garden/Garden";
import { getSystemTimezone, toLocalDate, type LocalDate } from "@/lib/date";
import { calculatePlantCondition } from "@/lib/domain/condition";
import { calculateGrowthProgress } from "@/lib/domain/growth";
import type {
  Habit,
  PlantDefinition,
  PlantId,
  StoredData,
  ThemePreference,
} from "@/lib/domain/types";
import { getUnlockedPlantIds, getUnseenNewUnlocks } from "@/lib/domain/unlocks";
import { ApiHabitRepository } from "@/lib/storage/api-repository";
import {
  ApiRequestError,
  fetchCurrentUser,
  importLocalDataToAccount,
  loginAccount,
  logoutAccount,
  registerAccount,
  updatePublicGardenSettings,
  type AccountUser,
} from "@/lib/storage/auth-client";
import { LocalHabitRepository } from "@/lib/storage/local-repository";
import type {
  CreateHabitInput,
  HabitRepository,
  LoadDataResult,
  StorageCorruptedErrorInfo,
  UpdateHabitInput,
} from "@/lib/application/ports/habit-repository";
import { createDefaultStoredData } from "@/lib/storage/schema";

export type SyncStatus = "local" | "syncing" | "synced" | "error";

export interface SproutineContextValue {
  status: "loading" | "ready" | "corrupted";
  data: StoredData;
  activeHabits: Habit[];
  unlockedPlantIds: PlantId[];
  unseenUnlocks: PlantDefinition[];
  today: LocalDate;
  corruptedError: StorageCorruptedErrorInfo | null;
  reactions: Readonly<Record<string, PlantReactionState>>;
  accountMode: "local" | "cloud";
  accountUser: AccountUser | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  pendingMigration: StoredData | null;
  createHabit: (input: Omit<CreateHabitInput, "startDate">) => Promise<Habit>;
  updateHabit: (id: string, input: UpdateHabitInput) => Promise<Habit>;
  archiveHabit: (id: string) => Promise<Habit>;
  setCompletion: (habitId: string, date: LocalDate, completed: boolean) => Promise<void>;
  updateTimezone: (timezone: string) => Promise<void>;
  updateTheme: (theme: ThemePreference) => Promise<void>;
  markUnlocksSeen: (plantIds: readonly PlantId[]) => Promise<void>;
  exportJson: () => Promise<string>;
  validateImportJson: (rawJson: string) => Promise<void>;
  importJson: (rawJson: string) => Promise<void>;
  resetAll: () => Promise<void>;
  register: (email: string, password: string) => Promise<AccountUser>;
  login: (email: string, password: string) => Promise<AccountUser>;
  logout: () => Promise<void>;
  confirmLocalMigration: () => Promise<{
    importedHabits: number;
    importedCompletions: number;
  }>;
  skipLocalMigration: () => void;
  retrySync: () => Promise<void>;
  dismissSyncError: () => void;
  updatePublicGarden: (input: {
    isPublic?: boolean;
    publicSlug?: string;
  }) => Promise<AccountUser>;
}

const SproutineContext = createContext<SproutineContextValue | null>(null);

export interface SproutineProviderProps {
  children: ReactNode;
  repository?: HabitRepository;
  todayOverride?: LocalDate;
}

function applyResolvedTheme(theme: ThemePreference): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const root = document.documentElement;
  if (theme === "light" || theme === "dark") {
    root.dataset.theme = theme;
    return () => {};
  }

  const mediaQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  const syncSystem = () => {
    root.dataset.theme = mediaQuery?.matches ? "dark" : "light";
  };

  syncSystem();
  if (!mediaQuery) return () => {};

  mediaQuery.addEventListener("change", syncSystem);
  return () => mediaQuery.removeEventListener("change", syncSystem);
}

export function SproutineProvider({
  children,
  repository,
  todayOverride,
}: SproutineProviderProps) {
  const localRepo = useMemo(() => repository ?? new LocalHabitRepository(), [repository]);
  const apiRepo = useMemo(() => new ApiHabitRepository(), []);
  const hasExplicitRepo = repository !== undefined;

  const [status, setStatus] = useState<"loading" | "ready" | "corrupted">("loading");
  const [data, setData] = useState<StoredData>(() => createDefaultStoredData("UTC"));
  const [corruptedError, setCorruptedError] = useState<StorageCorruptedErrorInfo | null>(
    null,
  );
  const [accountMode, setAccountMode] = useState<"local" | "cloud">("local");
  const [accountUser, setAccountUser] = useState<AccountUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("local");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingMigration, setPendingMigration] = useState<StoredData | null>(null);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [reactions, setReactions] = useState<Record<string, PlantReactionState>>({});
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const sessionEpochRef = useRef(0);
  const loadSeqRef = useRef(0);
  const pendingMutationsRef = useRef(0);

  const activeRepo: HabitRepository = accountMode === "cloud" ? apiRepo : localRepo;

  const applyLoadResult = useCallback((result: LoadDataResult) => {
    setClockTick(Date.now());
    if (result.status === "corrupted") {
      setCorruptedError(result.error);
      setStatus("corrupted");
      return;
    }

    setCorruptedError(null);
    setData(result.data);
    setStatus("ready");
  }, []);

  const loadFromRepo = useCallback(
    async (
      targetRepo: HabitRepository,
      mode: "local" | "cloud",
      expectedEpoch = sessionEpochRef.current,
    ) => {
      const seq = ++loadSeqRef.current;
      setSyncError(null);
      if (mode === "cloud") {
        setSyncStatus("syncing");
      }
      try {
        const result = await targetRepo.loadData();
        if (sessionEpochRef.current !== expectedEpoch || loadSeqRef.current !== seq) {
          return;
        }
        applyLoadResult(result);
        setSyncStatus(mode === "cloud" ? "synced" : "local");
      } catch (error) {
        if (sessionEpochRef.current !== expectedEpoch) {
          return;
        }
        if (mode === "cloud") {
          const message =
            error instanceof Error
              ? error.message
              : "Could not sync data with the server.";
          setSyncStatus("error");
          setSyncError(message);
        }
        throw error;
      }
    },
    [applyLoadResult],
  );

  useEffect(() => {
    let active = true;
    const epoch = sessionEpochRef.current;

    async function bootstrap() {
      if (!hasExplicitRepo) {
        let user: AccountUser | null = null;
        const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
        if (!isOffline) {
          try {
            user = await fetchCurrentUser();
          } catch {
            // Backend unavailable or offline — gracefully remain in local-only mode.
          }
        }

        if (!active || sessionEpochRef.current !== epoch) return;

        if (user) {
          setAccountUser(user);
          setAccountMode("cloud");
          setSyncStatus("syncing");
          setSyncError(null);
          try {
            const result = await apiRepo.loadData();
            if (!active || sessionEpochRef.current !== epoch) return;
            applyLoadResult(result);
            setSyncStatus("synced");
          } catch (error) {
            if (!active || sessionEpochRef.current !== epoch) return;
            const message =
              error instanceof Error
                ? error.message
                : "Could not sync data with the server.";
            setSyncStatus("error");
            setSyncError(message);
            setStatus("ready");
          }
          return;
        }
      }

      const result = await localRepo.loadData();
      if (!active || sessionEpochRef.current !== epoch) return;
      setAccountUser(null);
      setAccountMode("local");
      setSyncStatus("local");
      applyLoadResult(result);
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [hasExplicitRepo, localRepo, apiRepo, applyLoadResult]);

  useEffect(() => {
    if (status !== "ready") return;
    return applyResolvedTheme(data.settings.theme);
  }, [status, data.settings.theme]);

  useEffect(() => {
    if (todayOverride) return;

    const refreshClock = () => setClockTick(Date.now());
    const interval = window.setInterval(refreshClock, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshClock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [todayOverride]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const today = useMemo<LocalDate>(() => {
    if (todayOverride) return todayOverride;
    return toLocalDate(new Date(clockTick), data.settings.timezone);
  }, [todayOverride, clockTick, data.settings.timezone]);

  const activeHabits = useMemo(
    () => data.habits.filter((habit) => habit.archivedAt === null),
    [data.habits],
  );

  const unlockedPlantIds = useMemo(
    () => getUnlockedPlantIds(data.habits, data.completions, today),
    [data.habits, data.completions, today],
  );

  const unseenUnlocks = useMemo(
    () =>
      status === "ready"
        ? getUnseenNewUnlocks(
            data.habits,
            data.completions,
            data.settings.seenUnlocks,
            today,
          )
        : [],
    [status, data.habits, data.completions, data.settings.seenUnlocks, today],
  );

  const runMutation = useCallback(
    async <T,>(operation: (epoch: number) => Promise<T>): Promise<T> => {
      const epoch = sessionEpochRef.current;
      if (accountMode === "cloud") {
        pendingMutationsRef.current += 1;
        setSyncStatus("syncing");
        setSyncError(null);
      }
      try {
        const result = await operation(epoch);
        if (accountMode === "cloud" && sessionEpochRef.current === epoch) {
          pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
          if (pendingMutationsRef.current === 0) {
            setSyncStatus("synced");
          }
        }
        return result;
      } catch (error) {
        if (accountMode === "cloud" && sessionEpochRef.current === epoch) {
          pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
          if (error instanceof ApiRequestError && error.status === 401) {
            sessionEpochRef.current += 1;
            apiRepo.clearCachedUser();
            setAccountMode("local");
            setAccountUser(null);
            setPendingMigration(null);
            setSyncStatus("error");
            setSyncError("Your session expired. Please sign in again.");
            void localRepo
              .loadData()
              .then(applyLoadResult)
              .catch(() => {});
          } else {
            setSyncStatus("error");
            setSyncError(
              error instanceof Error
                ? error.message
                : "Could not sync changes with the server.",
            );
          }
        }
        throw error;
      }
    },
    [accountMode, apiRepo, localRepo, applyLoadResult],
  );

  const triggerReaction = useCallback(
    (habitId: string, levelingUp: boolean, recovering: boolean) => {
      const existingTimer = timersRef.current.get(habitId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      setReactions((prev) => ({
        ...prev,
        [habitId]: { watering: true, levelingUp, recovering },
      }));

      const timer = setTimeout(() => {
        setReactions((prev) => {
          const next = { ...prev };
          delete next[habitId];
          return next;
        });
        timersRef.current.delete(habitId);
      }, 760);

      timersRef.current.set(habitId, timer);
    },
    [],
  );

  const createHabit = useCallback(
    async (input: Omit<CreateHabitInput, "startDate">) =>
      runMutation(async (epoch) => {
        const created = await activeRepo.createHabit(
          { ...input, startDate: today },
          today,
        );
        await loadFromRepo(activeRepo, accountMode, epoch);
        return created;
      }),
    [runMutation, activeRepo, today, loadFromRepo, accountMode],
  );

  const updateHabit = useCallback(
    async (id: string, input: UpdateHabitInput) =>
      runMutation(async (epoch) => {
        const updated = await activeRepo.updateHabit(id, input, today);
        await loadFromRepo(activeRepo, accountMode, epoch);
        return updated;
      }),
    [runMutation, activeRepo, today, loadFromRepo, accountMode],
  );

  const archiveHabit = useCallback(
    async (id: string) =>
      runMutation(async (epoch) => {
        const archived = await activeRepo.archiveHabit(id);
        await loadFromRepo(activeRepo, accountMode, epoch);
        return archived;
      }),
    [runMutation, activeRepo, loadFromRepo, accountMode],
  );

  const setCompletion = useCallback(
    async (habitId: string, date: LocalDate, completed: boolean) =>
      runMutation(async (epoch) => {
        const seq = ++loadSeqRef.current;
        const targetHabit = data.habits.find((habit) => habit.id === habitId);
        const previousStage = targetHabit
          ? calculateGrowthProgress(
              targetHabit,
              data.completions,
              getPlantById(targetHabit.plantId).rarity,
              today,
            ).stage
          : null;
        const previousCondition = targetHabit
          ? calculatePlantCondition(targetHabit, data.completions, today)
          : null;

        const updatedData = await activeRepo.setCompletion(
          habitId,
          date,
          completed,
          today,
        );
        if (sessionEpochRef.current !== epoch || loadSeqRef.current !== seq) {
          return;
        }
        setData(updatedData);

        if (completed && targetHabit) {
          const nextStage = calculateGrowthProgress(
            targetHabit,
            updatedData.completions,
            getPlantById(targetHabit.plantId).rarity,
            today,
          ).stage;
          const nextCondition = calculatePlantCondition(
            targetHabit,
            updatedData.completions,
            today,
          );
          const leveledUp = previousStage !== null && nextStage !== previousStage;
          const recovered =
            (previousCondition === "thirsty" || previousCondition === "wilted") &&
            nextCondition === "healthy";
          triggerReaction(habitId, leveledUp, recovered);
        }
      }),
    [runMutation, data.habits, data.completions, activeRepo, today, triggerReaction],
  );

  const updateTimezone = useCallback(
    async (timezone: string) =>
      runMutation(async (epoch) => {
        const updated = await activeRepo.updateSettings({ timezone });
        if (sessionEpochRef.current !== epoch) return;
        setData((prev) => ({ ...prev, settings: updated }));
        if (accountMode === "cloud") {
          setAccountUser((prev) =>
            prev ? { ...prev, timezone: updated.timezone } : prev,
          );
        }
      }),
    [runMutation, activeRepo, accountMode],
  );

  const updateTheme = useCallback(
    async (theme: ThemePreference) => {
      const updated = await activeRepo.updateSettings({ theme });
      setData((prev) => ({ ...prev, settings: updated }));
    },
    [activeRepo],
  );

  const markUnlocksSeen = useCallback(
    async (plantIds: readonly PlantId[]) => {
      if (plantIds.length === 0) return;
      await runMutation(async (epoch) => {
        const merged = [...new Set([...data.settings.seenUnlocks, ...plantIds])];
        const updated = await activeRepo.updateSettings({ seenUnlocks: merged });
        if (sessionEpochRef.current !== epoch) return;
        setData((prev) => ({ ...prev, settings: updated }));
      });
    },
    [runMutation, data.settings.seenUnlocks, activeRepo],
  );

  const exportJson = useCallback(async () => activeRepo.exportJson(), [activeRepo]);

  const validateImportJson = useCallback(
    async (rawJson: string) => activeRepo.validateImportJson(rawJson),
    [activeRepo],
  );

  const importJson = useCallback(
    async (rawJson: string) =>
      runMutation(async (epoch) => {
        const imported = await activeRepo.importJson(rawJson);
        if (sessionEpochRef.current !== epoch) return;
        setCorruptedError(null);
        setData(imported);
        setStatus("ready");
      }),
    [runMutation, activeRepo],
  );

  const resetAll = useCallback(async () => {
    const fresh = await localRepo.resetAll(getSystemTimezone());
    setCorruptedError(null);
    setData(fresh);
    setStatus("ready");
  }, [localRepo]);

  const finishAuthTransition = useCallback(
    async (user: AccountUser) => {
      const nextEpoch = ++sessionEpochRef.current;
      pendingMutationsRef.current = 0;
      apiRepo.clearCachedUser();

      const [localCheck, cloudResult] = await Promise.all([
        localRepo.loadData(),
        apiRepo.loadData(),
      ]);
      if (sessionEpochRef.current !== nextEpoch) return;

      if (localCheck.status === "ok" && localCheck.data.habits.length > 0) {
        setPendingMigration(localCheck.data);
      } else {
        setPendingMigration(null);
      }

      setAccountUser(user);
      setAccountMode("cloud");
      setSyncError(null);
      applyLoadResult(cloudResult);
      setSyncStatus("synced");
    },
    [localRepo, apiRepo, applyLoadResult],
  );

  const register = useCallback(
    async (email: string, password: string) => {
      const preferredTimezone =
        status === "ready" && data.settings.timezone
          ? data.settings.timezone
          : getSystemTimezone();
      const user = await registerAccount({
        email,
        password,
        timezone: preferredTimezone,
      });
      await finishAuthTransition(user);
      return user;
    },
    [status, data.settings.timezone, finishAuthTransition],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const user = await loginAccount({ email, password });
      await finishAuthTransition(user);
      return user;
    },
    [finishAuthTransition],
  );

  const logout = useCallback(async () => {
    const nextEpoch = ++sessionEpochRef.current;
    pendingMutationsRef.current = 0;
    try {
      await logoutAccount();
    } catch {
      // Clear client session state even if server is temporarily unreachable.
    }
    apiRepo.clearCachedUser();
    setAccountUser(null);
    setAccountMode("local");
    setPendingMigration(null);
    setSyncError(null);
    setSyncStatus("local");
    await loadFromRepo(localRepo, "local", nextEpoch);
  }, [apiRepo, localRepo, loadFromRepo]);

  const confirmLocalMigration = useCallback(async () => {
    if (!pendingMigration) {
      return { importedHabits: 0, importedCompletions: 0 };
    }
    const epoch = sessionEpochRef.current;
    const preservedTheme = data.settings.theme;
    setSyncStatus("syncing");
    setSyncError(null);
    try {
      const result = await importLocalDataToAccount(pendingMigration);
      await localRepo.resetAll(result.user.timezone);
      await localRepo.updateSettings({ theme: preservedTheme });
      if (sessionEpochRef.current !== epoch) {
        return {
          importedHabits: result.importedHabits,
          importedCompletions: result.importedCompletions,
        };
      }
      setAccountUser(result.user);
      setPendingMigration(null);
      await loadFromRepo(apiRepo, "cloud", epoch);
      return {
        importedHabits: result.importedHabits,
        importedCompletions: result.importedCompletions,
      };
    } catch (error) {
      if (sessionEpochRef.current === epoch) {
        setSyncStatus("error");
        setSyncError(
          error instanceof Error
            ? error.message
            : "Could not import your local data right now.",
        );
      }
      throw error;
    }
  }, [pendingMigration, data.settings.theme, localRepo, apiRepo, loadFromRepo]);

  const skipLocalMigration = useCallback(() => {
    setPendingMigration(null);
  }, []);

  const dismissSyncError = useCallback(() => {
    setSyncError(null);
    if (accountMode === "local") {
      setSyncStatus("local");
    }
  }, [accountMode]);

  const retrySync = useCallback(async () => {
    const epoch = sessionEpochRef.current;
    if (accountMode === "cloud") {
      await loadFromRepo(apiRepo, "cloud", epoch);
    } else {
      await loadFromRepo(localRepo, "local", epoch);
    }
  }, [accountMode, apiRepo, localRepo, loadFromRepo]);

  const updatePublicGarden = useCallback(
    async (input: { isPublic?: boolean; publicSlug?: string }) => {
      const epoch = sessionEpochRef.current;
      try {
        const updated = await updatePublicGardenSettings(input);
        if (sessionEpochRef.current === epoch) {
          setAccountUser(updated);
        }
        return updated;
      } catch (error) {
        if (
          accountMode === "cloud" &&
          sessionEpochRef.current === epoch &&
          error instanceof ApiRequestError &&
          error.status === 401
        ) {
          sessionEpochRef.current += 1;
          apiRepo.clearCachedUser();
          setAccountMode("local");
          setAccountUser(null);
          setPendingMigration(null);
          setSyncStatus("error");
          setSyncError("Your session expired. Please sign in again.");
          void localRepo
            .loadData()
            .then(applyLoadResult)
            .catch(() => {});
        }
        throw error;
      }
    },
    [accountMode, apiRepo, localRepo, applyLoadResult],
  );

  const value = useMemo<SproutineContextValue>(
    () => ({
      status,
      data,
      activeHabits,
      unlockedPlantIds,
      unseenUnlocks,
      today,
      corruptedError,
      reactions,
      accountMode,
      accountUser,
      syncStatus,
      syncError,
      pendingMigration,
      createHabit,
      updateHabit,
      archiveHabit,
      setCompletion,
      updateTimezone,
      updateTheme,
      markUnlocksSeen,
      exportJson,
      validateImportJson,
      importJson,
      resetAll,
      register,
      login,
      logout,
      confirmLocalMigration,
      skipLocalMigration,
      retrySync,
      dismissSyncError,
      updatePublicGarden,
    }),
    [
      status,
      data,
      activeHabits,
      unlockedPlantIds,
      unseenUnlocks,
      today,
      corruptedError,
      reactions,
      accountMode,
      accountUser,
      syncStatus,
      syncError,
      pendingMigration,
      createHabit,
      updateHabit,
      archiveHabit,
      setCompletion,
      updateTimezone,
      updateTheme,
      markUnlocksSeen,
      exportJson,
      validateImportJson,
      importJson,
      resetAll,
      register,
      login,
      logout,
      confirmLocalMigration,
      skipLocalMigration,
      retrySync,
      dismissSyncError,
      updatePublicGarden,
    ],
  );

  return <SproutineContext.Provider value={value}>{children}</SproutineContext.Provider>;
}

export function useSproutine(): SproutineContextValue {
  const ctx = useContext(SproutineContext);
  if (!ctx) {
    throw new Error("useSproutine must be used within a SproutineProvider.");
  }
  return ctx;
}
