<p align="center"><img src="public/icons/icon.svg" alt="Sproutine plant icon" width="88" /></p>

# Sproutine

**Build habits. Grow a garden.** Sproutine turns everyday check-ins into plants that grow with your consistency. Start privately in your browser; add an account when you want to sync across devices.

[![CI](https://github.com/Tedsani-Adinata/Sproutine/actions/workflows/ci.yml/badge.svg)](https://github.com/Tedsani-Adinata/Sproutine/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-111827?logo=nextdotjs)
![Rust API](https://img.shields.io/badge/API-Rust%20%2B%20Axum-9b5b42?logo=rust)
![PWA](https://img.shields.io/badge/PWA-offline%20ready-2d7d46)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## What you can do

- Track daily or weekly habits, streaks, and a year of activity.
- Grow eight collectible plants and see your garden change over time.
- Use local mode offline, set reminders while the app is open, and export your data.
- Optionally create an account to sync and share a public garden link.

## Run locally

You need **Node.js 22+** and **pnpm 12**. Local mode works without a database or backend.

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional account sync

Install Rust and PostgreSQL 17. Copy `.env.example` to `.env.local` and `backend/.env`, then set `DATABASE_URL` in `backend/.env` for your database. The frontend sends `/api/*` requests to `BACKEND_API_URL` (default `http://127.0.0.1:8080`). In another terminal:

```bash
cd backend
cargo run
```

The backend runs its database migrations at startup.

## Project map

| Path                                               | Role                                                   |
| -------------------------------------------------- | ------------------------------------------------------ |
| `src/domain/`                                      | Pure habit, growth, streak, unlock, and reminder rules |
| `src/application/`                                 | Use cases, session workflows, and service ports        |
| `src/infrastructure/`                              | Storage, browser, and HTTP adapters                    |
| `src/composition/`                                 | Explicit dependency wiring and provider facades        |
| `src/app/`, `src/presentation/`                    | Next.js routes, UI components, features, and copy      |
| `src/shared/`                                      | Neutral timezone-aware LocalDate utilities             |
| `backend/src/{domain,application,infrastructure}/` | Rust rules, use cases, and PostgreSQL adapters         |
| `backend/migrations/`, `backend/tests/`            | Database migrations and backend tests                  |
| `shared/fixtures/`, `tests/e2e/`                   | Shared rules and browser tests                         |

See [the architecture guide](docs/ARCHITECTURE.md) for the full design.

## Verify

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Run `cargo test` from `backend/` for Rust tests; database integration tests need PostgreSQL.

[MIT licensed](LICENSE).
