export const LLM_PROVIDER_KINDS = [
  "gemini",
  "openai-compatible",
  "anthropic",
] as const;

export type LlmProviderKind = (typeof LLM_PROVIDER_KINDS)[number];

export interface LlmModelInfo {
  id: string;
  displayName: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface LlmImagePart {
  mimeType: string;
  /** Base64-encoded image bytes (without data URL prefix). */
  base64Data: string;
}

export interface LlmMessage {
  role: "user" | "assistant";
  text: string;
  images?: LlmImagePart[];
}

export interface LlmGenerateRequest {
  model: string;
  systemInstruction?: string;
  messages: LlmMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  responseFormat?: "text" | "json";
  responseSchema?: Record<string, unknown>;
}

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface LlmGenerateResponse {
  text: string;
  model: string;
  providerId: string;
  finishReason?: string;
  usage?: LlmUsage;
}

export interface LlmAdapterConfig {
  providerId: string;
  kind: LlmProviderKind;
  baseUrl: string;
  apiKey?: string;
  fetch?: typeof fetch;
  defaultTimeoutMs?: number;
}

export interface LlmVerifyResult {
  ok: true;
  modelCount?: number;
}

export interface LlmProviderAdapter {
  readonly kind: LlmProviderKind;
  listModels(config: LlmAdapterConfig, signal?: AbortSignal): Promise<LlmModelInfo[]>;
  generateText(
    config: LlmAdapterConfig,
    request: LlmGenerateRequest,
    signal?: AbortSignal,
  ): Promise<LlmGenerateResponse>;
  verifyCredentials(
    config: LlmAdapterConfig,
    signal?: AbortSignal,
  ): Promise<LlmVerifyResult>;
}
