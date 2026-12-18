# Architecture

Sproutine separates **pure domain logic**, **versioned persistence**, and **React UI** so habit rules remain deterministic and testable across local and cloud storage.

## Folder Structure

```text
docs/
  ARCHITECTURE.md      This architecture guide
public/
  sw.js                Offline-capable Service Worker for local mode (never caches /api/*)
  icons/               PWA icons (SVG, 192px, 512px, maskable, Apple touch icon)
src/
  app/                 Next.js App Router routes (/, /habits, /collection, /stats, /settings, /g/[slug], /share/card, /manifest.webmanifest)
  components/          Reusable accessible UI primitives (Button, Modal, ConfirmDialog, AppShell, PwaRegistrar)
  features/
    garden/            Parametric <Plant /> SVG component and <Garden /> grid
    habits/            SproutineProvider composition, SproutineContextProvider, habit UI
    collection/        <PlantCollection /> catalog and <UnlockCelebrationModal />
    stats/             <StatsOverview /> and 12-month <ContributionHeatmap />
    reminders/         <ReminderWatcher /> and <ReminderSettingsSection />
    share/             <ShareGardenSection /> and next/og garden card renderer
  lib/
    application/
      habit-session.ts  Account transition and local-data migration workflow
      public-garden.ts  Public garden lookup use case and reader contract
      ports/
        habit-repository.ts  Async HabitRepository contract
        account-gateway.ts    Account operations contract
    domain/            Pure TypeScript domain rules (no React, no IO, no Date.now())
      types.ts
      schedule.ts
      streak.ts
      growth.ts
      condition.ts
      unlocks.ts
      stats.ts
      public-slug.ts    Public garden slug validation
      plant-id-schema.ts  Shared plant ID validation
    infrastructure/
      public-garden.ts  Backend fetch and response parsing adapter
    storage/
      schema.ts        Zod schemas and schemaVersion migration pipeline
      local-repository.ts  localStorage implementation (guest/offline mode)
      api-repository.ts    HTTP API implementation (/api/*) for cloud sync
      auth-client.ts       Typed cookie-authenticated auth & import client
    i18n/
      en.ts            Separated English UI strings ready for future localization
    date.ts            Timezone-aware LocalDate utilities
    download.ts        Browser text/JSON file download helper
    reminders.ts       Pure reminder time evaluation & device-local storage
    public-garden.ts   Public garden composition facade and stable exports
  data/
    plants.ts          Static catalog of 8 species with unlock rules and SVG parameters
shared/
  fixtures/
    write-rules.json   Shared cross-language contract tests (Vitest + cargo test)
backend/
  Cargo.toml           Rust workspace manifest (Axum, Tokio, SQLx, Argon2, chrono-tz)
  Dockerfile           Multi-stage Rust release container image
  migrations/          Versioned PostgreSQL SQLx migrations
  src/
    main.rs            Binary entry point (migrations + TCP server)
    lib.rs             Axum router builder (shared by main & integration tests)
    config.rs          Environment variable configuration
    state.rs           AppState and repository wiring
    auth.rs            Session cookie and AuthUser extractor facade
    write_rules.rs     Compatibility export for domain write rules
    rate_limit.rs      Compatibility export for the infrastructure rate limiter
    error.rs           Structured JSON error mapping
    models.rs          Compatibility export for application DTOs and database rows
    domain/            Pure schedule, date, slug, and write-time rules
    application/       Habit, completion, import, account, and public garden use cases and contracts
    infrastructure/    PostgreSQL repositories, row mapping, cryptography, and rate limiting
    routes/            HTTP auth, habits, completions, import, public_garden, and health handlers
  tests/
    write_rules_fixture.rs  Verifies shared/fixtures/write-rules.json in Rust
    api_integration.rs      #[sqlx::test] integration tests against PostgreSQL
tests/
  e2e/                 Playwright end-to-end tests (local + full-stack sync)
```

## Architectural Boundaries

1. **Pure Domain Layer (`src/lib/domain/`):**
   - ESLint enforces that `src/lib/domain/*.ts` cannot import React, Next.js, or `@/lib/storage/*`, and cannot call `new Date()` or `Date.now()`.
   - Every time-sensitive function accepts `today: LocalDate` explicitly.
   - Streaks, growth points, growth stages, plant conditions, and unlocks are always derived from raw `Habit` and `Completion` records—never persisted as mutable counters.

2. **Clarified Domain Decisions:**
   - **Never-completed wilt window:** `missedScheduledDays` counts scheduled days inclusively from `startDate` through `yesterday` (`today` is never counted as missed).
   - **Retroactive schedule edits:** Only completions falling on currently scheduled days (`>= startDate` and `<= today`) contribute to streaks and growth points; all historical completions continue to count toward global `totalCompletions`.
   - **Archived habits:** Archiving sets `archivedAt` while retaining completions. Archived habits continue to contribute to global unlock stats (`totalCompletions` and `longestStreakAny`) so archiving never re-locks species.
   - **Retaining current plant on edit:** When editing an active habit, its existing `plantId` remains selectable even if a recent uncheck temporarily lowered global unlock stats below that species' threshold.

3. **Storage & Resilience (`src/lib/storage/`):**
   - UI uses the async `HabitRepository` contract in `src/lib/application/ports/habit-repository.ts` (`LocalHabitRepository` for guest/local mode; `ApiHabitRepository` when signed in). `SproutineProvider` wires these adapters and the account client into `SproutineContextProvider`, which calls application-owned contracts.
   - Payloads carry `schemaVersion` and pass through `migrateStoredData` + strict Zod validation on load and JSON import.
   - Corrupted or incompatible `localStorage` data returns `{ status: "corrupted", error }` instead of crashing, surfacing a recovery banner in `AppShell` to download the raw payload or reset storage.
   - JSON import replaces local data in guest mode and merges idempotently via `POST /api/import` when signed in, always after validation and user confirmation.

4. **Parametric Garden Visuals (`src/features/garden/Plant.tsx`):**
   - Instead of maintaining 96 separate assets (8 species × 4 stages × 3 conditions), `<Plant />` reads species visual parameters from `src/data/plants.ts` and renders flat SVG stems, foliage, and flowers dynamically.
   - `thirsty` and `wilted` states apply CSS droop transforms and desaturation filters rather than separate artwork, and every animation honors `prefers-reduced-motion`.

5. **Single Source of "Today":**
   - `SproutineContextProvider` derives `today: LocalDate` in one place using `toLocalDate(new Date(clockTick), settings.timezone)` (with `todayOverride` for component tests and native compatibility with Playwright's `page.clock`).

6. **Rust Backend & Cross-Language Contract (`backend/` & `shared/fixtures/`):**
   - **Same-origin API proxy:** `next.config.ts` rewrites `/api/:path*` to `BACKEND_API_URL` so `HttpOnly; SameSite=Lax` session cookies work without cross-site CORS or `localStorage` tokens.
   - **No domain duplication:** Streaks, growth points, stages, wilt conditions, and unlocks remain exclusively in `src/lib/domain/` (TypeScript). The Rust backend stores only normalized `users`, `sessions`, `habits`, and `completions` rows and enforces write-time validation (`domain/write_rules.rs`: schedule day matching, 1-day backfill window in `users.timezone`, 1–60 char names, valid species ID).
   - **Backend boundaries:** Routes map HTTP requests and responses, application modules validate and coordinate use cases through repository contracts, and PostgreSQL queries and transaction boundaries live in infrastructure. `AppState` wires concrete repositories for the handlers.
   - **Shared fixture:** `shared/fixtures/write-rules.json` is executed by both Vitest (`src/lib/domain/write-rules-fixture.test.ts`) and Cargo (`backend/tests/write_rules_fixture.rs`) to guarantee identical date rollover and backfill validation across TypeScript and Rust.
   - **Application-level isolation:** Every habit, completion, and import SQL query scopes explicitly by `user_id` derived from the verified `AuthUser` session extractor (returning `404` on foreign IDs).
   - **Session & auth hardening:** Passwords are hashed with Argon2id; raw 256-bit CSPRNG session tokens live only in `HttpOnly` cookies while PostgreSQL stores only their SHA-256 hashes; `/api/auth/register` and `/api/auth/login` enforce sliding-window rate limiting (`429 Too Many Requests`).
   - **Idempotent migration:** `POST /api/import` derives deterministic per-user UUIDv5 habit IDs from local IDs and uses `ON CONFLICT DO NOTHING`, so retrying or re-importing local data never creates duplicate habits or completions.
   - **Device-local theme:** `timezone` and `seen_unlocks` sync via `PATCH /api/me`, while `theme` remains device-local (`sproutine:theme`) so dark mode applies synchronously before hydration without extra network calls.

7. **PWA, Reminders, and Garden Sharing:**
   - **PWA Offline Scope:** `public/sw.js` precaches the static app shell and serves network-first navigations with offline cache fallback for local mode, while explicitly bypassing `/api/*`, `/g/*`, and `/share/*` so authenticated or dynamic responses are never cached stale.
   - **Best-Effort Reminders:** Reminder schedules live in device-local `localStorage` (`sproutine:reminder`), because Notification permissions are device/browser-scoped. `ReminderWatcher` checks pending scheduled habits while Sproutine is open and fires at most once per local date.
   - **Public Garden Privacy & OG Cards:** `users.is_public` defaults to `false`. Enabling it generates or validates a unique lowercase `public_slug` (blocking reserved route names). `GET /api/public/gardens/{slug}` returns only active non-archived habits and their completions—never exposing `email`, `user_id`, or archived habits. Both `/share/card` (stateless PNG export for all users) and `/g/[slug]/opengraph-image` reuse `next/og` (`ImageResponse`) and pure `src/lib/domain/` calculations.
