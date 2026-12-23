"use client";

import { useMemo, type ReactNode } from "react";
import type { LocalDate } from "@/shared/date";
import { createLocalHabitRepository } from "@/application/habits";
import type { AccountGateway } from "@/application/ports/account-gateway";
import type { HabitRepository } from "@/application/ports/habit-repository";
import { ApiHabitRepository } from "@/infrastructure/storage/api-repository";
import {
  ApiRequestError,
  fetchCurrentUser,
  importLocalDataToAccount,
  loginAccount,
  logoutAccount,
  registerAccount,
  updatePublicGardenSettings,
} from "@/infrastructure/storage/auth-client";
import { LocalStorageHabitStore } from "@/infrastructure/storage/local-repository";
import { createDefaultStoredData } from "@/infrastructure/storage/schema";
import { SproutineContextProvider } from "@/presentation/features/habits/SproutineContextProvider";

export { useSproutine } from "@/presentation/features/habits/SproutineContextProvider";
export type {
  SproutineContextValue,
  SyncStatus,
} from "@/presentation/features/habits/SproutineContextProvider";

const accountGateway: AccountGateway = {
  fetchCurrentUser,
  registerAccount,
  loginAccount,
  logoutAccount,
  importLocalDataToAccount,
  updatePublicGardenSettings,
  isUnauthorized: (error) => error instanceof ApiRequestError && error.status === 401,
};

export interface SproutineProviderProps {
  children: ReactNode;
  repository?: HabitRepository;
  todayOverride?: LocalDate;
}

export function SproutineProvider({
  children,
  repository,
  todayOverride,
}: SproutineProviderProps) {
  const localRepo = useMemo(
    () => repository ?? createLocalHabitRepository(new LocalStorageHabitStore()),
    [repository],
  );
  const apiRepo = useMemo(() => new ApiHabitRepository(), []);

  return (
    <SproutineContextProvider
      localRepo={localRepo}
      apiRepo={apiRepo}
      accountGateway={accountGateway}
      createDefaultData={createDefaultStoredData}
      hasExplicitRepo={repository !== undefined}
      todayOverride={todayOverride}
    >
      {children}
    </SproutineContextProvider>
  );
}
