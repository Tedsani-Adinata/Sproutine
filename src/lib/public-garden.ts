import { cache } from "react";
import { z } from "zod";
import { isValidTimezone } from "@/lib/date";
import type { Completion, Habit } from "@/lib/domain/types";
import { completionSchema, habitSchema } from "@/lib/storage/schema";

const RESERVED_PUBLIC_SLUGS = new Set([
  "api",
  "habits",
  "collection",
  "stats",
  "settings",
  "share",
  "g",
  "garden",
  "admin",
  "login",
  "register",
  "health",
  "manifest",
  "sw",
]);

export const publicGardenSchema = z.object({
  slug: z.string().min(3).max(32),
  timezone: z.string().refine(isValidTimezone, "Invalid IANA timezone."),
  habits: z.array(habitSchema),
  completions: z.array(completionSchema),
});

const publicGardenEnvelopeSchema = z.object({
  garden: publicGardenSchema,
});

export interface PublicGardenSnapshot {
  slug: string;
  timezone: string;
  habits: Habit[];
  completions: Completion[];
}

export function validatePublicSlug(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 32) {
    return "Public garden slug must be between 3 and 32 characters.";
  }
  if (
    normalized.startsWith("-") ||
    normalized.endsWith("-") ||
    normalized.includes("--") ||
    !/^[a-z0-9-]+$/.test(normalized)
  ) {
    return "Use only lowercase letters, numbers, and single hyphens.";
  }
  if (RESERVED_PUBLIC_SLUGS.has(normalized)) {
    return "That public garden slug is reserved. Please choose another.";
  }
  return null;
}

export function getBackendApiBaseUrl(): string {
  const configured = process.env.BACKEND_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : "http://127.0.0.1:8080";
  return base.replace(/\/+$/, "");
}

async function fetchPublicGardenUncached(
  slug: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PublicGardenSnapshot | null> {
  if (validatePublicSlug(slug) !== null) {
    return null;
  }

  const normalized = slug.trim().toLowerCase();
  const url = `${getBackendApiBaseUrl()}/api/public/gardens/${encodeURIComponent(normalized)}`;

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    const raw: unknown = await response.json();
    const parsed = publicGardenEnvelopeSchema.safeParse(raw);
    return parsed.success ? parsed.data.garden : null;
  } catch {
    return null;
  }
}

const fetchPublicGardenCached = cache((slug: string) =>
  fetchPublicGardenUncached(slug, fetch),
);

export function fetchPublicGardenBySlug(
  slug: string,
  fetchImpl?: typeof fetch,
): Promise<PublicGardenSnapshot | null> {
  if (fetchImpl) {
    return fetchPublicGardenUncached(slug, fetchImpl);
  }
  return fetchPublicGardenCached(slug);
}
