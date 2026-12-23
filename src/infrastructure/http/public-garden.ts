import { z } from "zod";
import { isValidTimezone } from "@/shared/date";
import type { PublicGardenSnapshot } from "@/application/public-garden";
import { completionSchema, habitSchema } from "@/infrastructure/storage/schema";

export const publicGardenSchema = z.object({
  slug: z.string().min(3).max(32),
  timezone: z.string().refine(isValidTimezone, "Invalid IANA timezone."),
  habits: z.array(habitSchema),
  completions: z.array(completionSchema),
});

const publicGardenEnvelopeSchema = z.object({
  garden: publicGardenSchema,
});

export function getBackendApiBaseUrl(): string {
  const configured = process.env.BACKEND_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : "http://127.0.0.1:8080";
  return base.replace(/\/+$/, "");
}

export async function fetchPublicGardenSnapshot(
  normalizedSlug: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PublicGardenSnapshot | null> {
  const url = `${getBackendApiBaseUrl()}/api/public/gardens/${encodeURIComponent(normalizedSlug)}`;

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
