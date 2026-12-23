# LaunchLens Research Studio

> Multi-agent market intelligence workspace — companion project to [launchlens-ai](https://github.com/Zhi-Chao-PAN/launchlens-ai)

Five agents research a product idea in parallel. A sixth agent synthesizes the findings. Export their findings as a full report or send a separate five-field brief to launchlens-ai.

[🚀 Quick Start](#-quick-start) · [🧠 The Agents](#-the-agents) · [📦 Exports](#-exports) · [🎨 Features](#-features) · [🏗 Architecture](#-architecture) · [🧪 Testing](#-testing) · [🤝 Contributing](CONTRIBUTING.md)

![CI](https://github.com/Zhi-Chao-PAN/launchlens-research-studio/actions/workflows/ci.yml/badge.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)
![Tests](https://img.shields.io/badge/tests-2%2C200%2B%20passing-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## First user trial

Start with [the short trial guide](docs/TRIAL_GUIDE.md). The empty workspace also includes an English/Chinese task guide covering provider mode, evidence limits, export, restoration and private feedback. Use the exact version being tested; no production or real-user acceptance is implied by CI.

## ✨ Features

### Research Engine
- **6 specialized AI agents** — Market Sizer, Competitor Analyst, Pain Detective, Pricing Scout, Channel Scout, and Synthesis
- **Parallel execution** — 5 research agents run concurrently, then Synthesis validates across outputs
- **Real-time progress** — SSE-powered live updates with per-agent progress bars and step indicators
- **Evidence system** — Reports carry source links and confidence labels. A citation is not proof of support: Standard may leave URL/claim verification unperformed; inspect each report’s provenance and verification state. Deep remains Preview until its runtime capability gates pass.
- **Cross-validated synthesis** — Synthesis agent cross-references findings, scores opportunity and risk
- **Robust error handling** — Per-agent failure isolation, partial results, exponential reconnection

### User Experience
- **🌙 Dark mode** — Light, dark, or system-following themes with persistent preference
- **📚 Past research** — Recent 8 sessions cached locally for restoration
- **🔗 Shareable links** — URL-hash based sharing with native share API on mobile
- **⌨️ Keyboard shortcuts** — `Ctrl/⌘+Enter` to start, `Esc` to reset, `Ctrl/⌘+?` for help
- **🖨️ Print friendly** — Optimized `@media print` CSS for paper / PDF export
- **♿ Accessible** — Focus rings, ARIA labels, reduced-motion support, semantic markup
- **📱 Responsive** — Works on mobile, tablet, and desktop

### Developer Experience
- **🧪 Tested** — More than 2,200 unit and integration tests, plus production-browser E2E coverage
- **🔍 TypeScript strict** — Zero `any` in business logic
- **📦 Rich exports** — Markdown, JSON, CSV, per-agent copy, launchlens-ai brief
- **🎨 Themed** — Indigo/violet gradient system with full dark mode support

---

## 🚀 Quick Start

```bash
# Install the locked dependencies with Node.js 24.x
npm ci

# Start dev server
npm run dev

# Open http://localhost:3000
```

Enter a product idea (or click an example), hit **Start Research**, and watch 6 agents work in real time.

### Other scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server with hot reload |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm test` | Run unit tests (Vitest) |
| `npm run test:report-export` | Check offline JSON and Markdown exports, including both copy and download |
| `npm run test:history-export` | Check historical JSON and Markdown downloads, Markdown copy and mixed batches with local synthetic records |
| `npm run test:citation-passages` | Reproduce same-page citations with different excerpts in Studio and historical JSON |
| `npm run test:watch` | Watch mode for tests |
| `npm run test:coverage` | Run tests with coverage |
| `npm run test:ui` | Open Vitest UI in browser |

---

## 🧠 The Agents

| Agent | Icon | Output |
|-------|------|--------|
| Market Sizer | 📊 | TAM/SAM/SOM estimates, growth trends, target segments |
| Competitor Analyst | 🏆 | Competitive landscape, feature matrix, market gaps |
| Pain Detective | 💬 | User pain points, unmet needs, voice-of-customer |
| Pricing Scout | 💰 | Price bands, monetization models, willingness to pay |
| Channel Scout | 🚀 | Acquisition channels, community hubs, content topics |
| Synthesis | 🧠 | Cross-agent validation, exec summary, opportunity & risk scores |

See [`AGENTS.md`](./AGENTS.md) for detailed agent specifications and output schemas.

---

## 📦 Exports

Every report can be exported in multiple formats:

- **Markdown** (`.md`) — In the Studio, each market estimate, competitor and pain point lists its reported sources by title, ID and number in that section’s bibliography. The bibliography includes the recorded excerpts. Uncited items and unresolved IDs are marked. Where a Deep review exists, the full report shows the specific claim reviewed and the evidence for its finding or adjudication.
- **JSON** (`.json`) — The Studio's **Download JSON** and **Copy JSON** actions export the same report format (v1.2.0). The top-level `citations` bibliography and its count use distinct citation IDs. An ID can describe a page that several agents quoted differently. Its single `snippet` is empty when the saved excerpts disagree.
- **CSV** (`.csv`) — Per-domain spreadsheets: market, competitors, pain points, pricing, channels
- **LaunchLens brief** (`.json`) — Structured five-field brief (`idea` / `audience` / `market` / `tone` / `constraints`) derived deterministically from agent outputs, ready to import into launchlens-ai. Available via the **Export LaunchLens brief** button and `GET /api/research/[sessionId]/brief`.
- **Send to LaunchLens AI** (R231) — One-click handoff to [launchlens-ai](https://launchlens-ai-two.vercel.app). Opens launchlens-ai in a new tab with the brief embedded in the URL hash; the launchlens-ai side detects it and pre-fills the brief builder. The local report stays open. URL domain configurable via `NEXT_PUBLIC_LAUNCHLENS_AI_URL`. The `.json` download remains as an offline fallback.
- **Clipboard** — Copy Markdown, JSON, or a launchlens-ai-compatible brief

Studio omits personal notes by default. Select the checkbox in Export & Actions to include notes, tags, rating and activity in a single Markdown or JSON report copy or download.

Each report section also has its own **"Copy section"** button for sharing individual agent findings.

Historical Markdown uses the agent outputs and verification results saved with each run. Older summary-only records keep their original findings and list any saved references separately. If a selected report cannot be read, the batch includes its browser history entry and counts it as unavailable. Exporting uses the stored records without fetching cited pages.

Historical **Download JSON** keeps the original summary fields and millisecond timestamps. In `historyExport` version 1, `scope` is `full_dossier` for six saved agent outputs, `partial_dossier` for fewer, `summary_only` for a legacy saved result, or `record_only` for a row without a dossier or result. An unsupported archive is preserved as `unrecognized_dossier`. The separate `validationRecord` field identifies a stored structural or Deep ledger, an absent ledger (`not_recorded`), or an unrecognized format.

To inspect an estimate, match an ID from `dossier.agents["market-sizer"].output.marketSize.sources` to that output’s `citations`. When present, `dossier.evidence` describes retrieval and `dossier.validation` records which checks ran. For Deep reviews, match the claim ID and value hash to the finding, then resolve its source IDs in `reviewSources`.

**Finding the passage for an item.** Studio JSON and history downloads with a recognized dossier include `citationIndex`. Find the item by its agent and output-relative path, for example `competitor-analyst` and `/competitors/0`. For each reference with status `recorded`, read `citationIndex.passages[i]` for its `passageIndexes`. The same URL and excerpt are stored once with all their agent and citation ID pairs. Different excerpts on that URL have separate entries. Bibliography-level passage indexes can include excerpts from several agents.

An empty item reference list is labelled `uncited` if the output explicitly stored an empty list. The index also distinguishes a missing excerpt, an unresolved ID and an ambiguous reference. These links describe what an agent cited. Consult the verification ledger to see what was reviewed. For older files without an index, match the ID within **that agent's own** output citations. A legacy summary may contain only an unassigned source list.

In a Studio JSON report, `outputs` contains the agents' estimates and conclusions. Where recorded, `evidence` describes the retrieval behind each agent and `validation.provenance` identifies mock or degraded outputs. Standard records structural checks and marks claim verification as `not_run`. Deep records the review status for individual claims; resolve supporting and contradicting source IDs within `validation.reviewSources`. A Deep support review leaves factual accuracy `not_established`. Older sessions can omit either ledger.

### Review evidence and resume offline

Open **Review evidence** in a completed Studio report or a historical report with a saved dossier. To try it without starting research, open [the local reader](http://localhost:3000/review) after `npm run dev`. The English and Chinese sample uses a fictional tool library. Once the page has loaded, you can disconnect and keep working.

1. Use **Open JSON** for Studio reports (1.0.0, 1.1.0, 1.2.0), history exports (v1 with a v1 dossier) or a saved review (v1). The reader rebuilds each link from that agent’s catalog. Legacy summary-only records have no item-level findings.
2. Search market estimates, competitors, pain points, excerpts and notes. Filter **Source gaps** to find absent, empty, ambiguous or unresolved references. A quote can disagree with a finding. Your **Reviewed** decision records your own assessment and leaves source gaps and any Deep verification records unchanged.
3. Add a next step and select **Follow up**. **Download open tasks** writes a plain-text list of pending and follow-up items, including notes. **Save review JSON** downloads the question, displayed findings, references, decisions and review notes. Reopen that file in the reader to resume. Keep the original report for other agents and verification ledgers.

The reader processes files in memory. It does not upload them, fetch citations automatically or write decisions to browser storage. Save before navigating away and keep downloads private. The review excludes the original session ID and personal notes. Explicitly opening a source leaves the app. Review files are editable and carry no authenticity guarantee.

The file and expanded worksheet limit is 8 MiB. Each competitor or pain section supports up to 100 findings, each agent up to 512 sources, each finding up to 32 references and each note up to 1,000 characters. Invalid files leave the current review open.

Run `npm test -- src/lib/review` for reader tests. For the offline browser checks, start the app on loopback and run `E2E_PORT=3000 node e2e/review-e2e.js` with Playwright Chromium installed. Set `CHROME_PATH` to use an existing Chrome executable. The test disconnects its own browser context and saves desktop and mobile screenshots under `screenshots/`.

### Reading exported reports

The following checks used synthetic v1.1.0 and v1.2.0 reports in which two agents cited different passages under the same ID and URL. Studio's Markdown copy and download actions read the report object in memory. The local reader projects a subset of the report without importing it into research history.

| Local reader and input | v1.1.0 | v1.2.0 |
| --- | --- | --- |
| Markdown formatter, full report JSON | Each agent's section quotes its own passage, even though the top-level entry shows the first passage. | Same Markdown. An empty top-level `snippet` is valid. |
| Markdown formatter, item references | Identical local records resolve to the first matching bibliography entry. Missing reference lists are marked as unrecorded, and saved empty lists as uncited. | Same. An ID with conflicting local passages stays ambiguous in both formats. |
| `extractCitations`, rendered Markdown | Extracts the title and URL of each numbered link. Its return type has no excerpt or claim field. | Same link list. This helper is used in tests. |
| Templates page and backup importer, full report JSON | Both reject the file. The templates page accepts a template array and the backup validator accepts a DataPackage. | Same result, including when the top-level snippet is empty. |

Run `npm run test:report-export` for JSON-to-Markdown, clipboard and download checks, and `npm run test:citation-passages` for archived and current passage resolution.

---

## 🎨 Features in Detail

### 🌙 Dark Mode
Click the sun/moon icon in the header to cycle through light → dark → system-following. Your preference is saved in `localStorage`. The dark mode overrides the indigo/slate palette for comfortable night-time reading.

### 📚 Past Research
The 8 most recent research sessions are cached in your browser. Click any entry to re-run with the same query and keywords. The cache survives page refresh and even server restarts (the server is in-memory only).

### 🔗 Share Links
Click the **Share** button in the header to copy a URL like `https://research.launchlens.ai#share:abc123`. Opening this URL automatically restores the session. On mobile, the native share sheet is used.

### ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl/⌘ + Enter` | Start research (from query input) |
| `Esc` | Reset to landing page (from studio) |
| `Ctrl/⌘ + ?` | Show keyboard help |

### 🖨️ Print / PDF
Click **Print / Save as PDF** in the Export panel. The print stylesheet hides chrome, expands collapsed sections, shows URLs after links, and forces single-page-fits.

---

## 🏗 Architecture

```
src/
├── app/                          # Next.js App Router
│   ├── page.tsx                  # Main studio UI
│   ├── layout.tsx                # Root layout + metadata
│   ├── globals.css               # Theme tokens + print styles
│   ├── error.tsx                 # Global error boundary
│   ├── loading.tsx               # Skeleton loader
│   ├── not-found.tsx             # 404 page
│   └── api/research/             # API routes
│       ├── route.ts                   # POST — create session
│       ├── [sessionId]/route.ts       # GET — session state
│       └── [sessionId]/stream/route.ts # SSE event stream
├── components/
│   ├── agents/                   # Agent cards
│   ├── report/                   # Report components
│   │   ├── ReportView.tsx              # Tabbed report container
│   │   ├── ExportActions.tsx           # Export controls
│   │   ├── ShareButton.tsx             # Share link generator
│   │   ├── sections/                   # Per-agent report views
│   │   └── primitives/                 # Shared UI atoms
│   ├── studio/                   # Query + history UI
│   └── ui/                       # ThemeToggle, etc.
└── lib/
    ├── schema/research-schema.ts # Single source of truth for types
    ├── api/validation.ts         # Request validation + error envelope
    ├── research/                 # Engine + client hook
    │   ├── research-engine.ts          # Session lifecycle & orchestration
    │   ├── use-research-studio.ts      # Client hook with reconnection
    │   ├── use-session-bridge.ts       # Cache + share integration
    │   ├── history.ts                  # localStorage history hook
    │   ├── session-cache.ts            # Past research cache
    │   └── share.ts                    # URL-hash share utilities
    ├── export/                   # Output formatters
    │   ├── markdown-formatter.ts        # Full report markdown
    │   ├── json-formatter.ts            # Versioned JSON export
    │   ├── csv-formatter.ts             # Spreadsheet-ready CSVs
    │   └── agent-markdown.ts            # Per-agent snippets
    └── providers/
        ├── mock-provider.ts           # Deterministic demo outputs
        ├── mock-provider-adapter.ts   # Provider interface over mock
        ├── provider-registry.ts       # Selects provider from env (mock/openai/anthropic)
        ├── agent-prompts.ts           # Schema-aware system/user prompts for real LLMs
        ├── output-validator.ts        # Validates LLM JSON against agent schemas
        ├── openai-provider.ts         # OpenAI / OpenAI-compatible adapter
        └── anthropic-provider.ts      # Anthropic Messages API adapter
```

See [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) for the full architecture document.

---

## 🛠 Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack)
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS v4 with CSS variables for theming
- **Realtime**: Server-Sent Events (SSE) with auto-reconnect
- **State**: React 19 hooks + in-memory engine
- **Testing**: Vitest 4 + jsdom
- **CI**: GitHub Actions (lint, typecheck, test, build, smoke)

---

## ☁️ Deploy to Vercel

Production journey measurement is documented in
[`docs/ANALYTICS.md`](./docs/ANALYTICS.md). It combines Vercel page views with
privacy-minimized, server-confirmed Redis funnel milestones.

A `vercel.json` ships with this repo: the `/api/research/[sessionId]/stream` observer route is configured for `maxDuration=300s`, while durable Deep work executes one bounded unit per worker invocation. Production Deep uses one Upstash QStash schedule as its independent recovery authority. It POSTs to `/api/cron/scheduler` every five minutes; the six-minute capability budget allows at most 60 seconds for scheduler and request-completion jitter. Real chronological heartbeat evidence is still mandatory, and Deep automatically returns to Preview when that evidence exceeds 360 seconds. The retired GitHub recovery workflow is removed so it cannot manufacture cadence evidence; see [ADR-005](./docs/decisions/ADR-005-qstash-recovery-scheduler.md).

**One-time setup**

1. In Vercel, **Import Project** → pick this GitHub repo. Vercel auto-detects Next.js; the included `vercel.json` will be picked up without further config.
2. Configure environment variables (Project Settings → Environment Variables). At minimum:

   | Variable | Why |
   |----------|-----|
   | `OPENAI_API_KEY` *(or* `ANTHROPIC_API_KEY`*)* | Legacy single-key provider configuration. For the managed three-key path, enable the keyring and add keys from `/admin` instead. |
   | `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` *(or the `KV_REST_API_*` pair)* | Production persistence for the managed key vault, Standard run mirrors, and authoritative Deep state. Both values in one pair are required. |
   | `LAUNCHLENS_ADMIN_TOKENS` | Bootstraps access to `/admin`. Use long, rotatable server-side tokens; never place them in URLs or browser storage. |
   | `LAUNCHLENS_PROVIDER_KEYRING_*` | Enables the Redis-backed three-slot provider vault and declares its single runtime provider. `/admin` treats that provider as read-only; slots are tried strictly 1 → 2 → 3 and legacy env keys are not a hidden fourth key. |
   | `LAUNCHLENS_PROVIDER_KEY_ENCRYPTION_SECRET` | Canonical Base64 encoding of exactly 32 random bytes used for AES-256-GCM encryption. Generate with `openssl rand -base64 32`. |
   | `LAUNCHLENS_ADMIN_SESSION_SECRET` | Signs short-lived HttpOnly administrator sessions. Use a distinct secret of at least 32 random bytes. |
   | `LAUNCHLENS_QSTASH_CURRENT_SIGNING_KEY` + `LAUNCHLENS_QSTASH_NEXT_SIGNING_KEY` | Verify signed QStash recovery deliveries and support signing-key rotation. Keep the QStash management token out of application runtime. |
   | `TAVILY_API_KEY` *(optional for Standard; required for Deep)* | Enables Tavily-backed retrieval. Deep fails closed rather than falling back to mock retrieval. |
   | `LAUNCHLENS_DEEP_*` | Deep opt-in, authenticated worker wake, and recovery declarations. See [`.env.example`](./.env.example) and [ADR-001](./docs/decisions/ADR-001-durable-deep-research.md). |

   A complete reference for every `LAUNCHLENS_*` variable lives in [`.env.example`](./.env.example).
   For a protected Preview deployment, enable Vercel **Protection Bypass for Automation**. Vercel injects `VERCEL_AUTOMATION_BYPASS_SECRET`; the Deep dispatcher sends it only as a request header. Preview defaults to its own `VERCEL_URL`, while `VERCEL_PROJECT_PRODUCTION_URL` is preferred only in Production. Set `LAUNCHLENS_DEEP_WORKER_BASE_URL` when an explicit worker origin is required.
3. Run `npm run recovery:qstash:configure` with the QStash control-plane token and URL in the operator shell. The checked-in contract creates or updates one stable schedule with `*/5 * * * *`, `POST https://launchlens-research-studio.vercel.app/api/cron/scheduler`, a versioned JSON body, a `55s` timeout, and two retries. Keep `vercel.json` and GitHub Actions free of competing schedules while the project is on Vercel Hobby. Configure the production app with only QStash's current/next signing keys plus `LAUNCHLENS_DEEP_RECOVERY_SOURCE=qstash`, the expected schedule ID, and exact destination; do not leave the QStash management token in application runtime. Let QStash deliveries accumulate a real chronological heartbeat history, then run `npm run recovery:qstash:verify`. Vercel will run `next build` (the project pins `engines.node = "24.x"` in `package.json`) and expose the production URL.

**Post-deploy verification checklist**

- `curl https://<your-url>/api/health` returns ok.
- From the studio UI, start a **mock** research run; confirm SSE delivers every `agent-output` and a terminal `complete` event.
- With a real provider key, start a live research run and verify the report records real provider provenance rather than mock/degraded fallback. A disconnected observer can reconnect without owning or restarting durable Deep work.
- Tail Vercel logs while a run is in flight; check whether multiple function instances are involved (each cold start = a new module-level session map).

**Known serverless constraints**

- **The local session map is a fast path, not production authority.** Standard sessions are reconciled through Redis mirrors. Deep lifecycle, leases, revisions, fencing, and due work are authoritative in `DeepRunRecordV1`.
- **Disk writes remain local-only.** `LAUNCHLENS_STORAGE_DIR` is useful for local development; production History is mirrored into the Redis-backed run store.
- **Standard is still request-bound.** Its SSE route has a 300-second ceiling. Deep avoids this limit by executing one durable work unit per worker invocation; SSE and polling only observe Redis state.
- **In-process timers are not recovery.** Authenticated self-dispatch is a fast wake only. Deep additionally requires the independent QStash recovery schedule and an observed delay of at most 360 seconds. Missing or stale cadence evidence returns Deep to Preview; GitHub Actions is not the production recovery authority.

**Deep production gate**

`GET /api/research/capabilities` checks eight Deep requirements: explicit opt-in, reachable Redis, a real generation provider, real retrieval, a strict semantic reviewer, authenticated worker wake, declared independent recovery, and a fresh multi-tick recovery cadence. With the managed keyring enabled, the model gates also verify that at least one enabled credential can actually be decrypted. The UI and `POST /api/research` keep Deep in Preview until every requirement passes.

See [the current Deep specification](./docs/SPEC-ui-and-deep-research.md), [ADR-001](./docs/decisions/ADR-001-durable-deep-research.md), and [ADR-005](./docs/decisions/ADR-005-qstash-recovery-scheduler.md) for the current recovery deployment contract (which supersedes ADR-003).

---

## 🔌 Real LLM Providers

The app runs on a deterministic **mock provider** by default, so the demo works with zero configuration. To run real research with a live LLM, add an API key to `.env.local`:

```bash
cp .env.example .env.local
# then edit .env.local — set ANTHROPIC_API_KEY or OPENAI_API_KEY
npm run dev
```

With a legacy env key set, [`provider-registry.ts`](./src/lib/providers/provider-registry.ts) auto-selects the real provider (Anthropic preferred, then OpenAI, then mock). Set `LAUNCHLENS_PROVIDER` to force a specific one. For production, the admin vault can instead hold three encrypted keys for the provider declared by `LAUNCHLENS_PROVIDER_KEYRING_PROVIDER`. That deployment setting is the runtime authority and is read-only in `/admin`, preventing a stored key from silently targeting a different adapter. Retryable upstream, quota, authentication, and rate-limit failures advance from slot 1 to 2 to 3; schema/configuration errors stop without burning another key. Standard may perform one explicit mock fallback after all slots fail, while Deep and semantic review fail closed.

The administrator console lives at `/admin`. An admin-scoped token is exchanged once for a signed HttpOnly browser session; the plaintext token is not stored by the console. The console supports English and Simplified Chinese, operational telemetry, audit exports, access-token management, and write-only provider-key configuration.

See [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) for the full configuration guide, gateway setup, and troubleshooting.

---

## 📋 Data Flow

```
User enters query → POST /api/research → sessionId returned
                                 ↓
                  Client opens SSE /api/research/{id}/stream
                                 ↓
                  Engine starts 5 research agents in parallel
                                 ↓
        Each agent reports progress via events to client
                                 ↓
                  Synthesis agent cross-validates and emits final output
                                 ↓
                          "complete" event → SSE closes
                                 ↓
              Client caches session snapshot to localStorage
                                 ↓
            User can view, export, share, or restore later
```

---

## 🧪 Testing

A Vitest suite of more than 2,200 tests covers provider failover, Deep evidence boundaries, recovery, API security, exports, and UI behavior:

```bash
npm test                  # One-shot run
npm run test:watch        # Interactive
npm run test:coverage     # With coverage report
npm run test:ui           # Browser UI
```

### End-to-end smoke test

```bash
npm run build
SMOKE_TEST_PORT=3010 node scripts/smoke-test.js
node e2e/admin-ui-e2e.js      # bilingual admin, secure session, 3-key flow, responsive UI
```

The script starts the production server, then validates:
- Input validation on `POST /api/research` (rejects empty/short/oversized/malformed input)
- Session creation and retrieval
- 404 / 400 responses for bad session ids
- SSE event stream (state, progress, output, status, complete events)
- End-to-end research completion

This same script is run in CI on every push.

---

## 🤝 Related Projects

- **[launchlens-ai](https://github.com/Zhi-Chao-PAN/launchlens-ai)** — GTM strategy tool (parent project)
- Export a structured **LaunchLens brief** (`launchlens-brief-*.json`) from Research Studio's Export panel → import it into launchlens-ai to generate a full GTM workspace (target users, MVP scope, backlog, pricing, launch plan). The brief's five fields map deterministically from the six agents' outputs; each field is clamped to launchlens-ai's 1200-character limit.

---

## 📄 License

MIT License — feel free to use and build on this.

---

Built with care as a companion to launchlens-ai · Zhi-Chao PAN

Browser checks install Chromium through the lockfile-resolved `playwright-core` CLI. Page navigation waits for DOM content and visible controls rather than network idleness, since telemetry and streaming may remain active.
