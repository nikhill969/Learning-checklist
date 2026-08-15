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

## How to Run the App Online with GitHub Codespaces

You can run this app entirely in the cloud — no need to download the
repository or install anything on your computer. GitHub Codespaces gives you
a ready-made environment with Node.js and the project's dependencies
pre-installed (you need a GitHub account; free accounts include a monthly
Codespaces allowance).

### 1. Open the repository on GitHub

Go to the repository page:

```
https://github.com/nikhill969/Learning-checklist
```

### 2. Create a Codespace from the `main` branch

1. Click the green **Code** button near the top-right of the page.
2. In the dropdown, click the **Codespaces** tab.
3. Click **Create codespace on main**.

GitHub spins up a cloud machine and opens the editor (VS Code in your
browser) with the latest code from `main` checked out. The first start can
take a minute or two.

### 3. Open the integrated terminal

1. Click the hamburger menu (☰) in the top-left corner.
2. Choose **Terminal → New Terminal**.
3. Or press <kbd>Ctrl</kbd>+<kbd>`</kbd> (backtick).

The terminal opens at the bottom of the editor, already inside the project
folder.

### 4. Install dependencies and start the app

In the terminal, run:

```sh
npm install
```

Then start the app in development mode. This single command runs the API
server and the web frontend together:

```sh
npm run dev
```

You should see the API server log
`Learning Checklist server listening on http://127.0.0.1:3001` and Vite
reporting the web app URL.

### 5. Identify the port the app is running on

Development mode uses two ports:

| Port | What it is | Open in browser? |
|------|-----------|------------------|
| `5173` | Web app (Vite + React frontend) | ✅ Yes — this is the app |
| `3001` | API server (Express) | ❌ No — the frontend calls it automatically via a proxy |

Codespaces detects open ports automatically and lists them in the **Ports**
tab.

### 6. Open the app in your browser with the Ports tab

1. In the editor, click the **Ports** tab (bottom panel, next to Terminal).
2. Find the row for **`5173`** (there will also be a row for `3001`).
3. Hover over the `5173` row and click the globe / *Open in Browser* icon
   (⤢).

A new browser tab opens with the app — the checklist editor and the AI
planner.

### 7. Stop and restart the app

- **Stop the app**: click in the terminal running `npm run dev` and press
  <kbd>Ctrl</kbd>+<kbd>C</kbd>.
- **Restart it**: run `npm run dev` again.
- **Stop the whole Codespace** (to save resources): in GitHub, open *Your
  codespaces*, click the **⋯** menu next to this Codespace, and choose
  **Stop codespace**. Your files and data are kept and you can restart it
  later.

### 8. Get the latest changes from GitHub

Whenever the repository is updated, pull the newest code:

```sh
git pull
```

If the dev server is still running, press <kbd>Ctrl</kbd>+<kbd>C</kbd> and
run `npm run dev` again so the new code is picked up.

### 9. Configure environment variables (optional)

The app runs with **zero configuration**. Your checklist is stored in a
`data/store.json` file that is created automatically — there is no database
and no service to set up.

The only optional configuration is an AI provider key, used only by the
**Update Plan** and **Plan Today** features (all checklist features work
without it). To configure it in Codespaces:

1. Copy the example file:
   ```sh
   cp .env.example .env
   ```
2. Open `.env` and fill in the values you need (e.g. `AI_API_KEY=...`).

All variables are optional and described in `.env.example` (`AI_API_KEY`,
`AI_BASE_URL`, `AI_MODEL`, `AI_TIMEOUT_MS`, `PORT`, `HOST`, and the
`RATE_LIMIT_*` toggles).

> ⚠️ **Never put real API keys or secrets in committed files.** The `.env`
> file is ignored by git, so anything you put there stays private to your
> Codespace. Only placeholder values belong in committed files like
> `.env.example`.

### 10. Other useful commands

```sh
npm test          # run the test suite
npm run build     # build the production bundle
npm start         # serve the built app + API together on http://localhost:3001
```

The whole project is a single Node.js application — no Docker, no database
server, no separate services to install.

## AI configuration

The app works without any AI key — all checklist features are local. Only
"Update Plan" and "Plan Today" need a provider.

### Configure in the app (recommended)

Open the **API Settings** panel (right-hand column) and enter:

- **API key** — your provider's key
- **Model ID** — e.g. `gpt-4o-mini`
- **Base URL** — any OpenAI-compatible chat completions endpoint, e.g.
  `https://api.openai.com/v1` or a local model such as Ollama's
  `http://localhost:11434/v1`

Click **Save settings**. The values take effect immediately and are saved to
`data/settings.json` (gitignored, written with user-only permissions). The
API key is stored server-side so the app can use it; the browser only ever
receives a masked hint (e.g. `sk-…abcd`), never the full key. Leaving the key
field blank keeps the current key; use **Remove** to delete it.

### Configure via environment variables (fallback)

Environment variables are used as the initial defaults (first run) and are
overridden by values saved through the API Settings panel:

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
