"use client";

import React, { useMemo, useState } from "react";
import {
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Folder,
  Layers,
  ScanText,
  Search,
  Sparkles,
  Tag,
  Users,
  ArrowRight,
} from "lucide-react";
import type { DocumentStatsData } from "@/lib/document-stats";

interface DocumentStatsCardProps {
  rawJson: string;
  onPromptClick?: (prompt: string) => void;
}

export function DocumentStatsCard({ rawJson, onPromptClick }: DocumentStatsCardProps) {
  const [activeTab, setActiveTab] = useState<"categories" | "orgs" | "ocr" | "recent">(
    "categories"
  );
  const [showTechnical, setShowTechnical] = useState(false);

  const data = useMemo<DocumentStatsData | null>(() => {
    try {
      return JSON.parse(rawJson.trim()) as DocumentStatsData;
    } catch {
      return null;
    }
  }, [rawJson]);

  if (!data) {
    return (
      <div className="my-3 rounded-2xl border border-blue-500/30 bg-blue-50/50 p-4 text-xs text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-blue-300">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 animate-spin text-[#0052FF]" />
          <span>Analyzing PDF library and generating analytics…</span>
        </div>
      </div>
    );
  }

  const { summary, categories, documentTypes, organizations, languages, topKeywords, recentDocuments, users, technical } =
    data;

  const ocrPct = Math.round((summary.scannedCount / Math.max(1, summary.totalDocuments)) * 100);
  const digitalPct = Math.round((summary.digitalCount / Math.max(1, summary.totalDocuments)) * 100);

  return (
    <div className="my-4 w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-md transition-all dark:border-slate-800 dark:bg-slate-900/95">
      {/* Banner */}
      <div className="relative border-b border-slate-200/80 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-5 py-4 text-white dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-blue-400/40 bg-gradient-to-br from-[#0052FF] to-indigo-600 text-white shadow-md shadow-blue-500/20">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                  DOCUMIND ANALYTICS
                </span>
                <span className="rounded-full border border-blue-400/30 bg-blue-500/20 px-2 py-0.5 text-[10px] font-medium text-blue-200">
                  Live Snapshot
                </span>
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                PDF Library Overview & Statistics
              </h3>
              <p className="text-[11px] text-slate-300">
                {data.scopeLabel} • {data.generatedAt}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-300">
            <Users className="h-3.5 w-3.5 text-blue-400" />
            <span>{users.activeNow} Active</span>
          </span>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-2.5 border-b border-slate-200/70 bg-slate-50/70 p-4 dark:border-slate-800/70 dark:bg-slate-900/60 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-800/90">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-medium">Total PDFs</span>
            <FileText className="h-4 w-4 text-[#0052FF]" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {summary.totalDocuments}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />
            <span>{summary.readyCount} indexed</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-800/90">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-medium">Folders</span>
            <Folder className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1">
            <span className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {summary.totalFolders}
            </span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            {summary.totalCategories} categories
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-800/90">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-medium">Vector Chunks</span>
            <Layers className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-1">
            <span className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {summary.totalChunks.toLocaleString()}
            </span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            {technical.storageMb} MB total
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-800/90">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-medium">OCR Scanned</span>
            <ScanText className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-display text-xl font-bold text-amber-600 dark:text-amber-400">
              {summary.scannedCount}
            </span>
            <span className="text-[11px] text-slate-400">({ocrPct}%)</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            {summary.digitalCount} born-digital
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-100/60 px-4 pt-2.5 dark:border-slate-800 dark:bg-slate-900/40">
        {(
          [
            { id: "categories", label: `Categories & Types (${categories.length})`, icon: Tag },
            { id: "orgs", label: `Sources (${organizations.length})`, icon: Building2 },
            { id: "ocr", label: "Digitization & Keywords", icon: Layers },
            { id: "recent", label: `Recent (${recentDocuments.length})`, icon: FileText },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold transition-all ${
                active
                  ? "border-[#0052FF] text-[#0052FF] dark:border-[#4D7CFF] dark:text-[#4D7CFF]"
                  : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-4 sm:p-5">
        {activeTab === "categories" && (
          <div className="space-y-5">
            <div className="space-y-2.5">
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Distribution by Category
              </h4>
              {categories.length === 0 ? (
                <p className="text-xs text-slate-400">No categories extracted yet.</p>
              ) : (
                categories.map((cat) => (
                  <div
                    key={cat.name}
                    className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {cat.name}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {cat.count} PDF{cat.count !== 1 ? "s" : ""}
                        </span>
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                          {cat.percentage}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/60">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(5, cat.percentage)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                    {onPromptClick && cat.name !== "Uncategorized" && (
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onPromptClick(`Summarize all PDF documents in the ${cat.name} category`)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0052FF] hover:underline dark:text-[#4D7CFF]"
                        >
                          Explore category <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {documentTypes.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Document Types
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {documentTypes.map((dt) => (
                    <div
                      key={dt.name}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {dt.name}
                      </span>
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        {dt.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "orgs" && (
          <div className="space-y-3">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Organizations & Authors
            </h4>
            {organizations.length === 0 ? (
              <p className="text-xs text-slate-400">
                No organization or author metadata extracted yet.
              </p>
            ) : (
              organizations.map((org) => (
                <div
                  key={org.name}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {org.name}
                    </span>
                    <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0052FF] dark:bg-blue-900/40 dark:text-blue-300">
                      {org.count} ({org.percentage}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0052FF] to-indigo-500"
                      style={{ width: `${Math.max(5, org.percentage)}%` }}
                    />
                  </div>
                  {org.sampleFiles.length > 0 && (
                    <p className="mt-1.5 truncate font-mono text-[10px] text-slate-400">
                      {org.sampleFiles.join(", ")}
                    </p>
                  )}
                </div>
              ))
            )}

            {languages.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {languages.map((lang) => (
                  <span
                    key={lang.name}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {lang.name}: <strong>{lang.count}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "ocr" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <h5 className="font-display text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Ingestion Breakdown
              </h5>
              <div className="mt-3 space-y-3">
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">Digital PDFs</span>
                    <span className="font-bold">
                      {summary.digitalCount} ({digitalPct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${digitalPct}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">Scanned PDFs (OCR)</span>
                    <span className="font-bold">
                      {summary.scannedCount} ({ocrPct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${ocrPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <h5 className="font-display text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Top Keywords
              </h5>
              {topKeywords.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">No keywords extracted yet.</p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {topKeywords.map((kw) => (
                    <button
                      key={kw.name}
                      type="button"
                      onClick={() =>
                        onPromptClick?.(`Find and summarize PDF documents mentioning "${kw.name}"`)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#0052FF]/50 hover:text-[#0052FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <span>{kw.name}</span>
                      <span className="font-mono text-[10px] text-slate-400">{kw.count}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "recent" && (
          <div className="space-y-2">
            {recentDocuments.length === 0 ? (
              <p className="text-xs text-slate-400">No PDF documents uploaded yet.</p>
            ) : (
              recentDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {doc.name}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {[doc.documentType, doc.category, doc.documentDate]
                        .filter(Boolean)
                        .join(" · ") || "General PDF"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                      {doc.chunkCount} chunks
                    </span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold capitalize text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                      {doc.processingStatus}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Suggested Prompts */}
      {data.suggestedQueries && data.suggestedQueries.length > 0 && onPromptClick && (
        <div className="border-t border-slate-200/70 bg-slate-50/60 p-4 dark:border-slate-800/70 dark:bg-slate-900/60">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Sparkles className="h-3.5 w-3.5 text-[#0052FF]" />
            <span>Quick Questions:</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {data.suggestedQueries.map((query, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onPromptClick(query)}
                className="group inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition-all hover:-translate-y-0.5 hover:border-[#0052FF]/60 hover:bg-blue-50/60 hover:text-[#0052FF] dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:border-[#4D7CFF]/60 dark:hover:text-white"
              >
                <Search className="h-3 w-3 text-slate-400 group-hover:text-[#0052FF]" />
                <span>{query}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Telemetry Footer */}
      <div className="flex items-center justify-between border-t border-slate-200/60 px-4 py-2.5 text-[11px] text-slate-400 dark:border-slate-800/60">
        <span>DocuMind Local PDF Repository</span>
        <button
          type="button"
          onClick={() => setShowTechnical(!showTechnical)}
          className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <span>{showTechnical ? "Hide" : "Show"} System Telemetry</span>
          {showTechnical ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      {showTechnical && (
        <div className="border-t border-slate-200/60 bg-slate-100/70 p-3 text-[11px] text-slate-600 dark:border-slate-800/60 dark:bg-slate-950/60 dark:text-slate-400">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <strong className="text-slate-800 dark:text-slate-200">AI Model:</strong>{" "}
              {technical.aiModel}
            </div>
            <div>
              <strong className="text-slate-800 dark:text-slate-200">Vector Embeddings:</strong>{" "}
              {technical.vectorChunks} pgvector chunks (768-dim)
            </div>
            <div>
              <strong className="text-slate-800 dark:text-slate-200">Storage:</strong>{" "}
              {technical.storageMb} MB
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
