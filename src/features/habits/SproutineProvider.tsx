"use client";

import { useMemo, type ReactNode } from "react";
import type { LocalDate } from "@/lib/date";
import type { AccountGateway } from "@/lib/application/ports/account-gateway";
import type { HabitRepository } from "@/lib/application/ports/habit-repository";
import { ApiHabitRepository } from "@/lib/storage/api-repository";
import {
  ApiRequestError,
  fetchCurrentUser,
  importLocalDataToAccount,
  loginAccount,
  logoutAccount,
  registerAccount,
  updatePublicGardenSettings,
} from "@/lib/storage/auth-client";
import { LocalHabitRepository } from "@/lib/storage/local-repository";
import { createDefaultStoredData } from "@/lib/storage/schema";
import { SproutineContextProvider } from "./SproutineContextProvider";

export { useSproutine } from "./SproutineContextProvider";
export type { SproutineContextValue, SyncStatus } from "./SproutineContextProvider";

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
  const localRepo = useMemo(() => repository ?? new LocalHabitRepository(), [repository]);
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
