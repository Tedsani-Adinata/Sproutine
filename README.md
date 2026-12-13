# Sproutine

Sproutine is a habit tracker that turns completed routines into a growing virtual garden. It works locally in the browser, with optional accounts and sync through a Rust API.

## Features

- Create daily or weekly habits, check in, and track streaks and progress.
- Grow and collect plants, view statistics, and switch between light and dark themes.
- Use the app offline as a PWA and set browser reminders while it is open.
- Export habit data or a garden card. Account holders can share an optional public garden link.

## Tech stack

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** Rust, Axum, SQLx, PostgreSQL
- **Tests:** Vitest, Testing Library, Playwright, Cargo

## Run locally

Requires Node.js 22+ and pnpm 12. The local browser mode does not require PostgreSQL or the backend.

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional: accounts and sync

Install Rust and PostgreSQL 17, create a `sproutine` database, and copy the example configuration:

```bash
cp .env.example .env.local
cp .env.example backend/.env
```

Adjust `DATABASE_URL` in `backend/.env` for your PostgreSQL instance. The frontend proxies `/api/*` to `BACKEND_API_URL` in `.env.local` (default: `http://127.0.0.1:8080`). Start the backend in a separate terminal; database migrations run on startup:

```bash
cd backend
cargo run
```

## Project structure

```text
src/app/          Pages and routes
src/components/   Shared UI components
src/features/     Habit, garden, statistics, reminder, and sharing features
src/lib/          Domain rules, storage, and utilities
src/data/         Plant catalog
backend/          Rust API, migrations, and backend tests
shared/           Fixtures shared by frontend and backend tests
tests/e2e/        Browser tests
public/           PWA assets and service worker
docs/             Architecture documentation
```

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for architectural boundaries.

## Checks

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Backend checks are in the [CI workflow](./.github/workflows/ci.yml). Integration tests require PostgreSQL.

## License

[MIT](./LICENSE)
