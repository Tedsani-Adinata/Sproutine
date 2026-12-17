import { cache } from "react";
import { createPublicGardenLookup } from "@/lib/application/public-garden";
import { fetchPublicGardenSnapshot } from "@/lib/infrastructure/public-garden";

export type { PublicGardenSnapshot } from "@/lib/application/public-garden";
export { validatePublicSlug } from "@/lib/domain/public-slug";
export {
  getBackendApiBaseUrl,
  publicGardenSchema,
} from "@/lib/infrastructure/public-garden";

const fetchPublicGardenCached = cache(
  createPublicGardenLookup((slug) => fetchPublicGardenSnapshot(slug, fetch)),
);

export function fetchPublicGardenBySlug(
  slug: string,
  fetchImpl?: typeof fetch,
): ReturnType<typeof fetchPublicGardenCached> {
  if (fetchImpl) {
    return createPublicGardenLookup((normalized) =>
      fetchPublicGardenSnapshot(normalized, fetchImpl),
    )(slug);
  }
  return fetchPublicGardenCached(slug);
}
