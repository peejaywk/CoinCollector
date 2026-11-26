# CoinCollector stays private so it can store Numista data

Numista's API licence (§8) forbids storing its data persistently. Only Numista IDs may be kept. The one exception (§8.4) is a private, non-commercial personal project. We chose to keep CoinCollector a private, single-collector app so that an imported **Type** and its **Issues** can be copied locally. That gives offline use and fast lookups, and it avoids using up the 2,000-requests-a-month free quota on repeat views. Numista's photos are linked, never downloaded, because each one carries its own owner's copyright.

## Consequences

- Making the app public, multi-user or commercial would break the licence. Before doing so, we would have to switch to storing only N# IDs and fetching details live, or move to a paid agreement with Numista.
- Every imported **Type** must show its N# and a "Source: Numista" credit.
- Never bulk-import Numista. Types are imported one at a time, when the collector asks for them.
- The *running app and its data* are private. The *source code* is public, so it can be shown to others. No secrets (the Numista API key, database or AWS credentials) and no Numista data (for example seed files of imported **Types**) are ever committed. CI runs a secret scan to enforce this.
- Test fixtures for the Numista importer are hand-written, made-up responses that follow Numista's published OpenAPI schema. Recorded real responses would redistribute Numista data in a public repo. CI never calls the live API.
