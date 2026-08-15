# AI-Managed Learning Checklist

A minimal, local-first study checklist app. You keep a
persistent tree of topics; an AI planner proposes small edits to it based on
your study updates, and you approve them before they are applied.

## Features

- Persistent checklist: create, edit, delete, complete, nest, and defer tasks.
  Stored as plain JSON on disk — no database, no accounts.
- AI planner: describe what you studied ("I finished preorder and postorder,
  struggled with queue implementation, 2 hours tomorrow") and it proposes
  structured edits: mark done, add reinforcement tasks, defer material.
- Approve-before-apply: the AI never edits the checklist directly; you review
  and apply (or cancel) its proposals.
- Plan Today: pick an amount of available time and get a concrete daily plan.
- Study context: a persistent goal/knowledge/courses/resources section that is
  shared with the planner.

## Quick start

```sh
npm install
npm run dev        # Vite on :5173 (proxies /api to :3001) + API server on :3001
```

Or run in production mode (server serves the built frontend):

```sh
npm run build
npm start          # http://localhost:3001
```

## AI configuration

The app works without any AI key — all checklist features are local. Only
"Update Plan" and "Plan Today" need a provider.

```sh
AI_API_KEY=your-key AI_BASE_URL=https://api.openai.com/v1 AI_MODEL=gpt-4o-mini npm run dev
```

`AI_BASE_URL` is any OpenAI-compatible chat completions endpoint, so you can
point it at a local model (e.g. Ollama's `http://localhost:11434/v1`).

### Offline demo without a key

A small mock provider (in `scripts/mock-ai.mjs`) simulates a planner so you can
exercise the full flow with no network:

```sh
npm run mock-ai    # OpenAI-compatible mock on :4000
AI_API_KEY=mock AI_BASE_URL=http://localhost:4000/v1 npm run dev
```

## Security

The API server binds to **127.0.0.1 only** by default, so it is not reachable
from the network. To expose it (e.g. on a LAN), set `HOST=0.0.0.0` — and pair
that with the optional rate limiter:

| Env var | Default | Purpose |
|---|---|---|
| `HOST` | `127.0.0.1` | Interface to bind. Loopback by default. |
| `RATE_LIMIT_ENABLED` | off | Toggles the in-memory per-IP rate limiter for `/api`. |
| `RATE_LIMIT_MAX` | `300` | Max requests per window per client. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window length. |

The app sets hardening headers on every response (`X-Content-Type-Options`,
`X-Frame-Options`, `Referrer-Policy`, CSP, ...). AI-provider errors are logged
server-side and returned to the client as generic messages. The data file is
written with user-only permissions (`0600`, directory `0700`).

Note: running "Update Plan" / "Plan Today" sends your checklist and study
context to the configured AI provider (OpenAI by default). Point
`AI_BASE_URL` at a local model if you don't want that.

## Tests

```sh
npm test
```

Unit + integration tests cover the store (CRUD, nesting, persistence), the
operation validator (atomic batches, cycle prevention, data preservation),
security hardening (headers, rate limiter, generic AI errors), and the full
HTTP API workflow with a scripted AI provider.

## Architecture

```
server/          Express API + JSON store
  types.ts         AppState, Task, Operation, Proposal, StudyContext
  store.ts         JSON persistence (atomic writes + .bak)
  ids.ts           stable, human-readable task ids
  operations.ts    parse/validate/apply AI operations atomically
  ai.ts            OpenAI-compatible provider (AI_API_KEY/AI_BASE_URL/AI_MODEL)
  planner.ts       prompt building + response parsing
  app.ts           createApp(store, provider) — injectable for tests
  index.ts         entry point
src/             React + TypeScript frontend (Vite)
tests/           Vitest unit + API integration tests
scripts/         mock-ai.mjs (offline AI for demos/tests)
data/            store.json (gitignored, created at runtime)
```
