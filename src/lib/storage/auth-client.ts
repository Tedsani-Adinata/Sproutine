import { z } from "zod";
import type { PlantId, StoredData } from "@/lib/domain/types";
import { completionSchema, habitSchema, plantIdSchema } from "./schema";

export interface AccountUser {
  id: string;
  email: string;
  timezone: string;
  seenUnlocks: PlantId[];
  isPublic: boolean;
  publicSlug: string | null;
  createdAt: string;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly isNetworkError: boolean;

  constructor(
    message: string,
    options: { status: number; code?: string | null; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = options.status;
    this.code = options.code ?? null;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

export const accountUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  timezone: z.string().min(1),
  seenUnlocks: z.array(plantIdSchema),
  isPublic: z.boolean().default(false),
  publicSlug: z.string().nullable().default(null),
  createdAt: z.string().min(1),
});

const userEnvelopeSchema = z.object({ user: accountUserSchema });
const importResponseSchema = z.object({
  importedHabits: z.number(),
  importedCompletions: z.number(),
  habits: z.array(habitSchema),
  completions: z.array(completionSchema),
  user: accountUserSchema,
});

export type FetchLike = typeof fetch;

export async function apiFetchJson<T>(
  fetchImpl: FetchLike,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(path, {
      ...init,
      credentials: "include",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiRequestError(
      "Could not reach the Sproutine server. Check your connection and try again.",
      { status: 0, code: "NETWORK_ERROR", isNetworkError: true },
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  const text = await response.text();
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const errorObj =
      typeof body === "object" && body !== null
        ? (body as { error?: unknown; code?: unknown })
        : {};
    const isProxyUnreachable =
      (response.status >= 502 && response.status <= 504) ||
      (response.status === 500 && body === null);
    const message =
      typeof errorObj.error === "string"
        ? errorObj.error
        : isProxyUnreachable
          ? "Could not reach the Sproutine server. Check your connection and try again."
          : `Request failed with status ${response.status}.`;
    const code =
      typeof errorObj.code === "string"
        ? errorObj.code
        : isProxyUnreachable
          ? "NETWORK_ERROR"
          : null;
    throw new ApiRequestError(message, {
      status: response.status,
      code,
      isNetworkError: isProxyUnreachable,
    });
  }

  return body as T;
}

export async function fetchCurrentUser(
  fetchImpl: FetchLike = fetch,
): Promise<AccountUser | null> {
  try {
    const raw = await apiFetchJson<unknown>(fetchImpl, "/api/me", { method: "GET" });
    return userEnvelopeSchema.parse(raw).user;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export async function registerAccount(
  input: { email: string; password: string; timezone?: string },
  fetchImpl: FetchLike = fetch,
): Promise<AccountUser> {
  const raw = await apiFetchJson<unknown>(fetchImpl, "/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return userEnvelopeSchema.parse(raw).user;
}

export async function loginAccount(
  input: { email: string; password: string },
  fetchImpl: FetchLike = fetch,
): Promise<AccountUser> {
  const raw = await apiFetchJson<unknown>(fetchImpl, "/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return userEnvelopeSchema.parse(raw).user;
}

export async function logoutAccount(fetchImpl: FetchLike = fetch): Promise<void> {
  await apiFetchJson<void>(fetchImpl, "/api/auth/logout", { method: "POST" });
}

export async function updatePublicGardenSettings(
  input: { isPublic?: boolean; publicSlug?: string },
  fetchImpl: FetchLike = fetch,
): Promise<AccountUser> {
  const raw = await apiFetchJson<unknown>(fetchImpl, "/api/me", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return userEnvelopeSchema.parse(raw).user;
}

export async function importLocalDataToAccount(
  data: StoredData,
  fetchImpl: FetchLike = fetch,
): Promise<{
  importedHabits: number;
  importedCompletions: number;
  user: AccountUser;
}> {
  const raw = await apiFetchJson<unknown>(fetchImpl, "/api/import", {
    method: "POST",
    body: JSON.stringify({
      habits: data.habits,
      completions: data.completions,
      settings: {
        timezone: data.settings.timezone,
        seenUnlocks: data.settings.seenUnlocks,
      },
    }),
  });
  const parsed = importResponseSchema.parse(raw);
  return {
    importedHabits: parsed.importedHabits,
    importedCompletions: parsed.importedCompletions,
    user: parsed.user,
  };
}
