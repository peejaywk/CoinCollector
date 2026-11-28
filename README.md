# CoinCollector

A private catalogue of one collector's coins: what they own, what condition it's in, where it's kept, and which coins they're still missing. See [`GLOSSARY.md`](GLOSSARY.md) for the domain language and [`docs/adr/`](docs/adr/) for the decisions behind the design.

It is one Next.js app (UI and API together) plus Postgres.

## Developing with DevPod

The dev container is defined in [`.devcontainer/`](.devcontainer/): a Compose project with a `workspace` container and a `postgres` service. The base images are multi-arch, so it runs the same on macOS (arm64) and Linux (amd64). Tool versions (Node, pnpm) are pinned in [`mise.toml`](mise.toml), as in `home-cluster`.

### Prerequisites

- [DevPod](https://devpod.sh/docs/getting-started/install) (CLI or desktop app)
- A Docker provider for DevPod: Docker Desktop or OrbStack on macOS, Docker Engine on Linux

```bash
devpod provider add docker
```

### Start the environment

From the repo root:

```bash
devpod up . --ide none
```

Use `--ide vscode` (or `openvscode`, `cursor`, …) to open an editor instead. The first start builds the workspace image, then runs [`scripts/setup`](scripts/setup), which installs the pinned tools with mise, installs dependencies and applies the database migrations. Later starts reuse the container.

Open a shell in it:

```bash
devpod ssh coincollector
```

Inside the container, `DATABASE_URL` and `TEST_DATABASE_URL` already point at the `postgres` service.

### Day-to-day commands

Run these inside the dev container, from `/workspaces/CoinCollector`:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the app with hot reload on port 3000 (DevPod forwards it to `http://localhost:3000`) |
| `pnpm db:migrate` | Applies schema migrations. The Kubernetes migration Job runs this same command |
| `pnpm db:generate --name <change>` | Generates a new SQL migration in `drizzle/` after editing `src/db/schema.ts` |
| `pnpm test` | Runs the API tests against the real Postgres service |
| `pnpm test:watch` | Runs the tests in watch mode |
| `pnpm lint` / `pnpm typecheck` | ESLint and TypeScript checks |
| `pnpm build` | Production build |

### Stop or reset

```bash
devpod stop coincollector
```

```bash
devpod delete coincollector
```

`devpod delete` removes the container and its volumes, including the development database.

## Health endpoints

- `GET /api/health/live` — liveness: the process is serving requests. It doesn't touch the database.
- `GET /api/health/ready` — readiness: returns `503` when the database is unreachable.

## Tests

Tests go through the app's HTTP API ([`tests/support/api.ts`](tests/support/api.ts) sends real `Request`s to the route handlers) and run against a real Postgres. Before the run, a template database is migrated once. Each test then gets its own fresh copy of it, so tests never see each other's data. Assert on API responses and later reads, never on database rows.
