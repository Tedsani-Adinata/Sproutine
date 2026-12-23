"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PlantReactionState } from "@/presentation/features/garden/Garden";
import {
  createHabitSessionController,
  type SyncStatus,
} from "@/application/habit-session";
import type { AccountGateway, AccountUser } from "@/application/ports/account-gateway";
import type {
  CloudHabitRepository,
  CreateHabitInput,
  HabitRepository,
  StorageCorruptedErrorInfo,
  UpdateHabitInput,
} from "@/application/ports/habit-repository";
import { getSystemTimezone, toLocalDate, type LocalDate } from "@/shared/date";
import type {
  Habit,
  PlantId,
  PlantSpecies,
  StoredData,
  ThemePreference,
} from "@/domain/types";
import { getUnlockedPlantIds, getUnseenNewUnlocks } from "@/domain/unlocks";

export type { SyncStatus } from "@/application/habit-session";

export interface SproutineContextValue {
  status: "loading" | "ready" | "corrupted";
  data: StoredData;
  activeHabits: Habit[];
  unlockedPlantIds: PlantId[];
  unseenUnlocks: PlantSpecies[];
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

export interface SproutineContextProviderProps {
  children: ReactNode;
  localRepo: HabitRepository;
  apiRepo: CloudHabitRepository;
  accountGateway: AccountGateway;
  createDefaultData: (timezone: string) => StoredData;
  hasExplicitRepo: boolean;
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

export function SproutineContextProvider({
  children,
  localRepo,
  apiRepo,
  accountGateway,
  createDefaultData,
  hasExplicitRepo,
  todayOverride,
}: SproutineContextProviderProps) {
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [reactions, setReactions] = useState<Record<string, PlantReactionState>>({});
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const handleDataLoaded = useCallback(() => {
    setClockTick(Date.now());
  }, []);

  const controller = useMemo(
    () =>
      createHabitSessionController({
        localRepo,
        apiRepo,
        accountGateway,
        createDefaultData,
        hasExplicitRepo,
        getSystemTimezone,
        isOffline: () => typeof navigator !== "undefined" && navigator.onLine === false,
        onDataLoaded: handleDataLoaded,
      }),
    [
      localRepo,
      apiRepo,
      accountGateway,
      createDefaultData,
      hasExplicitRepo,
      handleDataLoaded,
    ],
  );

  const session = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  useEffect(() => {
    let active = true;
    void controller.bootstrap(() => active);
    return () => {
      active = false;
    };
  }, [controller]);

  useEffect(() => {
    if (session.status !== "ready") return;
    return applyResolvedTheme(session.data.settings.theme);
  }, [session.status, session.data.settings.theme]);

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
    return toLocalDate(new Date(clockTick), session.data.settings.timezone);
  }, [todayOverride, clockTick, session.data.settings.timezone]);

  const activeHabits = useMemo(
    () => session.data.habits.filter((habit) => habit.archivedAt === null),
    [session.data.habits],
  );

  const unlockedPlantIds = useMemo(
    () => getUnlockedPlantIds(session.data.habits, session.data.completions, today),
    [session.data.habits, session.data.completions, today],
  );

  const unseenUnlocks = useMemo(
    () =>
      session.status === "ready"
        ? getUnseenNewUnlocks(
            session.data.habits,
            session.data.completions,
            session.data.settings.seenUnlocks,
            today,
          )
        : [],
    [
      session.status,
      session.data.habits,
      session.data.completions,
      session.data.settings.seenUnlocks,
      today,
    ],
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
    (input: Omit<CreateHabitInput, "startDate">) => controller.createHabit(input, today),
    [controller, today],
  );

  const updateHabit = useCallback(
    (id: string, input: UpdateHabitInput) => controller.updateHabit(id, input, today),
    [controller, today],
  );

  const setCompletion = useCallback(
    async (habitId: string, date: LocalDate, completed: boolean) => {
      const result = await controller.setCompletion(habitId, date, completed, today);
      if (result.applied && result.reaction) {
        triggerReaction(habitId, result.reaction.levelingUp, result.reaction.recovering);
      }
    },
    [controller, today, triggerReaction],
  );

  const value = useMemo<SproutineContextValue>(
    () => ({
      status: session.status,
      data: session.data,
      activeHabits,
      unlockedPlantIds,
      unseenUnlocks,
      today,
      corruptedError: session.corruptedError,
      reactions,
      accountMode: session.accountMode,
      accountUser: session.accountUser,
      syncStatus: session.syncStatus,
      syncError: session.syncError,
      pendingMigration: session.pendingMigration,
      createHabit,
      updateHabit,
      archiveHabit: controller.archiveHabit,
      setCompletion,
      updateTimezone: controller.updateTimezone,
      updateTheme: controller.updateTheme,
      markUnlocksSeen: controller.markUnlocksSeen,
      exportJson: controller.exportJson,
      validateImportJson: controller.validateImportJson,
      importJson: controller.importJson,
      resetAll: controller.resetAll,
      register: controller.register,
      login: controller.login,
      logout: controller.logout,
      confirmLocalMigration: controller.confirmLocalMigration,
      skipLocalMigration: controller.skipLocalMigration,
      retrySync: controller.retrySync,
      dismissSyncError: controller.dismissSyncError,
      updatePublicGarden: controller.updatePublicGarden,
    }),
    [
      session,
      activeHabits,
      unlockedPlantIds,
      unseenUnlocks,
      today,
      reactions,
      createHabit,
      updateHabit,
      setCompletion,
      controller,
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
