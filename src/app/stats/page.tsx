"use client";

import { useSproutine } from "@/composition/SproutineProvider";
import { StatsOverview } from "@/presentation/features/stats/StatsOverview";
import { messages } from "@/presentation/i18n/en";

export default function StatsPage() {
  const { status, data, today } = useSproutine();

  if (status === "loading") {
    return (
      <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
        {messages.common.loading}
      </p>
    );
  }

  return (
    <StatsOverview habits={data.habits} completions={data.completions} today={today} />
  );
}
