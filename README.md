# OpenResearch

**Local-first, open-source multi-mode AI research workspace with live inline citations, document & image uploads, scheduled research jobs, and extensible source connectors.**

Works out of the box with **zero API keys required** (using intelligent extractive multi-source synthesis over live open APIs and uploaded documents), or plug in your own OpenAI, Gemini, Anthropic, Groq, Ollama, or OpenAI-compatible model.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-green.svg)](https://nodejs.org/)
[![Releases](https://img.shields.io/badge/Download-Latest%20Release-orange.svg)](https://github.com/krishan3690kk-arch/open-research/releases/latest)

---

## One-Click Download

Download the latest portable cross-platform release bundle (includes pre-built UI, Express backend, and double-click launchers for Windows, macOS, and Linux):

- **[Download OpenResearch Latest Release](https://github.com/krishan3690kk-arch/open-research/releases/latest)**

### Quick Launch (Portable Zip)
1. Extract `OpenResearch-v1.0.0-portable.zip`.
2. Make sure [Node.js 18+](https://nodejs.org/) is installed.
3. **Windows**: Double-click `Start-OpenResearch.bat`.
4. **macOS / Linux**: Run `./Start-OpenResearch.sh`.
5. Your browser opens automatically to **`http://localhost:3847`**.

### One-Command Local Installer (From Source)
**Windows (PowerShell):**
```powershell
git clone https://github.com/krishan3690kk-arch/open-research.git
cd open-research
powershell -ExecutionPolicy Bypass -File scripts/install.ps1
```

**macOS / Linux (Bash):**
```bash
git clone https://github.com/krishan3690kk-arch/open-research.git
cd open-research
chmod +x scripts/install.sh && ./scripts/install.sh
```

---

## Key Features

- **5 Focused Research Modes**
  - **General** — Wikipedia, DuckDuckGo Instant Answer, optional RSS/web feeds, and uploaded sources.
  - **Academic** — OpenAlex, arXiv, Crossref, and Semantic Scholar fallback with authors, year, venue, DOI/URL, and abstract snippets.
  - **Summarize** — Executive summaries, key takeaways, structured outlines, and entity/date highlights from topics or uploaded documents.
  - **Fact Check** — Claim breakdown with verdict banner (`Supported`, `Mostly Supported`, `Mixed`, `Refuted`, `Unverified`), confidence score, and evidence for/against.
  - **Code** — GitHub repository search, technical synthesis, and copyable language-tagged code blocks.
- **Grounded Inline Citations** — Every answer links claims back to `[1]`, `[2]`, etc. Click any badge to inspect the exact source snippet, relevance score, and metadata in the right Sources & Evidence drawer.
- **Document & Image Uploads** — Attach PDFs, Markdown, plain text, CSV, JSON, HTML, logs, code files, and images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`). Uploaded text is chunked and ranked with keyword/TF-IDF scoring so answers cite your files directly.
- **Instant Full-Text Chat & Library Search** — Press `Ctrl+K` (`⌘K`) or use the sidebar search box to search across chats, message contents, uploaded sources, and scheduled task reports with highlighted snippets and mode filters.
- **Task Scheduler** — Schedule recurring or one-shot research jobs (hourly, daily, weekly, custom interval, once), trigger them manually, and inspect run history linked to generated threads.
- **Source Connectors** — Built-in toggles and configuration for OpenAlex, arXiv, Crossref, Wikipedia, GitHub Repositories, DuckDuckGo, RSS/Atom feeds, Custom Webhooks/JSON APIs, and Local Folder Watch.
- **Zero-Key Offline Synthesis + Optional LLMs** — Works immediately with no credentials, and supports optional API keys for OpenAI, Gemini, Anthropic, Groq, Ollama (local), or any OpenAI-compatible endpoint.
- **Export & Themes** — Export threads to Markdown, JSON, or Print/PDF. Switch between Obsidian Dark and Paper Light themes.
- **Optional Desktop Wrapper** — Lightweight Electron shell in `electron/` to run OpenResearch as a standalone desktop window.

---

## Architecture & Design Credits

OpenResearch synthesizes UX patterns and local-first engineering practices from:

- **Perplexity** — Focused answer engine, inline citation badges, follow-up suggestions, and Sources drawer.
- **Feynman** — Academic rigor, paper metadata, and literature-grounded clarity.
- **Scria** — Calm structured research workspace, source-grounded notes, and recurring task scheduling.
- **Craft Anything & REA** — Evidence-driven reverse-engineering and clean architectural decomposition methodology applied during design (see `docs/STUDY-AND-ARCHITECTURE.md` for the full study notes).

```text
open-research/
├── client/                  # React + Vite + TypeScript frontend (builds to client/dist)
├── server/                  # Pure-JS ESM Express backend on port 3847
│   ├── src/research.js      # Multi-mode research engine
│   ├── src/llm.js           # Zero-key extractive synthesis + optional LLM providers
│   ├── src/sources.js       # Upload parsing, chunking, and retrieval
│   ├── src/store.js         # Atomic JSON store + full-text search
│   ├── src/scheduler.js     # Persistent task scheduler (30s ticker)
│   └── src/connectors.js    # Built-in & custom connector management
├── electron/                # Optional lightweight Electron desktop wrapper
├── scripts/                 # Installers, dev launcher, and portable release packager
├── docs/                    # Architecture blueprint & study notes
├── Start-OpenResearch.bat   # Windows double-click launcher
├── Start-OpenResearch.sh    # macOS / Linux launcher
└── .github/workflows/       # Automated GitHub Release packaging on tag push v*
```

---

## Manual Development Setup

```bash
# 1. Install backend and frontend dependencies
npm run install:all

# 2. Option A: Run backend + Vite dev server together
npm run dev

# 3. Option B: Build frontend and serve everything from Express (port 3847)
npm run build
npm start
```

- Frontend dev server: `http://localhost:5173` (proxies `/api` to `http://localhost:3847`)
- Full-stack production server: `http://localhost:3847`

### Optional: Build Portable Release Zip
```powershell
npm run package:portable
# Output: dist-release/OpenResearch-v1.0.0-portable.zip
```

### Optional: Run as Desktop App (Electron)
```bash
npm run build
npm install --prefix electron
npm start --prefix electron
```

---

## API Overview

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Version, uptime, available modes, connector/schedule counts, LLM status |
| `GET` | `/api/chats` | List research threads |
| `POST` | `/api/chats` | Create a new thread |
| `GET` | `/api/chats/:id` | Get a thread and its messages |
| `DELETE` | `/api/chats/:id` | Delete a thread |
| `POST` | `/api/research` | Run multi-mode research (`general`, `academic`, `summarize`, `fact_check`, `code`) |
| `GET` | `/api/search?q=...&mode=...` | Full-text search across chats, messages, sources, and reports |
| `GET` | `/api/sources` | List uploaded sources |
| `POST` | `/api/sources/upload` | Upload images, documents, or code files (`multipart/form-data`) |
| `DELETE` | `/api/sources/:id` | Remove an uploaded source |
| `GET` / `POST` | `/api/schedules` | List or create scheduled research jobs |
| `PATCH` / `DELETE` | `/api/schedules/:id` | Update or delete a scheduled job |
| `POST` | `/api/schedules/:id/run` | Trigger a scheduled job immediately |
| `GET` / `POST` | `/api/connectors` | List or add source connectors |
| `PATCH` / `DELETE` | `/api/connectors/:id` | Update or remove a connector |
| `POST` | `/api/connectors/:id/test` | Test connectivity for a connector |
| `GET` / `PATCH` | `/api/settings` | Read or update optional LLM provider and app settings |

---

## Configuration

All settings can be configured directly inside the **Settings** tab in the UI, or via environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3847` | HTTP port for the Express server |
| `OPENRESEARCH_PORT` | `3847` | Optional alias honored by launchers |
| `OPENAI_API_KEY` | — | Optional OpenAI key |
| `GEMINI_API_KEY` | — | Optional Google Gemini key |
| `ANTHROPIC_API_KEY` | — | Optional Anthropic key |
| `GROQ_API_KEY` | — | Optional Groq key |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Optional local Ollama base URL |

User data is stored locally in `server/data/db.json`, `server/data/settings.json`, and `server/uploads/` (all gitignored).

---

## License

MIT License — Copyright (c) 2026 [krishan3690kk-arch](https://github.com/krishan3690kk-arch). See [LICENSE](LICENSE) for details.
