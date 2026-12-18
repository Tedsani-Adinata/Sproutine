import type { ReactElement } from "react";
import { z } from "zod";
import { getPlantById, PLANT_CATALOG } from "@/data/plants";
import type { LocalDate } from "@/lib/date";
import { calculatePlantCondition } from "@/lib/domain/condition";
import { calculateGrowthProgress } from "@/lib/domain/growth";
import { plantIdSchema } from "@/lib/domain/plant-id-schema";
import { calculateCurrentStreak, calculateLongestStreak } from "@/lib/domain/streak";
import type {
  Completion,
  GrowthStage,
  Habit,
  PlantCondition,
  PlantId,
} from "@/lib/domain/types";
import { getUnlockedPlantIds } from "@/lib/domain/unlocks";
import { CONDITION_LABELS, STAGE_LABELS } from "@/lib/i18n/en";

const growthStageSchema = z.enum(["seed", "sprout", "leafy", "blooming"]);
const plantConditionSchema = z.enum(["healthy", "thirsty", "wilted"]);

export const gardenCardPlantSchema = z.object({
  name: z.string().trim().min(1).max(60),
  plantId: plantIdSchema,
  stage: growthStageSchema,
  condition: plantConditionSchema,
  streak: z.number().int().min(0).max(100_000),
});

export const gardenCardPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(60),
    subtitle: z.string().trim().max(90).default("Every habit kept waters this garden."),
    totalCheckIns: z.number().int().min(0).max(10_000_000),
    bestStreak: z.number().int().min(0).max(100_000),
    unlockedCount: z.number().int().min(0).max(PLANT_CATALOG.length),
    totalSpecies: z.number().int().min(1).max(PLANT_CATALOG.length),
    totalActivePlants: z.number().int().min(0).max(10_000).optional(),
    plants: z.array(gardenCardPlantSchema).max(8),
  })
  .refine((data) => data.unlockedCount <= data.totalSpecies, {
    message: "unlockedCount cannot exceed totalSpecies.",
  });

export type GardenCardPlant = z.infer<typeof gardenCardPlantSchema>;
export type GardenCardPayload = z.infer<typeof gardenCardPayloadSchema>;

/**
 * Keeps Satori/ImageResponse rendering 100% offline-safe by stripping emoji/non-ASCII
 * glyphs that would otherwise trigger outbound Twemoji/Google Fonts CDN fetches.
 */
function sanitizeCardText(raw: string, maxLen: number, fallback: string): string {
  const cleaned = raw
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned.length > 0 ? cleaned : fallback;
  return base.length > maxLen ? `${base.slice(0, maxLen - 3)}...` : base;
}

export function buildGardenCardPayload(params: {
  title: string;
  subtitle?: string;
  habits: readonly Habit[];
  completions: readonly Completion[];
  today: LocalDate;
}): GardenCardPayload {
  const activeHabits = params.habits.filter((habit) => habit.archivedAt === null);
  const unlockedIds = getUnlockedPlantIds(
    params.habits,
    params.completions,
    params.today,
  );

  let bestStreak = 0;
  for (const habit of params.habits) {
    const longest = calculateLongestStreak(habit, params.completions, params.today);
    if (longest > bestStreak) {
      bestStreak = longest;
    }
  }

  const plants: GardenCardPlant[] = activeHabits.slice(0, 8).map((habit) => {
    const plantDef = getPlantById(habit.plantId);
    const growth = calculateGrowthProgress(
      habit,
      params.completions,
      plantDef.rarity,
      params.today,
    );
    const condition = calculatePlantCondition(habit, params.completions, params.today);
    const streak = calculateCurrentStreak(habit, params.completions, params.today);
    return {
      name: habit.name,
      plantId: habit.plantId,
      stage: growth.stage,
      condition,
      streak,
    };
  });

  return {
    title: params.title,
    subtitle: params.subtitle ?? "Every habit kept waters this garden.",
    totalCheckIns: params.completions.length,
    bestStreak,
    unlockedCount: unlockedIds.length,
    totalSpecies: PLANT_CATALOG.length,
    totalActivePlants: activeHabits.length,
    plants,
  };
}

function renderMiniPlantSvg(
  plantId: PlantId,
  stage: GrowthStage,
  condition: PlantCondition,
): ReactElement {
  const def = getPlantById(plantId);
  const stemColor = condition === "wilted" ? "#7e8577" : def.visual.stemColor;
  const leafColor = condition === "wilted" ? "#8c9684" : def.visual.leafColor;
  const accentColor = condition === "wilted" ? "#b7aa92" : def.visual.petalColor;
  const droopY = condition === "wilted" ? 8 : condition === "thirsty" ? 4 : 0;

  return (
    <svg width="56" height="56" viewBox="0 0 64 64">
      <rect x="0" y="0" width="64" height="64" rx="16" fill="#eaf3ec" />
      <path d="M16 50 Q32 45 48 50 L45 56 Q32 58 19 56 Z" fill="#8d6548" />
      {stage === "seed" ? (
        <ellipse cx="32" cy="46" rx="7" ry="5" fill="#7c563a" />
      ) : (
        <g>
          <path
            d={`M32 49 L32 ${stage === "sprout" ? 34 + droopY : stage === "leafy" ? 26 + droopY : 20 + droopY}`}
            stroke={stemColor}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <ellipse cx="24" cy={36 + droopY} rx="7" ry="4" fill={leafColor} />
          <ellipse cx="40" cy={34 + droopY} rx="7" ry="4" fill={leafColor} />
          {(stage === "leafy" || stage === "blooming") && (
            <g>
              <ellipse cx="23" cy={27 + droopY} rx="6" ry="3.5" fill={leafColor} />
              <ellipse cx="41" cy={25 + droopY} rx="6" ry="3.5" fill={leafColor} />
            </g>
          )}
          {stage === "blooming" && (
            <g>
              <circle cx="32" cy={18 + droopY} r="7.5" fill={accentColor} />
              <circle cx="32" cy={18 + droopY} r="3.5" fill={def.visual.centerColor} />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

export function renderGardenCardElement(payload: GardenCardPayload): ReactElement {
  const safeTitle = sanitizeCardText(payload.title, 28, "Sproutine Garden");
  const safeSubtitle = sanitizeCardText(
    payload.subtitle,
    68,
    "Every habit kept waters this garden.",
  );
  const extraPlantCount = Math.max(
    0,
    (payload.totalActivePlants ?? payload.plants.length) - payload.plants.length,
  );

  return (
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#f3efe4",
        color: "#1f2e23",
        padding: "44px 52px",
        fontFamily: "sans-serif",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "24px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            maxWidth: "600px",
            flexShrink: 1,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <svg width="36" height="36" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="11" fill="#d9ecdd" />
              <path
                d="M12 18 L12 10"
                stroke="#2d643b"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <ellipse cx="9" cy="11" rx="3.4" ry="2" fill="#4a8c57" />
              <ellipse cx="15" cy="10" rx="3.4" ry="2" fill="#387447" />
            </svg>
            <span
              style={{
                fontSize: "22px",
                fontWeight: 700,
                color: "#2d643b",
                letterSpacing: "-0.02em",
              }}
            >
              Sproutine
            </span>
          </div>
          <div
            style={{
              fontSize: "38px",
              fontWeight: 700,
              color: "#1b2b1e",
              letterSpacing: "-0.03em",
            }}
          >
            {safeTitle}
          </div>
          <div style={{ fontSize: "19px", color: "#526556" }}>{safeSubtitle}</div>
        </div>

        {/* Summary KPI badges */}
        <div style={{ display: "flex", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#fffdf9",
              boxShadow: "0 4px 14px rgba(31, 46, 35, 0.06)",
              borderRadius: "20px",
              padding: "14px 20px",
              minWidth: "138px",
            }}
          >
            <span style={{ fontSize: "14px", color: "#506255" }}>Check-ins</span>
            <span style={{ fontSize: "30px", fontWeight: 700, color: "#275c35" }}>
              {payload.totalCheckIns}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#fffdf9",
              boxShadow: "0 4px 14px rgba(31, 46, 35, 0.06)",
              borderRadius: "20px",
              padding: "14px 20px",
              minWidth: "138px",
            }}
          >
            <span style={{ fontSize: "14px", color: "#506255" }}>Best Streak</span>
            <span style={{ fontSize: "30px", fontWeight: 700, color: "#275c35" }}>
              {payload.bestStreak}d
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#fffdf9",
              boxShadow: "0 4px 14px rgba(31, 46, 35, 0.06)",
              borderRadius: "20px",
              padding: "14px 20px",
              minWidth: "138px",
            }}
          >
            <span style={{ fontSize: "14px", color: "#506255" }}>Species</span>
            <span style={{ fontSize: "30px", fontWeight: 700, color: "#275c35" }}>
              {payload.unlockedCount}/{payload.totalSpecies}
            </span>
          </div>
        </div>
      </div>

      {/* Garden plots */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "16px",
          marginTop: "24px",
          marginBottom: "20px",
          flexGrow: 1,
          alignContent: "center",
        }}
      >
        {payload.plants.length === 0 ? (
          <div
            style={{
              display: "flex",
              width: "100%",
              padding: "36px",
              borderRadius: "24px",
              backgroundColor: "#e4ede0",
              justifyContent: "center",
              alignItems: "center",
              fontSize: "22px",
              color: "#506255",
            }}
          >
            Fresh soil ready for the first habit seed.
          </div>
        ) : (
          payload.plants.map((plant, idx) => (
            <div
              key={`${plant.name}-${idx}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                width: "260px",
                backgroundColor: "#fffdf9",
                boxShadow: "0 4px 14px rgba(31, 46, 35, 0.06)",
                borderRadius: "20px",
                padding: "14px 16px",
              }}
            >
              {renderMiniPlantSvg(plant.plantId, plant.stage, plant.condition)}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  overflow: "hidden",
                }}
              >
                <span
                  style={{
                    fontSize: "17px",
                    fontWeight: 700,
                    color: "#1b2b1e",
                  }}
                >
                  {sanitizeCardText(plant.name, 18, "Habit")}
                </span>
                <span style={{ fontSize: "13px", color: "#526556" }}>
                  {STAGE_LABELS[plant.stage]} - {CONDITION_LABELS[plant.condition]}
                </span>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#2d643b" }}>
                  {plant.streak}d streak
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderRadius: "16px",
          backgroundColor: "#eae4d5",
          padding: "12px 20px",
          fontSize: "15px",
          color: "#506255",
        }}
      >
        <span>
          {extraPlantCount > 0
            ? `+${extraPlantCount} more ${extraPlantCount === 1 ? "plant" : "plants"} growing in this garden.`
            : "Plants grow with consistency and never die if you miss a day."}
        </span>
        <span style={{ fontWeight: 700, color: "#2d643b" }}>Sproutine</span>
      </div>
    </div>
  );
}
