// lib/ai.ts
//
// Multi-provider AI engine for DocuMind.
// Supports streaming chat completions across:
//   - Ollama (Local)
//   - OpenAI (GPT-4o, GPT-4.1, o4-mini, etc.)
//   - Google Gemini (Gemini 2.5 Flash/Pro, 2.0 Flash, etc.)
//   - Anthropic Claude (Sonnet 4, 3.7 Sonnet, 3.5 Haiku, etc.)
//
// Embeddings remain 768-dimensional for pgvector compatibility:
//   1. Prefer local Ollama (`nomic-embed-text`) when reachable so all providers
//      (including Anthropic, which has no embedding API) share the same vector space.
//   2. Fall back to OpenAI (`text-embedding-3-small`, dimensions=768) or Gemini
//      (`text-embedding-004`, outputDimensionality=768) if Ollama is offline.

import { prisma } from "@/lib/prisma";
import {
  getDefaultModel,
  getEnvApiKey,
  parseStoredAiConfig,
  type AiProviderName,
  type StoredAiConfig,
} from "@/lib/ai-config";

export type { AiProviderName };

export const EMBEDDING_DIM = 768;

export interface AiSettings {
  provider: AiProviderName;
  model: string;
  apiKey: string | null;
  /** Stored API keys across all providers (used for embedding fallback) */
  allKeys: Partial<Record<AiProviderName, string>>;
  /** Backward-compat alias */
  openAiApiKey?: string | null;
}

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
const OLLAMA_EMBED_MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

// ---------------------------------------------------------------------------
// Settings resolution
// ---------------------------------------------------------------------------

export function resolveAiSettingsFromConfig(config: StoredAiConfig): AiSettings {
  const provider = config.activeProvider || "ollama";
  const allKeys: Partial<Record<AiProviderName, string>> = {};

  for (const p of ["openai", "gemini", "anthropic"] as const) {
    const key = config.providers[p]?.apiKey?.trim() || getEnvApiKey(p);
    if (key) allKeys[p] = key;
  }

  const model = config.providers[provider]?.model?.trim() || getDefaultModel(provider);
  const apiKey = provider === "ollama" ? null : allKeys[provider] || null;

  return {
    provider,
    model,
    apiKey,
    allKeys,
    openAiApiKey: allKeys.openai || null,
  };
}

export async function getAiSettingsForUser(userId?: string): Promise<AiSettings> {
  if (!userId) {
    return resolveAiSettingsFromConfig({ activeProvider: "ollama", providers: {} });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { aiProvider: true, openAiApiKey: true },
    });

    const config = parseStoredAiConfig(user?.openAiApiKey, user?.aiProvider);
    const resolved = resolveAiSettingsFromConfig(config);

    // If a cloud provider is selected without a key, fall back to Ollama safely
    if (resolved.provider !== "ollama" && !resolved.apiKey) {
      return {
        ...resolved,
        provider: "ollama",
        model: config.providers.ollama?.model?.trim() || getDefaultModel("ollama"),
        apiKey: null,
      };
    }

    return resolved;
  } catch (err) {
    console.warn("Failed to load user AI settings, defaulting to Ollama:", err);
    return resolveAiSettingsFromConfig({ activeProvider: "ollama", providers: {} });
  }
}

// ---------------------------------------------------------------------------
// Small concurrency limiter
// ---------------------------------------------------------------------------

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const current = cursor++;
      results[current] = await fn(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------------------
// Embeddings (768-dim pgvector compatible)
// ---------------------------------------------------------------------------

export async function embedTexts(texts: string[], settings?: AiSettings): Promise<number[][]> {
  if (texts.length === 0) return [];

  // 1. Prefer Ollama nomic-embed-text (keeps vector space unified even when chatting with Claude/OpenAI/Gemini)
  try {
    return await embedWithOllama(texts);
  } catch (ollamaErr) {
    // 2. Fallback to OpenAI 768-dim embeddings if key is available
    const openaiKey = settings?.allKeys?.openai || settings?.openAiApiKey || getEnvApiKey("openai");
    if (openaiKey) {
      try {
        return await embedWithOpenAi(texts, openaiKey);
      } catch (openAiErr) {
        console.warn("OpenAI embedding fallback failed:", openAiErr);
      }
    }

    // 3. Fallback to Gemini 768-dim embeddings if key is available
    const geminiKey = settings?.allKeys?.gemini || getEnvApiKey("gemini");
    if (geminiKey) {
      try {
        return await embedWithGemini(texts, geminiKey);
      } catch (geminiErr) {
        console.warn("Gemini embedding fallback failed:", geminiErr);
      }
    }

    throw ollamaErr;
  }
}

async function embedWithOllama(texts: string[]): Promise<number[][]> {
  return mapWithConcurrency(texts, 3, async (text) => {
    let res: Response;
    try {
      res = await fetch(`${OLLAMA_BASE_URL}/api/embeddings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: OLLAMA_EMBED_MODEL, prompt: text }),
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Connection refused";
      throw new Error(
        `Failed to connect to local Ollama at ${OLLAMA_BASE_URL}: ${msg}. Make sure Ollama is running locally (e.g. 'ollama pull ${OLLAMA_EMBED_MODEL}').`
      );
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Ollama embeddings request failed (${res.status}): ${body || res.statusText}`);
    }

    const data = (await res.json()) as { embedding?: number[] };
    if (!data.embedding || data.embedding.length === 0) {
      throw new Error(
        `Ollama returned an empty embedding. Run: ollama pull ${OLLAMA_EMBED_MODEL}`
      );
    }
    return data.embedding;
  });
}

async function embedWithOpenAi(texts: string[], apiKey: string): Promise<number[][]> {
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "text-embedding-3-small",
      input: texts,
      dimensions: EMBEDDING_DIM,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI embeddings request failed (${res.status}): ${body || res.statusText}`);
  }

  const data = (await res.json()) as {
    data?: Array<{ embedding: number[]; index: number }>;
  };

  if (!Array.isArray(data.data) || data.data.length !== texts.length) {
    throw new Error("OpenAI returned an unexpected embedding response.");
  }

  return data.data
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((item) => item.embedding);
}

async function embedWithGemini(texts: string[], apiKey: string): Promise<number[][]> {
  return mapWithConcurrency(texts, 3, async (text) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { parts: [{ text }] },
          outputDimensionality: EMBEDDING_DIM,
        }),
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Gemini embeddings request failed (${res.status}): ${body || res.statusText}`);
    }

    const data = (await res.json()) as { embedding?: { values?: number[] } };
    const values = data.embedding?.values;
    if (!values || values.length === 0) {
      throw new Error("Gemini returned an empty embedding.");
    }
    return values;
  });
}

// ---------------------------------------------------------------------------
// Chat completion dispatcher (streaming)
// ---------------------------------------------------------------------------

export async function* streamChatCompletion(
  messages: ChatTurn[],
  settings?: AiSettings,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const effective: AiSettings = settings || {
    provider: "ollama",
    model: getDefaultModel("ollama"),
    apiKey: null,
    allKeys: {},
  };

  if (effective.provider === "openai") {
    if (!effective.apiKey) {
      throw new Error("OpenAI API key is not configured. Open AI Settings to add your key.");
    }
    yield* streamOpenAiChat(messages, effective.apiKey, effective.model, signal);
    return;
  }

  if (effective.provider === "gemini") {
    if (!effective.apiKey) {
      throw new Error("Gemini API key is not configured. Open AI Settings to add your key.");
    }
    yield* streamGeminiChat(messages, effective.apiKey, effective.model, signal);
    return;
  }

  if (effective.provider === "anthropic") {
    if (!effective.apiKey) {
      throw new Error("Anthropic API key is not configured. Open AI Settings to add your key.");
    }
    yield* streamAnthropicChat(messages, effective.apiKey, effective.model, signal);
    return;
  }

  yield* streamOllamaChat(messages, effective.model, signal);
}

// ---------------------------------------------------------------------------
// SSE helper
// ---------------------------------------------------------------------------

async function* readSseEvents(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        return;
      }

      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        yield payload;
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// OpenAI streaming
// ---------------------------------------------------------------------------

async function* streamOpenAiChat(
  messages: ChatTurn[],
  apiKey: string,
  model: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  if (signal?.aborted) return;

  const isReasoningModel = /^o[134]/i.test(model);
  const payload: Record<string, unknown> = {
    model,
    messages,
    stream: true,
  };
  if (!isReasoningModel) {
    payload.temperature = 0.3;
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal,
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    let message = body || res.statusText;
    try {
      const parsed = JSON.parse(body);
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {}
    throw new Error(`OpenAI API error (${res.status}): ${message}`);
  }

  for await (const dataStr of readSseEvents(res.body, signal)) {
    try {
      const parsed = JSON.parse(dataStr) as {
        choices?: Array<{ delta?: { content?: string } }>;
      };
      const delta = parsed.choices?.[0]?.delta?.content;
      if (delta) yield delta;
    } catch {
      // ignore malformed chunk
    }
  }
}

// ---------------------------------------------------------------------------
// Google Gemini streaming
// ---------------------------------------------------------------------------

async function* streamGeminiChat(
  messages: ChatTurn[],
  apiKey: string,
  model: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  if (signal?.aborted) return;

  const systemParts = messages
    .filter((m) => m.role === "system" && m.content.trim())
    .map((m) => ({ text: m.content }));

  const contents = messages
    .filter((m) => m.role !== "system" && m.content.trim())
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const body: Record<string, unknown> = {
    contents: contents.length > 0 ? contents : [{ role: "user", parts: [{ text: "Hello" }] }],
    generationConfig: {
      temperature: 0.3,
    },
  };

  if (systemParts.length > 0) {
    body.systemInstruction = { parts: systemParts };
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify(body),
    }
  );

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    let message = errText || res.statusText;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {}
    throw new Error(`Gemini API error (${res.status}): ${message}`);
  }

  for await (const dataStr of readSseEvents(res.body, signal)) {
    try {
      const parsed = JSON.parse(dataStr) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const parts = parsed.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          if (part?.text) yield part.text;
        }
      }
    } catch {
      // ignore malformed chunk
    }
  }
}

// ---------------------------------------------------------------------------
// Anthropic (Claude) streaming
// ---------------------------------------------------------------------------

async function* streamAnthropicChat(
  messages: ChatTurn[],
  apiKey: string,
  model: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  if (signal?.aborted) return;

  const systemText = messages
    .filter((m) => m.role === "system" && m.content.trim())
    .map((m) => m.content)
    .join("\n\n");

  // Anthropic requires strictly alternating user/assistant messages starting with user
  const mergedTurns: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const m of messages) {
    if (m.role === "system" || !m.content.trim()) continue;
    const role: "user" | "assistant" = m.role === "assistant" ? "assistant" : "user";
    if (mergedTurns.length === 0 && role === "assistant") continue;
    const last = mergedTurns[mergedTurns.length - 1];
    if (last && last.role === role) {
      last.content += `\n\n${m.content}`;
    } else {
      mergedTurns.push({ role, content: m.content });
    }
  }

  if (mergedTurns.length === 0) {
    mergedTurns.push({ role: "user", content: "Hello" });
  }

  const body: Record<string, unknown> = {
    model,
    max_tokens: 4096,
    temperature: 0.3,
    stream: true,
    messages: mergedTurns,
  };
  if (systemText) {
    body.system = systemText;
  }

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    signal,
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    let message = errText || res.statusText;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {}
    throw new Error(`Anthropic API error (${res.status}): ${message}`);
  }

  for await (const dataStr of readSseEvents(res.body, signal)) {
    try {
      const parsed = JSON.parse(dataStr) as {
        type?: string;
        delta?: { type?: string; text?: string };
        error?: { message?: string };
      };
      if (parsed.type === "error" && parsed.error?.message) {
        throw new Error(`Anthropic stream error: ${parsed.error.message}`);
      }
      if (parsed.type === "content_block_delta" && parsed.delta?.text) {
        yield parsed.delta.text;
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Anthropic stream error:")) {
        throw err;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Local Ollama streaming
// ---------------------------------------------------------------------------

async function* streamOllamaChat(
  messages: ChatTurn[],
  model: string,
  signal?: AbortSignal
): AsyncGenerator<string> {
  if (signal?.aborted) return;

  let res: Response;
  try {
    res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        keep_alive: "24h",
        options: {
          temperature: 0.3,
          repeat_penalty: 1.18,
          repeat_last_n: 64,
          top_p: 0.9,
          num_ctx: 8192,
        },
      }),
    });
  } catch (error: unknown) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      return;
    }
    const msg = error instanceof Error ? error.message : "Connection refused";
    throw new Error(
      `Failed to connect to local Ollama at ${OLLAMA_BASE_URL}: ${msg}. Make sure Ollama is running locally.`
    );
  }

  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama chat request failed (${res.status}): ${body || res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullStreamed = "";

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        return;
      }

      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          return;
        }

        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (!line) continue;

        let parsed: { message?: { content?: string }; done?: boolean };
        try {
          parsed = JSON.parse(line);
        } catch {
          continue;
        }

        if (parsed.message?.content) {
          const chunk = parsed.message.content;
          fullStreamed += chunk;

          if (fullStreamed.length > 200) {
            const tail = fullStreamed.slice(-300);
            const match = tail.match(/([^\n]{30,}?)\1\1/);
            if (match && /[a-zA-Z]{4,}/.test(match[1]) && !/^[|\-:\s]+$/.test(match[1])) {
              console.warn("Repetition loop detected in Ollama stream, terminating generation.");
              await reader.cancel().catch(() => {});
              return;
            }
          }

          yield chunk;
        }
        if (parsed.done) return;
      }
    }
  } catch (err: unknown) {
    if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
      return;
    }
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
}

/** Convenience wrapper for non-streaming use (e.g. summarization & metadata extraction). */
export async function completeChat(messages: ChatTurn[], settings?: AiSettings): Promise<string> {
  let full = "";
  for await (const delta of streamChatCompletion(messages, settings)) {
    full += delta;
  }
  return full.trim();
}

// ---------------------------------------------------------------------------
// Live API key / connectivity test
// ---------------------------------------------------------------------------

export async function testProviderConnection(
  provider: AiProviderName,
  apiKey: string | null,
  model?: string | null
): Promise<{ valid: boolean; message?: string; error?: string }> {
  const chosenModel = model?.trim() || getDefaultModel(provider);

  if (provider === "ollama") {
    try {
      const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { method: "GET" });
      if (!res.ok) {
        return { valid: false, error: `Ollama returned HTTP ${res.status}.` };
      }
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const names = (data.models || []).map((m) => m.name || "").filter(Boolean);
      const hasModel = names.some(
        (n) => n === chosenModel || n.startsWith(`${chosenModel.split(":")[0]}:`)
      );
      return {
        valid: true,
        message: hasModel
          ? `Ollama is online and "${chosenModel}" is available.`
          : `Ollama is online (${names.length} model(s) installed). Pull "${chosenModel}" if needed.`,
      };
    } catch {
      return {
        valid: false,
        error: `Could not reach Ollama at ${OLLAMA_BASE_URL}. Start it with 'ollama serve'.`,
      };
    }
  }

  if (!apiKey || !apiKey.trim()) {
    return { valid: false, error: `Please enter an API key for ${provider}.` };
  }

  const trimmedKey = apiKey.trim();

  if (provider === "openai") {
    try {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${trimmedKey}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return {
          valid: false,
          error: body?.error?.message || `OpenAI rejected the API key (${res.status}).`,
        };
      }
      return { valid: true, message: `OpenAI API key verified! Ready to use ${chosenModel}.` };
    } catch (err: unknown) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Failed to reach OpenAI.",
      };
    }
  }

  if (provider === "gemini") {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(trimmedKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "Reply with OK." }] }],
            generationConfig: { maxOutputTokens: 8 },
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return {
          valid: false,
          error: body?.error?.message || `Gemini rejected the request (${res.status}).`,
        };
      }
      return { valid: true, message: `Gemini API key verified! Ready to use ${chosenModel}.` };
    } catch (err: unknown) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Failed to reach Google Gemini.",
      };
    }
  }

  if (provider === "anthropic") {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": trimmedKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: chosenModel,
          max_tokens: 8,
          messages: [{ role: "user", content: "Reply with OK." }],
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return {
          valid: false,
          error: body?.error?.message || `Anthropic rejected the request (${res.status}).`,
        };
      }
      return { valid: true, message: `Anthropic API key verified! Ready to use ${chosenModel}.` };
    } catch (err: unknown) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Failed to reach Anthropic.",
      };
    }
  }

  return { valid: false, error: "Unsupported AI provider." };
}
