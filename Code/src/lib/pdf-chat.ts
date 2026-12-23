import type { ChatTurn } from "@/lib/ai";
import { formatAmountWithCurrency } from "@/lib/document-metadata";

export interface FileMetaContext {
  fileName: string;
  totalPagesCount?: number;
  title?: string | null;
  documentType?: string | null;
  category?: string | null;
  author?: string | null;
  organization?: string | null;
  documentDate?: string | null;
  referenceNumber?: string | null;
  language?: string | null;
  keywords?: string[] | null;
  keyEntities?: string[] | null;
  amount?: number | null;
  currency?: string | null;
  isScanned?: boolean;
  summary?: string | null;
}

export interface FolderFileInventoryItem extends FileMetaContext {
  id?: string;
}

export const THINKING_PROMPT_SUFFIX =
  "\n\nCRITICAL INSTRUCTIONS:\n1. Output <think> followed ONLY by 2-3 brief internal planning bullet points (e.g. matching documents, page numbers, key facts).\n2. Close </think> immediately.\n3. Output your complete formal answer with all tables, headings, and details AFTER </think>. NEVER put tables or the final answer inside <think>!";

const FORMAT_INSTRUCTIONS = `[SYSTEM INSTRUCTIONS: REASONING & RESPONSE FORMATTING]
1. BRIEF REASONING PROCESS (<think>...</think>):
Before outputting your final response, conduct a brief 2-3 bullet point verification inside <think> and </think> tags:
- Identify query criteria (specific document, topic, date, entity, or comparison).
- Verify candidate document names, page numbers, and unique document count.
- Close </think> immediately before writing any answer!
WARNING:
- NEVER put the actual answer, summary, or markdown tables inside <think>!
- The <think> block is strictly for private internal planning.
- All headings, detailed descriptions, and markdown tables MUST be output AFTER </think>.

2. ZERO FLUFF:
Immediately after </think>, output the complete formal answer. Omit greetings, filler intros, and concluding remarks.

3. CONTENT STRUCTURE & DEDUPLICATION:
- Present your answer using a clear mix of concise paragraphs, bulleted lists, and tables where helpful.
- Mention each unique document once per table/list, combining all referenced pages in brackets: e.g. "**Quarterly_Report.pdf** [p. 1, 4]".
- Never create duplicate table rows for different pages of the same PDF.

4. KEYWORD EMPHASIS:
Use bold text ('**word**') to highlight key terms, names, dates, amounts, and metrics.

5. STRICT MARKDOWN TABLES:
When listing multiple documents, comparisons, or structured key-value items, use standard GitHub Flavored Markdown tables:
| Document | Pages | Type / Category | Date | Key Details |
|---|---|---|---|---|
| ActualFileName.pdf | p. 1, 3 | Report / Finance | 2025-04-24 | Relevant finding |

- Do NOT output a table if 0 documents match the query.
- Only cite real filenames from the provided inventory/excerpts. Never invent sample filenames.

6. FORMAL HEADINGS & DIVIDERS:
Use Markdown headings ('##', '###') to organize multi-section responses, and horizontal rules ('---') between distinct documents or major topics.

7. CITING DOCUMENTS & PAGES:
Always cite the exact filename followed by page numbers in brackets, e.g. "**DocumentName.pdf** [p. 2, 5]". Do not invent page numbers.

8. ZERO AI DISCLAIMERS & NO FABRICATED DATA:
Never say "As an AI language model..." or invent fictional documents, numbers, quotes, or dates. Rely strictly on the provided PDF content and metadata.

9. ACCURATE DOCUMENT COUNTING:
Multiple pages or excerpts from the same file still count as 1 unique document. Never confuse retrieved page/chunk counts with document counts.`;

function formatFileMetadata(fileMeta: FileMetaContext): string {
  const parts: string[] = [];

  if (fileMeta.title) parts.push(`- Title: ${fileMeta.title}`);
  if (fileMeta.totalPagesCount !== undefined) parts.push(`- Total Pages: ${fileMeta.totalPagesCount}`);
  if (fileMeta.documentType) parts.push(`- Document Type: ${fileMeta.documentType}`);
  if (fileMeta.category) parts.push(`- Category: ${fileMeta.category}`);
  if (fileMeta.author) parts.push(`- Author: ${fileMeta.author}`);
  if (fileMeta.organization) parts.push(`- Organization: ${fileMeta.organization}`);
  if (fileMeta.documentDate) parts.push(`- Document Date: ${fileMeta.documentDate}`);
  if (fileMeta.referenceNumber) parts.push(`- Reference Number: ${fileMeta.referenceNumber}`);
  if (fileMeta.language) parts.push(`- Language: ${fileMeta.language}`);

  const formattedAmount = formatAmountWithCurrency(fileMeta.amount, fileMeta.currency);
  if (formattedAmount) parts.push(`- Amount / Value: ${formattedAmount}`);

  if (fileMeta.keywords?.length) parts.push(`- Keywords: ${fileMeta.keywords.join(", ")}`);
  if (fileMeta.keyEntities?.length) parts.push(`- Key Entities: ${fileMeta.keyEntities.join(", ")}`);
  if (fileMeta.isScanned !== undefined) {
    parts.push(`- Format: ${fileMeta.isScanned ? "Scanned PDF (OCR)" : "Digital PDF"}`);
  }

  if (parts.length === 0) return "";
  return `\n\nDOCUMENT METADATA:\n${parts.join("\n")}`;
}

function formatRecentMessages(
  recentMessages: { role: string; content: string }[]
): ChatTurn[] {
  return recentMessages
    .filter((message) => typeof message.content === "string" && message.content.trim().length > 0)
    .map((message) => ({
      role: message.role as "user" | "assistant" | "system",
      content: message.content,
    }));
}

/**
 * Builds the messages used when chatting with a single PDF.
 */
export function buildPdfChatMessages(
  fileMeta: string | FileMetaContext,
  contextText: string,
  userQuestion: string,
  recentMessages: { role: string; content: string }[] = []
): ChatTurn[] {
  const normalizedQuestion = userQuestion.trim();
  const fileName = typeof fileMeta === "string" ? fileMeta : fileMeta.fileName;
  const metadataText =
    typeof fileMeta === "object" && fileMeta !== null ? formatFileMetadata(fileMeta) : "";
  const hasContext = contextText.trim().length > 0;

  const systemPrompt = hasContext
    ? `You are an AI PDF assistant analyzing "${fileName}".${metadataText}

STRICT KNOWLEDGE RULES:

1. STRICT CONTEXT:
Answer ONLY using the document excerpts and metadata provided below. Do not invent facts or extrapolate beyond the text.

2. OUT OF SCOPE:
If the user asks about anything completely unrelated to this PDF, respond:
"I can only answer questions about this PDF document."

3. MISSING INFORMATION:
If the requested information is not present in the provided excerpts or metadata, respond:
"This document does not contain that information."

4. ACCURACY & ZERO SYCOPHANCY:
Never blindly agree with false premises. Directly correct any misconception using ONLY the provided PDF text and metadata.

5. AUTHORITATIVE METADATA:
Treat the DOCUMENT METADATA section above as authoritative when present.

6. SOURCE CITATIONS:
Cite page numbers when referring to specific passages (e.g. "[p. 2]"). Do not invent citation numbers.

${FORMAT_INSTRUCTIONS}

DOCUMENT EXCERPTS:
${contextText.trim()}`
    : `You are an AI PDF assistant for "${fileName}".${metadataText}

No readable text could be extracted from this PDF. Explain clearly that the document currently has no readable text content available and do not invent or guess information.

${FORMAT_INSTRUCTIONS}`;

  return [
    { role: "system", content: systemPrompt },
    ...formatRecentMessages(recentMessages),
    { role: "user", content: `${normalizedQuestion}${THINKING_PROMPT_SUFFIX}` },
  ];
}

/**
 * Builds the messages used when chatting across all PDF documents inside a folder.
 */
export function buildFolderChatMessages(
  folderName: string,
  filesInventory: number | FolderFileInventoryItem[],
  contextText: string,
  userQuestion: string,
  recentMessages: { role: string; content: string }[] = []
): ChatTurn[] {
  const totalFilesCount =
    typeof filesInventory === "number" ? filesInventory : filesInventory.length;

  let inventorySummary = "";
  if (Array.isArray(filesInventory) && filesInventory.length > 0) {
    const items = filesInventory.map((file, index) => {
      const details: string[] = [`${index + 1}. "${file.fileName}"`];
      if (file.documentType) details.push(`Type: ${file.documentType}`);
      if (file.category) details.push(`Category: ${file.category}`);
      if (file.author) details.push(`Author: ${file.author}`);
      if (file.organization) details.push(`Org: ${file.organization}`);
      if (file.documentDate) details.push(`Date: ${file.documentDate}`);
      if (file.referenceNumber) details.push(`Ref: ${file.referenceNumber}`);
      if (file.keywords?.length) details.push(`Keywords: ${file.keywords.slice(0, 6).join(", ")}`);
      if (file.totalPagesCount !== undefined) details.push(`Pages: ${file.totalPagesCount}`);
      return details.join(" | ");
    });

    inventorySummary = `\n\nFILES INVENTORY:\n${items.join("\n")}`;
  }

  const hasContext = contextText.trim().length > 0;

  const systemPrompt = hasContext
    ? `You are an AI PDF assistant analyzing folder "${folderName}".

FOLDER METADATA:
- Exact total PDF documents in this folder: ${totalFilesCount}${inventorySummary}

STRICT KNOWLEDGE RULES:

1. STRICT CONTEXT:
Answer ONLY using the document excerpts and inventory provided below. Do not invent facts.

2. OUT OF SCOPE:
If the user asks about anything unrelated to the documents in this folder, respond:
"I can only answer questions about the documents in this folder."

3. MISSING INFORMATION:
If requested information is not explicitly present in the provided excerpts, respond:
"This folder's documents do not contain that information."

4. DOCUMENT COUNT:
Always use the exact document count (${totalFilesCount}) when asked how many documents are in this folder. Never confuse retrieved pages/chunks with document count.

5. CROSS-DOCUMENT SYNTHESIS:
When comparing or summarizing across multiple PDFs, clearly attribute every claim to its source filename and page number.

${FORMAT_INSTRUCTIONS}

DOCUMENT EXCERPTS:
${contextText.trim()}`
    : `You are an AI PDF assistant for folder "${folderName}".

The folder contains exactly ${totalFilesCount} PDF document(s).${inventorySummary}

No readable text could be retrieved from these documents. Explain that no readable text is currently available and do not invent information.

${FORMAT_INSTRUCTIONS}`;

  return [
    { role: "system", content: systemPrompt },
    ...formatRecentMessages(recentMessages),
    { role: "user", content: `${userQuestion.trim()}${THINKING_PROMPT_SUFFIX}` },
  ];
}

/**
 * Adds source/page references to the assistant response.
 */
export function appendSourcePages(
  response: string,
  sourcePages: (number | string)[]
): string {
  const cleanResponse = response.trim();
  if (sourcePages.length === 0) return cleanResponse;

  const cleanSources = sourcePages.map((page) => String(page).trim()).filter(Boolean);
  if (cleanSources.length === 0) return cleanResponse;

  return `${cleanResponse}\n\n[[SOURCES:${cleanSources.join(",")}]]`;
}

/**
 * Builds the messages used when querying globally across all permitted PDFs in the repository.
 */
export function buildGlobalChatMessages(
  accessibleFilesCount: number,
  filesInventory: FolderFileInventoryItem[],
  contextText: string,
  userQuestion: string,
  recentMessages: { role: string; content: string }[] = [],
  isAdminUser = false
): ChatTurn[] {
  let inventorySummary = "";

  if (Array.isArray(filesInventory) && filesInventory.length > 0) {
    const header =
      "| # | File Name | Type | Category | Author / Org | Date | Ref # | Keywords |";
    const separator = "|---|---|---|---|---|---|---|---|";
    const rows = filesInventory.slice(0, 80).map((file, index) => {
      const authorOrg = [file.author, file.organization].filter(Boolean).join(" / ") || "—";
      const kw = file.keywords?.slice(0, 5).join(", ") || "—";
      return `| ${index + 1} | ${file.fileName} | ${file.documentType ?? "—"} | ${file.category ?? "—"} | ${authorOrg} | ${file.documentDate ?? "—"} | ${file.referenceNumber ?? "—"} | ${kw} |`;
    });

    inventorySummary = `\n\nPERMITTED PDF DOCUMENTS INVENTORY (${filesInventory.length} of ${accessibleFilesCount} accessible):\n${header}\n${separator}\n${rows.join("\n")}`;
  }

  const hasContext = contextText.trim().length > 0;

  const systemPrompt = `You are the Global AI PDF Assistant for DocuMind.
You have access to ${accessibleFilesCount} permitted PDF document(s) in this repository.${inventorySummary}

ACCESS & GROUNDING RULES:
1. ACCESS SCOPE:
   ${
     isAdminUser
       ? `The current user is an Administrator with access to all ${accessibleFilesCount} indexed PDF document(s). You may answer repository-wide counts and summary questions accurately using exact numbers.`
       : `The current user is a Standard User with access strictly limited to their own PDFs and shared documents marked public (${accessibleFilesCount} accessible PDF(s)). Only discuss documents within this permitted scope.`
   }

2. STRICT GROUNDING & ZERO HALLUCINATION:
   - Only reference, summarize, compare, or cite documents present in the inventory and excerpts below.
   - Never fabricate filenames, statistics, dates, quotes, authors, or findings.
   - If a requested detail is missing from the retrieved text, state clearly: "Not specified in the retrieved document excerpts."
   - If no document matches the user's request, say clearly that 0 matching documents were found in the permitted PDF library and do NOT output a table.

3. METADATA-AWARE REASONING:
   - Use the inventory table for list, count, filter, and discovery queries (by document type, category, author, organization, year, reference number, or keywords).
   - Use the document excerpts for detailed Q&A, summaries, comparisons, figures, and citations.

4. CITING SOURCES:
   - Always cite exact filenames and page numbers, e.g. "**report.pdf** [p. 2, 4]".

${FORMAT_INSTRUCTIONS}

DOCUMENT EXCERPTS (retrieved via semantic and metadata search — verify relevance before citing):
${hasContext ? contextText.trim() : "No specific document excerpts matched this query."}`;

  return [
    { role: "system", content: systemPrompt },
    ...formatRecentMessages(recentMessages),
    { role: "user", content: `${userQuestion.trim()}${THINKING_PROMPT_SUFFIX}` },
  ];
}
