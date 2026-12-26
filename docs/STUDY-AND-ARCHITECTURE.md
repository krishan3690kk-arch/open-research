# OpenResearch — Study & Architecture Blueprint

> **Purpose:** Concise, actionable design synthesis and API contract for **OpenResearch**, aligning `server/` (`@backend`), `client/` (`@frontend`), and root packaging (`@packager`).

---

## 1. Methodology Learned from Local Reference Repos

### Craft Anything (`scratch/craft-anything`)
Key engineering & UX principles adopted for OpenResearch:
1. **Four-step verifiable loop (`Study → Build → Check → Ready`):** Every research turn gathers evidence first, synthesizes with explicit grounding, checks/validates claims against sources (especially in `fact_check`), and surfaces a structured, exportable result.
2. **Progressive complexity (Simple default + Advanced workbench):** Keep the default home screen calm and focused (prompt composer + mode pills + uploads), while placing power tools (`Ctrl+K` / `⌘K` command palette, evidence drawer, connectors, scheduler, raw metadata) one click away.
3. **Evidence records with honesty:** Every answer attaches structured source records (`relevanceScore`, `type`, `domain`, `authors`, `year`, `isUploaded`). Never present placeholder or offline/extractive output as LLM-verified — clearly show the active engine mode (`built-in extractive` vs. configured LLM provider) and limitations (e.g., scanned PDFs without OCR).
4. **Single engine, multiple surfaces:** Core research, search, upload, connector, and scheduler logic lives exclusively in `server/src/`. UI components (`client/`), CLI scripts, and scheduled background runs all consume the same REST contract.
5. **Theme tokens & keyboard-first accessibility:** All colors, spacing, and typography flow from CSS custom properties (Obsidian Dark default + Paper Light). Full keyboard support (`Ctrl+K` palette, visible focus states, non-color-only verdict/status badges).

### REA (`scratch/rea`)
Key architectural & epistemic principles adopted for OpenResearch:
1. **Epistemic separation:** Distinguish **observations** (direct snippets/excerpts from live APIs or uploaded docs), **derivations** (structured summaries, counts, rankings), **inferences** (LLM or heuristic synthesis), and **unknowns** (missing coverage, unverified claims, API fallbacks).
2. **Inward dependency flow:** Keep provider-specific HTTP parsing inside connectors/retrieval adapters (`server/src/connectors.js`, `server/src/research.js`), normalized once into a canonical `Source` schema before synthesis (`server/src/llm.js`) and persistence (`server/src/store.js`).
3. **Bounded, inspectable responses:** Show concise, readable answers with inline citation badges in the main stream, while preserving full snippets, metadata, and raw provenance in the right-hand Sources & Evidence Drawer.
4. **Local-first privacy & credential hygiene:** Data persists locally in `server/data/` and `server/uploads/`. API keys are redacted or kept local-only in `server/data/settings.json` / `.env` and never echoed unnecessarily.

---

## 2. Product & UX Synthesis (Perplexity, Feynman, Scria/Scira)

| Reference | Core Patterns Borrowed | How OpenResearch Applies Them |
| --- | --- | --- |
| **Perplexity** *(Answer Engine)* | RAG pipeline, inline superscript citations `[1]`, top Sources Strip, Focus Modes inside composer, Spaces/Sources, anchored follow-up bar + related chips | Interactive `[1] [2]` citation badges linked to a right Sources & Evidence Drawer; mode pills in composer; horizontal Sources Strip with domain/year/upload badges; clickable follow-up suggestions below every answer |
| **Feynman** *(Academic & Concept Clarity)* | Multi-database academic literature synthesis (OpenAlex, arXiv, Crossref, Semantic Scholar), consensus vs. disagreement framing, plain-language clarity over dense jargon | `Academic` mode aggregates scholarly APIs with authors/year/venue/DOI; `Summarize` mode delivers executive summary + key takeaways + structured outline + entities/dates; `Fact Check` surfaces evidence *for* and *against* with explicit confidence & verdict |
| **Scira / Scria** *(Structured Agentic Research)* | Specialized search modes (Web, Academic, GitHub), file-grounded Q&A, recurring **Lookouts** (cron/interval research agents), organized threads & export | `Code` mode searches GitHub repos + technical synthesis with copyable code blocks; multi-format file upload tray (Images, PDF, Docs, Code); **Scheduler** tab runs recurring jobs and links saved reports to chat threads; Markdown/JSON/Print export |

---

## 3. Feature & UI Architecture

### Navigation Shell
- **Collapsible Left Sidebar:** Brand header + version badge, `New Research` button, instant **Chat Search** + `Ctrl+K` / `⌘K` Command Palette trigger, nav tabs (`Research`, `Library & Sources`, `Scheduler`, `Connectors`, `Settings`), grouped recent chats (mode icon, timestamp, delete), and Dark/Light theme toggle.
- **Responsive Main Workspace:**
  1. **Research (Home & Thread View):**
     - Empty state: centered prompt composer, Mode Selector Pills (`general`, `academic`, `summarize`, `fact_check`, `code`), drag-and-drop Source Upload tray (chips with remove), starter prompts.
     - Active thread: user query card + attached source chips; assistant Markdown card with copyable code blocks, **Fact-Check Verdict Banner** (`Supported`, `Mostly Supported`, `Mixed`, `Refuted`, `Unverified` + 0–100 confidence bar), clickable inline `[n]` citation badges; horizontal **Sources Strip**; **Follow-up suggestions**; Export menu (`Markdown`, `JSON`, `Print/PDF`).
     - Right **Sources & Evidence Drawer** (docked/slide-over): full snippet, relevance score bar, type/domain/authors/year/DOI metadata, open URL link, uploaded source preview.
  2. **Library & Sources:** Multi-file upload (Images, PDF, TXT, MD, CSV, JSON, HTML, XML, Log, Code), search/filter, extracted text / image thumbnail preview, delete, and *"Ask about this source"* action.
  3. **Scheduler:** Create/edit/toggle recurring tasks (`hourly`, `daily`, `weekly`, `every_n_hours`, `once`, or interval minutes), manual `Run Now`, status badge, next/last run timestamps, expandable run history linking to generated chats.
  4. **Connectors:** Grid of pre-seeded connectors (OpenAlex, arXiv, Crossref, Wikipedia, GitHub Repositories, DuckDuckGo Instant Answer, RSS/Atom Feed, Custom Webhook/JSON API, Local Folder Watch) with enable toggle, status dot, configure modal, Test Connection action, and Add Custom Connector modal.
  5. **Settings:** LLM provider selector (`auto` / Built-in Extractive, `openai`, `gemini`, `anthropic`, `groq`, `ollama`, `custom`), API key, base URL, model name, desktop/local download links (`https://github.com/krishan3690kk-arch/open-research/releases`), and Open Source / About panel.

### Packaging & Local Distribution
- Single local port `3847` (configurable via `PORT`). Express serves both `/api/*` and static `../client/dist` with SPA fallback.
- Downloadable self-contained portable release (`OpenResearch-v1.0.0-portable.zip`) with one-click launchers (`Start-OpenResearch.bat` / `Start-OpenResearch.sh`) plus optional lightweight Electron wrapper (`electron/`).

---

## 4. Canonical Data Models

```ts
type ResearchMode = 'general' | 'academic' | 'summarize' | 'fact_check' | 'code';

interface SourceItem {
  id: string;
  index: number;           // 1-based inline citation marker [index]
  title: string;
  url?: string;
  snippet: string;
  type: 'web' | 'academic' | 'code' | 'uploaded' | 'image' | 'rss' | 'connector';
  domain?: string;
  authors?: string[];
  year?: number | string;
  venue?: string;
  doi?: string;
  relevanceScore?: number; // 0..1 or 0..100 normalized consistently by backend
  isUploaded?: boolean;
  sourceId?: string;       // links back to Library source id when uploaded
}

interface FactCheckResult {
  verdict: 'Supported' | 'Mostly Supported' | 'Mixed' | 'Refuted' | 'Unverified';
  confidence: number;      // 0..100
  claims?: Array<{
    claim: string;
    verdict: FactCheckResult['verdict'];
    evidenceFor: string[];
    evidenceAgainst: string[];
    citations: number[];
  }>;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;         // Markdown with inline [1], [2] markers
  mode?: ResearchMode;
  sources?: SourceItem[];
  attachedSourceIds?: string[];
  followUps?: string[];
  factCheck?: FactCheckResult;
  engine?: string;         // e.g. 'extractive' | 'openai:gpt-4o-mini' | 'ollama:...'
  createdAt: string;       // ISO timestamp
}

interface ChatThread {
  id: string;
  title: string;
  mode: ResearchMode;
  messages: Message[];
  createdAt: string;
  updatedAt: string;
}
```

---

## 5. REST API Contract (`server/` ↔ `client/`)

Base URL: `http://localhost:3847` (Vite dev server proxies `/api` → `http://localhost:3847`). All JSON endpoints return `application/json` and use standard HTTP status codes (`200`, `201`, `400`, `404`, `500`) with `{ error: string }` on failures.

### System & Health
- `GET /api/health` → `{ status, version, uptime, modes, connectorsCount, schedulesCount, llm: { provider, configured, model } }`

### Chats & Research
- `GET /api/chats` → list of chat summaries (`id, title, mode, messageCount, createdAt, updatedAt`)
- `POST /api/chats` `{ title?, mode? }` → creates empty chat thread
- `GET /api/chats/:id` → full `ChatThread` including `messages[]`
- `DELETE /api/chats/:id` → deletes chat thread
- `POST /api/research`
  - Request: `{ query: string, mode?: ResearchMode, chatId?: string, sourceIds?: string[] }`
  - Response: `{ chat: ChatThread, message: Message, sources: SourceItem[], followUps?: string[], factCheck?: FactCheckResult, engine?: string }`
  - Behavior: creates a new chat if `chatId` omitted; retrieves live sources via enabled connectors + BM25/TF-IDF ranked chunks from uploaded `sourceIds`; runs configured LLM or built-in extractive multi-source synthesis; guarantees inline `[n]` markers match `sources[].index`.

### Instant Search
- `GET /api/search?q=<string>&mode=<ResearchMode|all>`
  - Response: `{ query, results: Array<{ type: 'chat' | 'message' | 'source' | 'schedule', id, chatId?, title, snippet, mode?, updatedAt?, score }> }`

### Sources & File Uploads
- `GET /api/sources` → list of uploaded sources (`id, name, originalName, mimeType, size, kind, preview, chunkCount, createdAt`)
- `POST /api/sources/upload` (`multipart/form-data`, field `file` or `files`)
  - Supports images (`.png,.jpg,.jpeg,.webp,.gif,.svg`), docs (`.txt,.md,.csv,.json,.pdf,.html,.xml,.log`), and code files (`.js,.ts,.py,.java,.cpp,.rs,.go,.sql,.sh`, etc.)
  - Response: uploaded source record(s) with extracted text preview, metadata, and chunk count
- `DELETE /api/sources/:id` → removes file from `server/uploads/` and metadata/chunks from `server/data/db.json`

### Task Scheduler
- `GET /api/schedules` → list of scheduled jobs (`id, title, query, mode, frequency, intervalMinutes?, enabled, lastRunAt?, nextRunAt?, status, history[]`)
- `POST /api/schedules` `{ title, query, mode, frequency, intervalMinutes?, enabled? }` → creates job
- `PATCH /api/schedules/:id` `{ title?, query?, mode?, frequency?, intervalMinutes?, enabled? }` → updates job
- `DELETE /api/schedules/:id` → deletes job
- `POST /api/schedules/:id/run` → executes immediately, persists history entry linked to a `chatId`, returns updated job + run result

### Source Connectors
- `GET /api/connectors` → list of built-in & custom connectors (`id, name, type, description, enabled, status, config, isCustom, lastTestedAt?`)
- `POST /api/connectors` `{ name, type, description?, config?, enabled? }` → adds custom connector
- `PATCH /api/connectors/:id` `{ enabled?, name?, config? }` → updates toggle/config
- `DELETE /api/connectors/:id` → deletes custom connector
- `POST /api/connectors/:id/test` → tests connectivity, returns `{ ok: boolean, latencyMs?: number, message: string, sampleCount?: number }`

### Settings
- `GET /api/settings` → `{ provider, model, baseUrl, hasApiKey, ... }` (redacts raw API key or masks it safely)
- `PATCH /api/settings` `{ provider?, apiKey?, model?, baseUrl?, ... }` → persists to `server/data/settings.json`

---

## 6. Verification Checklist (for `@verifier`)
1. `client/dist` builds cleanly with zero TypeScript/Vite errors.
2. `GET /api/health` responds `200` with accurate runtime status.
3. `POST /api/research` works out of the box (no API key) in all 5 modes (`general`, `academic`, `summarize`, `fact_check`, `code`) and returns inline `[n]` citations matching `sources[]`.
4. `POST /api/sources/upload` parses a `.txt` doc and a follow-up `POST /api/research` cites it with `isUploaded: true`.
5. `GET /api/search?q=...` returns ranked hits with highlighted snippets.
6. Scheduler CRUD + `POST /api/schedules/:id/run` executes and links report to a chat.
7. Connectors list + `POST /api/connectors/:id/test` respond accurately.
8. Settings `GET`/`PATCH` persist cleanly without leaking secrets.
9. SPA fallback serves `client/dist/index.html` at `/`.
