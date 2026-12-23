import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyJwt } from "@/lib/auth";
import {
  AI_PROVIDER_LIST,
  AI_PROVIDER_MAP,
  encryptAiConfig,
  getDefaultModel,
  getEnvApiKey,
  isAiProviderName,
  maskApiKey,
  parseStoredAiConfig,
  toPrismaAiProviderEnum,
  type AiProviderName,
} from "@/lib/ai-config";
import { testProviderConnection } from "@/lib/ai";

function buildClientResponse(
  rawSecret: string | null | undefined,
  dbEnumProvider: string | null | undefined
) {
  const config = parseStoredAiConfig(rawSecret, dbEnumProvider);
  const providers = AI_PROVIDER_LIST.map((preset) => {
    const entry = config.providers[preset.id];
    const storedKey = entry?.apiKey?.trim() || null;
    const envKey = getEnvApiKey(preset.id);
    const model = entry?.model?.trim() || getDefaultModel(preset.id);
    return {
      id: preset.id,
      label: preset.label,
      shortLabel: preset.shortLabel,
      requiresApiKey: preset.requiresApiKey,
      keyPlaceholder: preset.keyPlaceholder,
      docsUrl: preset.docsUrl,
      description: preset.description,
      model,
      defaultModel: preset.defaultModel,
      models: preset.models,
      hasApiKey: Boolean(storedKey),
      envKeyConfigured: Boolean(envKey),
      maskedApiKey: maskApiKey(storedKey),
    };
  });

  const active = providers.find((p) => p.id === config.activeProvider) || providers[0];

  return {
    provider: active.id,
    model: active.model,
    isOfflineOnly: false,
    hasApiKey: active.hasApiKey,
    envKeyConfigured: active.envKeyConfigured,
    embeddingModel: process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text",
    baseUrl: process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    providers,
  };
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

    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      select: { aiProvider: true, openAiApiKey: true },
    });

    return NextResponse.json(buildClientResponse(user?.openAiApiKey, user?.aiProvider));
  } catch (error: unknown) {
    console.error("GET /api/settings/ai error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load AI settings" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get("auth_token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const payload = await verifyJwt(token);
    if (!payload?.id) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      provider?: string;
      apiKey?: string;
      model?: string;
      clearKey?: boolean;
    };

    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      select: { aiProvider: true, openAiApiKey: true },
    });

    const config = parseStoredAiConfig(user?.openAiApiKey, user?.aiProvider);

    const requestedProvider: AiProviderName = isAiProviderName(body.provider)
      ? body.provider
      : config.activeProvider;

    // 1. Live connection / key verification
    if (body.action === "test") {
      const providedKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const keyToTest =
        requestedProvider === "ollama"
          ? null
          : providedKey ||
            config.providers[requestedProvider]?.apiKey?.trim() ||
            getEnvApiKey(requestedProvider);
      const modelToTest =
        (typeof body.model === "string" ? body.model.trim() : "") ||
        config.providers[requestedProvider]?.model?.trim() ||
        getDefaultModel(requestedProvider);

      const result = await testProviderConnection(requestedProvider, keyToTest, modelToTest);
      return NextResponse.json(result, { status: 200 });
    }

    // 2. Save provider / API key / model settings
    const nextEntry = { ...(config.providers[requestedProvider] || {}) };

    if (typeof body.model === "string" && body.model.trim()) {
      nextEntry.model = body.model.trim();
    } else if (!nextEntry.model) {
      nextEntry.model = getDefaultModel(requestedProvider);
    }

    if (body.clearKey) {
      delete nextEntry.apiKey;
    } else if (typeof body.apiKey === "string" && body.apiKey.trim()) {
      nextEntry.apiKey = body.apiKey.trim();
    }

    // If user activates a cloud provider, ensure there's a key (saved, provided, or env)
    if (AI_PROVIDER_MAP[requestedProvider].requiresApiKey) {
      const effectiveKey = nextEntry.apiKey?.trim() || getEnvApiKey(requestedProvider);
      if (!effectiveKey && !body.clearKey) {
        return NextResponse.json(
          {
            error: `Please enter an API key for ${AI_PROVIDER_MAP[requestedProvider].label} before activating it.`,
          },
          { status: 400 }
        );
      }
    }

    config.providers[requestedProvider] = nextEntry;

    if (body.clearKey && config.activeProvider === requestedProvider) {
      const envKey = getEnvApiKey(requestedProvider);
      if (!envKey) {
        config.activeProvider = "ollama";
      }
    } else {
      config.activeProvider = requestedProvider;
    }

    const encrypted = encryptAiConfig(config);
    const dbEnum = toPrismaAiProviderEnum(config.activeProvider);

    await prisma.user.update({
      where: { id: payload.id },
      data: {
        aiProvider: dbEnum,
        openAiApiKey: encrypted,
      },
    });

    const responseData = buildClientResponse(encrypted, dbEnum);
    return NextResponse.json({
      success: true,
      message: body.clearKey
        ? `Removed saved API key for ${AI_PROVIDER_MAP[requestedProvider].label}.`
        : `AI engine set to ${AI_PROVIDER_MAP[responseData.provider].label} (${responseData.model}).`,
      ...responseData,
    });
  } catch (error: unknown) {
    console.error("POST /api/settings/ai error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update AI settings" },
      { status: 500 }
    );
  }
}
