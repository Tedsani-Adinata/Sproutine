import { cache } from "react";
import { createPublicGardenLookup } from "@/application/public-garden";
import { fetchPublicGardenSnapshot } from "@/infrastructure/http/public-garden";

export type { PublicGardenSnapshot } from "@/application/public-garden";
export { validatePublicSlug } from "@/domain/public-slug";
export {
  getBackendApiBaseUrl,
  publicGardenSchema,
} from "@/infrastructure/http/public-garden";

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
