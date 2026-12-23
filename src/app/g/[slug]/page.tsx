import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plant } from "@/presentation/features/garden/Plant";
import { toLocalDate } from "@/shared/date";
import { calculatePlantCondition } from "@/domain/condition";
import { calculateGrowthProgress } from "@/domain/growth";
import { getPlantSpeciesById } from "@/domain/plants";
import { calculateCurrentStreak, calculateLongestStreak } from "@/domain/streak";
import {
  CONDITION_LABELS,
  messages,
  PLANT_NAMES,
  STAGE_LABELS,
} from "@/presentation/i18n/en";
import { fetchPublicGardenBySlug } from "@/composition/public-garden";

export const dynamic = "force-dynamic";

interface PublicGardenPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PublicGardenPageProps): Promise<Metadata> {
  const { slug } = await params;
  const garden = await fetchPublicGardenBySlug(slug);
  if (!garden) {
    return {
      title: "Garden Not Found — Sproutine",
      robots: { index: false, follow: false },
    };
  }

  const title = `${messages.publicGarden.heading(garden.slug)} — Sproutine`;
  const description = `${garden.habits.length} active ${garden.habits.length === 1 ? "plant" : "plants"} and ${garden.completions.length} check-ins grown with Sproutine.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function PublicGardenPage({ params }: PublicGardenPageProps) {
  const { slug } = await params;
  const garden = await fetchPublicGardenBySlug(slug);

  if (!garden) {
    notFound();
  }

  const today = toLocalDate(new Date(), garden.timezone);
  let bestStreak = 0;
  for (const habit of garden.habits) {
    const longest = calculateLongestStreak(habit, garden.completions, today);
    if (longest > bestStreak) {
      bestStreak = longest;
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
              {messages.publicGarden.heading(garden.slug)}
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {messages.publicGarden.subtitle}
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--accent-leaf)] px-4 py-2 text-sm font-medium text-white shadow-[var(--shadow-pill-active)] transition-colors hover:bg-[var(--accent-leaf-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
          >
            {messages.publicGarden.ctaLabel}
          </Link>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-[var(--surface-card-subtle)] p-4">
            <dt className="text-xs font-medium text-[var(--ink-muted)]">
              {messages.publicGarden.activePlantsLabel}
            </dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
              {garden.habits.length}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--surface-card-subtle)] p-4">
            <dt className="text-xs font-medium text-[var(--ink-muted)]">
              {messages.publicGarden.totalCheckInsLabel}
            </dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
              {garden.completions.length}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--surface-card-subtle)] p-4">
            <dt className="text-xs font-medium text-[var(--ink-muted)]">
              {messages.publicGarden.bestStreakLabel}
            </dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
              {messages.stats.daysUnit(bestStreak)}
            </dd>
          </div>
        </dl>
      </section>

      {garden.habits.length === 0 ? (
        <section className="rounded-3xl bg-[var(--surface-meadow)] p-8 text-center shadow-[var(--shadow-meadow)]">
          <p className="text-sm text-[var(--ink-muted)]">
            {messages.publicGarden.emptyMessage}
          </p>
        </section>
      ) : (
        <section
          aria-label={messages.publicGarden.heading(garden.slug)}
          className="rounded-3xl bg-[var(--surface-meadow)] p-5 shadow-[var(--shadow-meadow)] sm:p-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {garden.habits.map((habit) => {
              const plant = getPlantSpeciesById(habit.plantId);
              const plantName = PLANT_NAMES[habit.plantId];
              const growth = calculateGrowthProgress(
                habit,
                garden.completions,
                plant.rarity,
                today,
              );
              const condition = calculatePlantCondition(habit, garden.completions, today);
              const streak = calculateCurrentStreak(habit, garden.completions, today);

              return (
                <article
                  key={habit.id}
                  className="flex flex-col items-center rounded-2xl bg-[var(--surface-card)] p-4 text-center shadow-[var(--shadow-card)]"
                >
                  <Plant
                    species={habit.plantId}
                    stage={growth.stage}
                    condition={condition}
                    size={120}
                  />
                  <h2 className="mt-2 line-clamp-2 w-full min-w-0 break-words text-base font-semibold text-[var(--ink-primary)]">
                    {habit.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{plantName}</p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-xs">
                    <span className="rounded-full bg-[var(--surface-badge-stage)] px-2.5 py-0.5 font-medium text-[var(--ink-secondary)]">
                      {STAGE_LABELS[growth.stage]}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-medium ${
                        condition === "healthy"
                          ? "bg-[var(--surface-badge-healthy)] text-[var(--ink-healthy)]"
                          : condition === "thirsty"
                            ? "bg-[var(--surface-badge-thirsty)] text-[var(--ink-thirsty)]"
                            : "bg-[var(--surface-badge-wilted)] text-[var(--ink-wilted)]"
                      }`}
                    >
                      {CONDITION_LABELS[condition]}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-medium text-[var(--ink-accent)]">
                    {messages.checklist.currentStreak(streak)}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
