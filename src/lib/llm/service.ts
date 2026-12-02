import type { DatabaseSync } from "node:sqlite";

import {
  getDefaultProvider,
  getProviderById,
  updateProviderModels,
  type LlmProviderRecord,
} from "@/lib/db";
import { AnthropicAdapter } from "./adapters/anthropic";
import { GeminiAdapter } from "./adapters/gemini";
import { OpenAiCompatibleAdapter } from "./adapters/openai-compatible";
import { isLocalhostUrl } from "./adapters/shared";
import { LlmConfigError } from "./errors";
import type {
  LlmAdapterConfig,
  LlmGenerateRequest,
  LlmGenerateResponse,
  LlmModelInfo,
  LlmProviderAdapter,
  LlmProviderKind,
  LlmVerifyResult,
} from "./types";

const ADAPTERS: Record<LlmProviderKind, LlmProviderAdapter> = {
  gemini: new GeminiAdapter(),
  "openai-compatible": new OpenAiCompatibleAdapter(),
  anthropic: new AnthropicAdapter(),
};

export function getAdapterForKind(kind: LlmProviderKind): LlmProviderAdapter {
  const adapter = ADAPTERS[kind];
  if (!adapter) {
    throw new LlmConfigError(`Unsupported LLM provider kind "${kind}".`);
  }
  return adapter;
}

/**
 * Resolves the secret API key for a provider record without leaking it.
 * Checks `apiKeyEnv` in `process.env` first, then falls back to stored `apiKey`.
 */
export function resolveProviderApiKey(provider: LlmProviderRecord): string | undefined {
  const envName = provider.apiKeyEnv?.trim();
  const envValue = envName ? process.env[envName]?.trim() : undefined;
  if (envValue) {
    return envValue;
  }

  const stored = provider.apiKey?.trim();
  if (stored) {
    return stored;
  }

  if (provider.kind === "openai-compatible" && isLocalhostUrl(provider.baseUrl)) {
    return undefined;
  }

  const hint = envName
    ? `environment variable "${envName}" or stored API key`
    : "stored API key";
  throw new LlmConfigError(
    `Missing API key for provider "${provider.name}" (${provider.id}). Set ${hint}.`,
  );
}

export class LlmService {
  private readonly db: DatabaseSync;
  private readonly fetchImpl?: typeof fetch;

  constructor(db: DatabaseSync, fetchImpl?: typeof fetch) {
    this.db = db;
    this.fetchImpl = fetchImpl;
  }

  private resolveProviderAndConfig(providerId?: string): {
    provider: LlmProviderRecord;
    adapter: LlmProviderAdapter;
    config: LlmAdapterConfig;
  } {
    const provider = providerId
      ? getProviderById(this.db, providerId)
      : getDefaultProvider(this.db);

    if (!provider) {
      throw new LlmConfigError(
        providerId
          ? `LLM provider "${providerId}" was not found.`
          : "No default LLM provider is configured.",
      );
    }

    const adapter = getAdapterForKind(provider.kind);
    const apiKey = resolveProviderApiKey(provider);

    return {
      provider,
      adapter,
      config: {
        providerId: provider.id,
        kind: provider.kind,
        baseUrl: provider.baseUrl,
        apiKey,
        fetch: this.fetchImpl,
      },
    };
  }

  async listModels(providerId: string, signal?: AbortSignal): Promise<LlmModelInfo[]> {
    const { adapter, config } = this.resolveProviderAndConfig(providerId);
    const models = await adapter.listModels(config, signal);
    updateProviderModels(this.db, providerId, models);
    return models;
  }

  async verifyProvider(
    providerId: string,
    signal?: AbortSignal,
  ): Promise<LlmVerifyResult> {
    const { adapter, config } = this.resolveProviderAndConfig(providerId);
    return adapter.verifyCredentials(config, signal);
  }

  async generate(options: {
    providerId?: string;
    model?: string;
    request: Omit<LlmGenerateRequest, "model">;
    signal?: AbortSignal;
  }): Promise<LlmGenerateResponse> {
    const { provider, adapter, config } = this.resolveProviderAndConfig(
      options.providerId,
    );
    const model = options.model?.trim() || provider.defaultModel;
    return adapter.generateText(
      config,
      {
        ...options.request,
        model,
      },
      options.signal,
    );
  }
}
