<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sproutine-mark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/sproutine-mark-light.svg" />
    <img
      src="docs/assets/sproutine-mark-light.svg"
      alt="Sproutine potted sunflower emblem"
      width="104"
      height="104"
    />
  </picture>
  <h1>Sproutine</h1>
  <p><strong>Every habit you keep waters your garden.</strong></p>
  <p>
    A calm habit tracker that grows plants from your daily check-ins.<br />
    Runs privately in your browser by default, with optional account sync when you want multiple devices.
  </p>

  <p>
    <a href="https://github.com/Tedsani-Adinata/Sproutine/actions/workflows/ci.yml">
      <img src="https://github.com/Tedsani-Adinata/Sproutine/actions/workflows/ci.yml/badge.svg" alt="CI status" />
    </a>
    <img src="https://img.shields.io/badge/Next.js-16%20%2B%20React%2019-1f2937?logo=nextdotjs&logoColor=white" alt="Next.js 16 and React 19" />
    <img src="https://img.shields.io/badge/Backend-Rust%20%2B%20Axum-8d6548?logo=rust&logoColor=white" alt="Rust and Axum backend" />
    <img src="https://img.shields.io/badge/PWA-Offline%20Local%20Mode-2d643b" alt="Offline PWA support" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-4a8c57" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="#local-vs-account-sync">Modes</a> ·
    <a href="#how-the-garden-grows">How the garden grows</a> ·
    <a href="#run-locally">Run locally</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#verification">Verification</a>
  </p>
</div>

---

## Local vs account sync

Sproutine starts in local browser mode with no account and no backend required. If you later create an account, the app offers to import your existing browser habits and check-ins without duplicates.

| Capability                                   | Local mode (default)            | Account sync (optional)                      |
| -------------------------------------------- | ------------------------------- | -------------------------------------------- |
| Habits, streaks, and 12-month heatmap        | Saved in browser `localStorage` | Synced across devices in PostgreSQL          |
| Yesterday backfill and IANA timezone reset   | Included                        | Included                                     |
| Plant growth, gentle recovery, and 8 species | Included                        | Included                                     |
| PNG garden card export (`POST /share/card`)  | Included                        | Included                                     |
| Daily browser reminders (while app is open)  | Included                        | Included                                     |
| JSON backup export and restore               | Replaces local browser data     | Merges into account without duplicates       |
| Offline PWA support (`public/sw.js`)         | Cached app shell                | Online sync, local mode after sign-out       |
| Opt-in read-only public garden (`/g/[slug]`) | Requires account                | Custom slug, hides email and archived habits |

## How the garden grows

Sproutine pairs each habit with a plant plot and derives its state from your check-in history instead of storing mutable counters.

Each check-in on a scheduled day awards growth points based on your streak on that day: `1 pt` for days 1 to 6, `2 pts` for days 7 to 29, and `3 pts` from day 30 onward. Plants move through four stages: Seed (0 pts), Sprout (3 pts), Leafy (10 pts), and Blooming (25 pts). Rare species multiply those thresholds by `1.5x`, and Epic species multiply them by `2x`.

Missing 0 or 1 scheduled day keeps a plant Healthy. Missing 2 or 3 scheduled days turns it Thirsty, and 4 or more turns it Wilted. Plants never die: a single check-in revives a wilted plot, and archiving a habit keeps its completion history and species progress intact.

| Species        | Rarity        | Unlock requirement         |
| -------------- | ------------- | -------------------------- |
| Sunflower      | Common (`1x`) | Available from day one     |
| Daisy          | Common (`1x`) | Available from day one     |
| Lavender       | Common (`1x`) | 7-day streak on any habit  |
| Cactus         | Common (`1x`) | 30 total check-ins         |
| Rose           | Rare (`1.5x`) | 14-day streak on any habit |
| Lotus          | Rare (`1.5x`) | 30-day streak on any habit |
| Cherry Blossom | Epic (`2x`)   | 100 total check-ins        |
| Bonsai         | Epic (`2x`)   | 60-day streak on any habit |

## Run locally

### Browser-only mode

You need **Node.js 22+** and **pnpm 12**. Local mode works offline without PostgreSQL or Rust.

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional account sync

Install **Rust** and **PostgreSQL 17**. Copy [`.env.example`](.env.example) to `.env.local` and `backend/.env`, then set `DATABASE_URL` in `backend/.env` to point to your database. Next.js proxies same-origin `/api/*` requests to `BACKEND_API_URL` (default `http://127.0.0.1:8080`) so `HttpOnly` session cookies work without cross-site CORS.

In a second terminal:

```bash
cd backend
cargo run
```

The Rust server runs SQLx migrations from `backend/migrations/` automatically on startup.

<details>
<summary>Environment variables reference (.env.example)</summary>

| Variable                      | Default in `.env.example`                               | Purpose                                                            |
| ----------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ |
| `NEXT_PUBLIC_APP_URL`         | `http://localhost:3000`                                 | Public frontend origin for absolute OpenGraph image URLs           |
| `BACKEND_API_URL`             | `http://127.0.0.1:8080`                                 | Next.js rewrite target for same-origin `/api/*` requests           |
| `DATABASE_URL`                | `postgres://postgres:postgres@127.0.0.1:5432/sproutine` | PostgreSQL connection string for the Rust API                      |
| `BACKEND_BIND_ADDR`           | `127.0.0.1:8080`                                        | Bind address for the Axum HTTP server                              |
| `COOKIE_SECURE`               | `false`                                                 | Sets the `Secure` attribute on session cookies (enable over HTTPS) |
| `TRUST_PROXY`                 | `false`                                                 | Trusts reverse-proxy client IP headers for rate limiting           |
| `SESSION_TTL_DAYS`            | `30`                                                    | Session cookie and database expiry window in days                  |
| `AUTH_RATE_LIMIT_MAX`         | `20`                                                    | Maximum auth requests per sliding window                           |
| `AUTH_RATE_LIMIT_WINDOW_SECS` | `60`                                                    | Sliding rate-limit window duration in seconds                      |

</details>

## Architecture

Both the Next.js frontend and the Rust/Axum backend follow Clean Architecture: pure domain rules sit at the center, application use cases coordinate workflows through ports, infrastructure adapters handle persistence and browser or HTTP IO, and explicit composition roots wire dependencies together.

```mermaid
flowchart TB
  Composition["Composition Roots (src/composition, backend/src/state.rs)"]
  Presentation["Presentation & Routes (src/app, src/presentation, backend/src/routes)"]
  Infrastructure["Infrastructure Adapters (src/infrastructure, backend/src/infrastructure)"]
  Application["Application Use Cases & Ports (src/application, backend/src/application)"]
  Domain["Pure Domain Rules (src/domain, backend/src/domain)"]

  Presentation --> Application
  Infrastructure -->|implements ports| Application
  Application --> Domain
  Composition -.wires adapters.-> Infrastructure
  Composition -.injects ports.-> Application
  Composition -.mounts.-> Presentation
```

| Path                                               | Role                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| `src/domain/`                                      | Pure habit, schedule, growth, streak, condition, unlock, and reminder rules     |
| `src/application/`                                 | Framework-agnostic use cases, session controller, and port interfaces           |
| `src/infrastructure/`                              | `localStorage`, `/api/*`, browser notification, DOM download, and HTTP adapters |
| `src/composition/`                                 | Explicit composition roots wiring adapters into providers and facades           |
| `src/app/`, `src/presentation/`                    | Next.js App Router routes, UI components, feature views, SVG visuals, and copy  |
| `src/shared/`                                      | Neutral timezone-aware `LocalDate` utilities                                    |
| `backend/src/{domain,application,infrastructure}/` | Rust write-time rules, auth/import/habit use cases, and SQLx/Argon2 adapters    |
| `backend/migrations/`, `backend/tests/`            | PostgreSQL migrations, Rust layer boundary tests, and `#[sqlx::test]` suites    |
| `shared/fixtures/`, `tests/e2e/`                   | Cross-language write-rule fixtures and Playwright browser tests                 |

ESLint and automated boundary tests enforce these rules in [`eslint.config.mjs`](eslint.config.mjs), [`src/architecture-boundaries.test.ts`](src/architecture-boundaries.test.ts), and [`backend/tests/architecture_boundaries.rs`](backend/tests/architecture_boundaries.rs). Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design and boundary specification.

## Verification

Frontend checks (run from the repository root):

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Run `pnpm test:coverage` to verify domain coverage thresholds, and `pnpm test:e2e` for Playwright end-to-end tests once Playwright browsers are installed.

Backend checks (run from `backend/`; integration tests expect a test PostgreSQL database via `DATABASE_URL`):

```bash
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test && cargo build --release
```

## License

Sproutine is released under the [MIT License](LICENSE).
