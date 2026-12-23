"use client";

import { PlantCollection } from "@/presentation/features/collection/PlantCollection";
import { useSproutine } from "@/composition/SproutineProvider";
import { messages } from "@/presentation/i18n/en";

export default function CollectionPage() {
  const { status, data, today } = useSproutine();

  if (status === "loading") {
    return (
      <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
        {messages.common.loading}
      </p>
    );
  }

  return (
    <PlantCollection habits={data.habits} completions={data.completions} today={today} />
  );
}
