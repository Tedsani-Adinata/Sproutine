import { ImageResponse } from "next/og";
import {
  buildGardenCardPayload,
  renderGardenCardElement,
} from "@/presentation/features/share/garden-card";
import { toLocalDate } from "@/shared/date";
import { fetchPublicGardenBySlug } from "@/composition/public-garden";

export const dynamic = "force-dynamic";
export const alt = "Sproutine Virtual Garden";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const garden = await fetchPublicGardenBySlug(slug);

  if (!garden) {
    return new Response("Public garden not found.", {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  const today = toLocalDate(new Date(), garden.timezone);
  const payload = buildGardenCardPayload({
    title: `@${garden.slug}'s Garden`,
    subtitle: "Grown with consistency on Sproutine.",
    habits: garden.habits,
    completions: garden.completions,
    today,
  });

  return new ImageResponse(renderGardenCardElement(payload), {
    ...size,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
