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
| `pnpm dev` | Starts the app with hot reload on port 3000 (DevPod forwards it to `http://localhost:3000`), without Cloudflare Access (see [Running without Cloudflare](#running-without-cloudflare)) |
| `pnpm db:migrate` | Applies schema migrations. The Kubernetes migration Job runs this same command |
| `pnpm db:generate --name <change>` | Generates a new SQL migration in `drizzle/` after editing `src/db/schema.ts` |
| `pnpm test` | Runs the API tests against the real Postgres service |
| `pnpm build && pnpm test:e2e` | Runs the offline browser test (Playwright) against the production build, behind a stand-in for Cloudflare Access (see [`e2e/support/stand-in.ts`](e2e/support/stand-in.ts)). The first time, install Chromium with `sudo pnpm exec playwright install-deps chromium && pnpm exec playwright install chromium` |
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
- **Offline browser test**: builds the app and runs [`e2e/`](e2e/) in Chromium, as a phone and as a desktop: it installs the app's saved copy, goes offline, checks that Items, Locations, Goals and Gaps still show with write actions disabled, and that the saved copy catches up once back online ([ADR 0009](docs/adr/0009-offline-read-from-a-saved-copy.md))
- **Secret scan**: gitleaks over the full git history, plus a self-check that it catches a planted fake secret
- **Build and scan production image**: builds the root [`Dockerfile`](Dockerfile) and fails on high or critical vulnerabilities that have a fix available
- **Validate manifests**: renders [`deploy/`](deploy/) and validates it against the Kubernetes schemas with kubeconform in strict mode (unknown fields fail), plus a self-check that it rejects a broken manifest. CRDs (the ServiceMonitor) are checked against schemas from [datreeio/CRDs-catalog](https://github.com/datreeio/CRDs-catalog), pinned to a commit in [`scripts/kubeconform-check`](scripts/kubeconform-check)
- **Deploy to kind**: deploys [`deploy/kind`](deploy/kind/) to a throwaway kind cluster with the PR's image, and fails unless the migration Job completes, the app rolls out, `/api/health/ready` on the internal port reports `ok`, the app's port answers `403` to requests without an Access token, `/metrics` on the internal port serves the app's metrics, and the app logs requests as JSON with request ids. It installs the ServiceMonitor CRD of the prometheus-operator version `home-cluster` runs, so the ServiceMonitor is checked against it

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

[`deploy/base`](deploy/base/) is the Kustomize base that `home-cluster` deploys ([ADR 0004](docs/adr/0004-manifests-shipped-as-oci-artifacts.md)): the `coincollector` namespace, a Deployment, a Service on port 3000, the migration Job, a ServiceMonitor and the Grafana dashboard (see [Observability](#observability)). Everything runs as the image's non-root `node` user with a read-only root filesystem, no privilege escalation and all capabilities dropped, and has resource requests and limits. The image tag is pinned in `kustomization.yaml`; release-please bumps it with each release.

- **Image**: the base runs `ghcr.io/peejaywk/coincollector` at the tag in `kustomization.yaml`. In the published artifact, it's also pinned to the release's digest.
- **Cloudflare Access**: the base expects a Secret named `coincollector-access`, with the keys `team-domain`, `audience` and `collector-email` (see [Access](#access)). `home-cluster` provides it. The Cloudflare Tunnel must route to the Service's `http` port (3000), never its `internal` port (3001).
- **Numista** (optional): the base reads the Numista API key from a Secret named `coincollector-numista`, key `api-key` (see [Numista](#numista)). `home-cluster` provides it. Without it the app still starts; only Numista search and import are off.
- **Photos** (optional): the base reads the photo bucket's settings from a Secret named `coincollector-photos`, keys `bucket`, `region`, `access-key-id` and `secret-access-key` (see [Item photos](#item-photos)). `home-cluster` provides the bucket and the Secret. Without it the app still starts; only photos are off.
- **Database**: the base expects the Secret CloudNativePG generates for a cluster named `coincollector-db`: `coincollector-db-app`, with the connection string under `uri`. `home-cluster` provides the cluster.
- **Migrations** ([ADR 0003](docs/adr/0003-one-nextjs-app-not-microservices.md)): the `coincollector-migrate` Job runs `node src/db/migrate.ts`. The app's pods start with an init container, `node src/db/migrate.ts --wait`, that waits until every migration in their image has been applied, so they never serve against an old schema. The Job carries Flux's `force` annotation, so Flux recreates it (and reruns the migrations) when a release changes the image.
- **Monitoring**: the ServiceMonitor needs the `monitoring.coreos.com/v1` CRD in the cluster (kube-prometheus-stack installs it). Its `release: kube-prometheus-stack` label and the dashboard ConfigMap's `grafana_dashboard: "1"` label match the chart's defaults, so `home-cluster`'s Prometheus and Grafana pick them up without any change there.
- **[`deploy/kind`](deploy/kind/)**: the base plus a disposable Postgres in an emptyDir, made-up Access settings and the PR's `coincollector:ci` image. CI's smoke test uses it; it's never deployed anywhere real, so its credentials are throwaway test values.

## Access

Only the collector can use the app. Cloudflare Access sits in front of it ([ADR 0005](docs/adr/0005-remote-access-via-cloudflare-access.md)) and adds a signed identity token, the `Cf-Access-Jwt-Assertion` header, to every request it lets through. The app's proxy ([`src/proxy.ts`](src/proxy.ts), using [`src/access/`](src/access/access.ts)) checks that token on every request to the app's port: pages, API routes, server functions and static assets. There's no path that skips it. A request gets `403` unless its token:

- is signed with one of Cloudflare's published keys for the team (`https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, fetched and cached, so key rotation needs nothing),
- was issued by the team, for the configured Access application's audience, and hasn't expired, and
- carries the collector's email. Anyone else, and service tokens, are turned away.

There's no app password. The settings come from the environment:

| Variable | Value |
| --- | --- |
| `CF_ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | The Access application's Application Audience (AUD) tag |
| `COLLECTOR_EMAIL` | The collector's identity in Cloudflare Access |

The server refuses to start when any of them is missing or invalid, and if it somehow runs without them, it rejects every request with `500`.

### Running without Cloudflare

`pnpm dev` runs without Cloudflare: [`.env.development`](.env.development) sets `CF_ACCESS_DEV_BYPASS=true`, which treats every request as the collector. Next.js loads that file only for `next dev`. Delete the line (or set the three variables above) to try the real check locally.

The bypass can't be switched on in a deployed environment:

- it works only when `NODE_ENV` is `development`, and a production build compiles `NODE_ENV` in as `production`;
- with `CF_ACCESS_DEV_BYPASS` set, the production server refuses to start, and would reject every request anyway;
- `.dockerignore` keeps `.env*` files out of the image.

## Health endpoints

Health and metrics are served on a separate **internal port**, `3001` (`INTERNAL_PORT`), without the Access check. The app's port, `3000`, doesn't serve them at all. The Cloudflare Tunnel routes only to port `3000`, so the internal port is reachable only inside the cluster: by the kubelet's probes and Prometheus. See [ADR 0007](docs/adr/0007-health-and-metrics-on-an-internal-port.md).

- `GET :3001/api/health/live` — liveness: the process is serving requests. It doesn't touch the database.
- `GET :3001/api/health/ready` — readiness: returns `503` when the database is unreachable.
- `GET :3001/metrics` — Prometheus metrics (see [Observability](#observability)).

## Observability

**Metrics** ([`src/observability/metrics.ts`](src/observability/metrics.ts)), scraped every 30 seconds through the [ServiceMonitor](deploy/base/servicemonitor.yaml):

| Metric | What it shows |
| --- | --- |
| `coincollector_http_request_duration_seconds` (histogram; `method`, `route`, `status`) | Every request on the app's port: rate (`_count`), latency (buckets) and errors (`status`). Ids in paths become `:id`; requests the Access check turns away are all `route="(refused)"` |
| `coincollector_numista_requests_total` (`operation`, `outcome`) | Calls to Numista: `ok`, `not_found`, `rate_limited` (HTTP 429), `rejected` (key turned down), `bad_response`, `timeout`, `unreachable` |
| `coincollector_numista_request_duration_seconds` (`operation`) | How long Numista took to answer |
| `coincollector_numista_quota_used` | Numista requests used this calendar month (UTC). Counted in the database (`numista_usage`), so restarts don't reset it. Every call that may have reached Numista counts, whatever it answered |
| `coincollector_numista_quota_limit` | The monthly quota: 2,000, or `NUMISTA_MONTHLY_QUOTA` |
| `coincollector_numista_imports_total` (`outcome`) | Imports: `imported`, `duplicate`, `numista_error`, `unusable`, `error` |
| `coincollector_numista_refreshes_total` (`outcome`) | Refreshes of imported Types: `refreshed`, `not_numista`, `not_found`, `numista_error`, `unusable`, `error` |
| `process_*`, `nodejs_*` | Node.js's own: memory, CPU, event loop lag |

**Dashboard**: [`deploy/base/dashboards/coincollector.json`](deploy/base/dashboards/coincollector.json) shows traffic, errors, latency, the Numista quota, and import and refresh results. The base ships it as a ConfigMap that Grafana's sidecar loads. Grafana doesn't keep changes made in its UI, so edit the JSON (or export the changed dashboard from Grafana into it) and let a release carry it.

**Logs** are JSON, one object per line on stdout, written with [`src/observability/log.ts`](src/observability/log.ts). Each request on the app's port gets a **request id** (the caller's `x-request-id`, if it's a plausible one, or a new UUID), returned in the `x-request-id` response header and included on every line logged while serving it, plus one `"msg":"request"` line when it finishes, with its method, path, route, status and duration. Fields named like credentials (token, secret, password, API key, cookie, authorization, ...) are logged as `[redacted]`, and passwords in connection strings are masked. Next.js's own startup banner is still plain text.

## Catalogue API

The catalogue holds **Types** and their **Issues** (see [`GLOSSARY.md`](GLOSSARY.md)). They're entered by hand (**Origin** `hand_entered`) or imported from Numista (**Origin** `numista`, see [Numista](#numista)). The UI at `/catalogue` browses by issuer, then Type, then Issue.

| Request | What it does |
| --- | --- |
| `GET /api/issuers` | Issuers with how many Types each has |
| `GET /api/types?issuer=…` | Types, optionally one issuer's, each with its Issue and Item counts |
| `POST /api/types` | Creates a Type (issuer and title required) |
| `GET` / `PATCH` / `DELETE /api/types/:id` | Reads a Type with its Issues, edits some of its fields, or deletes it with its Issues (`409` while any Issue has Items) |
| `POST /api/types/:id/issues` | Adds an Issue: `year` when dated, `yearFrom` and `yearTo` when undated |
| `GET` / `PATCH` / `DELETE /api/issues/:id` | Reads an Issue with its Type, edits it, or deletes it (`409` while it has Items) |
| `GET /api/numista/types?q=…` or `?catalogue=KM&number=…` | Searches Numista by text or by catalogue reference (`&page=2` for more). Each result has `typeId` when that N# is already in the catalogue |
| `POST /api/numista/types/:numistaId/import` | Imports a Numista Type with all its Issues. `409` with the existing `typeId` if that N# is already in the catalogue |

Imported Types and their imported Issues are read-only (`409` on edit, and on deleting a single imported Issue). The collector can still add, edit and delete their own Issues on an imported Type, and delete the whole Type (`409` while any of its Issues has Items).

## Collection API

Each physical coin is an **Item** on exactly one Issue, with its **Grade** (`G`, `VG`, `F`, `VF`, `EF`, `AU`, `UNC`), **Finish** (`business_strike`, `proof` or `specimen`), an optional **Slab grade**, an **Acquisition** whose parts are all optional, notes, and an optional **Location** with a **Position**. The UI lists Items at `/items`; add one from an Issue on its Type's page.

| Request | What it does |
| --- | --- |
| `POST /api/issues/:id/items` | Records an Item: `grade` required; `finish` (default `business_strike`), `slabGrade` (`company`, `grade`, `number`), `acquisition` (`date`, `source`, `price`, `currency`), `locationId`, `position`, `notes` |
| `GET /api/items?typeId=…&issuer=…&year=…&grade=…&locationId=…` | Items, filtered by any of these. `year` also matches undated Issues struck in that year |
| `GET` / `PATCH` / `DELETE /api/items/:id` | Reads an Item, edits it (`issueId` moves it to another Issue; a `slabGrade` or `acquisition` sent replaces the whole of it), or deletes it with its photos |
| `GET /api/items/:id/photos` | The Item's photos, oldest first, each with a signed `url` that works until `urlExpiresAt` (5 minutes) |
| `POST /api/items/:id/photos` | Uploads a photo: `multipart/form-data` with the image in the `photo` field. JPEG, PNG or WebP (by content, not name), up to 10 MB: `415` and `413` otherwise |
| `DELETE /api/items/:id/photos/:photoId` | Deletes a photo, from the bucket too |
| `GET /api/locations` | Locations, each with how many Items it holds |
| `GET` / `PATCH` / `DELETE /api/locations/:id` | Reads a Location with its Items, renames it, or deletes it (`409` while it holds Items: move them first) |

## Goals and Gaps

A **Goal** is a named list of Issues the collector aims to own, with an optional **Minimum grade**. An Issue in a Goal is a **Gap** unless it has at least one Owned Item whose Grade is at or above the Minimum grade (Grades are ordered `G` < `VG` < `F` < `VF` < `EF` < `AU` < `UNC`); with no Minimum grade, any Owned Item fills it, whatever its Finish. Each Gap is `missing` (no Owned Item) or `below_minimum_grade` (Owned only below it, with the best Grade owned). Gaps aren't stored: they're worked out from the Items on every read, so adding, regrading, moving an Item, or marking it Sold, Swapped or Lost shows at once. An Issue can be in several Goals. Deleting a Goal never touches Items, and deleting an Issue takes it out of its Goals. The UI is at `/goals`.

| Request | What it does |
| --- | --- |
| `GET /api/goals` | Goals by name, each with its `progress` (`filled` out of `total`) |
| `POST /api/goals` | Creates a Goal: `name` required, `minimumGrade` optional |
| `GET /api/goals/:id` | The Goal with its progress, every Issue in it (`bestGrade` and `gap`, null when filled) in catalogue order, and its `gaps` |
| `PATCH /api/goals/:id` | Renames it (`name`), or sets or clears (`null`) its `minimumGrade` |
| `DELETE /api/goals/:id` | Deletes the Goal. Its Issues and Items are untouched |
| `POST /api/goals/:id/issues` | Adds `{ issueId }`, or every Issue of `{ typeId }`, optionally only those within `yearFrom`–`yearTo` (dated Issues struck in the range, undated ones whose whole range is inside it). Answers how many were `added`, and the Goal; Issues already in it stay |
| `DELETE /api/goals/:id/issues/:issueId` | Takes an Issue out of the Goal |

## Item photos

The collector's own photos of an Item, taken with the phone's camera or chosen from files on the Item's page, are stored in a private, versioned AWS S3 bucket, off the home server ([ADR 0008](docs/adr/0008-item-photos-in-s3-tested-against-versitygw.md)). An upload is held in memory and goes straight to the bucket, never to the node's disk. Photos are only ever shown through presigned URLs that expire after 5 minutes; the page fetches fresh ones before they run out. Deleting a photo or its Item deletes the objects from the bucket first, so if the bucket can't be reached nothing is deleted and the API answers `503`.

The settings come from the environment, never the repo:

| Variable | What it is |
| --- | --- |
| `PHOTOS_BUCKET` | The photo bucket's name. Without it, photos are off (`503` with an explanation) and everything else works |
| `AWS_REGION` | The bucket's region (default `eu-west-2`) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | The photo IAM user's key, or anything else the AWS SDK's default credential chain accepts |
| `PHOTOS_S3_ENDPOINT` | Dev and tests only: an S3-compatible server instead of AWS, e.g. `http://s3:7070` |
| `PHOTOS_S3_PUBLIC_ENDPOINT` | Dev only: where the browser reaches that server, if not at `PHOTOS_S3_ENDPOINT` |

What the app expects of the bucket (the Terraform lives in `home-cluster`, #17):

- public access blocked, S3-managed encryption, versioning on, so deleted photos can be recovered;
- an IAM user that may only `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on `arn:aws:s3:::<bucket>/items/*`. The app never lists, creates or configures buckets;
- objects are keyed `items/<item id>/photos/<photo id>`, with their content type set;
- no CORS rules are needed: browsers only `GET` objects through presigned URLs in `<img>` tags and links.

In the dev container, the app uses a local S3-compatible server, [versitygw](https://github.com/versity/versitygw) (the `s3` service in [`.devcontainer/compose.yaml`](.devcontainer/compose.yaml)), with a made-up root key. [`scripts/setup`](scripts/setup) creates the `coincollector-photos` bucket in it (`node scripts/create-dev-bucket.ts`); tests make their own.

Photo API tests ([`tests/photos.test.ts`](tests/photos.test.ts)) run every case twice: with an in-memory fake store ([`tests/support/fake-photo-store.ts`](tests/support/fake-photo-store.ts)), and against a fresh bucket on that versitygw server through the real S3 adapter, fetching the signed URLs to check they work, are refused without a valid signature, and expire. CI runs the same pinned image as a service container, so it never calls AWS. `TEST_S3_ENDPOINT`, `TEST_S3_ACCESS_KEY_ID` and `TEST_S3_SECRET_ACCESS_KEY` point the tests at it.

## Numista

Types can be searched for on [Numista](https://en.numista.com/) and imported one at a time, at the collector's request, with all their Issues. Numista's API licence allows storing its data only in a private, non-commercial personal project, which is why the app stays private ([ADR 0001](docs/adr/0001-private-app-stores-numista-data.md)). Every imported Type shows its N# and a "Source: Numista" credit. Numista's photos are shown straight from Numista and linked to it, never downloaded or stored, each with its owner's copyright and licence notice.

The API key comes from the environment, never the repo:

| Variable | Value |
| --- | --- |
| `NUMISTA_API_KEY` | Your Numista API key, from [Numista's API page](https://en.numista.com/api/) |
| `NUMISTA_MONTHLY_QUOTA` | Optional. Your plan's monthly request quota, for the quota metric. Default `2000` |

It's optional. Without it, everything else works, and searching or importing says the key is missing. For local development, put it in `.env.local` (git-ignored; Next.js loads it in `next dev`). In the cluster it comes from the `coincollector-numista` Secret.

The app talks to Numista through the **Numista gateway** ([`src/numista/gateway.ts`](src/numista/gateway.ts)): search Types, get a Type, get a Type's Issues. The real adapter ([`src/numista/api.ts`](src/numista/api.ts)) keeps at most 10 requests in flight at once (Numista's limit), times out slow calls, and turns `429` (too many requests, or the monthly quota used up) and outages into clear messages: the API answers `429` and `502` respectively, and `503` when no key is set. A duplicate import is refused before calling Numista, so it costs no quota.

## Tests

Tests go through the app's HTTP API ([`tests/support/api.ts`](tests/support/api.ts) sends real `Request`s to the route handlers) and run against a real Postgres. Before the run, a template database is migrated once. Each test then gets its own fresh copy of it, so tests never see each other's data. Assert on API responses and later reads, never on database rows.

Requests go through the Access proxy first. The harness generates a signing key for each run and gives the app its public key in place of Cloudflare's, so tests never call Cloudflare. Every request carries a valid token for the collector unless the test says otherwise: `api.get(path, { token: null })` sends none, and `accessToken({ ... })` signs an expired, wrongly signed, wrong-audience or wrong-identity one. `internal.get(path)` calls the internal port.

Tests never call Numista. API tests swap in an in-memory fake gateway ([`tests/support/fake-numista.ts`](tests/support/fake-numista.ts)) loaded with made-up Types (`setNumista(fake)`). The real adapter is tested at its own seam, with a fake `fetch` that answers with hand-written, made-up responses ([`tests/numista/responses.ts`](tests/numista/responses.ts)). Each of those is first checked against our hand-written description of Numista's published OpenAPI schema ([`tests/numista/openapi-contract.ts`](tests/numista/openapi-contract.ts)), which allows only properties and types the schema defines. Never commit real Numista responses.
