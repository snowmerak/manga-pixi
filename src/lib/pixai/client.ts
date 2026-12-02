import {
  PixaiApiError,
  PixaiConfigError,
  PixaiTaskError,
  PixaiTimeoutError,
} from "./errors";
import {
  PIXAI_DEFAULT_BASE_URL,
  PIXAI_MIN_POLL_INTERVAL_MS,
  type CreateImageRequest,
  type CreateInpaintRequest,
  type InpaintConstraintsResponse,
  type ModelDetail,
  type ModelSizeConfig,
  type ModelVersion,
  type PixaiClientOptions,
  type PixaiColorPalettePreset,
  type PixaiErrorPayload,
  type PixaiMedia,
  type PixaiTask,
  type RegisterImageRequest,
  type SearchModelsParams,
  type SearchModelsResponse,
  type UploadUrlRequest,
  type UploadUrlResponse,
  type WaitForTaskOptions,
} from "./types";

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_WAIT_TIMEOUT_MS = 180_000;

type QueryValue = string | number | boolean | undefined;

function buildQueryString(params?: Record<string, QueryValue>): string {
  if (!params) {
    return "";
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

function createAbortError(reason?: unknown): Error {
  if (reason instanceof Error) {
    return reason;
  }
  const err = new Error(typeof reason === "string" ? reason : "The operation was aborted.");
  err.name = "AbortError";
  return err;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal.reason));
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timer);
      reject(createAbortError(signal?.reason));
    }

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function combineSignals(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
      return { signal: controller.signal, cleanup: () => {} };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

function parseErrorPayload(rawBody: string, status: number, statusText: string): PixaiErrorPayload & { status: number } {
  const fallbackMessage = statusText ? `HTTP ${status} ${statusText}` : `HTTP ${status}`;
  if (!rawBody) {
    return {
      code: `HTTP_${status}`,
      status,
      message: fallbackMessage,
    };
  }

  try {
    const parsed = JSON.parse(rawBody) as Partial<PixaiErrorPayload> | null;
    if (parsed && typeof parsed === "object") {
      return {
        code: parsed.code ?? `HTTP_${status}`,
        status: typeof parsed.status === "number" ? parsed.status : status,
        message: typeof parsed.message === "string" && parsed.message ? parsed.message : fallbackMessage,
        data: parsed.data && typeof parsed.data === "object" ? parsed.data : undefined,
        defined: typeof parsed.defined === "boolean" ? parsed.defined : undefined,
      };
    }
  } catch {
    // Response was not JSON; fall back to raw text snippet below.
  }

  return {
    code: `HTTP_${status}`,
    status,
    message: rawBody.slice(0, 300),
  };
}

/**
 * Server-side REST client for the PixAI API v2 (`https://api.pixai.art/v2`).
 */
export class PixaiClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultTimeoutMs: number;

  constructor(options: PixaiClientOptions) {
    const trimmedKey = options.apiKey?.trim() ?? "";
    if (!trimmedKey) {
      throw new PixaiConfigError(
        "PIXAI_API_KEY is missing or empty. Set PIXAI_API_KEY in your environment before creating PixaiClient.",
      );
    }

    const baseUrl = (options.baseUrl ?? PIXAI_DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
    if (!baseUrl) {
      throw new PixaiConfigError("PixAI baseUrl cannot be empty.");
    }

    this.apiKey = trimmedKey;
    this.baseUrl = baseUrl;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    opts?: {
      query?: Record<string, QueryValue>;
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
    },
  ): Promise<T> {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${this.baseUrl}${normalizedPath}${buildQueryString(opts?.query)}`;

    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };

    let body: string | undefined;
    if (opts?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }

    const { signal, cleanup } = combineSignals(
      opts?.timeoutMs ?? this.defaultTimeoutMs,
      opts?.signal,
    );

    try {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        signal,
      });

      const rawText = await response.text();
      if (!response.ok) {
        throw new PixaiApiError(parseErrorPayload(rawText, response.status, response.statusText));
      }

      if (!rawText) {
        return undefined as T;
      }
      return JSON.parse(rawText) as T;
    } finally {
      cleanup();
    }
  }

  /**
   * Starts an asynchronous image generation task (`POST /v2/image/create`).
   */
  createImage(body: CreateImageRequest, signal?: AbortSignal): Promise<PixaiTask> {
    return this.request<PixaiTask>("POST", "/image/create", { body, signal });
  }

  /**
   * Starts an asynchronous inpaint, outpaint, or redraw task (`POST /v2/gen-task/inpaint`).
   */
  createInpaint(body: CreateInpaintRequest, signal?: AbortSignal): Promise<PixaiTask> {
    return this.request<PixaiTask>("POST", "/gen-task/inpaint", { body, signal });
  }

  /**
   * Reads size limits and redraw presets for an inpaint preset (`GET /v2/gen-task/inpaint/constraints`).
   */
  getInpaintConstraints(
    modelPreset: string,
    signal?: AbortSignal,
  ): Promise<InpaintConstraintsResponse> {
    return this.request<InpaintConstraintsResponse>("GET", "/gen-task/inpaint/constraints", {
      query: { modelPreset },
      signal,
    });
  }

  /**
   * Reads the current status and outputs of a task (`GET /v2/task/{id}`).
   */
  getTask(
    taskId: string,
    options?: { withParameters?: boolean; signal?: AbortSignal },
  ): Promise<PixaiTask> {
    const trimmedId = taskId.trim();
    if (!trimmedId) {
      throw new PixaiConfigError("taskId cannot be empty.");
    }

    return this.request<PixaiTask>("GET", `/task/${encodeURIComponent(trimmedId)}`, {
      query: options?.withParameters ? { with_parameters: "true" } : undefined,
      signal: options?.signal,
    });
  }

  /**
   * Polls `getTask` until the task completes, fails, cancels, times out, or is aborted.
   * Enforces PixAI's 1.5s minimum poll interval.
   */
  async waitForTask(taskId: string, options?: WaitForTaskOptions): Promise<PixaiTask> {
    const intervalMs = Math.max(
      options?.intervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      PIXAI_MIN_POLL_INTERVAL_MS,
    );
    const timeoutMs = options?.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS;
    const deadline = Date.now() + timeoutMs;
    const maxInitialNotFoundRetries = 5;
    let initialNotFoundCount = 0;
    let lastTask: PixaiTask | undefined;

    while (true) {
      if (options?.signal?.aborted) {
        throw createAbortError(options.signal.reason);
      }

      let task: PixaiTask;
      try {
        task = await this.getTask(taskId, { signal: options?.signal });
      } catch (error) {
        const isInitialTransientNotFound =
          lastTask === undefined &&
          error instanceof PixaiApiError &&
          error.status === 404 &&
          initialNotFoundCount < maxInitialNotFoundRetries;

        if (!isInitialTransientNotFound) {
          throw error;
        }

        initialNotFoundCount += 1;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) {
          throw new PixaiTimeoutError(taskId, timeoutMs, lastTask);
        }
        await sleep(Math.min(intervalMs, remainingMs), options?.signal);
        continue;
      }

      lastTask = task;
      options?.onUpdate?.(task);

      if (task.status === "completed") {
        return task;
      }

      if (task.status === "failed" || task.status === "cancelled") {
        throw new PixaiTaskError(task);
      }

      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw new PixaiTimeoutError(taskId, timeoutMs, lastTask);
      }

      await sleep(Math.min(intervalMs, remainingMs), options?.signal);
    }
  }

  /**
   * Convenience wrapper that creates an image task and waits until completion.
   */
  async generateImage(
    body: CreateImageRequest,
    waitOptions?: WaitForTaskOptions,
  ): Promise<PixaiTask> {
    const task = await this.createImage(body, waitOptions?.signal);
    waitOptions?.onUpdate?.(task);

    if (task.status === "completed") {
      return task;
    }
    if (task.status === "failed" || task.status === "cancelled") {
      throw new PixaiTaskError(task);
    }

    return this.waitForTask(task.id, waitOptions);
  }

  /** Step 1 of image upload: get a presigned upload URL (`POST /v2/media/image/upload-url`). */
  getImageUploadUrl(
    body: UploadUrlRequest = {},
    signal?: AbortSignal,
  ): Promise<UploadUrlResponse> {
    return this.request<UploadUrlResponse>("POST", "/media/image/upload-url", {
      body,
      signal,
    });
  }

  /** Step 3 of image upload: register an uploaded image (`POST /v2/media/image/register`). */
  registerImage(
    body: RegisterImageRequest,
    signal?: AbortSignal,
  ): Promise<PixaiMedia> {
    return this.request<PixaiMedia>("POST", "/media/image/register", {
      body,
      signal,
    });
  }

  /**
   * Uploads raw image bytes using PixAI's 3-step presigned upload flow.
   * Note: Authorization header is intentionally omitted when PUTting to `uploadUrl`.
   */
  async uploadImage(
    data: Uint8Array | ArrayBuffer | Blob,
    contentType: string,
    options?: { isEphemeral?: boolean; signal?: AbortSignal },
  ): Promise<PixaiMedia> {
    const { uploadUrl, externalId } = await this.getImageUploadUrl(
      options?.isEphemeral !== undefined ? { isEphemeral: options.isEphemeral } : {},
      options?.signal,
    );

    const { signal, cleanup } = combineSignals(this.defaultTimeoutMs, options?.signal);
    let putResponse: Response;
    try {
      const bodyPayload: BodyInit =
        data instanceof Uint8Array
          ? new Blob([Uint8Array.from(data)], { type: contentType })
          : data instanceof ArrayBuffer
            ? new Blob([data], { type: contentType })
            : data;

      putResponse = await this.fetchImpl(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": contentType,
        },
        body: bodyPayload,
        signal,
      });
    } finally {
      cleanup();
    }

    if (!putResponse.ok) {
      const rawText = await putResponse.text().catch(() => "");
      throw new PixaiApiError(
        parseErrorPayload(rawText, putResponse.status, putResponse.statusText),
      );
    }

    return this.registerImage(
      {
        externalId,
        ...(options?.isEphemeral !== undefined ? { isEphemeral: options.isEphemeral } : {}),
      },
      options?.signal,
    );
  }

  /** Resolves 1-100 media IDs to their URLs (`GET /v2/media/batch`). */
  batchGetMedia(ids: string[], signal?: AbortSignal): Promise<PixaiMedia[]> {
    if (ids.length < 1 || ids.length > 100) {
      throw new PixaiConfigError(
        `batchGetMedia requires between 1 and 100 media IDs (received ${ids.length}).`,
      );
    }

    return this.request<PixaiMedia[]>("GET", "/media/batch", {
      query: { ids: ids.join(",") },
      signal,
    });
  }

  /** Searches models and LoRAs (`GET /v2/generation-model/search`). */
  searchModels(params: SearchModelsParams, signal?: AbortSignal): Promise<SearchModelsResponse> {
    return this.request<SearchModelsResponse>("GET", "/generation-model/search", {
      query: {
        usageType: params.usageType,
        keyword: params.keyword,
        loraBaseModelTypes: params.loraBaseModelTypes,
        baseModelIds: params.baseModelIds,
        source: params.source,
        baseModelType: params.baseModelType,
        permittedUse: params.permittedUse,
        postedWithin: params.postedWithin,
        authorId: params.authorId,
        size: params.size,
        offset: params.offset,
      },
      signal,
    });
  }

  /** Reads a model or LoRA by model ID (`GET /v2/generation-model/{id}`). */
  getModel(modelId: string, signal?: AbortSignal): Promise<ModelDetail> {
    return this.request<ModelDetail>(
      "GET",
      `/generation-model/${encodeURIComponent(modelId)}`,
      { signal },
    );
  }

  /** Lists versions of a model (`GET /v2/generation-model/{modelId}/versions`). */
  listModelVersions(
    modelId: string,
    options?: { baseModelType?: string; signal?: AbortSignal },
  ): Promise<ModelVersion[]> {
    return this.request<ModelVersion[]>(
      "GET",
      `/generation-model/${encodeURIComponent(modelId)}/versions`,
      {
        query: options?.baseModelType ? { baseModelType: options.baseModelType } : undefined,
        signal: options?.signal,
      },
    );
  }

  /** Reads a model version by version ID (`GET /v2/generation-model-version/{id}`). */
  getModelVersion(versionId: string, signal?: AbortSignal): Promise<ModelVersion> {
    return this.request<ModelVersion>(
      "GET",
      `/generation-model-version/${encodeURIComponent(versionId)}`,
      { signal },
    );
  }

  /** Lists allowed sizes and presets for a model version (`GET /v2/generation-model/{modelVersionId}/size-config`). */
  getModelSizeConfig(modelVersionId: string, signal?: AbortSignal): Promise<ModelSizeConfig> {
    return this.request<ModelSizeConfig>(
      "GET",
      `/generation-model/${encodeURIComponent(modelVersionId)}/size-config`,
      { signal },
    );
  }

  /** Lists PixAI color palette presets (`GET /v2/color-palettes/presets`). */
  listColorPalettePresets(options?: {
    lang?: string;
    signal?: AbortSignal;
  }): Promise<{ palettes: PixaiColorPalettePreset[] }> {
    return this.request<{ palettes: PixaiColorPalettePreset[] }>(
      "GET",
      "/color-palettes/presets",
      {
        query: options?.lang ? { lang: options.lang } : undefined,
        signal: options?.signal,
      },
    );
  }

  /**
   * Verifies `PIXAI_API_KEY` authentication without spending credits.
   * Uses `GET /v2/task/1`: a 404 (`NOT_FOUND`) confirms the Bearer token passed authentication,
   * while an invalid/missing key throws a 401 `PixaiApiError`.
   */
  async verifyCredentials(signal?: AbortSignal): Promise<{ authenticated: true }> {
    try {
      await this.getTask("1", { signal });
      return { authenticated: true };
    } catch (error) {
      if (error instanceof PixaiApiError && error.status === 404) {
        return { authenticated: true };
      }
      throw error;
    }
  }
}

/**
 * Instantiates a `PixaiClient` using `process.env.PIXAI_API_KEY` and optional `PIXAI_API_BASE_URL`.
 */
export function createPixaiClientFromEnv(
  overrides?: Partial<PixaiClientOptions>,
): PixaiClient {
  return new PixaiClient({
    apiKey: overrides?.apiKey ?? process.env.PIXAI_API_KEY ?? "",
    baseUrl: overrides?.baseUrl ?? process.env.PIXAI_API_BASE_URL ?? PIXAI_DEFAULT_BASE_URL,
    fetch: overrides?.fetch,
    defaultTimeoutMs: overrides?.defaultTimeoutMs,
  });
}
