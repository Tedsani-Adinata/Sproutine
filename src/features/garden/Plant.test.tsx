import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PLANT_IDS } from "@/data/plants";
import type { GrowthStage, PlantCondition } from "@/lib/domain/types";
import { Plant } from "./Plant";

describe("<Plant />", () => {
  const stages: GrowthStage[] = ["seed", "sprout", "leafy", "blooming"];
  const conditions: PlantCondition[] = ["healthy", "thirsty", "wilted"];

  it("renders every growth stage with distinct botanical parts", () => {
    for (const stage of stages) {
      const { container, unmount } = render(
        <Plant species="sunflower" stage={stage} condition="healthy" />,
      );
      const svg = screen.getByRole("img", {
        name: new RegExp(`Sunflower.*${stage}`, "i"),
      });
      expect(svg).toHaveAttribute("data-species", "sunflower");
      expect(svg).toHaveAttribute("data-stage", stage);
      expect(svg).toHaveAttribute("data-condition", "healthy");

      if (stage === "seed") {
        expect(container.querySelector("[data-part='seed']")).toBeInTheDocument();
        expect(container.querySelector("[data-part='flower']")).not.toBeInTheDocument();
      } else if (stage === "sprout") {
        expect(container.querySelector("[data-part='sprout']")).toBeInTheDocument();
      } else if (stage === "leafy") {
        expect(container.querySelector("[data-part='foliage']")).toBeInTheDocument();
        expect(container.querySelector("[data-part='flower']")).not.toBeInTheDocument();
      } else {
        expect(container.querySelector("[data-part='foliage']")).toBeInTheDocument();
        expect(container.querySelector("[data-part='flower']")).toBeInTheDocument();
      }

      unmount();
    }
  });

  it("applies condition classes and accessible labels for healthy, thirsty, and wilted", () => {
    for (const condition of conditions) {
      const { container, unmount } = render(
        <Plant species="daisy" stage="blooming" condition={condition} />,
      );
      const svg = screen.getByRole("img", {
        name: new RegExp(`Daisy.*blooming.*${condition}`, "i"),
      });
      expect(svg).toHaveAttribute("data-condition", condition);
      expect(
        container.querySelector(`[data-plant-condition='${condition}']`),
      ).toBeInTheDocument();
      unmount();
    }
  });

  it("renders all 8 catalog species parametrically without errors", () => {
    for (const species of PLANT_IDS) {
      const { unmount } = render(
        <Plant species={species} stage="blooming" condition="healthy" />,
      );
      expect(screen.getByRole("img")).toHaveAttribute("data-species", species);
      unmount();
    }
  });

  it("shows water droplets during watering animation", () => {
    const { container } = render(
      <Plant species="sunflower" stage="sprout" condition="healthy" isWatering />,
    );
    expect(container.querySelector("[data-part='water-droplets']")).toBeInTheDocument();
  });

  it("applies recovery animation class and glow overlay when recovering from wilt", () => {
    const { container } = render(
      <Plant species="sunflower" stage="leafy" condition="healthy" isRecovering />,
    );
    expect(container.querySelector(".plant-anim--recovering")).toBeInTheDocument();
    expect(container.querySelector("[data-part='recovery-glow']")).toBeInTheDocument();
  });

  it("preserves both recovery and level-up animations when triggered together", () => {
    const { container } = render(
      <Plant
        species="sunflower"
        stage="sprout"
        condition="healthy"
        isRecovering
        isLevelingUp
      />,
    );
    expect(container.querySelector(".plant-anim--recovering")).toBeInTheDocument();
    expect(container.querySelector(".plant-anim--levelup")).toBeInTheDocument();
    expect(container.querySelector("[data-part='recovery-glow']")).toBeInTheDocument();
    expect(
      container.querySelector("[data-part='level-up-sparkles']"),
    ).toBeInTheDocument();
  });
});
