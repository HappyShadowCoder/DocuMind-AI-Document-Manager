<div align="center">

<img src="assets/hero-banner.svg" alt="DocuMind — AI PDF Document Intelligence Platform" width="100%" />

<br />

<p>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white" alt="React 19" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://github.com/pgvector/pgvector"><img src="https://img.shields.io/badge/PostgreSQL_16-pgvector-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL + pgvector" /></a>
  <a href="https://www.prisma.io/"><img src="https://img.shields.io/badge/Prisma-7-2D3748?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Ollama-Local-22C55E?style=flat-square" alt="Ollama Local" />
  <img src="https://img.shields.io/badge/OpenAI-GPT--4o_%7C_4.1_%7C_o4--mini-111827?style=flat-square&logo=openai&logoColor=white" alt="OpenAI" />
  <img src="https://img.shields.io/badge/Google-Gemini_2.5-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/Anthropic-Claude_Sonnet_4-D97757?style=flat-square&logo=anthropic&logoColor=white" alt="Anthropic Claude" />
</p>

<p>
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-features">Features</a> •
  <a href="#-ai-providers">AI Providers</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-environment-variables">Configuration</a> •
  <a href="#-project-structure">Structure</a>
</p>

</div>

---

## Overview

**DocuMind** is a full-stack AI PDF document management and intelligence platform built for **general PDF libraries** — reports, research papers, invoices, contracts, manuals, policies, and scanned documents.

Upload PDFs into an auth-gated PostgreSQL database, automatically extract text (including scanned pages via OCR) and structured metadata, search across every page using **hybrid keyword + semantic vector search**, and chat with **single PDFs, folders, or your entire library** using your choice of **local Ollama** or your own **OpenAI, Google Gemini, or Anthropic API key**.

---

## ⚡ Architecture

<p align="center">
  <img src="assets/architecture.svg" alt="DocuMind End-to-End PDF Ingestion and RAG Pipeline" width="100%" />
</p>

---

## ✨ Features

| Capability | What It Does |
| :--- | :--- |
| **Hybrid PDF Search** | Search filenames, summaries, metadata, and extracted page contents in **Hybrid**, **Keyword**, or **Semantic AI (pgvector)** mode with contextual snippets and direct page links. |
| **Rich Faceted Filters** | Filter by **Document Type**, **Category**, **Organization**, **Folder**, **Format** (Digital vs. Scanned OCR), and **Date Range**. |
| **Multi-Provider AI Chat** | Bring your own API key for **OpenAI**, **Google Gemini**, or **Anthropic (Claude)** — or run 100% locally via **Ollama**. |
| **3 Chat Scopes** | **Single PDF Chat** (side-by-side viewer + citations), **Folder Chat** (multi-doc synthesis), and **Global Chat** (library-wide with access control). |
| **Slash Commands** | Type **`/stats`** for interactive PDF library analytics (categories, types, orgs, OCR ratio, keywords) or **`/doc`** to tag and target a specific PDF. |
| **Automated Metadata** | Extracts `title`, `documentType`, `category`, `author`, `organization`, `documentDate`, `referenceNumber`, `language`, `keywords`, `keyEntities`, and optional `amount`/`currency`. |
| **Dual-Engine OCR** | Uses `pdf-parse` for born-digital PDFs and automatically falls back to `tesseract.js` for scanned or image-only PDFs. |
| **Zero-Disk DB Storage** | Stores raw file bytes in PostgreSQL `FileBlob` (`BYTEA`) and streams them through JWT-authenticated `/api/files/[id]/serve` — zero public upload folders. |
| **Semantic Vector Cache** | `pgvector` cosine cache scoped by document SHA-256 fingerprint + `provider:model` for instant repeated/rephrased answers with persistent **⚡ Cache Hit** badges. |
| **Smooth UI & Motion** | Built with `framer-motion` for fluid message entrances, collapsible `<ThinkingBlock>` reasoning traces, smart chat thread titles, and dark mode. |

---

## 🤖 AI Providers

Switch providers anytime directly from the **Global AI Chat** header pill or **Navbar → Profile → Configure**:

| Provider | Mode | Default Model | Preset Models | Key Required |
| :--- | :--- | :--- | :--- | :---: |
| **Ollama (Local)** | Offline / Local | `llama3.1:8b` | `llama3.1:8b`, `llama3.2:3b`, `qwen2.5:7b`, `mistral:7b`, `gemma2:9b` | No |
| **OpenAI** | Cloud (BYOK) | `gpt-4o-mini` | `gpt-4o-mini`, `gpt-4o`, `gpt-4.1-mini`, `gpt-4.1`, `o4-mini` | Yes (`sk-...`) |
| **Google Gemini** | Cloud (BYOK) | `gemini-2.5-flash` | `gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash` | Yes (`AIza...`) |
| **Anthropic (Claude)** | Cloud (BYOK) | `claude-sonnet-4-20250514` | `claude-sonnet-4-20250514`, `claude-3-7-sonnet-latest`, `claude-3-5-haiku-latest` | Yes (`sk-ant-...`) |

> **Security & Embeddings**
> - API keys are encrypted with **AES-256-GCM** before being stored in your account, and only masked previews are returned to the browser.
> - Vector embeddings remain unified at **768 dimensions** via local Ollama `nomic-embed-text` (with automatic 768-dim fallback to OpenAI `text-embedding-3-small` or Gemini `text-embedding-004` if Ollama is offline), so **Anthropic Claude** works seamlessly with the same search index.
> - Custom model IDs can be typed directly inside the AI Settings modal, with a live **Test Connection** button.

---

## 🔍 Search Modes

- **Hybrid (Default):** Combines exact/partial keyword matches (filename, metadata, summary, page chunks) with pgvector semantic similarity for the highest recall.
- **Keyword:** Fast deterministic matching across filenames, extracted metadata, summaries, and full page text — works even when the AI engine is offline.
- **Semantic AI:** Embeds your query into 768-dim vector space and retrieves conceptually related passages from `DocumentChunk` (gracefully falls back to keyword if embeddings are unavailable).

Clicking **View p.X** on any result opens the PDF viewer directly at the matched page.

---

## 🚀 Quick Start

### 1. Start PostgreSQL (pgvector) & Install

```bash
# Option A: One-click setup script
./setup.sh          # macOS / Linux (or double-click setup.command)
# setup.bat         # Windows

# Option B: Manual setup
docker compose up -d postgres
cd Code
npm install
npx prisma generate
npx prisma db push
npm run db:seed
```

### 2. Launch the App

```bash
./start.sh          # or double-click start.command on macOS
# Or directly:
cd Code && npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**.

### Default Seeded Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@example.com` | `password123` |
| **User** | `test@example.com` | `password123` |

> **PostgreSQL Defaults (`docker-compose.yml`)**: Host `localhost`, Port `5433`, DB `documind`, User `postgres`, Password `password`.
>
> *Note: If you run Ollama locally for offline chat/embeddings, pull the default models with:*
> ```bash
> ollama pull llama3.1:8b
> ollama pull nomic-embed-text
> ```

---

## ⚙️ Environment Variables

Configure these in `Code/.env`:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://postgres:password@localhost:5433/documind?schema=public` | PostgreSQL connection string (`pgvector` required) |
| `JWT_SECRET` | *(generated in setup)* | Secret used to sign auth cookies and derive key encryption |
| `AI_KEY_ENCRYPTION_SECRET` | *(falls back to `JWT_SECRET`)* | Optional dedicated secret for AES-256-GCM API key encryption |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local Ollama endpoint |
| `OLLAMA_CHAT_MODEL` | `llama3.1:8b` | Default local chat model |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Local 768-dim embedding model |
| `OPENAI_API_KEY` | *(optional)* | Server fallback key for OpenAI chat & embeddings |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | *(optional)* | Server fallback key for Google Gemini |
| `ANTHROPIC_API_KEY` | *(optional)* | Server fallback key for Anthropic Claude |
| `SEMANTIC_CACHE_THRESHOLD` | `0.28` | Max cosine distance for semantic cache hits |
| `SEMANTIC_CACHE_MAX_AGE_DAYS` | `30` | Retention period for zero-hit cached entries |

---

## 📁 Project Structure

```text
├── assets/
│   ├── hero-banner.svg                 # Animated README hero banner
│   └── architecture.svg                # Animated PDF → RAG pipeline diagram
├── Code/                               # Next.js 16 application
│   ├── prisma/
│   │   ├── schema.prisma               # User, Folder, File, FileBlob, DocumentChunk, DocumentMetadata, SemanticCache
│   │   ├── migrations/                 # SQL migrations (pgvector, cache, blobs)
│   │   └── seed.ts                     # Default admin & standard user seeder
│   ├── scripts/
│   │   ├── apply-cache-migration.ts    # Apply semantic cache table & IVFFlat index
│   │   └── migrate-files-to-db.ts      # Migrate legacy disk uploads into FileBlob
│   └── src/
│       ├── app/
│       │   ├── api/
│       │   │   ├── admin/cache/        # Semantic cache stats & cleanup
│       │   │   ├── auth/               # Login, logout, session /me
│       │   │   ├── chat/
│       │   │   │   ├── documents/      # Accessible PDF list for /doc tagger
│       │   │   │   └── global/         # Library-wide AI chat & sessions
│       │   │   ├── files/
│       │   │   │   ├── upload/         # Atomic File + FileBlob upload & async indexing
│       │   │   │   └── [id]/           # File details, processing, serve & chat
│       │   │   ├── folders/[id]/chat/  # Folder-scoped multi-PDF chat
│       │   │   ├── search/             # Hybrid / keyword / semantic search & /filters
│       │   │   └── settings/ai/        # Multi-provider AI config & live key test API
│       │   └── dashboard/              # Library UI, PDF Search, Global AI Chat, PDF Viewer
│       ├── components/
│       │   ├── chat/                   # GlobalChatPanel, DocumentStatsCard, ThinkingBlock
│       │   ├── search/                 # DocumentSearchPanel
│       │   └── settings/               # Multi-provider AiSettingsModal
│       ├── lib/
│       │   ├── ai.ts                   # Streaming chat & embeddings (Ollama / OpenAI / Gemini / Anthropic)
│       │   ├── ai-config.ts            # Provider presets & AES-256-GCM key encryption
│       │   ├── chat-title.ts           # Semantic conversation title generator
│       │   ├── document-metadata.ts    # General PDF metadata schema & DB mapping helpers
│       │   ├── document-stats.ts       # Library analytics aggregator (/stats)
│       │   ├── pdf-chat.ts             # Prompt builders & citation formatting
│       │   ├── pdf-processing.ts       # Chunking, ingestion, metadata extraction & RAG retrieval
│       │   └── semantic-cache.ts       # pgvector cache with fingerprint + model scoping
│       └── services/
│           └── ocrService.ts           # pdf-parse + Tesseract.js OCR pipeline
├── docker-compose.yml                  # PostgreSQL 16 + pgvector service
├── setup.sh / setup.command / setup.bat
├── start.sh / start.command
└── LICENSE
```

---

## 🛠️ Scripts & Maintenance

```bash
# Development server (webpack)
cd Code && npm run dev

# Type-check & lint
cd Code && npx tsc --noEmit && npm run lint

# Production build (webpack)
cd Code && npx next build --webpack

# Push schema & seed users
cd Code && npx prisma db push && npm run db:seed

# Apply SemanticCache pgvector table & index
cd Code && npx tsx scripts/apply-cache-migration.ts
```

---

## 🗺️ Roadmap

- [x] General PDF metadata extraction & schema-compatible storage
- [x] Hybrid keyword + semantic PDF search with matched page deep-links
- [x] Interactive `/stats` library analytics dashboard
- [x] Multi-provider BYOK AI chat (Ollama, OpenAI, Google Gemini, Anthropic Claude)
- [ ] Optional per-user embedding provider selector & re-indexing tool
- [ ] Export chat threads & summaries to Markdown / PDF
- [ ] Bulk PDF upload & tag editing

---

## 🤝 Contributing & License

Contributions, issues, and feature requests are welcome — feel free to open a PR or issue!

Licensed under the [MIT License](LICENSE).

<div align="center">
  <sub>Built with ❤️ using Next.js, pgvector, Prisma, and multi-provider AI.</sub>
</div>
