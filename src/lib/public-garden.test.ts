import { describe, expect, it, vi } from "vitest";
import { fetchPublicGardenBySlug, validatePublicSlug } from "./public-garden";

describe("public garden slug validation and fetching", () => {
  it("validates allowed slugs and rejects reserved, short, or malformed slugs", () => {
    expect(validatePublicSlug("sunny-garden")).toBeNull();
    expect(validatePublicSlug("My-Plot-42")).toBeNull();

    expect(validatePublicSlug("ab")).not.toBeNull();
    expect(validatePublicSlug("settings")).not.toBeNull();
    expect(validatePublicSlug("bad--slug")).not.toBeNull();
    expect(validatePublicSlug("-leading")).not.toBeNull();
    expect(validatePublicSlug("has space")).not.toBeNull();
  });

  it("returns validated snapshot on 200 and null on 404, invalid slug, or bad timezone", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/public/gardens/sunny-plot")) {
        return new Response(
          JSON.stringify({
            garden: {
              slug: "sunny-plot",
              timezone: "Asia/Jakarta",
              habits: [],
              completions: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/public/gardens/bad-tz")) {
        return new Response(
          JSON.stringify({
            garden: {
              slug: "bad-tz",
              timezone: "Not/A_Timezone",
              habits: [],
              completions: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const valid = await fetchPublicGardenBySlug(
      "Sunny-Plot",
      mockFetch as unknown as typeof fetch,
    );
    expect(valid?.slug).toBe("sunny-plot");
    expect(valid?.timezone).toBe("Asia/Jakarta");

    expect(
      await fetchPublicGardenBySlug("bad-tz", mockFetch as unknown as typeof fetch),
    ).toBeNull();
    expect(
      await fetchPublicGardenBySlug("missing-plot", mockFetch as unknown as typeof fetch),
    ).toBeNull();
    expect(
      await fetchPublicGardenBySlug("settings", mockFetch as unknown as typeof fetch),
    ).toBeNull();
  });
});
