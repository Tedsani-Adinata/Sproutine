# Architecture

Sproutine follows **Clean Architecture** across both the TypeScript/Next.js frontend and the Rust/Axum backend: pure **domain** rules sit at the center, **application** use cases coordinate workflows through **ports**, concrete **infrastructure** adapters implement IO and persistence, **presentation** renders UI/HTTP responses, and explicit **composition** roots wire concrete dependencies.

## Dependency Direction

```text
Presentation (src/app/, src/presentation/, backend/src/routes/)
        │
        ▼
Application (src/application/, backend/src/application/)  ◀──  Infrastructure
        │         ▲                                              (src/infrastructure/,
        ▼         │ implements ports                              backend/src/infrastructure/)
Domain (src/domain/, backend/src/domain/)

Composition Roots (explicit wiring exceptions):
- Frontend: src/composition/ (SproutineProvider.tsx, download.ts, garden-card.ts,
            public-garden.ts, reminders.ts)
- Backend:  backend/src/state.rs, backend/src/auth.rs, backend/src/main.rs, backend/src/lib.rs
```

- **Domain** has zero dependencies on frameworks, IO, persistence, visual SVG parameters, or application/adapter code.
- **Application** depends only on **Domain**, neutral `src/shared/date`, and its own **ports**; it never imports React, Next.js, browser globals, SQLx, Axum, concrete adapters, or composition roots.
- **Infrastructure** implements application ports (localStorage, HTTP fetch, Browser Notification API, DOM download, PostgreSQL via SQLx, Argon2/SHA-256 cryptography, rate limiting) without owning core business rules.
- **Presentation** consumes application contracts, domain derivations, and wired composition facades; only documented composition roots instantiate and inject concrete adapters.

## Folder Structure

```text
docs/
  ARCHITECTURE.md      This architecture guide
public/
  sw.js                Offline-capable Service Worker for local mode (never caches /api/*)
  icons/               PWA icons (SVG, 192px, 512px, maskable, Apple touch icon)
src/
  app/                 Next.js App Router routes (framework-required: /, /habits, /collection, /stats, /settings, /g/[slug], /share/card, /manifest.webmanifest)
  domain/              Pure TypeScript domain rules (no React, no Next.js, no browser globals, no Date.now())
    types.ts           Core domain entities and value objects (Habit, Completion, PlantSpecies, Settings, StoredData)
    plants.ts          Pure species catalog (PlantId, rarity, unlockRequirement; no visual config)
    plant-id-schema.ts Shared PlantId Zod enum derived from domain PLANT_IDS
    habits.ts          Habit creation, edit, archive, completion mutation, and settings normalization rules
    schedule.ts        Schedule matching, backfill window, and completion validation rules
    streak.ts          Current and longest streak calculation
    growth.ts          Growth points and rarity-scaled growth stages
    condition.ts       Missed scheduled days and healthy/thirsty/wilted conditions
    unlocks.ts         Global unlock stats, unlock progress, selectable plants, and unseen unlocks
    stats.ts           Completion rates, streak summary, and 12-month heatmap computation
    reminders.ts       Pure reminder time evaluation, pending habit count, and save-state rules
    public-slug.ts     Public garden slug validation
  application/         Framework-agnostic use cases, session orchestration, and ports
    habits.ts          Local habit CRUD, completion, settings, backup/import/reset use cases
    habit-session.ts   Headless session controller (bootstrap, local/cloud mode, auth transitions, migration, logout, retry, epoch & ordering guards)
    reminders.ts       Reminder check/dispatch, preference saving, and test notification use cases
    garden-card.ts     Garden card payload builder, schemas, exporter use case, and ports
    public-garden.ts   Public garden lookup use case and reader contract
    ports/
      habit-repository.ts  LocalHabitStore persistence port & HabitRepository / CloudHabitRepository ports
      account-gateway.ts   Account operations & unauthorized classification port
      reminders.ts         ReminderSettingsStore, ReminderClock, and NotificationGateway ports
  infrastructure/      All concrete IO, persistence, and browser adapters
    storage/
      schema.ts            Zod schemas and schemaVersion migration pipeline
      local-repository.ts  LocalStorageHabitStore (localStorage persistence & schema migration only)
      api-repository.ts    ApiHabitRepository (/api/* HTTP client for cloud mode; server enforces backend write rules)
      auth-client.ts       Typed cookie-authenticated auth & import HTTP client
    browser/
      download.ts          Browser DOM text & Blob file download adapter
      reminders.ts         localStorage reminder store, Browser Notification/SW gateway, clock & external-store listeners
    http/
      garden-card.ts       HTTP /share/card PNG renderer adapter and browser Blob download binding
      public-garden.ts     Backend HTTP fetch and response validation adapter
  presentation/        All React UI components, feature views, visuals, and copy
    components/        Reusable accessible UI primitives (Button, Modal, ConfirmDialog, AppShell, PwaRegistrar)
    features/
      garden/          Parametric <Plant /> SVG component, plant-visuals.ts (SVG visual config by PlantId), <Garden /> grid
      habits/          SproutineContextProvider (React adapter), DailyChecklist, HabitForm, OnboardingEmptyState
      collection/      <PlantCollection /> catalog and <UnlockCelebrationModal />
      stats/           <StatsOverview /> and 12-month <ContributionHeatmap />
      reminders/       <ReminderWatcher /> and <ReminderSettingsSection /> (browser lifecycle + UI)
      share/           <ShareGardenSection /> and next/og garden card JSX renderer (garden-card.tsx)
    i18n/
      en.ts            Separated English UI strings & PLANT_NAMES display labels
  composition/         Explicit composition roots wiring concrete adapters to application contracts
    SproutineProvider.tsx  React composition root wiring local/cloud repositories & AccountGateway
    download.ts            Wired text backup download helper for presentation components
    garden-card.ts         Wired default HTTP + Blob garden card exporter
    public-garden.ts       Wired public garden lookup + React cache
    reminders.ts           Wired browser reminder store, notification gateway, and system clock
  shared/
    date.ts            Neutral timezone-aware LocalDate utilities
  architecture-boundaries.test.ts  Automated frontend AST + Rust layer boundary assertions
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
    state.rs           Composition root: AppState, Clock, repository wiring, SQLx error mapping
    auth.rs            HTTP session cookie helpers & Axum AuthUser extractor
    write_rules.rs     Compatibility export for domain write rules
    rate_limit.rs      Compatibility export for the infrastructure rate limiter
    error.rs           Structured JSON error mapping
    models.rs          Compatibility export for application DTOs and database rows
    domain/            Pure schedule, date, slug, and write-time rules (no SQLx, no Axum)
    application/       Use cases, policies, DTOs, and repository/crypto/session traits
      auth.rs          Registration, login, public settings policy, AccountRepository & AuthCrypto traits
      session.rs       Session token preparation, TTL expiry policy, SessionStore trait
      import.rs        Import validation, deterministic ID mapping & orphan-completion planner (`plan_import`), ImportRepository trait
      habits.rs        Habit CRUD use cases and HabitRepository trait
      completions.rs   Completion list/mutation use cases and CompletionRepository trait
      public_garden.rs Public garden lookup use case and PublicGardenReader trait
      models.rs        Application DTOs (UserDto, HabitDto, CompletionDto)
    infrastructure/    PostgreSQL repositories (SQLx transactions & locking), Argon2/SHA-256 crypto, rate limiter
    routes/            Thin Axum HTTP handlers mapping requests/responses and errors
  tests/
    write_rules_fixture.rs       Verifies shared/fixtures/write-rules.json in Rust
    architecture_boundaries.rs   Verifies Rust domain/application layer boundaries
    api_integration.rs           #[sqlx::test] PostgreSQL integration & rollback tests
tests/
  e2e/                 Playwright end-to-end tests (local + full-stack sync)
```

## Layer Responsibilities & Architectural Boundaries

1. **Automated Boundary Enforcement (`eslint.config.mjs`, `src/architecture-boundaries.test.ts`, `backend/tests/architecture_boundaries.rs`):**
   - **ESLint** restricts `src/domain/**` and `src/application/**` from importing React, Next.js, browser globals (`window`, `document`, `localStorage`, `navigator`, `Notification`, `fetch`), concrete adapters, presentation modules, or composition roots—covering `@/` aliases, relative paths, and re-exports.
   - **ESLint** restricts `src/presentation/**` and `src/app/**` from importing `src/infrastructure/**` directly, keeps `src/shared/**` neutral, blocks direct `fetch` in `ShareGardenSection.tsx`, blocks direct `localStorage`/`Notification` in Reminder UI components, and prevents `local-repository.ts` from importing habit/schedule/unlock business rule calculators.
   - **Vitest TypeScript AST boundary analyzer** (`src/architecture-boundaries.test.ts`) parses TypeScript/TSX modules with the TypeScript compiler API and traces export origins across aliases, relative paths, named/aliased re-exports, `export *`, indirect local pass-throughs, multi-file barrel chains, and cyclic re-export graphs (cycle-safe without hanging):
     - UI importing a concrete adapter directly or via any re-export chain (even through a composition root) is rejected.
     - Explicitly allowlisted composition roots in `src/composition/` wiring adapters into use cases or application-port instances remain allowed, and UI importing those wired use cases/contracts is allowed without banning legitimate transitive infrastructure dependencies.
     - Unlisted files attempting to wire adapters directly are rejected.
     - Also scans Rust `backend/src/domain/` and `backend/src/application/` for framework/adapter leakage.
   - **Cargo** (`backend/tests/architecture_boundaries.rs`) verifies in `cargo test` that `backend/src/domain/` and `backend/src/application/` never reference `sqlx`, `axum`, `axum_extra`, `tower`, `argon2`, `sha2`, `crate::infrastructure`, `crate::routes`, `crate::state`, `crate::auth`, `crate::error`, `crate::config`, `crate::rate_limit`, or `crate::models`, and that `infrastructure/account.rs` does not issue or hash session tokens directly.

2. **Pure Domain Layer (`src/domain/`):**
   - Contains plant species IDs, rarities, and unlock thresholds (`plants.ts`, `unlocks.ts`), separated cleanly from SVG colors and shapes (`src/presentation/features/garden/plant-visuals.ts`) and display labels (`src/presentation/i18n/en.ts`), linked strictly by `PlantId`.
   - Every time-sensitive function accepts `today: LocalDate` or `now: Date` explicitly (no `new Date()` or `Date.now()`).
   - Streaks, growth points, growth stages, plant conditions, and unlocks are always derived from raw `Habit` and `Completion` records—never persisted as mutable counters.
   - **Clarified domain rules:**
     - **Never-completed wilt window:** `missedScheduledDays` counts scheduled days inclusively from `startDate` through `yesterday` (`today` is never counted as missed).
     - **Retroactive schedule edits:** Only completions falling on currently scheduled days (`>= startDate` and `<= today`) contribute to streaks and growth points; all historical completions continue to count toward global `totalCompletions`.
     - **Archived habits:** Archiving sets `archivedAt` while retaining completions and global unlock progress.
     - **Retaining current plant on edit:** When editing an active habit, its existing `plantId` remains selectable even if global unlock stats temporarily dropped below that species' threshold.

3. **Frontend Application & Persistence Boundaries:**
   - **Habit use cases (`src/application/habits.ts`):** Orchestrates local create/update/archive habit, completion mutations, settings updates, export/import, and reset against the persistence-only `LocalHabitStore` port (`LocalStorageHabitStore` in `src/infrastructure/storage/local-repository.ts`). In cloud mode, `ApiHabitRepository` sends writes directly to `/api/*` so the Rust backend remains the authoritative validator.
   - **Account & sync session controller (`src/application/habit-session.ts`):** Headless state machine owning bootstrap, local/cloud mode switching, login/register transitions, migration decisions, logout, retry sync, 401 session-expiry fallback, and `sessionEpoch`/`loadSeq` guards against stale async responses. `SproutineContextProvider` adapts this controller to React (`useSyncExternalStore`, clock ticks, theme DOM sync, reaction timers) while `src/composition/SproutineProvider.tsx` wires concrete adapters.
   - **Reminders (`src/domain/reminders.ts`, `src/application/reminders.ts`, `src/infrastructure/browser/reminders.ts`, `src/composition/reminders.ts`):** Pure time/eligibility checks live in domain; check-send-record coordination lives in application via injectable `ReminderSettingsStore` (`load`, `save`, `getSnapshot`, `getServerSnapshot`, `subscribe`), `ReminderClock`, and `NotificationGateway` (`getPermission`, `getServerPermission`, `subscribePermission`, `requestPermission`, `send`) ports (`lastNotifiedDate` is persisted only when delivery succeeds). Concrete `localStorage` + Notification/ServiceWorker adapters live in infrastructure and are wired behind application ports in `src/composition/reminders.ts` (without re-exporting adapter functions). `ReminderSettingsSection` and `ReminderWatcher` consume only the injected ports—never accessing `localStorage` or `Notification` directly—keeping SSR safe without `window`/`localStorage` and keeping timer, `visibilitychange`, and permission UI in React.
   - **Garden card export (`src/application/garden-card.ts`, `src/infrastructure/http/garden-card.ts`, `src/composition/garden-card.ts`):** `ShareGardenSection` delegates card payload construction, `POST /share/card` rendering, and Blob download through the `GardenCardExporter` port without calling `fetch` or DOM download APIs directly.

4. **Rust Backend Boundaries & Cross-Language Contract (`backend/` & `shared/fixtures/`):**
   - **Same-origin API proxy:** `next.config.ts` rewrites `/api/:path*` to `BACKEND_API_URL` so `HttpOnly; SameSite=Lax` session cookies work without cross-site CORS or `localStorage` tokens.
   - **No domain duplication:** Streaks, growth points, stages, wilt conditions, and unlocks remain exclusively in `src/domain/` (TypeScript). The Rust backend enforces write-time rules (`backend/src/domain/write_rules.rs`) validated against `shared/fixtures/write-rules.json` in both Vitest and Cargo.
   - **Import planning vs SQL execution:** `backend/src/application/import.rs` validates payloads and plans habit ID mapping (`resolve_import_habit_id` / `plan_import`: preserving user-owned cloud UUIDv4s on re-import, deterministically scoping other IDs per user with UUIDv5, and dropping orphan completions). `PgImportRepository` executes the plan, `FOR UPDATE` locking, `ON CONFLICT DO NOTHING` inserts, and user update inside a single PostgreSQL transaction.
   - **Registration & session issuance:** `backend/src/application/session.rs` owns token preparation and TTL expiry (`prepare_session`, `session_expires_at`, `issue_session`), delegating cryptographic generation/hashing to the `AuthCrypto` port (`ArgonAuthCrypto`). `register_account` passes the session-preparation policy into `AccountRepository::register` so `PgAccountRepository` inserts the user and session atomically in one transaction (rolling back the user on session insert failure and preserving duplicate-email `409` handling before session issuance).
   - **Application-level isolation & hardening:** Every habit, completion, and import SQL query scopes explicitly by `user_id` derived from `AuthUser` (`404` on foreign IDs). Raw 256-bit CSPRNG session tokens live only in `HttpOnly` cookies while PostgreSQL stores SHA-256 hashes; auth and public garden routes enforce sliding-window rate limiting (`429`).

5. **PWA, Reminders, and Public Garden Privacy:**
   - **PWA Offline Scope:** `public/sw.js` precaches the static app shell for local mode while bypassing `/api/*`, `/g/*`, and `/share/*`.
   - **Public Garden Privacy & OG Cards:** `users.is_public` defaults to `false`. `GET /api/public/gardens/{slug}` returns only active non-archived habits and completions—never exposing `email`, `user_id`, or archived habits. Both `/share/card` and `/g/[slug]/opengraph-image` reuse `next/og` (`ImageResponse`) and pure `src/domain/` calculations.
