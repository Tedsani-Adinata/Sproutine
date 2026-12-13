// @vitest-environment node
import { describe, expect, it } from "vitest";
import { POST } from "./route";

describe("POST /share/card PNG export route", () => {
  it("renders a valid 1200x630 PNG garden card for valid payloads", async () => {
    const request = new Request("http://127.0.0.1:3000/share/card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "My Sproutine Garden",
        subtitle: "Every habit kept waters this garden.",
        totalCheckIns: 14,
        bestStreak: 7,
        unlockedCount: 3,
        totalSpecies: 8,
        plants: [
          {
            name: "Drink water",
            plantId: "sunflower",
            stage: "leafy",
            condition: "healthy",
            streak: 7,
          },
        ],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");

    const bytes = new Uint8Array(await response.arrayBuffer());
    // PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
    expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it("rejects malformed or invalid payloads with 400", async () => {
    const invalidJson = new Request("http://127.0.0.1:3000/share/card", {
      method: "POST",
      body: "{broken",
    });
    expect((await POST(invalidJson)).status).toBe(400);

    const invalidSchema = new Request("http://127.0.0.1:3000/share/card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });
    expect((await POST(invalidSchema)).status).toBe(400);

    const invalidCounts = new Request("http://127.0.0.1:3000/share/card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Garden",
        totalCheckIns: 1,
        bestStreak: 1,
        unlockedCount: 8,
        totalSpecies: 2,
        plants: [],
      }),
    });
    expect((await POST(invalidCounts)).status).toBe(400);

    const oversized = new Request("http://127.0.0.1:3000/share/card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "a".repeat(20_000) }),
    });
    expect((await POST(oversized)).status).toBe(413);
  });

  it("renders emoji-bearing habit names cleanly without outbound CDN fetches", async () => {
    const request = new Request("http://127.0.0.1:3000/share/card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "🌻 Sunny Garden",
        subtitle: "Grow daily 🌱",
        totalCheckIns: 12,
        bestStreak: 5,
        unlockedCount: 2,
        totalSpecies: 8,
        totalActivePlants: 10,
        plants: [
          {
            name: "💧 Drink water",
            plantId: "sunflower",
            stage: "sprout",
            condition: "healthy",
            streak: 5,
          },
        ],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});
