"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/presentation/components/Button";
import { ConfirmDialog } from "@/presentation/components/ConfirmDialog";
import { usePwaInstall } from "@/presentation/components/PwaRegistrar";
import { useSproutine } from "@/composition/SproutineProvider";
import { ReminderSettingsSection } from "@/presentation/features/reminders/ReminderSettingsSection";
import { ShareGardenSection } from "@/presentation/features/share/ShareGardenSection";
import { isValidTimezone } from "@/shared/date";
import type { ThemePreference } from "@/domain/types";
import { downloadTextFile } from "@/composition/download";
import { messages, THEME_LABELS } from "@/presentation/i18n/en";

const THEME_OPTIONS: readonly ThemePreference[] = ["system", "light", "dark"];

const FALLBACK_TIMEZONES = [
  "UTC",
  "Asia/Jakarta",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
];

function getSupportedTimezones(currentTimezone: string): string[] {
  let list: string[] = FALLBACK_TIMEZONES;
  try {
    if (typeof Intl !== "undefined" && "supportedValuesOf" in Intl) {
      const supported = (
        Intl as typeof Intl & { supportedValuesOf: (key: string) => string[] }
      ).supportedValuesOf("timeZone");
      if (supported.length > 0) {
        list = supported;
      }
    }
  } catch {
    // Fallback list is already populated
  }

  const withUtc = list.includes("UTC") ? list : ["UTC", ...list];
  if (!withUtc.includes(currentTimezone)) {
    return [currentTimezone, ...withUtc];
  }
  return withUtc;
}

export default function SettingsPage() {
  const {
    status,
    data,
    today,
    accountMode,
    accountUser,
    syncStatus,
    updateTimezone,
    updateTheme,
    exportJson,
    validateImportJson,
    importJson,
    resetAll,
    register,
    login,
    logout,
  } = useSproutine();

  const { canInstall, isInstalled, promptInstall } = usePwaInstall();

  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [importBusy, setImportBusy] = useState(false);

  const [timezoneDraft, setTimezoneDraft] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [pendingImportJson, setPendingImportJson] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTimezone = timezoneDraft ?? data.settings.timezone;
  const timezoneOptions = useMemo(
    () => getSupportedTimezones(data.settings.timezone),
    [data.settings.timezone],
  );

  async function handleAuthSubmit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setAuthSubmitting(true);
    try {
      const user =
        authTab === "register"
          ? await register(email, password)
          : await login(email, password);
      setEmail("");
      setPassword("");
      setFeedback({
        kind: "success",
        text: messages.settings.signedInNotice(user.email),
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.settings.authErrorFallback,
      });
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSignOut() {
    setFeedback(null);
    setSigningOut(true);
    try {
      await logout();
      setFeedback({ kind: "success", text: messages.settings.signedOutNotice });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.settings.authErrorFallback,
      });
    } finally {
      setSigningOut(false);
    }
  }

  async function handleThemeChange(theme: ThemePreference) {
    setFeedback(null);
    try {
      await updateTheme(theme);
      setFeedback({ kind: "success", text: messages.settings.themeSaved(theme) });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.settings.themeErrorFallback,
      });
    }
  }

  async function handleTimezoneSubmit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    if (!isValidTimezone(selectedTimezone)) {
      setFeedback({ kind: "error", text: messages.settings.timezoneInvalid });
      return;
    }

    try {
      await updateTimezone(selectedTimezone);
      setTimezoneDraft(null);
      setFeedback({ kind: "success", text: messages.settings.timezoneSaved });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : messages.settings.timezoneErrorFallback,
      });
    }
  }

  async function handleExport() {
    setFeedback(null);
    try {
      const json = await exportJson();
      downloadTextFile(`sproutine-backup-${today}.json`, json);
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.settings.exportErrorFallback,
      });
    }
  }

  async function handleImportFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFeedback(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      await validateImportJson(text);
      setPendingImportJson(text);
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : messages.settings.importInvalidFallback,
      });
    }
  }

  async function handleConfirmImport() {
    if (!pendingImportJson) return;
    setFeedback(null);
    setImportBusy(true);
    try {
      await importJson(pendingImportJson);
      setPendingImportJson(null);
      setTimezoneDraft(null);
      setFeedback({ kind: "success", text: messages.settings.importSuccess });
    } catch (error) {
      setPendingImportJson(null);
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.settings.importErrorFallback,
      });
    } finally {
      setImportBusy(false);
    }
  }

  async function handleConfirmReset() {
    setResetDialogOpen(false);
    setFeedback(null);
    try {
      await resetAll();
      setTimezoneDraft(null);
      setFeedback({ kind: "success", text: messages.settings.resetSuccess });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : messages.settings.resetErrorFallback,
      });
    }
  }

  if (status === "loading") {
    return (
      <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
        {messages.common.loading}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
          {messages.settings.heading}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {messages.settings.subtitle}
        </p>
      </div>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`rounded-2xl px-4 py-3 text-sm shadow-[var(--shadow-card)] ${
            feedback.kind === "error"
              ? "bg-[var(--surface-danger-soft)] text-[var(--ink-danger)]"
              : "bg-[var(--surface-done)] text-[var(--ink-healthy)]"
          }`}
        >
          {feedback.text}
        </p>
      )}

      {/* Account & Cloud Sync */}
      <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
          {messages.settings.accountTitle}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {accountMode === "cloud"
            ? messages.settings.accountSubtitleCloud
            : messages.settings.accountSubtitleLocal}
        </p>

        {accountMode === "cloud" && accountUser ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--surface-done)] p-4">
            <div>
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {messages.settings.signedInAs(accountUser.email)}
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {syncStatus === "syncing"
                  ? messages.settings.syncStatusSyncing
                  : syncStatus === "error"
                    ? messages.settings.syncStatusError
                    : messages.settings.syncStatusSynced}
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
            >
              {messages.settings.signOutButton}
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div
              role="tablist"
              aria-label={messages.settings.accountTitle}
              className="inline-flex rounded-xl bg-[var(--surface-card-muted)] p-1"
            >
              <button
                id="auth-tab-login"
                type="button"
                role="tab"
                aria-selected={authTab === "login"}
                aria-controls="auth-tabpanel"
                onClick={() => {
                  setAuthTab("login");
                  setFeedback(null);
                }}
                className={`min-h-9 cursor-pointer rounded-lg px-3.5 py-1 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
                  authTab === "login"
                    ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-card-hover)]"
                }`}
              >
                {messages.settings.signInTab}
              </button>
              <button
                id="auth-tab-register"
                type="button"
                role="tab"
                aria-selected={authTab === "register"}
                aria-controls="auth-tabpanel"
                onClick={() => {
                  setAuthTab("register");
                  setFeedback(null);
                }}
                className={`min-h-9 cursor-pointer rounded-lg px-3.5 py-1 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
                  authTab === "register"
                    ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-card-hover)]"
                }`}
              >
                {messages.settings.registerTab}
              </button>
            </div>

            <form
              id="auth-tabpanel"
              role="tabpanel"
              aria-labelledby={
                authTab === "register" ? "auth-tab-register" : "auth-tab-login"
              }
              onSubmit={(event) => void handleAuthSubmit(event)}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <div>
                <label
                  htmlFor="account-email"
                  className="block text-sm font-medium text-[var(--ink-primary)]"
                >
                  {messages.settings.emailLabel}
                </label>
                <input
                  id="account-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={messages.settings.emailPlaceholder}
                  className="mt-1.5 min-h-11 w-full rounded-xl bg-[var(--surface-input)] px-3.5 py-2 text-sm text-[var(--ink-primary)] shadow-[var(--shadow-input)] transition-colors placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface-input-focus)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--accent-leaf)]"
                />
              </div>
              <div>
                <label
                  htmlFor="account-password"
                  className="block text-sm font-medium text-[var(--ink-primary)]"
                >
                  {messages.settings.passwordLabel}
                </label>
                <input
                  id="account-password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={
                    authTab === "register" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={messages.settings.passwordPlaceholder}
                  className="mt-1.5 min-h-11 w-full rounded-xl bg-[var(--surface-input)] px-3.5 py-2 text-sm text-[var(--ink-primary)] shadow-[var(--shadow-input)] transition-colors placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface-input-focus)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--accent-leaf)]"
                />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={authSubmitting}>
                  {authTab === "register"
                    ? messages.settings.registerButton
                    : messages.settings.signInButton}
                </Button>
              </div>
            </form>
          </div>
        )}
      </section>

      {/* Appearance / Theme */}
      <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
          {messages.settings.themeTitle}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {messages.settings.themeDescription}
        </p>

        <div
          role="group"
          aria-label={messages.settings.themeGroupAriaLabel}
          className="mt-4 inline-flex flex-wrap gap-1.5 rounded-2xl bg-[var(--surface-card-muted)] p-1.5"
        >
          {THEME_OPTIONS.map((option) => {
            const selected = data.settings.theme === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                onClick={() => void handleThemeChange(option)}
                className={`min-h-10 cursor-pointer rounded-xl px-4 py-1.5 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] ${
                  selected
                    ? "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-card-hover)]"
                }`}
              >
                {THEME_LABELS[option]}
              </button>
            );
          })}
        </div>
      </section>

      {/* Timezone settings */}
      <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
          {messages.settings.timezoneTitle}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {messages.settings.timezoneDescription}
        </p>

        <form
          onSubmit={(event) => void handleTimezoneSubmit(event)}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <div className="min-w-0 flex-1">
            <label
              htmlFor="timezone-select"
              className="block text-sm font-medium text-[var(--ink-primary)]"
            >
              {messages.settings.timezoneLabel}
            </label>
            <select
              id="timezone-select"
              value={selectedTimezone}
              onChange={(event) => setTimezoneDraft(event.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl bg-[var(--surface-input)] px-3.5 py-2 text-sm text-[var(--ink-primary)] shadow-[var(--shadow-input)] transition-colors focus:bg-[var(--surface-input-focus)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--accent-leaf)]"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit">{messages.settings.timezoneSave}</Button>
        </form>
      </section>

      {/* Share Garden (PNG Card & Optional Public Link) */}
      <ShareGardenSection key={accountUser?.id ?? "local"} />

      {/* Daily Reminders (Notification API, best effort) */}
      <ReminderSettingsSection />

      {/* Install App / PWA */}
      <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
              {messages.pwa.title}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {messages.pwa.description}
            </p>
          </div>
          {isInstalled && (
            <span className="rounded-full bg-[var(--surface-badge-healthy)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-healthy)]">
              {messages.pwa.installedBadge}
            </span>
          )}
        </div>

        {!isInstalled && (
          <div className="mt-4">
            {canInstall ? (
              <Button
                variant="secondary"
                onClick={() => {
                  void promptInstall().then((outcome) => {
                    if (outcome === "accepted") {
                      setFeedback({
                        kind: "success",
                        text: messages.pwa.installAcceptedNotice,
                      });
                    }
                  });
                }}
              >
                {messages.pwa.installButton}
              </Button>
            ) : (
              <p className="text-xs text-[var(--ink-muted)]">
                {messages.pwa.installHint}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Export / Import */}
      <section className="rounded-3xl bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
          {messages.settings.backupTitle}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {messages.settings.backupDescription}
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => void handleExport()}>
            {messages.settings.exportButton}
          </Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            {messages.settings.importButton}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            tabIndex={-1}
            accept="application/json,.json"
            aria-label={messages.settings.importButton}
            onChange={(event) => void handleImportFileChange(event)}
            className="sr-only"
          />
        </div>
      </section>

      {/* Reset local data (local guest mode only) */}
      {accountMode === "local" && (
        <section className="rounded-3xl bg-[var(--surface-danger-card)] p-5 shadow-[var(--shadow-card)] sm:p-6">
          <h2 className="text-lg font-semibold text-[var(--ink-danger-heading)]">
            {messages.settings.resetTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-danger)]">
            {messages.settings.resetDescription}
          </p>

          <div className="mt-4">
            <Button variant="danger" onClick={() => setResetDialogOpen(true)}>
              {messages.settings.resetButton}
            </Button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={pendingImportJson !== null}
        title={
          accountMode === "cloud"
            ? messages.settings.importConfirmTitleCloud
            : messages.settings.importConfirmTitle
        }
        description={
          accountMode === "cloud"
            ? messages.settings.importConfirmBodyCloud
            : messages.settings.importConfirmBody
        }
        confirmLabel={
          accountMode === "cloud"
            ? messages.settings.importConfirmActionCloud
            : messages.settings.importConfirmAction
        }
        confirmVariant="primary"
        busy={importBusy}
        onCancel={() => setPendingImportJson(null)}
        onConfirm={() => void handleConfirmImport()}
      />

      <ConfirmDialog
        open={resetDialogOpen}
        title={messages.settings.resetConfirmTitle}
        description={messages.settings.resetConfirmBody}
        confirmLabel={messages.settings.resetConfirmAction}
        confirmVariant="danger"
        onCancel={() => setResetDialogOpen(false)}
        onConfirm={() => void handleConfirmReset()}
      />
    </div>
  );
}
