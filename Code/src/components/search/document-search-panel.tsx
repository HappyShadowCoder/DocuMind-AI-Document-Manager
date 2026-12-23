"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  ChevronDown,
  X,
  Eye,
  FileText,
  SlidersHorizontal,
  Calendar,
  Building2,
  Tag,
  AlertCircle,
  Loader2,
  RefreshCw,
  Folder,
  MessageSquare,
  Sparkles,
  ScanText,
  Layers,
  Globe,
} from "lucide-react";
import { formatAmountWithCurrency } from "@/lib/document-metadata";

type SearchMode = "hybrid" | "keyword" | "semantic";

interface SearchResult {
  id: string;
  fileId: string;
  fileName: string;
  title: string | null;
  documentType: string | null;
  category: string | null;
  author: string | null;
  organization: string | null;
  documentDate: string | null;
  referenceNumber: string | null;
  language: string | null;
  keywords: string[];
  keyEntities: string[];
  amount: number | null;
  currency: string | null;
  summary: string | null;
  isScanned: boolean;
  processingStatus: string;
  chunkCount: number;
  sizeBytes: number;
  shared: boolean;
  folderId: string | null;
  folderName: string | null;
  updatedAt: string;
  matchType: "filename" | "metadata" | "content" | "semantic" | "browse";
  matchedPage: number | null;
  snippet: string | null;
  similarity: number | null;
}

interface FilterOptions {
  documentTypes: string[];
  categories: string[];
  organizations: string[];
  languages: string[];
  folders: Array<{ id: string; name: string }>;
}

function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
  placeholder,
  icon: Icon,
  enableSearch = true,
}: {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder: string;
  icon: React.ElementType;
  enableSearch?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchTerm("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    if (open && enableSearch) {
      const id = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(id);
    }
  }, [open, enableSearch]);

  const selectedLabel = options.find((o) => o.value === value)?.label;
  const displayValue = selectedLabel || placeholder;
  const isSet = Boolean(value);

  const filteredOptions = useMemo(() => {
    if (!searchTerm.trim()) return options;
    const term = searchTerm.toLowerCase().trim();
    return options.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [options, searchTerm]);

  return (
    <div className="flex flex-col gap-1.5" ref={ref}>
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
      >
        <Icon className="h-3 w-3" />
        {label}
      </label>
      <div className="relative">
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen((o) => {
              if (o) setSearchTerm("");
              return !o;
            });
          }}
          className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl border px-3 text-sm transition-all duration-200 ${
            isSet
              ? "border-[#0052FF]/40 bg-[#0052FF]/5 text-slate-900 dark:border-[#4D7CFF]/40 dark:bg-[#4D7CFF]/10 dark:text-white"
              : "border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
          } ${disabled ? "cursor-not-allowed opacity-40" : "hover:border-[#0052FF]/40 hover:shadow-sm"}`}
        >
          <span className="truncate">{displayValue}</span>
          <div className="flex shrink-0 items-center gap-1">
            {isSet && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    onChange("");
                  }
                }}
                className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
              >
                <X className="h-2.5 w-2.5" />
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            />
          </div>
        </button>

        {open && (
          <div className="absolute left-0 top-full z-50 mt-1.5 w-full min-w-[210px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {enableSearch && options.length > 5 && (
              <div className="border-b border-slate-100 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={`Search ${label.toLowerCase()}…`}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#0052FF] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setOpen(false);
                      else if (e.key === "Enter" && filteredOptions.length === 1) {
                        onChange(filteredOptions[0].value);
                        setOpen(false);
                        setSearchTerm("");
                      }
                    }}
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSearchTerm("");
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="max-h-52 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-3 text-center text-xs text-slate-400">
                  {searchTerm ? `No matching "${searchTerm}"` : "No options available"}
                </div>
              ) : (
                filteredOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setSearchTerm("");
                    }}
                    className={`w-full px-3 py-2 text-left text-sm transition-colors ${
                      value === opt.value
                        ? "bg-[#0052FF]/10 font-medium text-[#0052FF] dark:bg-[#4D7CFF]/20 dark:text-[#4D7CFF]"
                        : "text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  try {
    const ymdMatch = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
      const year = parseInt(ymdMatch[1], 10);
      const month = parseInt(ymdMatch[2], 10) - 1;
      const day = parseInt(ymdMatch[3], 10);
      return new Date(year, month, day, 12, 0, 0).toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    }
    return new Date(dateStr).toLocaleDateString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(dateStr);
  }
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function matchBadge(matchType: SearchResult["matchType"], similarity: number | null) {
  if (matchType === "semantic") {
    const pct = similarity !== null ? ` ${Math.round(similarity * 100)}%` : "";
    return {
      label: `Semantic${pct}`,
      cls: "bg-purple-50 text-purple-700 border-purple-200/80 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60",
    };
  }
  if (matchType === "content") {
    return {
      label: "Content Match",
      cls: "bg-blue-50 text-[#0052FF] border-blue-200/80 dark:bg-blue-950/40 dark:text-[#4D7CFF] dark:border-blue-800/60",
    };
  }
  if (matchType === "metadata") {
    return {
      label: "Metadata",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    };
  }
  if (matchType === "filename") {
    return {
      label: "Filename",
      cls: "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    };
  }
  return null;
}

export default function DocumentSearchPanel() {
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchMode>("hybrid");
  const [selectedType, setSelectedType] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedOrg, setSelectedOrg] = useState("");
  const [selectedFolder, setSelectedFolder] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [options, setOptions] = useState<FilterOptions>({
    documentTypes: [],
    categories: [],
    organizations: [],
    languages: [],
    folders: [],
  });
  const [loadingOptions, setLoadingOptions] = useState(true);

  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch("/api/search/filters");
        if (res.ok && active) {
          const data = await res.json();
          setOptions({
            documentTypes: data.documentTypes ?? [],
            categories: data.categories ?? [],
            organizations: data.organizations ?? [],
            languages: data.languages ?? [],
            folders: data.folders ?? [],
          });
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoadingOptions(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const runSearch = useCallback(
    async (params: {
      query: string;
      mode: SearchMode;
      documentType: string;
      category: string;
      organization: string;
      folderId: string;
      source: string;
      fromDate: string;
      toDate: string;
    }) => {
      setLoading(true);
      setError(null);
      setWarning(null);
      setSearched(true);
      try {
        const sp = new URLSearchParams();
        if (params.query) sp.set("query", params.query);
        sp.set("mode", params.mode);
        if (params.documentType) sp.set("documentType", params.documentType);
        if (params.category) sp.set("category", params.category);
        if (params.organization) sp.set("organization", params.organization);
        if (params.folderId) sp.set("folderId", params.folderId);
        if (params.source) sp.set("source", params.source);
        if (params.fromDate) sp.set("fromDate", params.fromDate);
        if (params.toDate) sp.set("toDate", params.toDate);

        const res = await fetch(`/api/search?${sp.toString()}`);
        if (!res.ok) throw new Error("Search request failed");
        const data = await res.json();
        setResults(data.results ?? []);
        setTotal(data.total ?? 0);
        setWarning(data.warning ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "An unexpected error occurred.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      runSearch({
        query: searchQuery,
        mode: searchMode,
        documentType: selectedType,
        category: selectedCategory,
        organization: selectedOrg,
        folderId: selectedFolder,
        source: selectedSource,
        fromDate,
        toDate,
      });
    }, 350);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [
    searchQuery,
    searchMode,
    selectedType,
    selectedCategory,
    selectedOrg,
    selectedFolder,
    selectedSource,
    fromDate,
    toDate,
    runSearch,
  ]);

  function clearAll() {
    setSearchQuery("");
    setSelectedType("");
    setSelectedCategory("");
    setSelectedOrg("");
    setSelectedFolder("");
    setSelectedSource("");
    setFromDate("");
    setToDate("");
  }

  const hasFilters = Boolean(
    searchQuery ||
      selectedType ||
      selectedCategory ||
      selectedOrg ||
      selectedFolder ||
      selectedSource ||
      fromDate ||
      toDate
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0052FF]/10">
            <Search className="h-5 w-5 text-[#0052FF]" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              PDF Search
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Search across PDF filenames, extracted content, summaries, and metadata using keyword or semantic search
            </p>
          </div>
        </div>

        {/* Search Mode Toggle */}
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: "hybrid", label: "Hybrid", icon: Layers },
              { id: "keyword", label: "Keyword", icon: Search },
              { id: "semantic", label: "Semantic AI", icon: Sparkles },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = searchMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSearchMode(m.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? "bg-[#0052FF] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Control Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* Main Search Input */}
        <div className="border-b border-slate-100 p-5 dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="pdf-search-bar"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                searchMode === "semantic"
                  ? "Ask by meaning or concept (e.g. 'quarterly revenue growth' or 'termination clause')…"
                  : "Search PDF titles, full text inside pages, summaries, authors, keywords, or reference IDs…"
              }
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm outline-none transition-all focus:border-[#0052FF] focus:bg-white focus:ring-4 focus:ring-[#0052FF]/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#4D7CFF] dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {warning && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertCircle className="h-3.5 w-3.5" />
              {warning}
            </p>
          )}
        </div>

        {/* Facet Filters */}
        <div className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              FILTERS
              {loadingOptions && <Loader2 className="h-3 w-3 animate-spin text-[#0052FF]" />}
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                <RefreshCw className="h-3 w-3" />
                Clear all
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <FilterSelect
              id="filter-type"
              label="Document Type"
              value={selectedType}
              options={options.documentTypes.map((t) => ({ value: t, label: t }))}
              onChange={setSelectedType}
              disabled={options.documentTypes.length === 0}
              placeholder="All Types"
              icon={FileText}
            />

            <FilterSelect
              id="filter-category"
              label="Category"
              value={selectedCategory}
              options={options.categories.map((c) => ({ value: c, label: c }))}
              onChange={setSelectedCategory}
              disabled={options.categories.length === 0}
              placeholder="All Categories"
              icon={Tag}
            />

            <FilterSelect
              id="filter-organization"
              label="Organization"
              value={selectedOrg}
              options={options.organizations.map((o) => ({ value: o, label: o }))}
              onChange={setSelectedOrg}
              disabled={options.organizations.length === 0}
              placeholder="All Organizations"
              icon={Building2}
            />

            <FilterSelect
              id="filter-folder"
              label="Folder"
              value={selectedFolder}
              options={[
                { value: "__root__", label: "Root (No folder)" },
                ...options.folders.map((f) => ({ value: f.id, label: f.name })),
              ]}
              onChange={setSelectedFolder}
              placeholder="All Folders"
              icon={Folder}
            />

            <FilterSelect
              id="filter-source"
              label="Format"
              value={selectedSource}
              options={[
                { value: "digital", label: "Digital PDF" },
                { value: "scanned", label: "Scanned (OCR)" },
              ]}
              onChange={setSelectedSource}
              placeholder="All Formats"
              icon={ScanText}
              enableSearch={false}
            />

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-from-date"
                  className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                >
                  <Calendar className="h-3 w-3" />
                  From
                </label>
                <input
                  id="filter-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs outline-none transition-all hover:border-[#0052FF]/40 focus:border-[#0052FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-to-date"
                  className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                >
                  <Calendar className="h-3 w-3" />
                  To
                </label>
                <input
                  id="filter-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs outline-none transition-all hover:border-[#0052FF]/40 focus:border-[#0052FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-100 bg-white py-16 dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-8 w-8 animate-spin text-[#0052FF]" />
          <p className="text-xs text-slate-400">
            {searchMode === "semantic"
              ? "Running semantic search across indexed PDFs…"
              : "Searching PDF library and page contents…"}
          </p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-100 bg-red-50/50 py-12 text-center dark:border-red-900/30 dark:bg-red-950/20">
          <AlertCircle className="h-8 w-8 text-red-500" />
          <div>
            <p className="text-sm font-semibold text-red-700 dark:text-red-400">Search Failed</p>
            <p className="mt-1 text-xs text-red-500">{error}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              runSearch({
                query: searchQuery,
                mode: searchMode,
                documentType: selectedType,
                category: selectedCategory,
                organization: selectedOrg,
                folderId: selectedFolder,
                source: selectedSource,
                fromDate,
                toDate,
              })
            }
            className="mt-1 flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : searched && results.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-100 bg-white py-20 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
            <FileText className="h-6 w-6 text-slate-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              No matching PDFs found
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              Try a broader query, switch search mode, or upload PDF documents to index them.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Matching Documents
              </span>
              <span className="rounded-full bg-[#0052FF]/10 px-2 py-0.5 text-xs font-bold text-[#0052FF] dark:bg-[#4D7CFF]/20 dark:text-[#4D7CFF]">
                {total ?? results.length}
              </span>
            </div>
            {total !== null && total >= 200 && (
              <span className="text-xs text-slate-400">Showing top 200 results</span>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {results.map((doc) => {
              const badge = matchBadge(doc.matchType, doc.similarity);
              const amountLabel = formatAmountWithCurrency(doc.amount, doc.currency);
              const viewUrl = doc.matchedPage
                ? `/dashboard/pdf/${doc.fileId}?mode=view&page=${doc.matchedPage}`
                : `/dashboard/pdf/${doc.fileId}?mode=view`;
              const chatUrl = doc.matchedPage
                ? `/dashboard/pdf/${doc.fileId}?mode=chat&page=${doc.matchedPage}`
                : `/dashboard/pdf/${doc.fileId}?mode=chat`;

              return (
                <div
                  key={doc.fileId}
                  className="flex flex-col gap-3 p-5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {doc.title || doc.fileName}
                        </h3>
                        <p className="truncate font-mono text-[11px] text-slate-400">
                          {doc.fileName} • {formatBytes(doc.sizeBytes)}
                        </p>
                      </div>

                      {badge && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      )}

                      {doc.matchedPage !== null && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          Page {doc.matchedPage}
                        </span>
                      )}

                      {doc.isScanned && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                          <ScanText className="h-2.5 w-2.5" />
                          OCR
                        </span>
                      )}

                      {doc.shared && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <Globe className="h-2.5 w-2.5" />
                          Shared
                        </span>
                      )}
                    </div>

                    {doc.snippet && (
                      <p className="line-clamp-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:bg-slate-950/50 dark:text-slate-300">
                        {doc.snippet}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {doc.documentType && (
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3 w-3 text-slate-400" />
                          {doc.documentType}
                        </span>
                      )}
                      {doc.category && (
                        <span className="inline-flex items-center gap-1">
                          <Tag className="h-3 w-3 text-slate-400" />
                          {doc.category}
                        </span>
                      )}
                      {(doc.organization || doc.author) && (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-slate-400" />
                          {[doc.author, doc.organization].filter(Boolean).join(" · ")}
                        </span>
                      )}
                      {doc.documentDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          {formatDate(doc.documentDate)}
                        </span>
                      )}
                      {doc.folderName && (
                        <span className="inline-flex items-center gap-1">
                          <Folder className="h-3 w-3 text-slate-400" />
                          {doc.folderName}
                        </span>
                      )}
                      {amountLabel && (
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {amountLabel}
                        </span>
                      )}
                    </div>

                    {doc.keywords.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {doc.keywords.slice(0, 6).map((kw) => (
                          <span
                            key={kw}
                            className="rounded-md bg-[#0052FF]/8 px-2 py-0.5 text-[10px] font-medium text-[#0052FF] dark:bg-[#4D7CFF]/15 dark:text-[#4D7CFF]"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-stretch">
                    <button
                      type="button"
                      onClick={() => router.push(viewUrl)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0052FF]/10 px-3.5 py-2 text-xs font-semibold text-[#0052FF] transition-all hover:bg-[#0052FF] hover:text-white dark:bg-[#4D7CFF]/15 dark:text-[#4D7CFF] dark:hover:bg-[#4D7CFF] dark:hover:text-white"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {doc.matchedPage ? `View p.${doc.matchedPage}` : "View PDF"}
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push(chatUrl)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-all hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Chat AI
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
