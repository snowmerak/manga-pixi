import { NextResponse } from "next/server";

import { JobValidationError } from "@/lib/jobs";
import { LlmApiError, LlmConfigError, LlmError } from "@/lib/llm";
import { PixaiApiError, PixaiConfigError, PixaiError } from "@/lib/pixai";
import { MediaStorageError } from "@/lib/storage";

export class HttpValidationError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "BAD_REQUEST", status = 400) {
    super(message);
    this.name = "HttpValidationError";
    this.code = code;
    this.status = status;
  }
}

export async function parseJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpValidationError("Request body must be valid JSON.", "INVALID_JSON", 400);
  }
}

/**
 * Maps known domain/client errors to safe JSON HTTP responses without exposing secrets.
 */
export function apiErrorResponse(error: unknown): NextResponse {
  if (error instanceof HttpValidationError) {
    return NextResponse.json(
      { ok: false, code: error.code, message: error.message },
      { status: error.status },
    );
  }

  if (error instanceof JobValidationError) {
    return NextResponse.json(
      { ok: false, code: error.code, message: error.message },
      { status: error.status },
    );
  }

  if (error instanceof MediaStorageError) {
    return NextResponse.json(
      { ok: false, code: error.code, message: error.message },
      { status: error.status },
    );
  }

  if (error instanceof LlmConfigError) {
    return NextResponse.json(
      { ok: false, code: "LLM_CONFIG_ERROR", message: error.message },
      { status: 400 },
    );
  }

  if (error instanceof LlmApiError) {
    return NextResponse.json(
      {
        ok: false,
        code: error.code,
        providerId: error.providerId,
        message: error.message,
      },
      { status: error.status },
    );
  }

  if (error instanceof LlmError) {
    return NextResponse.json(
      { ok: false, code: "LLM_ERROR", message: error.message },
      { status: 502 },
    );
  }

  if (error instanceof PixaiConfigError) {
    return NextResponse.json(
      { ok: false, code: "CONFIG_ERROR", message: error.message },
      { status: 500 },
    );
  }

  if (error instanceof PixaiApiError) {
    return NextResponse.json(
      {
        ok: false,
        code: error.code,
        message: error.message,
        ...(error.data ? { data: error.data } : {}),
      },
      { status: error.status },
    );
  }

  if (error instanceof PixaiError) {
    return NextResponse.json(
      { ok: false, code: "PIXAI_ERROR", message: error.message },
      { status: 502 },
    );
  }

  const message = error instanceof Error ? error.message : "Unexpected server error";
  return NextResponse.json(
    { ok: false, code: "INTERNAL_ERROR", message },
    { status: 500 },
  );
}
