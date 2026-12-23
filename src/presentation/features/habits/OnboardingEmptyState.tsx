"use client";

import { useState } from "react";
import { Button } from "@/presentation/components/Button";
import { Plant } from "@/presentation/features/garden/Plant";
import {
  messages,
  STARTER_TEMPLATES,
  type StarterTemplate,
} from "@/presentation/i18n/en";

export interface OnboardingEmptyStateProps {
  onSelectTemplate: (template: StarterTemplate) => Promise<void>;
  onCreateCustom: () => void;
}

export function OnboardingEmptyState({
  onSelectTemplate,
  onCreateCustom,
}: OnboardingEmptyStateProps) {
  const [plantingId, setPlantingId] = useState<string | null>(null);

  async function handlePick(template: StarterTemplate) {
    setPlantingId(template.id);
    try {
      await onSelectTemplate(template);
    } finally {
      setPlantingId(null);
    }
  }

  return (
    <section
      aria-labelledby="onboarding-heading"
      className="rounded-3xl bg-[var(--surface-meadow)] p-6 shadow-[var(--shadow-meadow)] sm:p-8"
    >
      <div className="mx-auto max-w-xl text-center">
        <div className="mx-auto flex justify-center">
          <Plant species="sunflower" stage="sprout" condition="healthy" size={96} />
        </div>
        <h1
          id="onboarding-heading"
          className="mt-2 text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
        >
          {messages.onboarding.heading}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
          {messages.onboarding.description}
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {STARTER_TEMPLATES.map((template) => {
          const isBusy = plantingId === template.id;
          return (
            <button
              key={template.id}
              type="button"
              disabled={plantingId !== null}
              onClick={() => void handlePick(template)}
              className="flex cursor-pointer flex-col items-center rounded-2xl bg-[var(--surface-card)] p-4 text-center shadow-[var(--shadow-card)] transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] disabled:opacity-60"
            >
              <Plant
                species={template.plantId}
                stage="blooming"
                condition="healthy"
                size={64}
              />
              <span className="mt-2 text-sm font-semibold text-[var(--ink-primary)]">
                {isBusy ? messages.onboarding.adding : template.name}
              </span>
              <span className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {template.description}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex justify-center">
        <Button onClick={onCreateCustom}>{messages.onboarding.createCustom}</Button>
      </div>
    </section>
  );
}
