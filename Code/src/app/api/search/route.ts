import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyJwt } from "@/lib/auth";
import { ensureDocumentMetadata } from "@/lib/pdf-processing";
import { embedTexts, getAiSettingsForUser } from "@/lib/ai";
import { fromPrismaMetadata } from "@/lib/document-metadata";

type SearchMode = "hybrid" | "keyword" | "semantic";

function buildSnippet(text: string, query: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (!query) return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}…` : clean;

  const lower = clean.toLowerCase();
  const qLower = query.toLowerCase().trim();
  let idx = lower.indexOf(qLower);

  if (idx === -1) {
    const firstWord = qLower.split(/\s+/).find((w) => w.length >= 3);
    if (firstWord) idx = lower.indexOf(firstWord);
  }

  if (idx === -1) {
    return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}…` : clean;
  }

  const start = Math.max(0, idx - 60);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("auth_token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const payload = await verifyJwt(token);
    if (!payload?.id) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const isAdmin = payload.role === "admin";
    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get("fileId")?.trim() || "";
    const query = searchParams.get("query")?.trim() || "";
    const documentType = searchParams.get("documentType")?.trim() || "";
    const category = searchParams.get("category")?.trim() || "";
    const organization = searchParams.get("organization")?.trim() || "";
    const language = searchParams.get("language")?.trim() || "";
    const folderId = searchParams.get("folderId")?.trim() || "";
    const sourceFilter = searchParams.get("source")?.trim() || ""; // "digital" | "scanned" | ""
    const fromDate = searchParams.get("fromDate")?.trim() || "";
    const toDate = searchParams.get("toDate")?.trim() || "";
    const rawMode = (searchParams.get("mode") || "hybrid").toLowerCase();
    const mode: SearchMode =
      rawMode === "keyword" || rawMode === "semantic" ? rawMode : "hybrid";

    if (fileId) {
      await ensureDocumentMetadata(fileId);
    }

    // Build access-controlled File filter
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fileWhere: Record<string, any> = { type: "pdf" };
    if (fileId) fileWhere.id = fileId;
    if (folderId) {
      fileWhere.folderId = folderId === "__root__" ? null : folderId;
    }
    if (sourceFilter === "scanned") fileWhere.isScanned = true;
    if (sourceFilter === "digital") fileWhere.isScanned = false;

    if (!isAdmin) {
      fileWhere.accessLevel = "all";
      fileWhere.OR = [{ ownerId: payload.id }, { shared: true }];
      fileWhere.NOT = { folder: { accessLevel: "admin" } };
    }

    // Metadata filter pushdown
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const metaWhere: Record<string, any> = {};
    if (category) metaWhere.district = { equals: category, mode: "insensitive" };
    if (documentType) metaWhere.subDivision = { equals: documentType, mode: "insensitive" };
    if (organization) metaWhere.policeStation = { equals: organization, mode: "insensitive" };
    if (language) metaWhere.state = { equals: language, mode: "insensitive" };
    if (fromDate || toDate) {
      const dateRange: Record<string, Date> = {};
      if (fromDate) {
        const d = new Date(fromDate);
        if (!Number.isNaN(d.getTime())) dateRange.gte = d;
      }
      if (toDate) {
        const d = new Date(toDate);
        d.setHours(23, 59, 59, 999);
        if (!Number.isNaN(d.getTime())) dateRange.lte = d;
      }
      if (Object.keys(dateRange).length > 0) metaWhere.firDate = dateRange;
    }

    if (Object.keys(metaWhere).length > 0) {
      fileWhere.documentMetadata = metaWhere;
    }

    const candidateFiles = await prisma.file.findMany({
      where: fileWhere,
      orderBy: { updatedAt: "desc" },
      take: 250,
      select: {
        id: true,
        name: true,
        sizeBytes: true,
        summary: true,
        isScanned: true,
        ocrEngineUsed: true,
        processingStatus: true,
        chunkCount: true,
        shared: true,
        accessLevel: true,
        folderId: true,
        updatedAt: true,
        folder: { select: { id: true, name: true } },
        documentMetadata: true,
      },
    });

    const candidateIds = candidateFiles.map((f) => f.id);
    if (candidateIds.length === 0) {
      return NextResponse.json({ results: [], total: 0, modeUsed: mode });
    }

    // Track best snippet, page match, and score per file
    const matchInfo = new Map<
      string,
      {
        score: number;
        matchType: "filename" | "metadata" | "content" | "semantic" | "browse";
        matchedPage: number | null;
        snippet: string | null;
        similarity: number | null;
      }
    >();

    let modeUsed: SearchMode = mode;
    let semanticWarning: string | null = null;

    if (!query) {
      // No search text: return filtered PDF library sorted by date / updated
      for (const f of candidateFiles) {
        matchInfo.set(f.id, {
          score: 1,
          matchType: "browse",
          matchedPage: null,
          snippet: f.summary ? buildSnippet(f.summary, "", 200) : null,
          similarity: null,
        });
      }
    } else {
      const qLower = query.toLowerCase();
      const tokens = qLower.split(/\s+/).filter((t) => t.length >= 2);

      // A. Keyword / metadata matching (runs in "keyword" and "hybrid")
      if (mode === "keyword" || mode === "hybrid") {
        for (const f of candidateFiles) {
          const meta = fromPrismaMetadata(f.documentMetadata, f.name);
          const nameLower = f.name.toLowerCase();
          const summaryLower = (f.summary || "").toLowerCase();
          const metaBlob = [
            meta.title,
            meta.referenceNumber,
            meta.documentType,
            meta.category,
            meta.author,
            meta.organization,
            meta.language,
            ...meta.keywords,
            ...meta.keyEntities,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

          let score = 0;
          let matchType: "filename" | "metadata" | "content" | null = null;
          let snippet: string | null = f.summary ? buildSnippet(f.summary, query, 200) : null;

          if (nameLower.includes(qLower)) {
            score += 120;
            matchType = "filename";
          } else if (tokens.length > 0 && tokens.every((t) => nameLower.includes(t))) {
            score += 90;
            matchType = "filename";
          }

          if (metaBlob.includes(qLower)) {
            score += 80;
            if (!matchType) matchType = "metadata";
          } else if (tokens.some((t) => metaBlob.includes(t))) {
            const hits = tokens.filter((t) => metaBlob.includes(t)).length;
            score += hits * 20;
            if (!matchType) matchType = "metadata";
          }

          if (summaryLower.includes(qLower)) {
            score += 65;
            snippet = buildSnippet(f.summary || "", query, 220);
            if (!matchType) matchType = "content";
          } else if (tokens.some((t) => summaryLower.includes(t))) {
            score += 20;
            snippet = buildSnippet(f.summary || "", query, 220);
            if (!matchType) matchType = "content";
          }

          if (score > 0 && matchType) {
            matchInfo.set(f.id, {
              score,
              matchType,
              matchedPage: null,
              snippet,
              similarity: null,
            });
          }
        }

        // Full-text chunk search inside PDFs
        const chunkMatches = await prisma.documentChunk.findMany({
          where: {
            fileId: { in: candidateIds },
            content: { contains: query, mode: "insensitive" },
          },
          select: { fileId: true, pageNumber: true, content: true },
          orderBy: [{ fileId: "asc" }, { pageNumber: "asc" }],
          take: 150,
        });

        for (const chunk of chunkMatches) {
          const existing = matchInfo.get(chunk.fileId);
          if (!existing) {
            matchInfo.set(chunk.fileId, {
              score: 70,
              matchType: "content",
              matchedPage: chunk.pageNumber,
              snippet: buildSnippet(chunk.content, query, 240),
              similarity: null,
            });
          } else {
            existing.score += 15;
            if (existing.matchedPage === null) {
              existing.matchedPage = chunk.pageNumber;
              existing.snippet = buildSnippet(chunk.content, query, 240);
            }
          }
        }

        // Multi-token fallback for phrases not appearing contiguously in chunks
        if (matchInfo.size < 10 && tokens.length >= 2) {
          const tokenChunkMatches = await prisma.documentChunk.findMany({
            where: {
              fileId: { in: candidateIds },
              AND: tokens.slice(0, 4).map((tok) => ({
                content: { contains: tok, mode: "insensitive" as const },
              })),
            },
            select: { fileId: true, pageNumber: true, content: true },
            take: 80,
          });
          for (const chunk of tokenChunkMatches) {
            if (!matchInfo.has(chunk.fileId)) {
              matchInfo.set(chunk.fileId, {
                score: 45,
                matchType: "content",
                matchedPage: chunk.pageNumber,
                snippet: buildSnippet(chunk.content, query, 240),
                similarity: null,
              });
            }
          }
        }
      }

      // B. Semantic pgvector search (runs in "semantic" and "hybrid")
      if (mode === "semantic" || mode === "hybrid") {
        try {
          const settings = await getAiSettingsForUser(payload.id);
          const [queryEmbedding] = await embedTexts([query], settings);
          const vectorString = `[${queryEmbedding.join(",")}]`;

          const semanticRows = await prisma.$queryRaw<
            Array<{ fileId: string; pageNumber: number; content: string; distance: number }>
          >`
            SELECT "fileId", "pageNumber", "content",
                   ("embedding" <=> ${vectorString}::vector) AS distance
            FROM "DocumentChunk"
            WHERE "fileId" = ANY(${candidateIds}::text[])
            ORDER BY "embedding" <=> ${vectorString}::vector
            LIMIT 40
          `;

          const seenSemantic = new Set<string>();
          for (const row of semanticRows) {
            if (seenSemantic.has(row.fileId)) continue;
            seenSemantic.add(row.fileId);

            const similarity = Math.max(0, Math.min(1, 1 - Number(row.distance)));
            // Filter out very weak semantic matches in pure semantic mode
            if (mode === "semantic" && similarity < 0.25) continue;
            if (mode === "hybrid" && similarity < 0.35 && !matchInfo.has(row.fileId)) continue;

            const existing = matchInfo.get(row.fileId);
            const semanticScore = Math.round(similarity * 100);
            if (!existing) {
              matchInfo.set(row.fileId, {
                score: semanticScore,
                matchType: "semantic",
                matchedPage: row.pageNumber,
                snippet: buildSnippet(row.content, query, 240),
                similarity,
              });
            } else {
              existing.score += Math.round(semanticScore * 0.5);
              existing.similarity = similarity;
              if (existing.matchedPage === null) {
                existing.matchedPage = row.pageNumber;
                existing.snippet = buildSnippet(row.content, query, 240);
              }
            }
          }
        } catch (err) {
          console.warn("Semantic search unavailable, falling back to keyword:", err);
          if (mode === "semantic") {
            modeUsed = "keyword";
            semanticWarning = "Local AI embedding engine is offline; showing keyword results instead.";
          }
          if (mode === "semantic" && matchInfo.size === 0) {
            // Run simple keyword fallback so user still gets useful results
            const fallbackChunks = await prisma.documentChunk.findMany({
              where: {
                fileId: { in: candidateIds },
                content: { contains: query, mode: "insensitive" },
              },
              select: { fileId: true, pageNumber: true, content: true },
              take: 50,
            });
            for (const f of candidateFiles) {
              if (
                f.name.toLowerCase().includes(qLower) ||
                (f.summary || "").toLowerCase().includes(qLower)
              ) {
                matchInfo.set(f.id, {
                  score: 80,
                  matchType: "filename",
                  matchedPage: null,
                  snippet: f.summary ? buildSnippet(f.summary, query, 220) : null,
                  similarity: null,
                });
              }
            }
            for (const chunk of fallbackChunks) {
              if (!matchInfo.has(chunk.fileId)) {
                matchInfo.set(chunk.fileId, {
                  score: 60,
                  matchType: "content",
                  matchedPage: chunk.pageNumber,
                  snippet: buildSnippet(chunk.content, query, 240),
                  similarity: null,
                });
              }
            }
          }
        }
      }
    }

    const ranked = candidateFiles
      .filter((f) => matchInfo.has(f.id))
      .map((f) => {
        const meta = fromPrismaMetadata(f.documentMetadata, f.name);
        const info = matchInfo.get(f.id)!;
        return {
          id: f.documentMetadata?.id || f.id,
          fileId: f.id,
          fileName: f.name,
          title: meta.title,
          documentType: meta.documentType,
          category: meta.category,
          author: meta.author,
          organization: meta.organization,
          documentDate: meta.documentDate,
          referenceNumber: meta.referenceNumber,
          language: meta.language,
          keywords: meta.keywords,
          keyEntities: meta.keyEntities,
          amount: meta.amount,
          currency: meta.currency,
          summary: f.summary,
          isScanned: f.isScanned,
          ocrEngineUsed: f.ocrEngineUsed,
          processingStatus: f.processingStatus,
          chunkCount: f.chunkCount,
          sizeBytes: Number(f.sizeBytes),
          shared: f.shared,
          accessLevel: f.accessLevel,
          folderId: f.folder?.id || null,
          folderName: f.folder?.name || null,
          updatedAt: f.updatedAt.toISOString(),
          matchType: info.matchType,
          matchedPage: info.matchedPage,
          snippet: info.snippet,
          similarity: info.similarity,
          score: info.score,
        };
      })
      .sort((a, b) => {
        if (query && b.score !== a.score) return b.score - a.score;
        const aDate = a.documentDate || a.updatedAt;
        const bDate = b.documentDate || b.updatedAt;
        return bDate.localeCompare(aDate);
      })
      .slice(0, 200);

    return NextResponse.json({
      results: ranked,
      total: ranked.length,
      modeUsed,
      warning: semanticWarning,
    });
  } catch (err) {
    console.error("Search error:", err);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
