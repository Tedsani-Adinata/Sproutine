import type { ReactNode } from "react";
import type { GrowthStage, PlantCondition, PlantId } from "@/domain/types";
import { messages, PLANT_NAMES } from "@/presentation/i18n/en";
import { getPlantVisualById, type PlantVisualConfig } from "./plant-visuals";

export interface PlantProps {
  species: PlantId;
  stage: GrowthStage;
  condition: PlantCondition;
  size?: number;
  isWatering?: boolean;
  isLevelingUp?: boolean;
  isRecovering?: boolean;
  className?: string;
}

function renderFoliage(visual: PlantVisualConfig, stage: GrowthStage): ReactNode {
  const leafPairs = Math.max(2, Math.ceil(visual.leafCount / 2));

  if (visual.leafShape === "pad") {
    return (
      <g data-part="foliage">
        {/* Cactus main body */}
        <rect x="52" y="42" width="16" height="44" rx="8" fill={visual.stemColor} />
        <path
          d="M52 66 C42 66 40 60 40 53 C40 48 44 46 47 49 C48 51 47 58 52 58"
          fill={visual.leafColor}
        />
        <path
          d="M68 62 C78 62 80 56 80 49 C80 44 76 42 73 45 C72 47 73 54 68 54"
          fill={visual.leafColor}
        />
        <rect
          x="59"
          y="48"
          width="2"
          height="32"
          rx="1"
          fill={visual.leafColor}
          opacity="0.55"
        />
      </g>
    );
  }

  if (visual.leafShape === "canopy") {
    return (
      <g data-part="foliage">
        {/* Curved bonsai trunk */}
        <path
          d="M60 86 C58 74 52 68 56 58 C59 51 66 49 62 42"
          fill="none"
          stroke={visual.stemColor}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <ellipse cx="47" cy="58" rx="14" ry="8" fill={visual.leafColor} />
        <ellipse cx="72" cy="54" rx="13" ry="7.5" fill={visual.leafColor} />
        <ellipse cx="60" cy="44" rx="17" ry="9" fill={visual.leafColor} />
      </g>
    );
  }

  if (visual.leafShape === "round") {
    return (
      <g data-part="foliage">
        <path
          d="M60 86 Q59 64 60 44"
          fill="none"
          stroke={visual.stemColor}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <ellipse cx="44" cy="74" rx="14" ry="7" fill={visual.leafColor} />
        <ellipse cx="76" cy="74" rx="14" ry="7" fill={visual.leafColor} />
      </g>
    );
  }

  const leaves: ReactNode[] = [];
  for (let i = 0; i < leafPairs; i += 1) {
    const y = 76 - i * 11;
    const isNarrow = visual.leafShape === "narrow";
    const rx = isNarrow ? 11 : 12;
    const ry = isNarrow ? 3.5 : 5.5;
    leaves.push(
      <g key={`pair-${i}`}>
        <ellipse
          cx="49"
          cy={y}
          rx={rx}
          ry={ry}
          transform={`rotate(-26 49 ${y})`}
          fill={visual.leafColor}
        />
        <ellipse
          cx="71"
          cy={y - 2}
          rx={rx}
          ry={ry}
          transform={`rotate(26 71 ${y - 2})`}
          fill={visual.leafColor}
        />
      </g>,
    );
  }

  return (
    <g data-part="foliage">
      <path
        d="M60 86 Q58 64 60 40"
        fill="none"
        stroke={visual.stemColor}
        strokeWidth="4"
        strokeLinecap="round"
      />
      {leaves}
      {stage === "leafy" && (
        <circle cx="60" cy="39" r="5" fill={visual.petalAccentColor} opacity="0.9" />
      )}
    </g>
  );
}

function renderFlower(visual: PlantVisualConfig): ReactNode {
  const cx = 60;
  const cy = 36;

  if (visual.flowerShape === "spike") {
    return (
      <g data-part="flower">
        {[0, 1, 2, 3, 4].map((step) => {
          const y = 24 + step * 5.5;
          const spread = 4 + (step % 2) * 1.5;
          return (
            <g key={`spike-${step}`}>
              <ellipse cx={cx - spread} cy={y} rx="4" ry="2.8" fill={visual.petalColor} />
              <ellipse
                cx={cx + spread}
                cy={y + 1}
                rx="4"
                ry="2.8"
                fill={visual.petalAccentColor}
              />
            </g>
          );
        })}
        <circle cx={cx} cy="21" r="3.5" fill={visual.centerColor} />
      </g>
    );
  }

  if (visual.flowerShape === "crown") {
    return (
      <g data-part="flower">
        <ellipse cx="46" cy="48" rx="10" ry="6" fill={visual.petalColor} />
        <ellipse cx="74" cy="46" rx="10" ry="6" fill={visual.petalColor} />
        <ellipse cx="60" cy="36" rx="14" ry="8" fill={visual.petalColor} />
        <ellipse cx="60" cy="33" rx="9" ry="5" fill={visual.centerColor} />
      </g>
    );
  }

  if (visual.flowerShape === "cup") {
    return (
      <g data-part="flower">
        <ellipse
          cx="48"
          cy="40"
          rx="9"
          ry="5"
          transform="rotate(-35 48 40)"
          fill={visual.petalAccentColor}
        />
        <ellipse
          cx="72"
          cy="40"
          rx="9"
          ry="5"
          transform="rotate(35 72 40)"
          fill={visual.petalAccentColor}
        />
        <ellipse
          cx="53"
          cy="37"
          rx="8"
          ry="12"
          transform="rotate(-18 53 37)"
          fill={visual.petalColor}
        />
        <ellipse
          cx="67"
          cy="37"
          rx="8"
          ry="12"
          transform="rotate(18 67 37)"
          fill={visual.petalColor}
        />
        <ellipse cx="60" cy="35" rx="7" ry="12" fill={visual.petalColor} />
        <circle cx="60" cy="41" r="4" fill={visual.centerColor} />
      </g>
    );
  }

  if (visual.flowerShape === "rosette") {
    return (
      <g data-part="flower">
        <circle cx={cx} cy={cy} r="13" fill={visual.petalAccentColor} />
        <circle cx={cx - 4} cy={cy - 2} r="8" fill={visual.petalColor} />
        <circle cx={cx + 4} cy={cy - 1} r="8" fill={visual.petalColor} />
        <circle cx={cx} cy={cy + 3} r="8" fill={visual.petalColor} />
        <circle cx={cx} cy={cy} r="5.5" fill={visual.centerColor} />
        <path
          d="M57 36 C57 33 63 33 63 36 C63 39 58 39 59 36"
          fill="none"
          stroke={visual.petalColor}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
    );
  }

  if (visual.flowerShape === "cluster") {
    const blossoms = [
      { x: 48, y: 40, scale: 0.8 },
      { x: 72, y: 39, scale: 0.8 },
      { x: 60, y: 31, scale: 1 },
    ];
    return (
      <g data-part="flower">
        {blossoms.map((blossom, index) => (
          <g
            key={`cluster-${index}`}
            transform={`translate(${blossom.x} ${blossom.y}) scale(${blossom.scale})`}
          >
            <circle
              cx="0"
              cy="0"
              r="10.2"
              fill={visual.petalAccentColor}
              opacity="0.35"
            />
            {[0, 72, 144, 216, 288].map((angle) => (
              <ellipse
                key={angle}
                cx="0"
                cy="-6"
                rx="4.2"
                ry="5.5"
                transform={`rotate(${angle})`}
                fill={visual.petalColor}
              />
            ))}
            <circle cx="0" cy="0" r="2.8" fill={visual.centerColor} />
          </g>
        ))}
      </g>
    );
  }

  // Radial flowers: rays (sunflower), petals (daisy), blossom (cactus)
  const petalCount = visual.petalCount;
  const radius = visual.flowerShape === "blossom" ? 9 : 12;
  const petalRx = visual.flowerShape === "rays" ? 3.4 : 3.8;
  const petalRy = visual.flowerShape === "rays" ? 7.5 : 6.8;
  const centerR = visual.flowerShape === "rays" ? 8 : 5.5;

  return (
    <g data-part="flower">
      {Array.from({ length: petalCount }, (_, index) => {
        const angle = (360 / petalCount) * index;
        return (
          <ellipse
            key={`petal-${index}`}
            cx={cx}
            cy={cy - radius}
            rx={petalRx}
            ry={petalRy}
            transform={`rotate(${angle} ${cx} ${cy})`}
            fill={index % 2 === 0 ? visual.petalColor : visual.petalAccentColor}
          />
        );
      })}
      <circle cx={cx} cy={cy} r={centerR} fill={visual.centerColor} />
    </g>
  );
}

export function Plant({
  species,
  stage,
  condition,
  size = 112,
  isWatering = false,
  isLevelingUp = false,
  isRecovering = false,
  className = "",
}: PlantProps) {
  const visual = getPlantVisualById(species);
  const plantName = PLANT_NAMES[species];

  const bodyAnimationClass = isRecovering
    ? "plant-anim--recovering"
    : isWatering
      ? "plant-anim--watering"
      : "";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={messages.garden.plantAriaLabel(plantName, stage, condition)}
      data-species={species}
      data-stage={stage}
      data-condition={condition}
      className={`overflow-visible ${className}`.trim()}
    >
      {/* Subtle ground shadow */}
      <ellipse
        cx="60"
        cy="109"
        rx="28"
        ry="5"
        fill="var(--plant-shadow)"
        opacity="0.65"
      />

      {/* Outer wrapper lets level-up bounce compose cleanly with wilt recovery */}
      <g className={isLevelingUp ? "plant-anim--levelup" : undefined}>
        {/* Plant body affected by condition droop/desaturation */}
        <g
          className={`plant-body plant-body--${condition} ${bodyAnimationClass}`.trim()}
          data-plant-condition={condition}
        >
          {stage === "seed" && (
            <g data-part="seed">
              <ellipse
                cx="60"
                cy="83"
                rx="6.5"
                ry="4.8"
                transform="rotate(-14 60 83)"
                fill="#8a6343"
              />
              <ellipse
                cx="58.5"
                cy="81.8"
                rx="2.2"
                ry="1.2"
                transform="rotate(-14 58.5 81.8)"
                fill="#b58d67"
              />
            </g>
          )}

          {stage === "sprout" && (
            <g data-part="sprout">
              <path
                d="M60 86 Q59 75 60 66"
                fill="none"
                stroke={visual.stemColor}
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <ellipse
                cx="52"
                cy="66"
                rx="8.5"
                ry="4.5"
                transform="rotate(-24 52 66)"
                fill={visual.leafColor}
              />
              <ellipse
                cx="68"
                cy="65"
                rx="8.5"
                ry="4.5"
                transform="rotate(24 68 65)"
                fill={visual.leafColor}
              />
            </g>
          )}

          {(stage === "leafy" || stage === "blooming") && renderFoliage(visual, stage)}
          {stage === "blooming" && renderFlower(visual)}
        </g>
      </g>

      {/* Soil mound and terracotta pot */}
      <ellipse cx="60" cy="86" rx="24" ry="5.5" fill="#70543e" />
      <path
        d="M35 86 L41 106 Q42 109 46 109 L74 109 Q78 109 79 106 L85 86 Z"
        fill={visual.potAccentColor}
      />
      <rect x="32" y="82" width="56" height="7" rx="3.5" fill={visual.potAccentColor} />
      <rect x="34" y="83" width="52" height="2" rx="1" fill="#ffffff" opacity="0.22" />

      {/* Water droplets overlay during check-in animation */}
      {isWatering && (
        <g data-part="water-droplets" className="plant-water-droplets">
          <path
            d="M44 26 C44 26 40 31 40 33.5 A4 4 0 0 0 48 33.5 C48 31 44 26 44 26 Z"
            fill="#4aa3c7"
          />
          <path
            d="M60 18 C60 18 56 23 56 25.5 A4 4 0 0 0 64 25.5 C64 23 60 18 60 18 Z"
            fill="#3a8eb3"
          />
          <path
            d="M76 26 C76 26 72 31 72 33.5 A4 4 0 0 0 80 33.5 C80 31 76 26 76 26 Z"
            fill="#4aa3c7"
          />
        </g>
      )}

      {/* Level-up sparkle burst */}
      {isLevelingUp && (
        <g data-part="level-up-sparkles" className="plant-sparkles">
          <circle cx="34" cy="34" r="3" fill="#f3c13a" />
          <circle cx="86" cy="32" r="3" fill="#f3c13a" />
          <circle cx="60" cy="14" r="3.5" fill="#7ec47a" />
          <circle cx="42" cy="18" r="2.2" fill="#7ec47a" />
          <circle cx="78" cy="18" r="2.2" fill="#f3c13a" />
        </g>
      )}

      {/* Wilt recovery glow halo */}
      {isRecovering && (
        <g data-part="recovery-glow" className="plant-recovery-glow">
          <circle cx="60" cy="58" r="34" fill="#6cc07b" opacity="0.16" />
          <circle cx="60" cy="58" r="24" fill="#6cc07b" opacity="0.14" />
          <circle cx="32" cy="52" r="2.6" fill="#6cc07b" />
          <circle cx="88" cy="52" r="2.6" fill="#6cc07b" />
          <circle cx="60" cy="22" r="2.8" fill="#4aa3c7" />
        </g>
      )}
    </svg>
  );
}
