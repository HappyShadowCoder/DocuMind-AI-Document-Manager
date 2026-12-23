# DocuMind — Application Directory (`Code/`)

This directory contains the **Next.js 16** application for DocuMind.

## Quick Commands

```bash
npm install                    # Install dependencies
npx prisma generate            # Generate Prisma client
npx prisma db push             # Sync schema with PostgreSQL (pgvector)
npm run db:seed                # Seed admin@example.com & test@example.com
npm run dev                    # Start dev server on http://localhost:3000
npx tsc --noEmit               # Type-check
npx next build --webpack       # Production build
```

## Key Modules

| Area | Path | Purpose |
| :--- | :--- | :--- |
| **Multi-Provider AI** | [`src/lib/ai.ts`](src/lib/ai.ts) | Streaming chat & 768-d embeddings for Ollama, OpenAI, Gemini, and Anthropic |
| **Encrypted Key Config** | [`src/lib/ai-config.ts`](src/lib/ai-config.ts) | Provider presets & AES-256-GCM key storage |
| **General PDF Metadata** | [`src/lib/document-metadata.ts`](src/lib/document-metadata.ts) | Schema-compatible metadata schema & mappers |
| **RAG & Ingestion** | [`src/lib/pdf-processing.ts`](src/lib/pdf-processing.ts) | Chunking, embedding, metadata extraction & context retrieval |
| **OCR Pipeline** | [`src/services/ocrService.ts`](src/services/ocrService.ts) | `pdf-parse` + `tesseract.js` fallback for scanned PDFs |
| **Hybrid Search API** | [`src/app/api/search/route.ts`](src/app/api/search/route.ts) | Keyword, semantic, and hybrid PDF search with snippets |
| **Library Analytics** | [`src/lib/document-stats.ts`](src/lib/document-stats.ts) | Data aggregation for the interactive `/stats` card |
| **Semantic Cache** | [`src/lib/semantic-cache.ts`](src/lib/semantic-cache.ts) | `pgvector` cache scoped by document fingerprint + model |
| **DB Blob Streaming** | [`src/app/api/files/[id]/serve/route.ts`](src/app/api/files/[id]/serve/route.ts) | Auth-gated PDF streaming from PostgreSQL `FileBlob` |
