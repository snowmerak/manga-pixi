import { LlmApiError } from "../errors";
import type { LlmAdapterConfig } from "../types";

const DEFAULT_LLM_TIMEOUT_MS = 60_000;

export function normalizeBaseUrl(baseUrl: string, fallback: string): string {
  const cleaned = (baseUrl || fallback).trim().replace(/\/+$/, "");
  return cleaned || fallback;
}

export function isLocalhostUrl(urlString: string): boolean {
  try {
    const { hostname } = new URL(urlString);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

function combineSignals(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`LLM request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const onAbort = () => controller.abort(externalSignal?.reason);

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
      return { signal: controller.signal, cleanup: () => {} };
    }
    externalSignal.addEventListener("abort", onAbort, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onAbort);
    },
  };
}

function extractErrorDetails(
  rawBody: string,
  status: number,
  statusText: string,
): { code: string | number; message: string } {
  const fallback = statusText ? `HTTP ${status} ${statusText}` : `HTTP ${status}`;
  if (!rawBody) {
    return { code: `HTTP_${status}`, message: fallback };
  }

  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { code?: string | number; status?: string; message?: string; type?: string };
      code?: string | number;
      message?: string;
    };
    const nested = parsed?.error;
    if (nested && typeof nested === "object") {
      return {
        code: nested.code ?? nested.status ?? nested.type ?? `HTTP_${status}`,
        message: nested.message || fallback,
      };
    }
    if (parsed && typeof parsed === "object") {
      return {
        code: parsed.code ?? `HTTP_${status}`,
        message: parsed.message || fallback,
      };
    }
  } catch {
    // Non-JSON error response; fall through to raw snippet.
  }

  return { code: `HTTP_${status}`, message: rawBody.slice(0, 300) };
}

export async function requestJson<T>(
  config: LlmAdapterConfig,
  opts: {
    method: "GET" | "POST";
    url: string;
    headers: Record<string, string>;
    body?: unknown;
    signal?: AbortSignal;
  },
): Promise<T> {
  const fetchFn = config.fetch ?? globalThis.fetch;
  const { signal, cleanup } = combineSignals(
    config.defaultTimeoutMs ?? DEFAULT_LLM_TIMEOUT_MS,
    opts.signal,
  );

  try {
    const response = await fetchFn(opts.url, {
      method: opts.method,
      headers: {
        Accept: "application/json",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...opts.headers,
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal,
    });

    const rawText = await response.text();
    if (!response.ok) {
      const details = extractErrorDetails(rawText, response.status, response.statusText);
      throw new LlmApiError({
        providerId: config.providerId,
        status: response.status,
        code: details.code,
        message: details.message,
      });
    }

    return (rawText ? JSON.parse(rawText) : {}) as T;
  } finally {
    cleanup();
  }
}
