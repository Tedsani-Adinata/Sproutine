import { validatePublicSlug } from "@/lib/domain/public-slug";
import type { Completion, Habit } from "@/lib/domain/types";

export interface PublicGardenSnapshot {
  slug: string;
  timezone: string;
  habits: Habit[];
  completions: Completion[];
}

export type PublicGardenReader = (slug: string) => Promise<PublicGardenSnapshot | null>;

export function createPublicGardenLookup(
  readGarden: PublicGardenReader,
): PublicGardenReader {
  return (slug) => {
    if (validatePublicSlug(slug) !== null) {
      return Promise.resolve(null);
    }
    return readGarden(slug.trim().toLowerCase());
  };
}
