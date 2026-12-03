# Techhub

One place to discover every tech event in Sri Lanka. Part of Exposition.

```bash
make install && make hooks
cp .env.example .env.local
make db-start     # local Supabase in Docker
make dev          # http://localhost:3000
make help         # everything else
```

- Conventions and security rules (also the agent instructions): [AGENTS.md](AGENTS.md)
- Branching, PRs, tests: [CONTRIBUTING.md](CONTRIBUTING.md)
- Accounts to create: [docs/setup-accounts.md](docs/setup-accounts.md)
- Hosting spike results: [docs/decisions/0001-opennext-spike.md](docs/decisions/0001-opennext-spike.md)
