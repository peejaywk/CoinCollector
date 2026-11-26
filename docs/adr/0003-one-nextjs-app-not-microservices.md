# One Next.js app, not microservices

CoinCollector is one TypeScript Next.js app (UI and API together) plus Postgres. Schema migrations run as a Kubernetes Job before each rollout. The project is partly a DevOps portfolio, and splitting it into services would have given "more to deploy". We rejected that: for a single user it adds network hops, versioning and failure modes that buy nothing. The DevOps work is shown in the pipeline and the platform instead.
