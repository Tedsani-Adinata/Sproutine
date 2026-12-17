import type { PlantId, StoredData } from "@/lib/domain/types";

export interface AccountUser {
  id: string;
  email: string;
  timezone: string;
  seenUnlocks: PlantId[];
  isPublic: boolean;
  publicSlug: string | null;
  createdAt: string;
}

export interface AccountGateway {
  fetchCurrentUser(): Promise<AccountUser | null>;
  registerAccount(input: {
    email: string;
    password: string;
    timezone?: string;
  }): Promise<AccountUser>;
  loginAccount(input: { email: string; password: string }): Promise<AccountUser>;
  logoutAccount(): Promise<void>;
  importLocalDataToAccount(data: StoredData): Promise<{
    importedHabits: number;
    importedCompletions: number;
    user: AccountUser;
  }>;
  updatePublicGardenSettings(input: {
    isPublic?: boolean;
    publicSlug?: string;
  }): Promise<AccountUser>;
  isUnauthorized(error: unknown): boolean;
}
