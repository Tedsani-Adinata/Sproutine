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
  <p>
    A habit tracker that grows plants from your daily check-ins. It starts privately in your
    browser with no account, and supports optional sync through a Rust and PostgreSQL backend.
  </p>

  <p>
    <a href="https://github.com/Tedsani-Adinata/Sproutine/actions/workflows/ci.yml">
      <img
        src="https://github.com/Tedsani-Adinata/Sproutine/actions/workflows/ci.yml/badge.svg"
        alt="CI status"
      />
    </a>
    <img
      src="https://img.shields.io/badge/Next.js-16%20%2B%20React%2019-1f2937?logo=nextdotjs&logoColor=white"
      alt="Next.js 16 and React 19"
    />
    <img
      src="https://img.shields.io/badge/Backend-Rust%20%2B%20Axum-8d6548?logo=rust&logoColor=white"
      alt="Rust and Axum backend"
    />
    <img
      src="https://img.shields.io/badge/PWA-Offline%20Local%20Mode-2d643b"
      alt="Offline PWA support"
    />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-4a8c57" alt="MIT License" />
    </a>
  </p>
</div>

## What it does

- Track daily or weekday habits with yesterday backfill, streaks, and a 12-month heatmap.
- Grow eight plant species through four stages; missed days wilt a plant instead of killing it, and one check-in revives it.
- Work offline in local browser storage, set reminders while the app is open, export PNG garden cards, and back up data as JSON.
- Optionally create an account to sync across devices and share a read-only public garden link.

## Run locally

Local browser mode needs Node.js 22+ and pnpm 12, with no database required:

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional account sync

Install Rust and PostgreSQL 17. Copy [`.env.example`](.env.example) to `.env.local` and `backend/.env`, set `DATABASE_URL` in `backend/.env`, and start the API in a second terminal:

```bash
cd backend
cargo run
```

Next.js proxies `/api/*` requests to `BACKEND_API_URL` (default `http://127.0.0.1:8080`), and the Rust server runs database migrations at startup.

## Architecture

Frontend code is split into Clean Architecture layers under `src/` (`domain`, `application`, `infrastructure`, `composition`, `presentation`, `app`, `shared`), with the Rust API under `backend/src/`, cross-language fixtures in `shared/fixtures/`, and Playwright tests in `tests/e2e/`. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design and boundary rules.

## Verify

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Run `cargo test` inside `backend/` for Rust tests (integration tests require PostgreSQL via `DATABASE_URL`), or `pnpm test:e2e` for browser tests.

## License

Released under the [MIT License](LICENSE).
