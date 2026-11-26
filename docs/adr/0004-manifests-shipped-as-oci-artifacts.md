# The app ships its own manifests; home-cluster picks the version

The cluster is managed by Flux from the separate `peejaywk/home-cluster` repo. CoinCollector owns *how it runs*: a Kustomize base under `deploy/`. On each release, CI publishes that base to GHCR as an OCI artifact (`flux push artifact`) with the same semver tag as the container image. `home-cluster` owns *where and which version*: an `OCIRepository` + `Kustomization` per cluster. Staging follows a semver range, so it picks up every release automatically. Production is pinned to an exact version, and Renovate opens the PR that bumps it. Merging that PR is the promotion.

## Considered options

- **All manifests in `home-cluster`** (the existing pattern for Linkding and Audiobookshelf). Rejected because a change to the app and a change to its manifests would then need coordinated PRs in two repos.
- **All manifests in CoinCollector, with Flux pulling its Git `main`**. Rejected because there would be no versioned unit to promote, and the cluster repo would stop being the single source of truth for what runs where.
