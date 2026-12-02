import { LlmApiError, LlmConfigError } from "../errors";
import type {
  LlmAdapterConfig,
  LlmGenerateRequest,
  LlmGenerateResponse,
  LlmModelInfo,
  LlmProviderAdapter,
  LlmVerifyResult,
} from "../types";
import { normalizeBaseUrl, requestJson } from "./shared";

export const ANTHROPIC_DEFAULT_BASE_URL = "https://api.anthropic.com/v1";
const ANTHROPIC_API_VERSION = "2023-06-01";

const FALLBACK_ANTHROPIC_MODELS: LlmModelInfo[] = [
  { id: "claude-sonnet-4-5", displayName: "Claude Sonnet 4.5" },
  { id: "claude-opus-4-1", displayName: "Claude Opus 4.1" },
  { id: "claude-haiku-4-5", displayName: "Claude Haiku 4.5" },
];

interface AnthropicModelsResponse {
  data?: Array<{ id?: string; display_name?: string }>;
}

interface AnthropicMessagesResponse {
  model?: string;
  stop_reason?: string;
  content?: Array<{ type?: string; text?: string }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

function requireAnthropicKey(config: LlmAdapterConfig): string {
  const key = config.apiKey?.trim() ?? "";
  if (!key) {
    throw new LlmConfigError(
      `API key is missing for Anthropic provider "${config.providerId}".`,
    );
  }
  return key;
}

export class AnthropicAdapter implements LlmProviderAdapter {
  readonly kind = "anthropic" as const;

  async listModels(
    config: LlmAdapterConfig,
    signal?: AbortSignal,
  ): Promise<LlmModelInfo[]> {
    const apiKey = requireAnthropicKey(config);
    const baseUrl = normalizeBaseUrl(config.baseUrl, ANTHROPIC_DEFAULT_BASE_URL);

    try {
      const res = await requestJson<AnthropicModelsResponse>(config, {
        method: "GET",
        url: `${baseUrl}/models`,
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_API_VERSION,
        },
        signal,
      });

      const items = (res.data ?? [])
        .filter((item): item is { id: string; display_name?: string } => typeof item.id === "string" && item.id.length > 0)
        .map((item) => ({
          id: item.id,
          displayName: item.display_name ?? item.id,
        }));

      return items.length > 0 ? items : FALLBACK_ANTHROPIC_MODELS;
    } catch (error) {
      if (error instanceof LlmApiError && error.status === 404) {
        return FALLBACK_ANTHROPIC_MODELS;
      }
      throw error;
    }
  }

  async generateText(
    config: LlmAdapterConfig,
    request: LlmGenerateRequest,
    signal?: AbortSignal,
  ): Promise<LlmGenerateResponse> {
    const apiKey = requireAnthropicKey(config);
    const baseUrl = normalizeBaseUrl(config.baseUrl, ANTHROPIC_DEFAULT_BASE_URL);

    const messages = request.messages.map((msg) => {
      const blocks: Array<Record<string, unknown>> = [];
      for (const img of msg.images ?? []) {
        blocks.push({
          type: "image",
          source: {
            type: "base64",
            media_type: img.mimeType,
            data: img.base64Data,
          },
        });
      }
      if (msg.text) {
        blocks.push({ type: "text", text: msg.text });
      }
      return {
        role: msg.role,
        content: blocks,
      };
    });

    const systemText = [
      request.systemInstruction?.trim(),
      request.responseFormat === "json"
        ? "Return strictly valid JSON only without markdown fences."
        : undefined,
    ]
      .filter(Boolean)
      .join("\n\n");

    const body: Record<string, unknown> = {
      model: request.model,
      max_tokens: request.maxOutputTokens ?? 4096,
      messages,
      ...(systemText ? { system: systemText } : {}),
      ...(typeof request.temperature === "number"
        ? { temperature: request.temperature }
        : {}),
    };

    const res = await requestJson<AnthropicMessagesResponse>(config, {
      method: "POST",
      url: `${baseUrl}/messages`,
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_API_VERSION,
      },
      body,
      signal,
    });

    const text = (res.content ?? [])
      .filter((block) => block.type === "text" && typeof block.text === "string")
      .map((block) => block.text ?? "")
      .join("");

    if (!text) {
      throw new LlmApiError({
        providerId: config.providerId,
        status: 502,
        code: "EMPTY_RESPONSE",
        message: "Anthropic returned an empty message.",
      });
    }

    return {
      text,
      model: res.model ?? request.model,
      providerId: config.providerId,
      finishReason: res.stop_reason,
      usage: res.usage
        ? {
            inputTokens: res.usage.input_tokens,
            outputTokens: res.usage.output_tokens,
            totalTokens:
              (res.usage.input_tokens ?? 0) + (res.usage.output_tokens ?? 0),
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
