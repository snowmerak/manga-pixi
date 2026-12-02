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

export const GEMINI_DEFAULT_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta";

const NON_TEXT_MODEL_RE =
  /(tts|image|nano-banana|lyria|robotics|transcribe|computer-use|deep-research|antigravity|embedding|aqa)/i;

interface GeminiRawModel {
  name?: string;
  displayName?: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

interface GeminiListModelsResponse {
  models?: GeminiRawModel[];
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

function requireGeminiKey(config: LlmAdapterConfig): string {
  const key = config.apiKey?.trim() ?? "";
  if (!key) {
    throw new LlmConfigError(
      `API key is missing for Gemini provider "${config.providerId}".`,
    );
  }
  return key;
}

export class GeminiAdapter implements LlmProviderAdapter {
  readonly kind = "gemini" as const;

  async listModels(
    config: LlmAdapterConfig,
    signal?: AbortSignal,
  ): Promise<LlmModelInfo[]> {
    const apiKey = requireGeminiKey(config);
    const baseUrl = normalizeBaseUrl(config.baseUrl, GEMINI_DEFAULT_BASE_URL);

    const res = await requestJson<GeminiListModelsResponse>(config, {
      method: "GET",
      url: `${baseUrl}/models?pageSize=100`,
      headers: { "x-goog-api-key": apiKey },
      signal,
    });

    const models = res.models ?? [];
    return models
      .filter((model) => {
        const methods = model.supportedGenerationMethods ?? [];
        const rawId = (model.name ?? "").replace(/^models\//, "");
        return (
          rawId.length > 0 &&
          methods.includes("generateContent") &&
          !NON_TEXT_MODEL_RE.test(rawId)
        );
      })
      .map((model) => {
        const id = (model.name ?? "").replace(/^models\//, "");
        return {
          id,
          displayName: model.displayName ?? id,
          description: model.description,
          inputTokenLimit: model.inputTokenLimit,
          outputTokenLimit: model.outputTokenLimit,
        };
      });
  }

  async generateText(
    config: LlmAdapterConfig,
    request: LlmGenerateRequest,
    signal?: AbortSignal,
  ): Promise<LlmGenerateResponse> {
    const apiKey = requireGeminiKey(config);
    const baseUrl = normalizeBaseUrl(config.baseUrl, GEMINI_DEFAULT_BASE_URL);
    const modelId = request.model.replace(/^models\//, "").trim();
    if (!modelId) {
      throw new LlmConfigError("Model ID is required for Gemini generation.");
    }

    const contents = request.messages.map((msg) => {
      const parts: GeminiPart[] = [];
      for (const img of msg.images ?? []) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.base64Data,
          },
        });
      }
      if (msg.text) {
        parts.push({ text: msg.text });
      }
      return {
        role: msg.role === "assistant" ? "model" : "user",
        parts,
      };
    });

    const generationConfig: Record<string, unknown> = {};
    if (typeof request.temperature === "number") {
      generationConfig.temperature = request.temperature;
    }
    if (typeof request.maxOutputTokens === "number") {
      generationConfig.maxOutputTokens = request.maxOutputTokens;
    }
    if (request.responseFormat === "json") {
      generationConfig.responseMimeType = "application/json";
      if (request.responseSchema) {
        generationConfig.responseJsonSchema = request.responseSchema;
      }
    }

    const body: Record<string, unknown> = {
      contents,
      ...(request.systemInstruction?.trim()
        ? {
            systemInstruction: {
              parts: [{ text: request.systemInstruction.trim() }],
            },
          }
        : {}),
      ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    };

    const res = await requestJson<GeminiGenerateContentResponse>(config, {
      method: "POST",
      url: `${baseUrl}/models/${encodeURIComponent(modelId)}:generateContent`,
      headers: { "x-goog-api-key": apiKey },
      body,
      signal,
    });

    const firstCandidate = res.candidates?.[0];
    const parts = firstCandidate?.content?.parts ?? [];
    const text = parts
      .filter((part) => !part.thought && typeof part.text === "string")
      .map((part) => part.text ?? "")
      .join("");

    if (!text) {
      throw new LlmApiError({
        providerId: config.providerId,
        status: 502,
        code: "EMPTY_RESPONSE",
        message: `Gemini returned an empty response (finishReason=${firstCandidate?.finishReason ?? "unknown"}).`,
      });
    }

    return {
      text,
      model: modelId,
      providerId: config.providerId,
      finishReason: firstCandidate?.finishReason,
      usage: res.usageMetadata
        ? {
            inputTokens: res.usageMetadata.promptTokenCount,
            outputTokens: res.usageMetadata.candidatesTokenCount,
            totalTokens: res.usageMetadata.totalTokenCount,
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
