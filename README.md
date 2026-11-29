# CoinCollector

A private catalogue of one collector's coins: what they own, what condition it's in, where it's kept, and which coins they're still missing. See [`GLOSSARY.md`](GLOSSARY.md) for the domain language and [`docs/adr/`](docs/adr/) for the decisions behind the design.

It is one Next.js app (UI and API together) plus Postgres.

## Developing with DevPod

The dev container is defined in [`.devcontainer/`](.devcontainer/): a Compose project with a `workspace` container and a `postgres` service. The base images are multi-arch, so it runs the same on macOS (arm64) and Linux (amd64). Tool versions (Node, pnpm, gitleaks, Trivy) are pinned in [`mise.toml`](mise.toml), as in `home-cluster`, and baked into the image.

The workspace image is prebuilt and published to GHCR as `ghcr.io/peejaywk/coincollector-devcontainer`, so DevPod pulls it instead of building it. If it can't be pulled, Compose builds it from [`.devcontainer/Dockerfile`](.devcontainer/Dockerfile) instead. CI runs its checks inside the same image.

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

Use `--ide vscode` (or `openvscode`, `cursor`, …) to open an editor instead. The first start pulls the workspace image, then runs [`scripts/setup`](scripts/setup), which installs the pinned tools with mise, installs dependencies and applies the database migrations. Later starts reuse the container.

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
| `gitleaks git .` | Scans the git history for secrets, as CI does |
| `docker build -t coincollector .` | Builds the production image (uses Docker-in-Docker) |
| `trivy image --severity HIGH,CRITICAL --ignore-unfixed coincollector` | Scans that image, as CI does |

### Changing the dev container

Edit `.devcontainer/Dockerfile` or `mise.toml`, then rebuild locally with `devpod up . --recreate` (Compose builds it from the Dockerfile, since the new definition isn't published yet). CI publishes a new image for the PR, tagged with a hash of the definition, and tags it `latest` once it's merged to `main`.

### Stop or reset

```bash
devpod stop coincollector
```

```bash
devpod delete coincollector
```

`devpod delete` removes the container and its volumes, including the development database.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every PR and on `main`:

- **Dev container image**: publishes a new dev container image when `.devcontainer/Dockerfile` or `mise.toml` changed ([`devcontainer-image.yml`](.github/workflows/devcontainer-image.yml), amd64 and arm64 built natively)
- **Lint, typecheck and test**: inside that image, with a Postgres service
- **Secret scan**: gitleaks over the full git history, plus a self-check that it catches a planted fake secret
- **Build and scan production image**: builds the root [`Dockerfile`](Dockerfile) and fails on high or critical vulnerabilities that have a fix available

## Health endpoints

- `GET /api/health/live` — liveness: the process is serving requests. It doesn't touch the database.
- `GET /api/health/ready` — readiness: returns `503` when the database is unreachable.

## Tests

Tests go through the app's HTTP API ([`tests/support/api.ts`](tests/support/api.ts) sends real `Request`s to the route handlers) and run against a real Postgres. Before the run, a template database is migrated once. Each test then gets its own fresh copy of it, so tests never see each other's data. Assert on API responses and later reads, never on database rows.
