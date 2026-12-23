// src/lib/document-metadata.ts
//
// General-purpose PDF metadata schema and bidirectional mapping helpers.
//
// To preserve 100% compatibility with the existing PostgreSQL DocumentMetadata
// table without requiring destructive schema migrations, general metadata is
// stored in full inside `rawJson`, while indexed columns mirror the primary
// filterable attributes:
//   - state            -> language
//   - firNumber        -> referenceNumber
//   - firDate          -> documentDate
//   - district         -> category
//   - subDivision      -> documentType
//   - policeStation    -> organization
//   - propertyLoss     -> amount
//   - actsAndSections  -> keywords (string[])
//   - zeroFirReference -> author

export interface ExtractedGeneralMetadata {
  title: string | null;
  document_type: string | null;
  category: string | null;
  author: string | null;
  organization: string | null;
  document_date: string | null;
  reference_number: string | null;
  language: string | null;
  keywords: string[];
  key_entities: string[];
  amount: number | null;
  currency: string | null;
}

export interface DocumentDisplayMetadata {
  title: string | null;
  documentType: string | null;
  category: string | null;
  author: string | null;
  organization: string | null;
  documentDate: string | null; // YYYY-MM-DD
  referenceNumber: string | null;
  language: string | null;
  keywords: string[];
  keyEntities: string[];
  amount: number | null;
  currency: string | null;
}

/** Shape of a Prisma DocumentMetadata row (or partial select of it). */
export interface PrismaDocumentMetadataLike {
  state?: string | null;
  firNumber?: string | null;
  firDate?: Date | string | null;
  district?: string | null;
  subDivision?: string | null;
  policeStation?: string | null;
  propertyLoss?: number | null;
  actsAndSections?: unknown;
  zeroFirReference?: string | null;
  rawJson?: unknown;
}

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "n/a") {
    return null;
  }
  return trimmed;
}

function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function cleanNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const normalized = value.replace(/[^0-9.-]/g, "");
    if (!normalized) return null;
    const parsed = parseFloat(normalized);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function parseDocumentDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw !== "string") return null;
  const str = raw.trim();
  if (!str) return null;

  // 1. YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  const ymdMatch = str.match(/\b(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10) - 1;
    const day = parseInt(ymdMatch[3], 10);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // 2. DD/MM/YYYY / DD-MM-YYYY / DD.MM.YYYY
  const dmyMatch = str.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // 3. Fallback standard parse (UTC midday normalized)
  const fallback = new Date(str);
  if (!Number.isNaN(fallback.getTime())) {
    return new Date(
      Date.UTC(
        fallback.getUTCFullYear(),
        fallback.getUTCMonth(),
        fallback.getUTCDate(),
        12,
        0,
        0
      )
    );
  }

  return null;
}

export function formatIsoDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().split("T")[0];
  }
  const str = value.trim();
  const ymd = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (ymd) return ymd[1];
  const parsed = parseDocumentDate(str);
  return parsed ? parsed.toISOString().split("T")[0] : null;
}

/**
 * Normalizes raw LLM JSON output into a clean ExtractedGeneralMetadata object.
 */
export function normalizeExtractedMetadata(
  raw: Record<string, unknown>
): ExtractedGeneralMetadata {
  return {
    title: cleanString(raw.title),
    document_type: cleanString(raw.document_type ?? raw.documentType),
    category: cleanString(raw.category),
    author: cleanString(raw.author),
    organization: cleanString(raw.organization),
    document_date: cleanString(raw.document_date ?? raw.documentDate),
    reference_number: cleanString(raw.reference_number ?? raw.referenceNumber),
    language: cleanString(raw.language),
    keywords: cleanStringArray(raw.keywords ?? raw.tags ?? raw.topics).slice(0, 12),
    key_entities: cleanStringArray(raw.key_entities ?? raw.keyEntities ?? raw.entities).slice(0, 12),
    amount: cleanNumber(raw.amount ?? raw.total_amount ?? raw.value),
    currency: cleanString(raw.currency),
  };
}

/**
 * Maps ExtractedGeneralMetadata into Prisma DocumentMetadata create/update fields.
 */
export function toPrismaMetadataFields(extracted: ExtractedGeneralMetadata) {
  const parsedDate = parseDocumentDate(extracted.document_date);
  return {
    state: extracted.language,
    firNumber: extracted.reference_number,
    firDate: parsedDate,
    district: extracted.category,
    subDivision: extracted.document_type,
    policeStation: extracted.organization,
    propertyLoss: extracted.amount,
    actsAndSections: extracted.keywords,
    zeroFirReference: extracted.author,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rawJson: JSON.parse(JSON.stringify(extracted)) as any,
  };
}

/**
 * Reads a Prisma DocumentMetadata row into a clean, domain-neutral object.
 * Prefers `rawJson` general fields when present and falls back cleanly to
 * the indexed columns for compatibility with legacy rows.
 */
export function fromPrismaMetadata(
  meta: PrismaDocumentMetadataLike | null | undefined,
  fallbackFileName?: string
): DocumentDisplayMetadata {
  const raw =
    meta?.rawJson && typeof meta.rawJson === "object" && !Array.isArray(meta.rawJson)
      ? (meta.rawJson as Record<string, unknown>)
      : null;

  const isLegacyRaw = Boolean(
    raw &&
      ("fir_number" in raw ||
        "police_station" in raw ||
        "acts_and_sections" in raw ||
        "zero_fir_reference" in raw)
  );

  const fallbackTitle = fallbackFileName
    ? fallbackFileName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim()
    : null;

  if (raw && !isLegacyRaw) {
    const keywords = cleanStringArray(raw.keywords);
    const columnKeywords = cleanStringArray(meta?.actsAndSections);
    return {
      title: cleanString(raw.title) ?? fallbackTitle,
      documentType: cleanString(raw.document_type) ?? cleanString(meta?.subDivision),
      category: cleanString(raw.category) ?? cleanString(meta?.district),
      author: cleanString(raw.author) ?? cleanString(meta?.zeroFirReference),
      organization: cleanString(raw.organization) ?? cleanString(meta?.policeStation),
      documentDate:
        formatIsoDate(meta?.firDate) ??
        formatIsoDate(cleanString(raw.document_date)),
      referenceNumber: cleanString(raw.reference_number) ?? cleanString(meta?.firNumber),
      language: cleanString(raw.language) ?? cleanString(meta?.state),
      keywords: keywords.length > 0 ? keywords : columnKeywords,
      keyEntities: cleanStringArray(raw.key_entities),
      amount: cleanNumber(raw.amount) ?? cleanNumber(meta?.propertyLoss),
      currency: cleanString(raw.currency),
    };
  }

  // Legacy row fallback (maps old fields into neutral labels without breaking display)
  return {
    title: fallbackTitle,
    documentType: isLegacyRaw ? "Document" : cleanString(meta?.subDivision),
    category: cleanString(meta?.district),
    author: cleanString(meta?.zeroFirReference),
    organization: cleanString(meta?.policeStation),
    documentDate: formatIsoDate(meta?.firDate),
    referenceNumber: cleanString(meta?.firNumber),
    language: isLegacyRaw ? null : cleanString(meta?.state),
    keywords: cleanStringArray(meta?.actsAndSections),
    keyEntities: [],
    amount: cleanNumber(meta?.propertyLoss),
    currency: null,
  };
}

export function formatAmountWithCurrency(
  amount: number | null | undefined,
  currency?: string | null
): string | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return null;
  const code = (currency || "").trim().toUpperCase();
  if (code && /^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: code,
        maximumFractionDigits: 2,
      }).format(amount);
    } catch {
      // fall through
    }
  }
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
  }).format(amount);
  return currency ? `${currency} ${formatted}` : formatted;
}
