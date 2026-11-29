# CoinCollector

A private catalogue of one collector's coins: what they own, what condition it's in, where it's kept, and which coins they're still missing. See [`GLOSSARY.md`](GLOSSARY.md) for the domain language and [`docs/adr/`](docs/adr/) for the decisions behind the design.

It is one Next.js app (UI and API together) plus Postgres.

## Developing with DevPod

The dev container is defined in [`.devcontainer/`](.devcontainer/): a Compose project with a `workspace` container and a `postgres` service. The base images are multi-arch, so it runs the same on macOS (arm64) and Linux (amd64). Tool versions (Node, pnpm, gitleaks, Trivy, kind, kubectl, Kustomize, kubeconform, the Docker CLI, cosign, syft, the Flux CLI) are pinned in [`mise.toml`](mise.toml), as in `home-cluster`, and baked into the image.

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
| `scripts/validate-manifests` | Renders `deploy/` with Kustomize and validates it with kubeconform, as CI does |
| `scripts/verify-release <version>` | Verifies a published release's signatures, SBOMs and pinned image (see [Verifying a release](#verifying-a-release)) |
| `docker build -t coincollector:ci . && scripts/kind-smoke-test` | Deploys `deploy/kind` to a throwaway kind cluster and checks the app is healthy, as CI does |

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
- **Validate manifests**: renders [`deploy/`](deploy/) and validates it against the Kubernetes schemas with kubeconform in strict mode (unknown fields fail), plus a self-check that it rejects a broken manifest
- **Deploy to kind**: deploys [`deploy/kind`](deploy/kind/) to a throwaway kind cluster with the PR's image, and fails unless the migration Job completes, the app rolls out and `/api/health/ready` reports `ok`

[`pr-title.yml`](.github/workflows/pr-title.yml) checks that the PR title is a [Conventional Commit](https://www.conventionalcommits.org/) (`feat: …`, `fix(api)!: …`), because PRs are squash-merged with their title as the commit message and release-please reads those commits. [`release-dry-run.yml`](.github/workflows/release-dry-run.yml) runs the whole release pipeline for PRs that change it, against throwaway `-dryrun` repositories on GHCR.

## Releases

[`release.yml`](.github/workflows/release.yml) runs [release-please](https://github.com/googleapis/release-please) on every push to `main`. It keeps one release PR open with the next version and the changelog, worked out from the Conventional Commits since the last release (`fix` bumps the patch version, `feat` the minor, `!` the major; before 1.0.0 a breaking change bumps the minor). The release PR also bumps the image tag in [`deploy/base/kustomization.yaml`](deploy/base/kustomization.yaml).

Merging the release PR tags `vX.Y.Z`, creates the GitHub release and runs [`publish.yml`](.github/workflows/publish.yml), which publishes:

- **The image** `ghcr.io/peejaywk/coincollector:X.Y.Z`: one multi-arch image, built natively on amd64 and arm64 runners. It's signed with [cosign](https://docs.sigstore.dev/cosign/) keylessly (the certificate names the workflow, and the signature is recorded in the public Rekor log), and an SPDX SBOM per architecture, generated with syft, is attested to it. The SBOMs are also attached to the GitHub release.
- **The Kustomize base** `oci://ghcr.io/peejaywk/coincollector-manifests:X.Y.Z`: `deploy/base` with the image pinned to `coincollector:X.Y.Z@sha256:<digest>`, pushed with `flux push artifact` ([ADR 0004](docs/adr/0004-manifests-shipped-as-oci-artifacts.md)) and signed the same way.

The workflow then verifies both from the registry, as described below, and fails the release if anything doesn't check out.

### Verifying a release

A release is genuine if its signatures were made by `publish.yml` running on `main` of this repository. With [cosign](https://docs.sigstore.dev/cosign/system_config/installation/) 2 or later (replace `0.1.0` with the version):

```bash
cosign verify ghcr.io/peejaywk/coincollector:0.1.0 \
  --certificate-identity https://github.com/peejaywk/CoinCollector/.github/workflows/publish.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

```bash
cosign verify ghcr.io/peejaywk/coincollector-manifests:0.1.0 \
  --certificate-identity https://github.com/peejaywk/CoinCollector/.github/workflows/publish.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

The SBOMs (one per architecture) are signed attestations on the image:

```bash
cosign verify-attestation --type spdxjson ghcr.io/peejaywk/coincollector:0.1.0 \
  --certificate-identity https://github.com/peejaywk/CoinCollector/.github/workflows/publish.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  | jq -r '.payload | @base64d | fromjson | .predicate.name'
```

[`scripts/verify-release`](scripts/verify-release) checks the whole chain, the way `home-cluster` consumes a release: the manifests artifact is signed, it pins the image to `X.Y.Z@<digest>`, the `X.Y.Z` tag resolves to that digest, the image is signed, and it has a signed SBOM for each architecture. It needs cosign, flux, kustomize and jq, so run it in the dev container:

```bash
scripts/verify-release 0.1.0
```

If the GHCR packages are private, log in first with `cosign login ghcr.io -u <user>` and a token with `read:packages`.

In `home-cluster`, Flux can enforce the same check before it applies a release, with `spec.verify` on the `OCIRepository`:

```yaml
verify:
  provider: cosign
  matchOIDCIdentity:
    - issuer: ^https://token\.actions\.githubusercontent\.com$
      subject: ^https://github\.com/peejaywk/CoinCollector/\.github/workflows/publish\.yml@refs/heads/main$
```

## Kubernetes manifests

[`deploy/base`](deploy/base/) is the Kustomize base that `home-cluster` deploys ([ADR 0004](docs/adr/0004-manifests-shipped-as-oci-artifacts.md)): the `coincollector` namespace, a Deployment, a Service on port 3000 and the migration Job. Everything runs as the image's non-root `node` user with a read-only root filesystem, no privilege escalation and all capabilities dropped, and has resource requests and limits. The image tag is pinned in `kustomization.yaml`; release-please bumps it with each release.

- **Image**: the base runs `ghcr.io/peejaywk/coincollector` at the tag in `kustomization.yaml`. In the published artifact, it's also pinned to the release's digest.
- **Database**: the base expects the Secret CloudNativePG generates for a cluster named `coincollector-db`: `coincollector-db-app`, with the connection string under `uri`. `home-cluster` provides the cluster.
- **Migrations** ([ADR 0003](docs/adr/0003-one-nextjs-app-not-microservices.md)): the `coincollector-migrate` Job runs `node src/db/migrate.ts`. The app's pods start with an init container, `node src/db/migrate.ts --wait`, that waits until every migration in their image has been applied, so they never serve against an old schema. The Job carries Flux's `force` annotation, so Flux recreates it (and reruns the migrations) when a release changes the image.
- **[`deploy/kind`](deploy/kind/)**: the base plus a disposable Postgres in an emptyDir and the PR's `coincollector:ci` image. CI's smoke test uses it; it's never deployed anywhere real, so its credentials are throwaway test values.

## Health endpoints

- `GET /api/health/live` — liveness: the process is serving requests. It doesn't touch the database.
- `GET /api/health/ready` — readiness: returns `503` when the database is unreachable.

## Catalogue API

The catalogue holds **Types** and their **Issues** (see [`GLOSSARY.md`](GLOSSARY.md)). For now they're entered by hand, so their **Origin** is `hand_entered`; Numista import fills the N#, Numista issue ids, image credits and last-refreshed time later. The UI at `/catalogue` browses by issuer, then Type, then Issue.

| Request | What it does |
| --- | --- |
| `GET /api/issuers` | Issuers with how many Types each has |
| `GET /api/types?issuer=…` | Types, optionally one issuer's, each with its Issue count |
| `POST /api/types` | Creates a Type (issuer and title required) |
| `GET` / `PATCH` / `DELETE /api/types/:id` | Reads a Type with its Issues, edits some of its fields, or deletes it with its Issues |
| `POST /api/types/:id/issues` | Adds an Issue: `year` when dated, `yearFrom` and `yearTo` when undated |
| `GET` / `PATCH` / `DELETE /api/issues/:id` | Reads an Issue with its Type, edits it, or deletes it |

## Tests

Tests go through the app's HTTP API ([`tests/support/api.ts`](tests/support/api.ts) sends real `Request`s to the route handlers) and run against a real Postgres. Before the run, a template database is migrated once. Each test then gets its own fresh copy of it, so tests never see each other's data. Assert on API responses and later reads, never on database rows.
