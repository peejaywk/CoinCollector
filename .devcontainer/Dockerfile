# The dev container image. CI publishes it to GHCR (see .github/workflows/devcontainer-image.yml)
# and runs the PR checks inside it, so CI and DevPod share one environment.
# Multi-arch (amd64 + arm64) base, matching home-cluster's dev container.
FROM mcr.microsoft.com/devcontainers/base:ubuntu-24.04

COPY --from=jdxcode/mise /usr/local/bin/mise /usr/local/bin/

# Tools live outside any home directory, so they work for the vscode user (DevPod) and for
# root (GitHub Actions containers). The shims put them on PATH without `mise activate`.
ENV MISE_DATA_DIR=/usr/local/share/mise \
    MISE_CACHE_DIR=/tmp/mise-cache \
    MISE_TRUSTED_CONFIG_PATHS=/workspaces:/__w
ENV PATH=${MISE_DATA_DIR}/shims:${PATH}

# Install the pinned tools at build time, so a new container starts with them ready.
COPY mise.toml /etc/mise/config.toml
RUN mise install && mise reshim && chown -R vscode:vscode ${MISE_DATA_DIR} && rm -rf ${MISE_CACHE_DIR}

# Make sure mise is activated in both zsh and bash. Might be overridden by a user's dotfiles.
RUN echo 'eval "$(mise activate bash)"' >> /home/vscode/.bashrc && \
    echo 'eval "$(mise activate zsh)"' >> /home/vscode/.zshrc

# Create the node_modules mount point owned by the dev user, so the named volume starts out writable.
RUN mkdir -p /workspaces/CoinCollector/node_modules && chown -R vscode:vscode /workspaces/CoinCollector
