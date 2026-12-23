import { prisma } from "@/lib/prisma";
import { fromPrismaMetadata } from "@/lib/document-metadata";

export interface DocumentStatsPayload {
  userId: string;
  role: "admin" | "user";
  userName?: string | null;
  userEmail: string;
}

export interface CategoryBreakdownStat {
  name: string;
  count: number;
  percentage: number;
  color: string;
  sampleFiles: string[];
}

export interface TypeBreakdownStat {
  name: string;
  count: number;
  percentage: number;
  sampleFiles: string[];
}

export interface OrgBreakdownStat {
  name: string;
  count: number;
  percentage: number;
  sampleFiles: string[];
}

export interface KeywordStat {
  name: string;
  count: number;
}

export interface RecentDocStat {
  id: string;
  name: string;
  documentType: string | null;
  category: string | null;
  documentDate: string | null;
  isScanned: boolean;
  chunkCount: number;
  processingStatus: string;
}

export interface DocumentStatsData {
  scope: "admin" | "user";
  scopeLabel: string;
  generatedAt: string;
  summary: {
    totalDocuments: number;
    totalFolders: number;
    totalTypes: number;
    totalCategories: number;
    totalOrganizations: number;
    totalChunks: number;
    scannedCount: number;
    digitalCount: number;
    readyCount: number;
    processingCount: number;
    failedCount: number;
  };
  categories: CategoryBreakdownStat[];
  documentTypes: TypeBreakdownStat[];
  organizations: OrgBreakdownStat[];
  languages: Array<{ name: string; count: number; percentage: number }>;
  topKeywords: KeywordStat[];
  recentDocuments: RecentDocStat[];
  users: {
    totalUsers: number;
    activeNow: number;
    activeNames: string[];
    requestingUser: string;
    isAdmin: boolean;
  };
  technical: {
    aiModel: string;
    storageMb: string;
    vectorChunks: number;
  };
  suggestedQueries: string[];
}

const PALETTE = [
  "#0052FF",
  "#4F46E5",
  "#7C3AED",
  "#0891B2",
  "#059669",
  "#D97706",
  "#E11D48",
  "#475569",
];

function makeAsciiBar(percentage: number, length = 12): string {
  const filled = Math.max(0, Math.min(length, Math.round((percentage / 100) * length)));
  return "█".repeat(filled) + "░".repeat(length - filled);
}

export async function generateDocumentStatsReport({
  userId,
  role,
  userName,
  userEmail,
}: DocumentStatsPayload): Promise<{ json: DocumentStatsData; markdown: string }> {
  const isAdmin = role === "admin";

  const fileWhere = isAdmin
    ? { type: "pdf" }
    : {
        type: "pdf",
        accessLevel: "all" as const,
        OR: [{ ownerId: userId }, { shared: true }],
        NOT: { folder: { accessLevel: "admin" as const } },
      };

  const folderWhere = isAdmin
    ? {}
    : {
        accessLevel: "all" as const,
        OR: [{ ownerId: userId }, { shared: true }],
      };

  const [accessibleFiles, totalFolders] = await Promise.all([
    prisma.file.findMany({
      where: fileWhere,
      include: { documentMetadata: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.folder.count({ where: folderWhere }),
  ]);

  const totalDocuments = accessibleFiles.length;
  let readyCount = 0;
  let processingCount = 0;
  let failedCount = 0;
  let scannedCount = 0;
  let digitalCount = 0;
  let totalChunks = 0;

  const categoryMap = new Map<string, { count: number; sampleFiles: string[] }>();
  const typeMap = new Map<string, { count: number; sampleFiles: string[] }>();
  const orgMap = new Map<string, { count: number; sampleFiles: string[] }>();
  const langMap = new Map<string, number>();
  const keywordMap = new Map<string, number>();

  for (const file of accessibleFiles) {
    if (file.processingStatus === "ready") readyCount++;
    else if (file.processingStatus === "processing") processingCount++;
    else if (file.processingStatus === "failed") failedCount++;

    if (file.isScanned) scannedCount++;
    else digitalCount++;

    totalChunks += file.chunkCount || 0;

    const meta = fromPrismaMetadata(file.documentMetadata, file.name);
    const cat = meta.category || "Uncategorized";
    const docType = meta.documentType || "Unspecified";
    const org = meta.organization || meta.author || "Unspecified";
    const lang = meta.language || "Unknown";

    const cEntry = categoryMap.get(cat) || { count: 0, sampleFiles: [] };
    cEntry.count++;
    if (cEntry.sampleFiles.length < 3) cEntry.sampleFiles.push(file.name);
    categoryMap.set(cat, cEntry);

    const tEntry = typeMap.get(docType) || { count: 0, sampleFiles: [] };
    tEntry.count++;
    if (tEntry.sampleFiles.length < 3) tEntry.sampleFiles.push(file.name);
    typeMap.set(docType, tEntry);

    if (org !== "Unspecified") {
      const oEntry = orgMap.get(org) || { count: 0, sampleFiles: [] };
      oEntry.count++;
      if (oEntry.sampleFiles.length < 3) oEntry.sampleFiles.push(file.name);
      orgMap.set(org, oEntry);
    }

    if (lang !== "Unknown") {
      langMap.set(lang, (langMap.get(lang) || 0) + 1);
    }

    for (const kw of meta.keywords) {
      const key = kw.trim();
      if (!key) continue;
      keywordMap.set(key, (keywordMap.get(key) || 0) + 1);
    }
  }

  const pct = (count: number) =>
    totalDocuments > 0 ? Math.round((count / totalDocuments) * 100) : 0;

  const categories: CategoryBreakdownStat[] = Array.from(categoryMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .map(([name, val], i) => ({
      name,
      count: val.count,
      percentage: pct(val.count),
      color: PALETTE[i % PALETTE.length],
      sampleFiles: val.sampleFiles,
    }));

  const documentTypes: TypeBreakdownStat[] = Array.from(typeMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .map(([name, val]) => ({
      name,
      count: val.count,
      percentage: pct(val.count),
      sampleFiles: val.sampleFiles,
    }));

  const organizations: OrgBreakdownStat[] = Array.from(orgMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 10)
    .map(([name, val]) => ({
      name,
      count: val.count,
      percentage: pct(val.count),
      sampleFiles: val.sampleFiles,
    }));

  const languages = Array.from(langMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, percentage: pct(count) }));

  const topKeywords = Array.from(keywordMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([name, count]) => ({ name, count }));

  const recentDocuments: RecentDocStat[] = accessibleFiles.slice(0, 6).map((file) => {
    const meta = fromPrismaMetadata(file.documentMetadata, file.name);
    return {
      id: file.id,
      name: file.name,
      documentType: meta.documentType,
      category: meta.category,
      documentDate: meta.documentDate,
      isScanned: file.isScanned,
      chunkCount: file.chunkCount || 0,
      processingStatus: file.processingStatus,
    };
  });

  const totalUsers = await prisma.user.count();
  const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);
  const activeUsers = await prisma.user.findMany({
    where: { OR: [{ updatedAt: { gte: thirtyMinsAgo } }, { id: userId }] },
    select: { fullName: true, email: true, id: true },
    take: 8,
  });

  const activeNames = activeUsers.map(
    (u) => (u.fullName || u.email.split("@")[0]) + (u.id === userId ? " (You)" : "")
  );

  const storageSum = await prisma.file.aggregate({
    where: fileWhere,
    _sum: { sizeBytes: true },
  });
  const totalStorageMb = (Number(storageSum._sum.sizeBytes || 0) / (1024 * 1024)).toFixed(2);
  const globalChunkCount = isAdmin ? await prisma.documentChunk.count() : totalChunks;

  const topCat = categories[0]?.name;
  const topType = documentTypes[0]?.name;
  const suggestedQueries = [
    topCat && topCat !== "Uncategorized"
      ? `Summarize all documents in the ${topCat} category`
      : "Summarize the key topics across all my PDF documents",
    topType && topType !== "Unspecified"
      ? `List all ${topType} documents with their dates and key details`
      : "Compare the most recently uploaded PDF documents",
    "Which documents contain dates, deadlines, or action items?",
    "Show documents with financial totals or monetary amounts",
  ];

  const statsJson: DocumentStatsData = {
    scope: isAdmin ? "admin" : "user",
    scopeLabel: isAdmin
      ? "Full Repository (Admin Scope)"
      : "Your Library & Shared Public PDFs",
    generatedAt:
      new Date().toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }) +
      " " +
      new Date().toLocaleTimeString(undefined, { hour12: true }),
    summary: {
      totalDocuments,
      totalFolders,
      totalTypes: documentTypes.length,
      totalCategories: categories.length,
      totalOrganizations: organizations.length,
      totalChunks,
      scannedCount,
      digitalCount,
      readyCount,
      processingCount,
      failedCount,
    },
    categories,
    documentTypes,
    organizations,
    languages,
    topKeywords,
    recentDocuments,
    users: {
      totalUsers,
      activeNow: activeUsers.length,
      activeNames,
      requestingUser: userName || userEmail.split("@")[0],
      isAdmin,
    },
    technical: {
      aiModel: `${process.env.OLLAMA_CHAT_MODEL || "llama3.1:8b"} (Local Ollama)`,
      storageMb: totalStorageMb,
      vectorChunks: globalChunkCount,
    },
    suggestedQueries,
  };

  const md: string[] = [];
  md.push("```doc-stats");
  md.push(JSON.stringify(statsJson, null, 2));
  md.push("```");
  md.push("");
  md.push("## PDF Library Analytics Summary");
  md.push(`**Scope:** ${statsJson.scopeLabel} | **Generated:** ${statsJson.generatedAt}`);
  md.push("");
  md.push("| Metric | Value | Notes |");
  md.push("| :--- | :--- | :--- |");
  md.push(`| **Total PDF Documents** | **${totalDocuments}** | ${readyCount} search-ready, ${processingCount} processing |`);
  md.push(`| **Folders** | **${totalFolders}** | Accessible folders |`);
  md.push(`| **Digital vs Scanned (OCR)** | **${digitalCount} / ${scannedCount}** | ${pct(scannedCount)}% processed with OCR |`);
  md.push(`| **Indexed Vector Chunks** | **${totalChunks}** | Embedded for semantic search |`);
  md.push(`| **Storage Footprint** | **${totalStorageMb} MB** | Stored in PostgreSQL |`);

  if (categories.length > 0) {
    md.push("");
    md.push("### Categories");
    md.push("| Category | Documents | Share | Distribution |");
    md.push("| :--- | :---: | :---: | :--- |");
    for (const c of categories.slice(0, 8)) {
      md.push(`| **${c.name}** | ${c.count} | ${c.percentage}% | \`${makeAsciiBar(c.percentage)}\` |`);
    }
  }

  return { json: statsJson, markdown: md.join("\n") };
}
