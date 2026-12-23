// src/lib/ai-config.ts
//
// Shared AI provider metadata, model presets, and encrypted persistence helpers.
// Stores per-user multi-provider keys & model preferences inside the existing
// `User.openAiApiKey` column (encrypted with AES-256-GCM) so no destructive
// Prisma schema migration is required.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type AiProviderName = "ollama" | "openai" | "gemini" | "anthropic";

export interface ProviderPreset {
  id: AiProviderName;
  label: string;
  shortLabel: string;
  requiresApiKey: boolean;
  keyPlaceholder: string;
  docsUrl: string;
  defaultModel: string;
  models: Array<{ id: string; label: string }>;
  description: string;
}

export const AI_PROVIDER_LIST: ProviderPreset[] = [
  {
    id: "ollama",
    label: "Ollama (Local)",
    shortLabel: "Ollama",
    requiresApiKey: false,
    keyPlaceholder: "",
    docsUrl: "https://ollama.com",
    defaultModel: "llama3.1:8b",
    models: [
      { id: "llama3.1:8b", label: "Llama 3.1 (8B)" },
      { id: "llama3.2:3b", label: "Llama 3.2 (3B)" },
      { id: "qwen2.5:7b", label: "Qwen 2.5 (7B)" },
      { id: "mistral:7b", label: "Mistral (7B)" },
      { id: "gemma2:9b", label: "Gemma 2 (9B)" },
    ],
    description: "Private, offline local inference running on your own machine.",
  },
  {
    id: "openai",
    label: "OpenAI",
    shortLabel: "OpenAI",
    requiresApiKey: true,
    keyPlaceholder: "sk-...",
    docsUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-4o-mini",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o mini" },
      { id: "gpt-4o", label: "GPT-4o" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
      { id: "gpt-4.1", label: "GPT-4.1" },
      { id: "o4-mini", label: "o4-mini" },
    ],
    description: "Fast and capable GPT models via your OpenAI API key.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    shortLabel: "Gemini",
    requiresApiKey: true,
    keyPlaceholder: "AIza...",
    docsUrl: "https://aistudio.google.com/app/apikey",
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
    ],
    description: "Long-context multimodal Gemini models via Google AI Studio.",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    shortLabel: "Claude",
    requiresApiKey: true,
    keyPlaceholder: "sk-ant-...",
    docsUrl: "https://console.anthropic.com/settings/keys",
    defaultModel: "claude-sonnet-4-20250514",
    models: [
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
      { id: "claude-3-7-sonnet-latest", label: "Claude 3.7 Sonnet" },
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku" },
    ],
    description: "Strong reasoning and document analysis via your Anthropic API key.",
  },
];

export const AI_PROVIDER_MAP: Record<AiProviderName, ProviderPreset> = Object.fromEntries(
  AI_PROVIDER_LIST.map((p) => [p.id, p])
) as Record<AiProviderName, ProviderPreset>;

export function isAiProviderName(value: unknown): value is AiProviderName {
  return value === "ollama" || value === "openai" || value === "gemini" || value === "anthropic";
}

export interface StoredProviderEntry {
  apiKey?: string | null;
  model?: string | null;
}

export interface StoredAiConfig {
  activeProvider: AiProviderName;
  providers: Partial<Record<AiProviderName, StoredProviderEntry>>;
}

const STORAGE_PREFIX = "dmcfg1:";

function getEncryptionKey(): Buffer {
  const secret =
    process.env.AI_KEY_ENCRYPTION_SECRET ||
    process.env.JWT_SECRET ||
    "fallback-super-secret-key-change-me";
  return createHash("sha256").update(secret).digest();
}

export function encryptAiConfig(config: StoredAiConfig): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = JSON.stringify(config);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${STORAGE_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function parseStoredAiConfig(
  rawSecret: string | null | undefined,
  dbEnumProvider?: string | null
): StoredAiConfig {
  const fallbackProvider: AiProviderName = isAiProviderName(dbEnumProvider)
    ? dbEnumProvider
    : "ollama";

  if (!rawSecret || typeof rawSecret !== "string" || !rawSecret.trim()) {
    return {
      activeProvider: fallbackProvider,
      providers: {},
    };
  }

  const trimmed = rawSecret.trim();

  if (trimmed.startsWith(STORAGE_PREFIX)) {
    try {
      const rest = trimmed.slice(STORAGE_PREFIX.length);
      const [ivB64, tagB64, dataB64] = rest.split(":");
      if (!ivB64 || !tagB64 || !dataB64) {
        return { activeProvider: fallbackProvider, providers: {} };
      }
      const key = getEncryptionKey();
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
      decipher.setAuthTag(Buffer.from(tagB64, "base64"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataB64, "base64")),
        decipher.final(),
      ]).toString("utf8");
      const parsed = JSON.parse(decrypted) as Partial<StoredAiConfig>;
      const activeProvider: AiProviderName = isAiProviderName(parsed.activeProvider)
        ? parsed.activeProvider
        : fallbackProvider;
      return {
        activeProvider,
        providers: parsed.providers && typeof parsed.providers === "object" ? parsed.providers : {},
      };
    } catch (err) {
      console.warn("Failed to decrypt stored AI config; resetting to defaults:", err);
      return { activeProvider: fallbackProvider, providers: {} };
    }
  }

  // Legacy plaintext OpenAI key compatibility
  return {
    activeProvider: fallbackProvider,
    providers: {
      openai: {
        apiKey: trimmed,
        model: AI_PROVIDER_MAP.openai.defaultModel,
      },
    },
  };
}

export function maskApiKey(key: string | null | undefined): string | null {
  if (!key || !key.trim()) return null;
  const k = key.trim();
  if (k.length <= 8) return "••••••••";
  return `${k.slice(0, 4)}••••••${k.slice(-4)}`;
}

export function getEnvApiKey(provider: AiProviderName): string | null {
  if (provider === "openai") return process.env.OPENAI_API_KEY?.trim() || null;
  if (provider === "gemini") {
    return (
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      null
    );
  }
  if (provider === "anthropic") return process.env.ANTHROPIC_API_KEY?.trim() || null;
  return null;
}

export function getDefaultModel(provider: AiProviderName): string {
  if (provider === "ollama") return process.env.OLLAMA_CHAT_MODEL || AI_PROVIDER_MAP.ollama.defaultModel;
  return AI_PROVIDER_MAP[provider].defaultModel;
}

/**
 * Maps any AiProviderName to the existing PostgreSQL `AiProvider` enum (`ollama` | `openai`).
 * Cloud providers share the `openai` enum slot while model/provider separation is handled
 * inside the encrypted config and semantic cache fingerprint.
 */
export function toPrismaAiProviderEnum(provider: AiProviderName): "ollama" | "openai" {
  return provider === "ollama" ? "ollama" : "openai";
}
