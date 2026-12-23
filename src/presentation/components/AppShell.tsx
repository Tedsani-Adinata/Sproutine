"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/presentation/components/Button";
import { ConfirmDialog } from "@/presentation/components/ConfirmDialog";
import { UnlockCelebrationModal } from "@/presentation/features/collection/UnlockCelebrationModal";
import { useSproutine } from "@/composition/SproutineProvider";
import { ReminderWatcher } from "@/presentation/features/reminders/ReminderWatcher";
import { downloadTextFile } from "@/composition/download";
import { messages } from "@/presentation/i18n/en";

const NAV_ITEMS = [
  { href: "/", label: messages.nav.home },
  { href: "/habits", label: messages.nav.habits },
  { href: "/collection", label: messages.nav.collection },
  { href: "/stats", label: messages.nav.stats },
  { href: "/settings", label: messages.nav.settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isPublicGardenRoute = pathname.startsWith("/g/");
  const {
    status,
    corruptedError,
    unseenUnlocks,
    markUnlocksSeen,
    resetAll,
    accountMode,
    syncStatus,
    syncError,
    pendingMigration,
    confirmLocalMigration,
    skipLocalMigration,
    retrySync,
    dismissSyncError,
  } = useSproutine();
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationError, setMigrationError] = useState<string | null>(null);

  function handleDownloadRaw() {
    if (!corruptedError?.rawPayload) return;
    downloadTextFile("sproutine-corrupted-backup.json", corruptedError.rawPayload);
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 bg-[var(--surface-header)] shadow-[var(--shadow-header)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl text-lg font-bold tracking-[-0.02em] text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)]"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="11" fill="#e3f1e6" />
                <path
                  d="M12 18 L12 10"
                  stroke="#2d643b"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <ellipse
                  cx="9"
                  cy="11"
                  rx="3.5"
                  ry="2"
                  transform="rotate(-25 9 11)"
                  fill="#4a8c57"
                />
                <ellipse
                  cx="15"
                  cy="10"
                  rx="3.5"
                  ry="2"
                  transform="rotate(25 15 10)"
                  fill="#387447"
                />
              </svg>
              <span>{messages.app.name}</span>
            </Link>

            {!isPublicGardenRoute && accountMode === "cloud" && (
              <span
                role="status"
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  syncStatus === "error"
                    ? "bg-[var(--surface-danger-soft)] text-[var(--ink-danger)]"
                    : syncStatus === "syncing"
                      ? "bg-[var(--surface-badge-thirsty)] text-[var(--ink-thirsty)]"
                      : "bg-[var(--surface-badge-healthy)] text-[var(--ink-healthy)]"
                }`}
              >
                {syncStatus === "error"
                  ? messages.settings.syncStatusError
                  : syncStatus === "syncing"
                    ? messages.settings.syncStatusSyncing
                    : messages.settings.syncStatusSynced}
              </span>
            )}
          </div>

          <nav
            aria-label={messages.nav.ariaLabel}
            className="flex flex-wrap items-center gap-0.5 sm:gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const isActive =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex min-h-9 items-center rounded-xl px-2 py-1.5 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] sm:px-3 sm:text-sm ${
                    isActive
                      ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--surface-secondary-btn)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 sm:py-7">
        {!isPublicGardenRoute && migrationNotice && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--surface-done)] px-4 py-3 text-sm text-[var(--ink-healthy)] shadow-[var(--shadow-card)]"
          >
            <span>{migrationNotice}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMigrationNotice(null)}
            >
              {messages.common.close}
            </Button>
          </div>
        )}

        {!isPublicGardenRoute && syncError && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--surface-danger-soft)] px-4 py-3 text-sm text-[var(--ink-danger)] shadow-[var(--shadow-card)]"
          >
            <span>{syncError}</span>
            {accountMode === "cloud" ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void retrySync().catch(() => {});
                }}
              >
                {messages.settings.syncRetryButton}
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={dismissSyncError}>
                {messages.common.close}
              </Button>
            )}
          </div>
        )}

        {!isPublicGardenRoute && status === "corrupted" && corruptedError ? (
          <section
            role="alert"
            className="rounded-3xl bg-[var(--surface-danger-soft)] p-6 text-[var(--ink-danger)] shadow-[var(--shadow-card)]"
          >
            <h1 className="text-lg font-semibold text-[var(--ink-danger-heading)]">
              {messages.recovery.title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed">
              {messages.recovery.description}
            </p>
            <p className="mt-2 rounded-lg bg-[var(--surface-card)] px-3 py-2 font-mono text-xs text-[var(--ink-danger)]">
              {corruptedError.message}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {corruptedError.rawPayload && (
                <Button variant="secondary" onClick={handleDownloadRaw}>
                  {messages.recovery.downloadRaw}
                </Button>
              )}
              <Button variant="danger" onClick={() => setConfirmResetOpen(true)}>
                {messages.recovery.resetAction}
              </Button>
            </div>
          </section>
        ) : (
          children
        )}
      </main>

      {!isPublicGardenRoute && <ReminderWatcher />}

      <UnlockCelebrationModal
        unlocks={isPublicGardenRoute || pendingMigration ? [] : unseenUnlocks}
        onDismiss={markUnlocksSeen}
      />

      <ConfirmDialog
        open={!isPublicGardenRoute && pendingMigration !== null}
        title={messages.settings.migrationTitle}
        description={
          pendingMigration
            ? messages.settings.migrationBody(
                pendingMigration.habits.length,
                pendingMigration.completions.length,
              )
            : ""
        }
        confirmLabel={messages.settings.migrationConfirm}
        cancelLabel={messages.settings.migrationSkip}
        confirmVariant="primary"
        busy={migrationBusy}
        error={migrationError}
        onCancel={() => {
          setMigrationError(null);
          skipLocalMigration();
        }}
        onConfirm={() => {
          setMigrationBusy(true);
          setMigrationError(null);
          void confirmLocalMigration()
            .then((result) => {
              setMigrationNotice(
                messages.settings.migrationSuccess(
                  result.importedHabits,
                  result.importedCompletions,
                ),
              );
            })
            .catch((error) => {
              setMigrationError(
                error instanceof Error
                  ? error.message
                  : messages.settings.importErrorFallback,
              );
            })
            .finally(() => {
              setMigrationBusy(false);
            });
        }}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title={messages.settings.resetConfirmTitle}
        description={messages.settings.resetConfirmBody}
        confirmLabel={messages.settings.resetConfirmAction}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          void resetAll();
        }}
      />
    </div>
  );
}
