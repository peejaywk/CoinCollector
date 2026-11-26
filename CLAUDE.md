# CoinCollector

## Guardrails: the cluster and `home-cluster` belong to the owner

- **Never change the Kubernetes cluster** (kubectl/helm/flux writes, `k3s`, Terraform `apply`/`destroy`) without the owner's explicit approval in chat for that specific action. Read-only commands (`get`, `describe`, `logs`, `list`, `plan`) are fine.
- **Never change the `peejaywk/home-cluster` repository** (commits, pushes, branches, PRs, issues, or edits to a local checkout) without the owner's explicit approval in chat for that specific action. Reading it is fine.
- For tickets whose work lands in `home-cluster` (e.g. Terraform, CloudNativePG, the staging deployment), prepare the proposed changes for the owner to review in this repo or the scratchpad, and let the owner apply them, unless they approve a specific change.
- An approval covers only the action it was given for. It does not carry over to later actions.
- A `PreToolUse` hook (`~/.claude/hooks/cluster-guard.sh`) and `ask` permission rules in the user settings enforce this with a permission prompt. Never edit, disable or work around them.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on `peejaywk/CoinCollector` via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
