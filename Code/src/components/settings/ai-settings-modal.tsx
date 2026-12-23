"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Cpu,
  Check,
  AlertCircle,
  Loader2,
  KeyRound,
  Eye,
  EyeOff,
  ExternalLink,
  Trash2,
  Sparkles,
  Zap,
  ShieldCheck,
} from "lucide-react";
import type { AiProviderName } from "@/lib/ai-config";

interface ProviderInfo {
  id: AiProviderName;
  label: string;
  shortLabel: string;
  requiresApiKey: boolean;
  keyPlaceholder: string;
  docsUrl: string;
  description: string;
  model: string;
  defaultModel: string;
  models: Array<{ id: string; label: string }>;
  hasApiKey: boolean;
  envKeyConfigured: boolean;
  maskedApiKey: string | null;
}

interface AiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (newProvider: AiProviderName, newModel?: string) => void;
}

export default function AiSettingsModal({
  isOpen,
  onClose,
  onSaved,
}: AiSettingsModalProps) {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [activeSavedProvider, setActiveSavedProvider] = useState<AiProviderName>("ollama");
  const [selectedProvider, setSelectedProvider] = useState<AiProviderName>("ollama");
  const [modelByProvider, setModelByProvider] = useState<Record<string, string>>({});
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [embeddingModel, setEmbeddingModel] = useState("nomic-embed-text");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:11434");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    const loadSettings = async () => {
      try {
        const res = await fetch("/api/settings/ai");
        if (!res.ok) throw new Error("Failed to load AI settings");
        const data = await res.json();
        if (!active) return;

        const list: ProviderInfo[] = Array.isArray(data.providers) ? data.providers : [];
        setProviders(list);
        setActiveSavedProvider(data.provider || "ollama");
        setSelectedProvider(data.provider || "ollama");
        setEmbeddingModel(data.embeddingModel || "nomic-embed-text");
        setBaseUrl(data.baseUrl || "http://127.0.0.1:11434");

        const initialModels: Record<string, string> = {};
        for (const p of list) {
          initialModels[p.id] = p.model || p.defaultModel;
        }
        setModelByProvider(initialModels);
        setApiKeyInput("");
        setShowKey(false);
        setStatusMessage(null);
      } catch (err) {
        if (active) {
          setStatusMessage({
            type: "error",
            text: err instanceof Error ? err.message : "Could not load AI settings.",
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadSettings();
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const currentInfo = providers.find((p) => p.id === selectedProvider);
  const selectedModel = modelByProvider[selectedProvider] ?? currentInfo?.defaultModel ?? "";
  const isPresetModel = Boolean(currentInfo?.models.some((m) => m.id === selectedModel));

  const handleSelectProviderTab = (providerId: AiProviderName) => {
    setSelectedProvider(providerId);
    setApiKeyInput("");
    setShowKey(false);
    setStatusMessage(null);
  };

  const applyServerSnapshot = (data: {
    provider?: AiProviderName;
    model?: string;
    providers?: ProviderInfo[];
  }) => {
    if (Array.isArray(data.providers)) {
      setProviders(data.providers);
      const updatedModels: Record<string, string> = {};
      for (const p of data.providers) {
        updatedModels[p.id] = p.model || p.defaultModel;
      }
      setModelByProvider(updatedModels);
    }
    if (data.provider) {
      setActiveSavedProvider(data.provider);
      setSelectedProvider(data.provider);
      onSaved?.(data.provider, data.model);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          provider: selectedProvider,
          model: selectedModel,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.valid) {
        setStatusMessage({
          type: "success",
          text: data.message || "Connection verified successfully!",
        });
      } else {
        setStatusMessage({
          type: "error",
          text: data.error || "Connection test failed.",
        });
      }
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Network error while testing connection.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: selectedProvider,
          model: selectedModel,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({
          type: "error",
          text: data.error || "Failed to save AI settings.",
        });
        return;
      }
      applyServerSnapshot(data);
      setApiKeyInput("");
      setShowKey(false);
      setStatusMessage({
        type: "success",
        text: data.message || "AI provider settings saved!",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Network error while saving settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveKey = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: selectedProvider,
          clearKey: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({
          type: "error",
          text: data.error || "Failed to remove API key.",
        });
        return;
      }
      applyServerSnapshot(data);
      setApiKeyInput("");
      setStatusMessage({
        type: "success",
        text: data.message || "Saved API key removed.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to remove API key.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0052FF] to-indigo-600 text-white shadow-md shadow-[#0052FF]/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                AI Chat Provider Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose local Ollama or add an API key for OpenAI, Gemini, or Anthropic
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] overflow-y-auto px-6 py-5 space-y-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#0052FF]" />
              <span>Loading AI settings…</span>
            </div>
          ) : (
            <>
              {/* Provider Cards */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {providers.map((p) => {
                  const isSelected = p.id === selectedProvider;
                  const isActive = p.id === activeSavedProvider;
                  const isConfigured = !p.requiresApiKey || p.hasApiKey || p.envKeyConfigured;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectProviderTab(p.id)}
                      className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                        isSelected
                          ? "border-[#0052FF] bg-[#0052FF]/5 ring-2 ring-[#0052FF]/15 dark:border-[#4D7CFF] dark:bg-[#4D7CFF]/10"
                          : "border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        {p.id === "ollama" ? (
                          <Cpu className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <Zap className="h-4 w-4 text-[#0052FF] dark:text-[#4D7CFF]" />
                        )}
                        {isActive && (
                          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                            Active
                          </span>
                        )}
                      </div>
                      <span className="mt-2 text-xs font-bold text-slate-900 dark:text-white">
                        {p.shortLabel}
                      </span>
                      <span className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {p.requiresApiKey
                          ? isConfigured
                            ? "Key saved"
                            : "API key"
                          : "Offline"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Provider Details */}
              {currentInfo && (
                <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {currentInfo.label}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {currentInfo.description}
                      </p>
                    </div>
                    {currentInfo.requiresApiKey && (
                      <a
                        href={currentInfo.docsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0052FF] hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-[#4D7CFF]"
                      >
                        <span>Get key</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {/* Model Selection */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Model
                    </label>
                    <select
                      value={isPresetModel ? selectedModel : "__custom__"}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== "__custom__") {
                          setModelByProvider((prev) => ({ ...prev, [selectedProvider]: val }));
                        }
                      }}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 outline-none focus:border-[#0052FF] focus:ring-2 focus:ring-[#0052FF]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {currentInfo.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.id})
                        </option>
                      ))}
                      {!isPresetModel && (
                        <option value="__custom__">Custom ({selectedModel})</option>
                      )}
                    </select>
                    <input
                      type="text"
                      value={selectedModel}
                      onChange={(e) =>
                        setModelByProvider((prev) => ({
                          ...prev,
                          [selectedProvider]: e.target.value,
                        }))
                      }
                      placeholder={currentInfo.defaultModel}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#0052FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    />
                  </div>

                  {/* API Key Input (Cloud Providers) */}
                  {currentInfo.requiresApiKey ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          <KeyRound className="h-3 w-3" />
                          API Key
                        </label>
                        {currentInfo.hasApiKey && (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              Saved: {currentInfo.maskedApiKey}
                            </span>
                            <button
                              type="button"
                              onClick={handleRemoveKey}
                              disabled={saving}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="relative flex items-center">
                        <input
                          type={showKey ? "text" : "password"}
                          value={apiKeyInput}
                          onChange={(e) => setApiKeyInput(e.target.value)}
                          placeholder={
                            currentInfo.hasApiKey
                              ? "Leave blank to keep saved key, or paste a new key"
                              : currentInfo.envKeyConfigured
                              ? "Using server .env key — paste here to override"
                              : `Enter ${currentInfo.shortLabel} API key (${currentInfo.keyPlaceholder})`
                          }
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-3 pr-10 font-mono text-xs text-slate-900 outline-none placeholder:font-sans placeholder:text-slate-400 focus:border-[#0052FF] focus:ring-2 focus:ring-[#0052FF]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((s) => !s)}
                          className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          aria-label={showKey ? "Hide API key" : "Show API key"}
                        >
                          {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <p className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                        Your key is encrypted with AES-256-GCM before being stored in your account.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-50/50 p-3 text-[11px] text-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300">
                      Local endpoint: <code className="font-mono font-semibold">{baseUrl}</code>
                    </div>
                  )}

                  {/* Embeddings Info */}
                  <p className="border-t border-slate-200/60 pt-2.5 text-[10px] leading-relaxed text-slate-500 dark:border-slate-800/60 dark:text-slate-400">
                    <strong>Document Embeddings:</strong> Uses local Ollama{" "}
                    <code className="font-mono">{embeddingModel}</code> (768-dim) by default so
                    your vector index works identically across Ollama, OpenAI, Gemini, and Claude.
                    If Ollama is offline, OpenAI/Gemini 768-dim embeddings are used as fallback when
                    a key is saved.
                  </p>
                </div>
              )}

              {/* Status Feedback */}
              {statusMessage && (
                <div
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                    statusMessage.type === "success"
                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300"
                  }`}
                >
                  {statusMessage.type === "success" ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <span className="leading-snug">{statusMessage.text}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={loading || testing || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
            <span>Test Connection</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || saving || testing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0052FF] to-[#4D7CFF] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:shadow-md disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save & Activate</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
