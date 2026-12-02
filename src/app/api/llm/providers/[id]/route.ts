import { NextResponse } from "next/server";

import {
  deleteProvider,
  getProviderById,
  toPublicProvider,
  updateProvider,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { LLM_PROVIDER_KINDS, type LlmProviderKind } from "@/lib/llm";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../_lib/http";

interface UpdateProviderBody {
  name?: unknown;
  kind?: unknown;
  baseUrl?: unknown;
  apiKeyEnv?: unknown;
  apiKey?: unknown;
  defaultModel?: unknown;
  isDefault?: unknown;
}

function isProviderKind(value: unknown): value is LlmProviderKind {
  return (
    typeof value === "string" &&
    (LLM_PROVIDER_KINDS as readonly string[]).includes(value)
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const provider = getProviderById(getDb(), id);
    if (!provider) {
      throw new HttpValidationError(`Provider "${id}" not found.`, "NOT_FOUND", 404);
    }
    return NextResponse.json({ ok: true, provider: toPublicProvider(provider) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody<UpdateProviderBody>(request);

    if (body.kind !== undefined && !isProviderKind(body.kind)) {
      throw new HttpValidationError(
        `\`kind\` must be one of: ${LLM_PROVIDER_KINDS.join(", ")}.`,
      );
    }
    if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
      throw new HttpValidationError("`name` cannot be empty.");
    }
    if (
      body.defaultModel !== undefined &&
      (typeof body.defaultModel !== "string" || !body.defaultModel.trim())
    ) {
      throw new HttpValidationError("`defaultModel` cannot be empty.");
    }

    const updated = updateProvider(getDb(), id, {
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(typeof body.baseUrl === "string" ? { baseUrl: body.baseUrl } : {}),
      ...(body.apiKeyEnv === null || typeof body.apiKeyEnv === "string"
        ? { apiKeyEnv: body.apiKeyEnv }
        : {}),
      ...(body.apiKey === null || typeof body.apiKey === "string"
        ? { apiKey: body.apiKey }
        : {}),
      ...(typeof body.defaultModel === "string"
        ? { defaultModel: body.defaultModel }
        : {}),
      ...(typeof body.isDefault === "boolean" ? { isDefault: body.isDefault } : {}),
    });

    if (!updated) {
      throw new HttpValidationError(`Provider "${id}" not found.`, "NOT_FOUND", 404);
    }

    return NextResponse.json({ ok: true, provider: toPublicProvider(updated) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const deleted = deleteProvider(getDb(), id);
    if (!deleted) {
      throw new HttpValidationError(`Provider "${id}" not found.`, "NOT_FOUND", 404);
    }
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
