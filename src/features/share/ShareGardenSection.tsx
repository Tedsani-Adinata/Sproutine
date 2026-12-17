"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { useSproutine } from "@/features/habits/SproutineProvider";
import { buildGardenCardPayload } from "@/features/share/garden-card";
import { messages } from "@/lib/i18n/en";
import { validatePublicSlug } from "@/lib/domain/public-slug";

export function ShareGardenSection() {
  const { data, today, accountMode, accountUser, updatePublicGarden } = useSproutine();

  const [exporting, setExporting] = useState(false);
  const [savingPublic, setSavingPublic] = useState(false);
  const [publicDraft, setPublicDraft] = useState<{
    isPublic: boolean;
    publicSlug: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const isPublic = publicDraft?.isPublic ?? accountUser?.isPublic ?? false;
  const slugInput = publicDraft?.publicSlug ?? accountUser?.publicSlug ?? "";

  async function handleExportCard() {
    setFeedback(null);
    setExporting(true);
    try {
      const payload = buildGardenCardPayload({
        title: accountUser?.publicSlug
          ? messages.share.cardTitleSlug(accountUser.publicSlug)
          : messages.share.cardTitleDefault,
        habits: data.habits,
        completions: data.completions,
        today,
      });

      const response = await fetch("/share/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(messages.share.exportCardError);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `sproutine-garden-${today}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setFeedback({ kind: "success", text: messages.share.exportCardSuccess });
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : messages.share.exportCardError,
      });
    } finally {
      setExporting(false);
    }
  }

  async function handleSavePublicSettings(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    const trimmedSlug = slugInput.trim();
    if (trimmedSlug.length > 0) {
      const slugError = validatePublicSlug(trimmedSlug);
      if (slugError) {
        setFeedback({ kind: "error", text: slugError });
        return;
      }
    }

    setSavingPublic(true);
    try {
      await updatePublicGarden({
        isPublic,
        ...(trimmedSlug.length > 0 ? { publicSlug: trimmedSlug } : {}),
      });
      setPublicDraft(null);
      setFeedback({ kind: "success", text: messages.share.savedPublicNotice });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.share.savePublicErrorFallback,
      });
    } finally {
      setSavingPublic(false);
    }
  }

  async function handleCopyPublicLink(slug: string) {
    setFeedback(null);
    const fullUrl = `${window.location.origin}/g/${slug}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setFeedback({ kind: "success", text: messages.share.copiedLinkNotice });
    } catch {
      setFeedback({ kind: "error", text: messages.share.copyLinkFallbackNotice });
    }
  }

  return (
    <section
      id="share-garden"
      className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
        {messages.share.title}
      </h2>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">{messages.share.description}</p>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-3 rounded-2xl px-3.5 py-2.5 text-sm ${
            feedback.kind === "error"
              ? "bg-[var(--surface-danger-soft)] text-[var(--ink-danger)]"
              : "bg-[var(--surface-done)] text-[var(--ink-healthy)]"
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="mt-4">
        <Button
          variant="secondary"
          disabled={exporting}
          onClick={() => void handleExportCard()}
        >
          {exporting
            ? messages.share.exportingCardButton
            : messages.share.exportCardButton}
        </Button>
      </div>

      <div className="mt-5 rounded-2xl bg-[var(--surface-card-subtle)] p-4">
        <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
          {messages.share.publicLinkTitle}
        </h3>

        {accountMode === "cloud" && accountUser ? (
          <form
            onSubmit={(event) => void handleSavePublicSettings(event)}
            className="mt-3 space-y-3"
          >
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-[var(--ink-primary)]">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(event) =>
                  setPublicDraft({
                    isPublic: event.target.checked,
                    publicSlug: slugInput,
                  })
                }
                className="h-4 w-4 rounded accent-[var(--accent-leaf)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
              />
              <span>{messages.share.publicToggleLabel}</span>
            </label>

            <div>
              <label
                htmlFor="public-garden-slug"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                {messages.share.slugLabel}
              </label>
              <div className="mt-1.5 flex items-center rounded-xl bg-[var(--surface-input)] shadow-[var(--shadow-input)] transition-colors focus-within:bg-[var(--surface-input-focus)] focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-[var(--accent-leaf)]">
                <span className="shrink-0 pl-3.5 text-sm text-[var(--ink-muted)]">
                  /g/
                </span>
                <input
                  id="public-garden-slug"
                  type="text"
                  maxLength={32}
                  aria-describedby="public-slug-hint"
                  value={slugInput}
                  onChange={(event) =>
                    setPublicDraft({
                      isPublic,
                      publicSlug: event.target.value,
                    })
                  }
                  placeholder={messages.share.slugPlaceholder}
                  className="min-h-11 min-w-0 w-full bg-transparent px-1.5 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
              </div>
              <p id="public-slug-hint" className="mt-1 text-xs text-[var(--ink-muted)]">
                {messages.share.slugHint}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={savingPublic}>
                {savingPublic
                  ? messages.share.savingPublicButton
                  : messages.share.savePublicButton}
              </Button>
            </div>

            {accountUser.isPublic && accountUser.publicSlug && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--surface-done)] p-3.5">
                <span className="break-all font-mono text-xs text-[var(--ink-primary)]">
                  /g/{accountUser.publicSlug}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCopyPublicLink(accountUser.publicSlug!)}
                  >
                    {messages.share.copyLinkButton}
                  </Button>
                  <Link
                    href={`/g/${accountUser.publicSlug}`}
                    className="inline-flex min-h-9 items-center rounded-xl bg-[var(--surface-card)]/90 px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--surface-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
                  >
                    {messages.share.openLinkLabel}
                  </Link>
                </div>
              </div>
            )}

            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
              {messages.share.privacyNote}
            </p>
          </form>
        ) : (
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
            {messages.share.publicLinkLocalHint}
          </p>
        )}
      </div>
    </section>
  );
}
