import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("PWA web manifest", () => {
  it("declares installable standalone metadata and required 192/512/maskable icons", () => {
    const result = manifest();
    expect(result.name).toBe("Sproutine — Grow Your Habits");
    expect(result.short_name).toBe("Sproutine");
    expect(result.start_url).toBe("/");
    expect(result.display).toBe("standalone");

    const icons = result.icons ?? [];
    expect(
      icons.some((icon) => icon.sizes === "192x192" && icon.type === "image/png"),
    ).toBe(true);
    expect(
      icons.some((icon) => icon.sizes === "512x512" && icon.type === "image/png"),
    ).toBe(true);
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });
});
