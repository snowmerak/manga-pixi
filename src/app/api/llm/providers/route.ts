import { NextResponse } from "next/server";

import { createProvider, listProviders, toPublicProvider } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  ANTHROPIC_DEFAULT_BASE_URL,
  GEMINI_DEFAULT_BASE_URL,
  LLM_PROVIDER_KINDS,
  OPENAI_DEFAULT_BASE_URL,
  type LlmProviderKind,
} from "@/lib/llm";
import { apiErrorResponse, HttpValidationError, parseJsonBody } from "../../_lib/http";

interface CreateProviderBody {
  name?: unknown;
  kind?: unknown;
  baseUrl?: unknown;
  apiKeyEnv?: unknown;
  apiKey?: unknown;
  defaultModel?: unknown;
  isDefault?: unknown;
}

const DEFAULT_BASE_URL_BY_KIND: Record<LlmProviderKind, string> = {
  gemini: GEMINI_DEFAULT_BASE_URL,
  "openai-compatible": OPENAI_DEFAULT_BASE_URL,
  anthropic: ANTHROPIC_DEFAULT_BASE_URL,
};

function isProviderKind(value: unknown): value is LlmProviderKind {
  return (
    typeof value === "string" &&
    (LLM_PROVIDER_KINDS as readonly string[]).includes(value)
  );
}

export async function GET() {
  try {
    const providers = listProviders(getDb()).map(toPublicProvider);
    return NextResponse.json({ ok: true, providers });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody<CreateProviderBody>(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      throw new HttpValidationError("`name` is required.");
    }

    if (!isProviderKind(body.kind)) {
      throw new HttpValidationError(
        `\`kind\` must be one of: ${LLM_PROVIDER_KINDS.join(", ")}.`,
      );
    }

    const defaultModel =
      typeof body.defaultModel === "string" ? body.defaultModel.trim() : "";
    if (!defaultModel) {
      throw new HttpValidationError("`defaultModel` is required.");
    }

    const baseUrl =
      typeof body.baseUrl === "string" && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : DEFAULT_BASE_URL_BY_KIND[body.kind];

    const provider = createProvider(getDb(), {
      name,
      kind: body.kind,
      baseUrl,
      apiKeyEnv: typeof body.apiKeyEnv === "string" ? body.apiKeyEnv : null,
      apiKey: typeof body.apiKey === "string" ? body.apiKey : null,
      defaultModel,
      isDefault: Boolean(body.isDefault),
    });

    return NextResponse.json(
      { ok: true, provider: toPublicProvider(provider) },
      { status: 201 },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
