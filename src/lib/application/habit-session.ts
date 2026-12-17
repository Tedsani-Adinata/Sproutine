import type { StoredData, ThemePreference } from "@/lib/domain/types";
import type { AccountGateway } from "./ports/account-gateway";
import type { HabitRepository } from "./ports/habit-repository";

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
