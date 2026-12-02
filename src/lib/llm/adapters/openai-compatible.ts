import { LlmApiError, LlmConfigError } from "../errors";
import type {
  LlmAdapterConfig,
  LlmGenerateRequest,
  LlmGenerateResponse,
  LlmModelInfo,
  LlmProviderAdapter,
  LlmVerifyResult,
} from "../types";
import { isLocalhostUrl, normalizeBaseUrl, requestJson } from "./shared";

export const OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1";

interface OpenAiModelsResponse {
  data?: Array<{ id?: string }>;
}

interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

function buildAuthHeaders(config: LlmAdapterConfig, baseUrl: string): Record<string, string> {
  const key = config.apiKey?.trim() ?? "";
  if (!key) {
    if (isLocalhostUrl(baseUrl)) {
      return {};
    }
    throw new LlmConfigError(
      `API key is missing for OpenAI-compatible provider "${config.providerId}".`,
    );
  }
  return { Authorization: `Bearer ${key}` };
}

export class OpenAiCompatibleAdapter implements LlmProviderAdapter {
  readonly kind = "openai-compatible" as const;

  async listModels(
    config: LlmAdapterConfig,
    signal?: AbortSignal,
  ): Promise<LlmModelInfo[]> {
    const baseUrl = normalizeBaseUrl(config.baseUrl, OPENAI_DEFAULT_BASE_URL);
    const headers = buildAuthHeaders(config, baseUrl);

    const res = await requestJson<OpenAiModelsResponse>(config, {
      method: "GET",
      url: `${baseUrl}/models`,
      headers,
      signal,
    });

    return (res.data ?? [])
      .filter((item): item is { id: string } => typeof item.id === "string" && item.id.length > 0)
      .map((item) => ({
        id: item.id,
        displayName: item.id,
      }));
  }

  async generateText(
    config: LlmAdapterConfig,
    request: LlmGenerateRequest,
    signal?: AbortSignal,
  ): Promise<LlmGenerateResponse> {
    const baseUrl = normalizeBaseUrl(config.baseUrl, OPENAI_DEFAULT_BASE_URL);
    const headers = buildAuthHeaders(config, baseUrl);

    const messages: Array<{ role: string; content: unknown }> = [];
    if (request.systemInstruction?.trim()) {
      messages.push({ role: "system", content: request.systemInstruction.trim() });
    }

    for (const msg of request.messages) {
      if (msg.images?.length) {
        const contentParts: Array<Record<string, unknown>> = [];
        if (msg.text) {
          contentParts.push({ type: "text", text: msg.text });
        }
        for (const img of msg.images) {
          contentParts.push({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
          });
        }
        messages.push({ role: msg.role, content: contentParts });
      } else {
        messages.push({ role: msg.role, content: msg.text });
      }
    }

    const body: Record<string, unknown> = {
      model: request.model,
      messages,
      ...(typeof request.temperature === "number"
        ? { temperature: request.temperature }
        : {}),
      ...(typeof request.maxOutputTokens === "number"
        ? { max_tokens: request.maxOutputTokens }
        : {}),
      ...(request.responseFormat === "json"
        ? { response_format: { type: "json_object" } }
        : {}),
    };

    const res = await requestJson<OpenAiChatResponse>(config, {
      method: "POST",
      url: `${baseUrl}/chat/completions`,
      headers,
      body,
      signal,
    });

    const choice = res.choices?.[0];
    const text = choice?.message?.content ?? "";
    if (!text) {
      throw new LlmApiError({
        providerId: config.providerId,
        status: 502,
        code: "EMPTY_RESPONSE",
        message: "OpenAI-compatible endpoint returned an empty completion.",
      });
    }

    return {
      text,
      model: res.model ?? request.model,
      providerId: config.providerId,
      finishReason: choice?.finish_reason,
      usage: res.usage
        ? {
            inputTokens: res.usage.prompt_tokens,
            outputTokens: res.usage.completion_tokens,
            totalTokens: res.usage.total_tokens,
          }
        : undefined,
    };
  }

  async verifyCredentials(
    config: LlmAdapterConfig,
    signal?: AbortSignal,
  ): Promise<LlmVerifyResult> {
    const models = await this.listModels(config, signal);
    return { ok: true, modelCount: models.length };
  }
}
