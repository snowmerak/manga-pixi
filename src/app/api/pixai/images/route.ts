import { NextResponse } from "next/server";

import {
  PIXAI_ASPECT_RATIOS,
  PIXAI_INFERENCE_MODES,
  PIXAI_MODELS,
  type CreateImageRequest,
  type PixaiAspectRatio,
  type PixaiInferenceMode,
} from "@/lib/pixai";
import { getPixaiClient } from "@/lib/pixai/server";
import { pixaiErrorResponse } from "../_lib/responses";

interface CreateImageBody {
  prompt?: unknown;
  negativePrompt?: unknown;
  modelVersionId?: unknown;
  aspectRatio?: unknown;
  mode?: unknown;
  promptHelper?: unknown;
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

export async function POST(request: Request) {
  let rawBody: CreateImageBody;
  try {
    rawBody = (await request.json()) as CreateImageBody;
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const prompt = typeof rawBody.prompt === "string" ? rawBody.prompt.trim() : "";
  if (!prompt) {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", message: "`prompt` must be a non-empty string." },
      { status: 400 },
    );
  }

  const modelVersionId =
    typeof rawBody.modelVersionId === "string" && rawBody.modelVersionId.trim()
      ? rawBody.modelVersionId.trim()
      : PIXAI_MODELS.TSUBAKI_3;

  const payload: CreateImageRequest = {
    modelVersionId,
    prompt,
    promptHelper: isOneOf(rawBody.promptHelper, ["enable", "disable", "low", "medium"] as const)
      ? rawBody.promptHelper
      : "disable",
  };

  if (typeof rawBody.negativePrompt === "string" && rawBody.negativePrompt.trim()) {
    payload.negativePrompt = rawBody.negativePrompt.trim();
  }

  if (isOneOf<PixaiAspectRatio>(rawBody.aspectRatio, PIXAI_ASPECT_RATIOS)) {
    payload.aspectRatio = rawBody.aspectRatio;
  }

  if (isOneOf<PixaiInferenceMode>(rawBody.mode, PIXAI_INFERENCE_MODES)) {
    payload.mode = rawBody.mode;
  }

  try {
    const task = await getPixaiClient().createImage(payload);
    return NextResponse.json(task, { status: 201 });
  } catch (error) {
    return pixaiErrorResponse(error);
  }
}
