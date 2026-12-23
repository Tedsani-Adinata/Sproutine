// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { GardenCardPayload } from "@/application/garden-card";
import { createHttpGardenCardRenderer } from "./garden-card";

const samplePayload: GardenCardPayload = {
  title: "My Sproutine Garden",
  subtitle: "Every habit kept waters this garden.",
  totalCheckIns: 1,
  bestStreak: 1,
  unlockedCount: 2,
  totalSpecies: 8,
  totalActivePlants: 1,
  plants: [],
};

describe("createHttpGardenCardRenderer", () => {
  it("POSTs payload to /share/card and returns the PNG blob", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
    );

    const renderer = createHttpGardenCardRenderer(fetchMock as unknown as typeof fetch);
    const blob = await renderer.renderCardPng(samplePayload);

    expect(fetchMock).toHaveBeenCalledWith("/share/card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(samplePayload),
    });
    expect(blob.size).toBe(4);
  });

  it("maps non-OK responses to the configured user-facing error", async () => {
    const fetchMock = vi.fn(async () => new Response("error", { status: 500 }));
    const renderer = createHttpGardenCardRenderer(
      fetchMock as unknown as typeof fetch,
      "Could not generate garden card image.",
    );

    await expect(renderer.renderCardPng(samplePayload)).rejects.toThrow(
      "Could not generate garden card image.",
    );
  });
});
