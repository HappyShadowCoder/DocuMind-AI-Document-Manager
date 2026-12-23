import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  completeChat,
  embedTexts,
  getAiSettingsForUser,
  type AiSettings,
  type ChatTurn,
} from "@/lib/ai";
import { extractPdfPages, type PdfPageText } from "@/services/ocrService";
import type { FolderFileInventoryItem } from "@/lib/pdf-chat";
import {
  fromPrismaMetadata,
  normalizeExtractedMetadata,
  toPrismaMetadataFields,
  type ExtractedGeneralMetadata,
} from "@/lib/document-metadata";
import { toPrismaAiProviderEnum } from "@/lib/ai-config";

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 150;

export interface TextChunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
}

export function chunkPdfPages(pages: PdfPageText[]): TextChunk[] {
  const chunks: TextChunk[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    const text = page.text.trim();
    if (!text) continue;

    if (text.length <= CHUNK_SIZE) {
      chunks.push({ chunkIndex: chunkIndex++, pageNumber: page.pageNumber, content: text });
      continue;
    }

    let start = 0;
    while (start < text.length) {
      const end = Math.min(start + CHUNK_SIZE, text.length);
      const slice = text.slice(start, end).trim();
      if (slice) {
        chunks.push({ chunkIndex: chunkIndex++, pageNumber: page.pageNumber, content: slice });
      }
      if (end >= text.length) break;
      start = Math.max(start + 1, end - CHUNK_OVERLAP);
    }
  }

  return chunks;
}

async function storeChunksWithEmbeddings(
  fileId: string,
  chunks: TextChunk[],
  embeddings: number[][]
): Promise<void> {
  await prisma.documentChunk.deleteMany({ where: { fileId } });

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const sanitizedContent = chunk.content.replace(/\0|\u0000/g, "");
    const vectorString = `[${embeddings[i].join(",")}]`;

    await prisma.$executeRaw`
      INSERT INTO "DocumentChunk" ("id", "fileId", "chunkIndex", "pageNumber", "content", "tokenCount", "embedding", "createdAt")
      VALUES (
        ${randomUUID()},
        ${fileId},
        ${chunk.chunkIndex},
        ${chunk.pageNumber},
        ${sanitizedContent},
        ${Math.ceil(sanitizedContent.length / 4)},
        ${vectorString}::vector,
        NOW()
      )
    `;
  }
}

async function generateSummary(fullText: string, fileName: string, settings: AiSettings): Promise<string> {
  const excerpt = fullText.slice(0, 8000);
  const messages: ChatTurn[] = [
    {
      role: "system",
      content:
        "Summarize the PDF document in 2-4 concise sentences. Mention the document type, purpose, and key topics covered. Do not invent details.",
    },
    {
      role: "user",
      content: `Document: "${fileName}"\n\n${excerpt}`,
    },
  ];

  return completeChat(messages, settings);
}

async function extractDocumentMetadata(
  fullText: string,
  fileName: string,
  settings: AiSettings
): Promise<ExtractedGeneralMetadata | null> {
  const excerpt = fullText.slice(0, 12000);
  const systemPrompt = `You are a structured document metadata extraction assistant.
Analyze the following PDF document and extract general structured metadata. Return ONLY a valid JSON object with these exact fields. If a field is not clearly present in the document, set it to null (or [] for arrays).

{
  "title": "string or null — document title as shown inside the PDF",
  "document_type": "string or null — e.g. 'Report', 'Research Paper', 'Invoice', 'Contract', 'Policy', 'Manual', 'Resume', 'Letter', 'Specification', 'Form', 'Presentation', 'Article', 'Other'",
  "category": "string or null — broad domain e.g. 'Finance', 'Engineering', 'Legal', 'HR', 'Healthcare', 'Education', 'Operations', 'Research', 'Marketing', 'Government', 'General'",
  "author": "string or null — author, sender, or creator name",
  "organization": "string or null — issuing company, university, agency, or institution",
  "document_date": "string or null — primary document date in YYYY-MM-DD format if available",
  "reference_number": "string or null — invoice #, contract ID, report #, DOI, serial or reference ID if present",
  "language": "string or null — primary language e.g. 'English'",
  "keywords": ["array of 3-8 concise topic tags or keywords"],
  "key_entities": ["array of notable people, companies, products, or locations mentioned"],
  "amount": "number or null — total monetary value if the document is an invoice, budget, quote, or contract with a clear total",
  "currency": "string or null — 3-letter ISO currency code e.g. 'USD', 'EUR', 'INR', 'GBP' if an amount is present"
}

RULES:
- Output ONLY raw JSON. No explanation, no markdown code fences.
- Do not fabricate values that are not in the document.
- For amount, output a plain number without commas or currency symbols (e.g. 12500.50).`;

  const messages: ChatTurn[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: `Document name: "${fileName}"\n\n${excerpt}` },
  ];

  try {
    const rawResponse = await completeChat(messages, settings);
    const cleaned = rawResponse
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/, "")
      .trim();

    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    const jsonSlice =
      jsonStart !== -1 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;

    const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return normalizeExtractedMetadata(parsed);
  } catch {
    return null;
  }
}

export async function processPdfFile(fileId: string): Promise<void> {
  const fileRecord = await prisma.file.findUnique({ where: { id: fileId } });
  if (!fileRecord) {
    throw new Error("File not found.");
  }

  if (fileRecord.type !== "pdf") {
    throw new Error("Only PDF files can be processed for chat.");
  }

  await prisma.file.update({
    where: { id: fileId },
    data: { processingStatus: "processing", processingError: null },
  });

  try {
    const settings = await getAiSettingsForUser(fileRecord.ownerId);
    const extraction = await extractPdfPages(fileId);
    const pages = extraction.pages;

    if (pages.length === 0) {
      throw new Error(
        "No readable text was found in this PDF. It may be a scanned image-only document."
      );
    }

    const chunks = chunkPdfPages(pages);
    const embeddings = await embedTexts(
      chunks.map((chunk) => chunk.content),
      settings
    );

    if (embeddings.length !== chunks.length) {
      throw new Error("Embedding count did not match chunk count.");
    }

    await storeChunksWithEmbeddings(fileId, chunks, embeddings);

    const fullText = pages.map((page) => page.text).join("\n\n");
    const summary = await generateSummary(fullText, fileRecord.name, settings);

    await prisma.file.update({
      where: { id: fileId },
      data: {
        processingStatus: "ready",
        processingError: null,
        summary,
        processedAt: new Date(),
        chunkCount: chunks.length,
        embeddingProvider: toPrismaAiProviderEnum(settings.provider),
        isScanned: extraction.isScanned,
        ocrEngineUsed: extraction.ocrEngineUsed,
      },
    });

    // Attempt general PDF metadata extraction (non-blocking)
    try {
      const extracted = await extractDocumentMetadata(fullText, fileRecord.name, settings);
      if (extracted) {
        const fields = toPrismaMetadataFields(extracted);
        await prisma.documentMetadata.upsert({
          where: { fileId },
          create: { fileId, ...fields },
          update: fields,
        });
      }
    } catch {
      // Metadata extraction failure should not block PDF processing
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.file.update({
      where: { id: fileId },
      data: {
        processingStatus: "failed",
        processingError: message,
      },
    });
    throw error;
  }
}

export async function ensureDocumentMetadata(fileId: string): Promise<void> {
  try {
    const existing = await prisma.documentMetadata.findUnique({ where: { fileId } });
    if (existing?.rawJson) return;

    const fileRecord = await prisma.file.findUnique({ where: { id: fileId } });
    if (!fileRecord || fileRecord.processingStatus !== "ready") return;

    const chunks = await prisma.documentChunk.findMany({
      where: { fileId },
      orderBy: { chunkIndex: "asc" },
      select: { content: true },
    });

    if (chunks.length === 0) return;

    const fullText = chunks.map((c) => c.content).join("\n\n");
    const settings = await getAiSettingsForUser(fileRecord.ownerId);

    const extracted = await extractDocumentMetadata(fullText, fileRecord.name, settings);
    if (extracted) {
      const fields = toPrismaMetadataFields(extracted);
      await prisma.documentMetadata.upsert({
        where: { fileId },
        create: { fileId, ...fields },
        update: fields,
      });
    }
  } catch {
    // Ignore extraction errors
  }
}

export interface RetrievedContext {
  contextText: string;
  sourcePages: number[];
}

const FULL_CONTEXT_CHUNK_LIMIT = 12;
const FULL_CONTEXT_CHAR_LIMIT = 14000;
const RAG_CHUNK_LIMIT = 8;

export async function retrieveDocumentContext(
  fileId: string,
  query: string,
  settings: AiSettings
): Promise<RetrievedContext> {
  const allChunks = await prisma.documentChunk.findMany({
    where: { fileId },
    orderBy: { chunkIndex: "asc" },
    select: { content: true, pageNumber: true },
  });

  if (allChunks.length === 0) {
    return { contextText: "", sourcePages: [] };
  }

  const totalChars = allChunks.reduce((sum, chunk) => sum + chunk.content.length, 0);
  const useFullDocument =
    allChunks.length <= FULL_CONTEXT_CHUNK_LIMIT || totalChars <= FULL_CONTEXT_CHAR_LIMIT;

  let selectedChunks = allChunks;

  if (!useFullDocument) {
    const [queryEmbedding] = await embedTexts([query], settings);
    const vectorString = `[${queryEmbedding.join(",")}]`;

    selectedChunks = await prisma.$queryRaw<Array<{ content: string; pageNumber: number }>>`
      SELECT "content", "pageNumber"
      FROM "DocumentChunk"
      WHERE "fileId" = ${fileId}
      ORDER BY "embedding" <=> ${vectorString}::vector
      LIMIT ${RAG_CHUNK_LIMIT}
    `;
  }

  const contextText = selectedChunks
    .map((chunk) => `[Page ${chunk.pageNumber}]\n${chunk.content}`)
    .join("\n\n---\n\n");

  const sourcePages = Array.from(new Set(selectedChunks.map((chunk) => chunk.pageNumber))).sort(
    (a, b) => a - b
  );

  return { contextText, sourcePages };
}

export async function retrieveFolderDocumentContext(
  folderId: string,
  query: string,
  settings: AiSettings
): Promise<RetrievedContext> {
  const pdfFiles = await prisma.file.findMany({
    where: { folderId, type: "pdf", processingStatus: "ready" },
    select: { id: true, name: true },
  });

  if (pdfFiles.length === 0) {
    return { contextText: "", sourcePages: [] };
  }

  const fileIds = pdfFiles.map((file) => file.id);
  const fileNameById = new Map(pdfFiles.map((file) => [file.id, file.name]));

  const allChunks = await prisma.documentChunk.findMany({
    where: { fileId: { in: fileIds } },
    orderBy: { chunkIndex: "asc" },
    select: { content: true, pageNumber: true, fileId: true },
  });

  if (allChunks.length === 0) {
    return { contextText: "", sourcePages: [] };
  }

  const totalChars = allChunks.reduce((sum, chunk) => sum + chunk.content.length, 0);
  const useFullDocument =
    allChunks.length <= FULL_CONTEXT_CHUNK_LIMIT || totalChars <= FULL_CONTEXT_CHAR_LIMIT;

  let selectedChunks: Array<{
    content: string;
    pageNumber: number;
    fileId: string;
  }> = allChunks;

  if (!useFullDocument) {
    const [queryEmbedding] = await embedTexts([query], settings);
    const vectorString = `[${queryEmbedding.join(",")}]`;

    selectedChunks = await prisma.$queryRaw<Array<{
      content: string;
      pageNumber: number;
      fileId: string;
    }>>`
      SELECT "content", "pageNumber", "fileId"
      FROM "DocumentChunk"
      WHERE "fileId" = ANY(${fileIds}::text[])
      ORDER BY "embedding" <=> ${vectorString}::vector
      LIMIT ${RAG_CHUNK_LIMIT}
    `;
  }

  const contextText = selectedChunks
    .map((chunk) => {
      const fileName = fileNameById.get(chunk.fileId) ?? "Unknown document";
      return `[Document: ${fileName}] [Page ${chunk.pageNumber}]\n${chunk.content}`;
    })
    .join("\n\n---\n\n");

  const sourcePages = Array.from(new Set(selectedChunks.map((chunk) => chunk.pageNumber))).sort(
    (a, b) => a - b
  );

  return { contextText, sourcePages };
}

export interface GlobalRetrievedContext {
  contextText: string;
  sourceFiles: Array<{ id: string; name: string; pageNumber: number }>;
  filesInventory: FolderFileInventoryItem[];
  totalAccessibleCount: number;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "what", "when", "where", "which", "who", "how", "why",
  "all", "any", "can", "could", "should", "would", "about", "into", "over",
  "under", "find", "show", "list", "give", "tell", "me", "my", "our", "your",
  "pdf", "pdfs", "file", "files", "doc", "docs", "document", "documents",
  "summary", "summarize", "explain", "across", "in", "on", "of", "to", "by",
]);

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

/**
 * Retrieves multi-document context across the entire PDF repository while strictly
 * enforcing user access levels. Supports targeted file/reference mentions,
 * metadata filtering (year, type, category, organization, keywords), and
 * semantic pgvector search with keyword fallback.
 */
export async function retrieveGlobalDocumentContext(
  userId: string,
  userRole: string,
  query: string,
  settings: AiSettings
): Promise<GlobalRetrievedContext> {
  const isAdmin = userRole === "admin";

  const fileWhere: Record<string, unknown> = {
    type: "pdf",
    processingStatus: "ready",
  };

  if (!isAdmin) {
    fileWhere.accessLevel = "all";
    fileWhere.OR = [{ ownerId: userId }, { shared: true }];
    fileWhere.NOT = {
      folder: {
        accessLevel: "admin",
      },
    };
  }

  const accessibleFiles = await prisma.file.findMany({
    where: fileWhere,
    include: {
      documentMetadata: true,
    },
    orderBy: { updatedAt: "desc" },
    take: 150,
  });

  if (accessibleFiles.length === 0) {
    return {
      contextText: "",
      sourceFiles: [],
      filesInventory: [],
      totalAccessibleCount: 0,
    };
  }

  const fileIds = accessibleFiles.map((f) => f.id);
  const fileNameById = new Map(accessibleFiles.map((f) => [f.id, f.name]));

  // Build normalized general metadata inventory
  const metadataById = new Map(
    accessibleFiles.map((f) => [f.id, fromPrismaMetadata(f.documentMetadata, f.name)])
  );

  const filesInventory: FolderFileInventoryItem[] = accessibleFiles.map((file) => {
    const meta = metadataById.get(file.id)!;
    return {
      id: file.id,
      fileName: file.name,
      title: meta.title,
      documentType: meta.documentType,
      category: meta.category,
      author: meta.author,
      organization: meta.organization,
      documentDate: meta.documentDate,
      referenceNumber: meta.referenceNumber,
      language: meta.language,
      keywords: meta.keywords,
      amount: meta.amount,
      currency: meta.currency,
      isScanned: file.isScanned,
      summary: file.summary,
    };
  });

  const qLower = query.toLowerCase();
  const qClean = qLower.replace(/[-_./()@]/g, " ").replace(/\s+/g, " ");

  // 1. HIGH-PRIORITY: Check if the user tagged or named specific PDF(s) by filename, title, or reference number
  const specificMatches = accessibleFiles.filter((file) => {
    const meta = metadataById.get(file.id)!;
    const rawName = file.name.toLowerCase();
    const cleanName = rawName.replace(/\.pdf$/i, "");
    const normalizedName = cleanName.replace(/[-_./()]/g, " ").replace(/\s+/g, " ").trim();

    if (qLower.includes(rawName) || (cleanName.length >= 4 && qLower.includes(cleanName))) {
      return true;
    }
    if (normalizedName.length >= 5 && qClean.includes(normalizedName)) {
      return true;
    }
    if (meta.referenceNumber && meta.referenceNumber.length >= 4) {
      const refLower = meta.referenceNumber.toLowerCase();
      const refClean = refLower.replace(/[-_./()]/g, " ").replace(/\s+/g, " ").trim();
      if (qLower.includes(refLower) || (refClean.length >= 4 && qClean.includes(refClean))) {
        return true;
      }
    }
    if (meta.title && meta.title.length >= 8) {
      const titleLower = meta.title.toLowerCase();
      if (qLower.includes(titleLower)) {
        return true;
      }
    }
    return false;
  });

  if (specificMatches.length > 0 && specificMatches.length <= 5) {
    const targetIds = specificMatches.map((f) => f.id);
    const targetedChunks = await prisma.documentChunk.findMany({
      where: { fileId: { in: targetIds } },
      select: { fileId: true, pageNumber: true, content: true, chunkIndex: true },
      orderBy: [{ fileId: "asc" }, { chunkIndex: "asc" }],
    });

    // For large single/multi docs, run vector ranking within just the targeted files
    let selectedChunks: Array<{ fileId: string; pageNumber: number; content: string }> =
      targetedChunks;

    if (targetedChunks.length > 14) {
      try {
        const [queryEmbedding] = await embedTexts([query], settings);
        const vectorString = `[${queryEmbedding.join(",")}]`;
        selectedChunks = await prisma.$queryRaw<
          Array<{ content: string; pageNumber: number; fileId: string }>
        >`
          SELECT "content", "pageNumber", "fileId"
          FROM "DocumentChunk"
          WHERE "fileId" = ANY(${targetIds}::text[])
          ORDER BY "embedding" <=> ${vectorString}::vector
          LIMIT 12
        `;
      } catch {
        selectedChunks = targetedChunks.slice(0, 12);
      }
    }

    const targetedInventory = filesInventory.filter((f) => f.id && targetIds.includes(f.id));
    return formatGlobalContextResult(
      selectedChunks,
      fileNameById,
      targetedInventory,
      accessibleFiles.length
    );
  }

  // 2. Narrow candidates if user mentions a specific year explicitly (e.g. "from 2024", "in 2025")
  let candidateFileIds = fileIds;
  const yearMatch = query.match(/\b(?:in|from|year|dated|during)\s+(20\d{2}|19\d{2})\b/i);
  if (yearMatch) {
    const targetYear = yearMatch[1];
    const yearMatched = accessibleFiles.filter((file) => {
      const meta = metadataById.get(file.id)!;
      return (
        meta.documentDate?.startsWith(targetYear) ||
        file.name.includes(targetYear) ||
        (meta.referenceNumber?.includes(targetYear) ?? false)
      );
    });
    if (yearMatched.length > 0) {
      candidateFileIds = yearMatched.map((f) => f.id);
    }
  }

  // 3. Semantic vector search across candidate files, with keyword fallback
  let selectedChunks: Array<{ content: string; pageNumber: number; fileId: string }> = [];
  try {
    const [queryEmbedding] = await embedTexts([query], settings);
    const vectorString = `[${queryEmbedding.join(",")}]`;

    selectedChunks = await prisma.$queryRaw<
      Array<{ content: string; pageNumber: number; fileId: string }>
    >`
      SELECT "content", "pageNumber", "fileId"
      FROM "DocumentChunk"
      WHERE "fileId" = ANY(${candidateFileIds}::text[])
      ORDER BY "embedding" <=> ${vectorString}::vector
      LIMIT 12
    `;
  } catch (err) {
    console.warn("Vector search failed, falling back to keyword chunk matching:", err);
    const tokens = tokenizeQuery(query).slice(0, 5);
    if (tokens.length > 0) {
      selectedChunks = await prisma.documentChunk.findMany({
        where: {
          fileId: { in: candidateFileIds },
          OR: tokens.map((tok) => ({
            content: { contains: tok, mode: "insensitive" as const },
          })),
        },
        select: { content: true, pageNumber: true, fileId: true },
        take: 12,
        orderBy: [{ fileId: "asc" }, { pageNumber: "asc" }],
      });
    }
    if (selectedChunks.length === 0) {
      selectedChunks = await prisma.documentChunk.findMany({
        where: { fileId: { in: candidateFileIds } },
        select: { content: true, pageNumber: true, fileId: true },
        take: 10,
        orderBy: [{ fileId: "asc" }, { pageNumber: "asc" }],
      });
    }
  }

  const targetedInventory =
    candidateFileIds.length < fileIds.length
      ? filesInventory.filter((f) => f.id && candidateFileIds.includes(f.id))
      : filesInventory;

  return formatGlobalContextResult(
    selectedChunks,
    fileNameById,
    targetedInventory,
    accessibleFiles.length
  );
}

function formatGlobalContextResult(
  selectedChunks: Array<{ content: string; pageNumber: number; fileId: string }>,
  fileNameById: Map<string, string>,
  filesInventory: FolderFileInventoryItem[],
  totalAccessibleCount: number
): GlobalRetrievedContext {
  const chunksByFile = new Map<string, Array<{ pageNumber: number; content: string }>>();
  for (const chunk of selectedChunks) {
    const list = chunksByFile.get(chunk.fileId) || [];
    list.push(chunk);
    chunksByFile.set(chunk.fileId, list);
  }

  const contextText = Array.from(chunksByFile.entries())
    .map(([fileId, chunks]) => {
      const fileName = fileNameById.get(fileId) ?? "Unknown document";
      const pages = Array.from(new Set(chunks.map((c) => c.pageNumber))).sort((a, b) => a - b);
      const pageStr = pages.map((p) => `p.${p}`).join(", ");
      const combinedChunks = chunks
        .sort((a, b) => a.pageNumber - b.pageNumber)
        .map((c) => `[Page ${c.pageNumber}]\n${c.content}`)
        .join("\n\n---\n\n");
      return `[DOCUMENT: ${fileName}] (Single Document, Relevant Pages: ${pageStr})\n${combinedChunks}`;
    })
    .join("\n\n====================\n\n");

  const sourceFiles: Array<{ id: string; name: string; pageNumber: number }> = [];
  const seen = new Set<string>();
  for (const chunk of selectedChunks) {
    const key = `${chunk.fileId}:${chunk.pageNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sourceFiles.push({
      id: chunk.fileId,
      name: fileNameById.get(chunk.fileId) ?? "Document",
      pageNumber: chunk.pageNumber,
    });
  }

  return {
    contextText,
    sourceFiles,
    filesInventory,
    totalAccessibleCount,
  };
}
