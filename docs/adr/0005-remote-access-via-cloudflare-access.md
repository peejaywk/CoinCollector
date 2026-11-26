# Remote access through Cloudflare Tunnel + Access, not Tailscale

The collector must be able to reach the app from a phone at a coin fair, while it stays private (ADR 0001). We first chose Tailscale. We switched to Cloudflare Tunnel with Cloudflare Access in front, restricted to the collector's own identity, because `home-cluster` already runs Cloudflare Tunnel for its other apps. Reusing it means no new infrastructure. The hostname resolves publicly, but nobody gets past Access except the collector.
