import { afterEach, describe, expect, it, vi } from "vitest";

import { createProvider, openDatabase } from "@/lib/db";
import {
  AnthropicAdapter,
  GeminiAdapter,
  LlmApiError,
  LlmConfigError,
  LlmService,
  OpenAiCompatibleAdapter,
} from "@/lib/llm";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LLM adapters and LlmService", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("GeminiAdapter filters non-text models, strips models/ prefix, and sends x-goog-api-key", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        models: [
          {
            name: "models/gemini-3.8-flash",
            displayName: "Gemini 3.8 Flash",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/gemini-2.5-flash-preview-tts",
            displayName: "TTS",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/embedding-001",
            displayName: "Embedding",
            supportedGenerationMethods: ["embedContent"],
          },
        ],
      }),
    );

    const adapter = new GeminiAdapter();
    const models = await adapter.listModels({
      providerId: "default-gemini",
      kind: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKey: "gem-secret-key",
      fetch: fetchMock,
    });

    expect(models).toEqual([
      {
        id: "gemini-3.8-flash",
        displayName: "Gemini 3.8 Flash",
        description: undefined,
        inputTokenLimit: undefined,
        outputTokenLimit: undefined,
      },
    ]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
    );
    expect(init?.headers).toMatchObject({ "x-goog-api-key": "gem-secret-key" });
  });

  it("GeminiAdapter generates JSON and multimodal inlineData while ignoring thought parts", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { thought: true, text: "internal reasoning" },
                { text: '{"scene":"rooftop"}' },
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 5,
          totalTokenCount: 15,
        },
      }),
    );

    const adapter = new GeminiAdapter();
    const res = await adapter.generateText(
      {
        providerId: "default-gemini",
        kind: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        apiKey: "gem-secret-key",
        fetch: fetchMock,
      },
      {
        model: "gemini-3.8-flash",
        systemInstruction: "Return JSON only.",
        responseFormat: "json",
        messages: [
          {
            role: "user",
            text: "Describe this reference",
            images: [{ mimeType: "image/png", base64Data: "AAAA" }],
          },
        ],
      },
    );

    expect(res.text).toBe('{"scene":"rooftop"}');
    expect(res.usage?.totalTokens).toBe(15);

    const payload = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(payload.systemInstruction).toEqual({ parts: [{ text: "Return JSON only." }] });
    expect(payload.generationConfig).toMatchObject({
      responseMimeType: "application/json",
    });
    expect(payload.contents[0].parts[0]).toEqual({
      inlineData: { mimeType: "image/png", data: "AAAA" },
    });
  });

  it("supports OpenAI-compatible (including localhost without key) and Anthropic adapters", async () => {
    const openAiFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        model: "llama3.2",
        choices: [{ finish_reason: "stop", message: { content: "OK" } }],
      }),
    );
    const openAiAdapter = new OpenAiCompatibleAdapter();
    const openAiRes = await openAiAdapter.generateText(
      {
        providerId: "local-ollama",
        kind: "openai-compatible",
        baseUrl: "http://localhost:11434/v1",
        fetch: openAiFetch,
      },
      {
        model: "llama3.2",
        messages: [{ role: "user", text: "Hi" }],
      },
    );
    expect(openAiRes.text).toBe("OK");

    const anthropicFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        model: "claude-sonnet-4-5",
        stop_reason: "end_turn",
        content: [{ type: "text", text: "Hello from Claude" }],
      }),
    );
    const anthropicAdapter = new AnthropicAdapter();
    const anthropicRes = await anthropicAdapter.generateText(
      {
        providerId: "anthropic",
        kind: "anthropic",
        baseUrl: "https://api.anthropic.com/v1",
        apiKey: "ant-key",
        fetch: anthropicFetch,
      },
      {
        model: "claude-sonnet-4-5",
        messages: [{ role: "user", text: "Hi" }],
      },
    );
    expect(anthropicRes.text).toBe("Hello from Claude");
    expect(anthropicFetch.mock.calls[0][1]?.headers).toMatchObject({
      "x-api-key": "ant-key",
      "anthropic-version": "2023-06-01",
    });
  });

  it("LlmService resolves default provider, caches refreshed models, and surfaces errors safely", async () => {
    vi.stubEnv("GEMINI_API_KEY", "super-secret-gemini");
    const db = openDatabase(":memory:");
    try {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          jsonResponse({
            models: [
              {
                name: "models/gemini-4-neon",
                displayName: "Gemini 4 Neon",
                supportedGenerationMethods: ["generateContent"],
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            {
              error: { code: 401, status: "UNAUTHENTICATED", message: "API key invalid" },
            },
            401,
          ),
        );

      const service = new LlmService(db, fetchMock);
      const models = await service.listModels("default-gemini");
      expect(models).toHaveLength(1);
      expect(models[0].id).toBe("gemini-4-neon");

      const custom = createProvider(db, {
        name: "Bad OpenAI",
        kind: "openai-compatible",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "bad-key",
        defaultModel: "gpt-4.1",
      });

      await expect(
        service.generate({
          providerId: custom.id,
          request: { messages: [{ role: "user", text: "test" }] },
        }),
      ).rejects.toBeInstanceOf(LlmApiError);

      vi.stubEnv("GEMINI_API_KEY", "");
      await expect(service.verifyProvider("default-gemini")).rejects.toBeInstanceOf(
        LlmConfigError,
      );
    } finally {
      db.close();
    }
  });
});
