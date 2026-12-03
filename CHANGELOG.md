# Changelog

## [1.4.0](https://github.com/peejaywk/CoinCollector/compare/v1.3.0...v1.4.0) (2026-12-03)


### Features

* refreshed look and a Home dashboard ([#44](https://github.com/peejaywk/CoinCollector/issues/44)) ([f6f41e8](https://github.com/peejaywk/CoinCollector/commit/f6f41e8fcb8725620e692cd882f2e80d7d7dd487))


### Bug Fixes

* **devcontainer:** keep Next.js build output in a volume ([#43](https://github.com/peejaywk/CoinCollector/issues/43)) ([fc09c4f](https://github.com/peejaywk/CoinCollector/commit/fc09c4fec280a16e4e96df3c7766458709930826))

## [1.3.0](https://github.com/peejaywk/CoinCollector/compare/v1.2.0...v1.3.0) (2026-12-02)


### Features

* offline read in the installable app ([#41](https://github.com/peejaywk/CoinCollector/issues/41)) ([8aa0ed2](https://github.com/peejaywk/CoinCollector/commit/8aa0ed209952a60dc17d89a4fbb71dceb176a180)), closes [#15](https://github.com/peejaywk/CoinCollector/issues/15)

## [1.2.0](https://github.com/peejaywk/CoinCollector/compare/v1.1.0...v1.2.0) (2026-12-02)


### Features

* Goals and Gaps ([#39](https://github.com/peejaywk/CoinCollector/issues/39)) ([e6231b6](https://github.com/peejaywk/CoinCollector/commit/e6231b6416969a7c9255344ccdd5f9a5d06d3eed)), closes [#13](https://github.com/peejaywk/CoinCollector/issues/13)
* link a hand-entered Type to Numista ([#38](https://github.com/peejaywk/CoinCollector/issues/38)) ([bf2d09c](https://github.com/peejaywk/CoinCollector/commit/bf2d09c339f338314e65333886f0bd2bf4f6c697))


### Bug Fixes

* **release:** publish after the release PR merges ([#37](https://github.com/peejaywk/CoinCollector/issues/37)) ([43aed21](https://github.com/peejaywk/CoinCollector/commit/43aed21af0dc711e5f6a35c06f94edd799f5ec10))
* **release:** publish after the release PR merges, and allow republishing a tag ([43aed21](https://github.com/peejaywk/CoinCollector/commit/43aed21af0dc711e5f6a35c06f94edd799f5ec10))

## [1.1.0](https://github.com/peejaywk/CoinCollector/compare/v1.0.0...v1.1.0) (2026-12-02)


### Features

* Item photos in S3, shown through short-lived signed URLs ([#35](https://github.com/peejaywk/CoinCollector/issues/35)) ([a84dd35](https://github.com/peejaywk/CoinCollector/commit/a84dd35133e6bff3a21d5c3d5aa005fa0b5230b4)), closes [#14](https://github.com/peejaywk/CoinCollector/issues/14)
* Item status and history ([#33](https://github.com/peejaywk/CoinCollector/issues/33)) ([8cef763](https://github.com/peejaywk/CoinCollector/commit/8cef7637e0910c8cfb613c4189efe9bdbb2d24af)), closes [#9](https://github.com/peejaywk/CoinCollector/issues/9)
* observability with Prometheus metrics, ServiceMonitor and Grafana dashboard ([#36](https://github.com/peejaywk/CoinCollector/issues/36)) ([c9a31a7](https://github.com/peejaywk/CoinCollector/commit/c9a31a71b0ccf9e39429671051145d2f531f00ba))
* Prometheus metrics, ServiceMonitor, Grafana dashboard and JSON request logs ([c9a31a7](https://github.com/peejaywk/CoinCollector/commit/c9a31a71b0ccf9e39429671051145d2f531f00ba))
* record physical coins as Items ([#31](https://github.com/peejaywk/CoinCollector/issues/31)) ([9227c6d](https://github.com/peejaywk/CoinCollector/commit/9227c6dc1180d14a1debfad76b87949d736e58bb)), closes [#8](https://github.com/peejaywk/CoinCollector/issues/8)
* refresh an imported Type from Numista ([#34](https://github.com/peejaywk/CoinCollector/issues/34)) ([8c4b8f6](https://github.com/peejaywk/CoinCollector/commit/8c4b8f61885917825c90228d6ef2f0ff7c6b1602)), closes [#11](https://github.com/peejaywk/CoinCollector/issues/11)
* search and import Types from Numista ([#30](https://github.com/peejaywk/CoinCollector/issues/30)) ([09aed13](https://github.com/peejaywk/CoinCollector/commit/09aed1305fd7e2647f7e6bdd648d01260a79e230)), closes [#10](https://github.com/peejaywk/CoinCollector/issues/10)

## 1.0.0 (2026-11-29)


### Features

* Cloudflare Access identity check ([#26](https://github.com/peejaywk/CoinCollector/issues/26)) ([774d3a9](https://github.com/peejaywk/CoinCollector/commit/774d3a9b87eb94cebd75d74da6e77c2e5ca9fe3f))
* hand-entered Types and Issues in the catalogue ([#25](https://github.com/peejaywk/CoinCollector/issues/25)) ([6e95544](https://github.com/peejaywk/CoinCollector/commit/6e95544b50ab70a43e6f7e84633d98867fb8031c)), closes [#7](https://github.com/peejaywk/CoinCollector/issues/7)
* Kustomize base and kind smoke test in CI ([#22](https://github.com/peejaywk/CoinCollector/issues/22)) ([11bb504](https://github.com/peejaywk/CoinCollector/commit/11bb504748d7ce59e33974c985f4785ed056f912)), closes [#4](https://github.com/peejaywk/CoinCollector/issues/4)
* release pipeline with semver, signed multi-arch images and OCI manifests ([#27](https://github.com/peejaywk/CoinCollector/issues/27)) ([b22cefc](https://github.com/peejaywk/CoinCollector/commit/b22cefcee25d84878e449ed7d136ef12223fda6c))
* walking skeleton with dev container, Postgres and Locations ([#20](https://github.com/peejaywk/CoinCollector/issues/20)) ([615da5a](https://github.com/peejaywk/CoinCollector/commit/615da5acb93e7df40bd4b29094a8ba251b8e15fb)), closes [#2](https://github.com/peejaywk/CoinCollector/issues/2)
