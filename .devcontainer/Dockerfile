# Multi-arch (amd64 + arm64) base, matching home-cluster's dev container.
FROM mcr.microsoft.com/devcontainers/base:ubuntu-24.04

COPY --from=jdxcode/mise /usr/local/bin/mise /usr/local/bin/

# Make sure mise is activated in both zsh and bash. Might be overridden by a user's dotfiles.
RUN echo 'eval "$(mise activate bash)"' >> /home/vscode/.bashrc && \
    echo 'eval "$(mise activate zsh)"' >> /home/vscode/.zshrc

# Create the mount points for the named volumes owned by the dev user, so the volumes start out writable.
RUN mkdir -p /home/vscode/.local/share/mise /home/vscode/.local/state /workspaces/CoinCollector/node_modules && \
    chown -R vscode:vscode /home/vscode/.local /workspaces/CoinCollector
