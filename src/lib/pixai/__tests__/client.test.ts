import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createPixaiClientFromEnv,
  PIXAI_MIN_POLL_INTERVAL_MS,
  PIXAI_MODELS,
  PixaiApiError,
  PixaiClient,
  PixaiConfigError,
  PixaiTaskError,
  PixaiTimeoutError,
  type PixaiTask,
} from "@/lib/pixai";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeTask(overrides: Partial<PixaiTask> = {}): PixaiTask {
  return {
    id: "task-123",
    status: "waiting",
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    outputs: {
      mediaIds: [],
      mediaUrls: [],
    },
    ...overrides,
  };
}

describe("PixaiClient", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("throws PixaiConfigError when apiKey is empty or PIXAI_API_KEY env is unset", () => {
    expect(() => new PixaiClient({ apiKey: "" })).toThrow(PixaiConfigError);
    expect(() => new PixaiClient({ apiKey: "   " })).toThrow(PixaiConfigError);

    vi.stubEnv("PIXAI_API_KEY", "");
    expect(() => createPixaiClientFromEnv()).toThrow(PixaiConfigError);
  });

  it("creates client from PIXAI_API_KEY env, normalizes baseUrl, and sends Bearer header", async () => {
    vi.stubEnv("PIXAI_API_KEY", "test-secret-token");
    vi.stubEnv("PIXAI_API_BASE_URL", "https://api.pixai.art/v2///");

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(makeTask({ id: "task-999" }), 201),
    );

    const client = createPixaiClientFromEnv({ fetch: fetchMock });
    const task = await client.createImage({
      modelVersionId: PIXAI_MODELS.TSUBAKI_3,
      prompt: "1girl, rooftop sunset",
      aspectRatio: "3:4",
      mode: "standard",
    });

    expect(task.id).toBe("task-999");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.pixai.art/v2/image/create");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Accept: "application/json",
      Authorization: "Bearer test-secret-token",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      modelVersionId: PIXAI_MODELS.TSUBAKI_3,
      prompt: "1girl, rooftop sunset",
      aspectRatio: "3:4",
      mode: "standard",
    });
  });

  it("reads task with optional with_parameters=true query param", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(makeTask({ id: "t-1", status: "running" })));

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });
    const task = await client.getTask("t-1", { withParameters: true });

    expect(task.status).toBe("running");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.pixai.art/v2/task/t-1?with_parameters=true",
    );
  });

  it("polls waitForTask until completed and clamps interval to >= 1500ms", async () => {
    vi.useFakeTimers();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(makeTask({ status: "waiting" })))
      .mockResolvedValueOnce(jsonResponse(makeTask({ status: "running" })))
      .mockResolvedValueOnce(
        jsonResponse(
          makeTask({
            status: "completed",
            outputs: {
              mediaIds: ["m-1"],
              mediaUrls: ["https://images-ng.pixai.art/images/orig/example.png"],
            },
          }),
        ),
      );

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });
    const statuses: string[] = [];

    const promise = client.waitForTask("task-123", {
      intervalMs: 200, // Should clamp to PIXAI_MIN_POLL_INTERVAL_MS (1500ms)
      timeoutMs: 30_000,
      onUpdate: (t) => statuses.push(t.status),
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PIXAI_MIN_POLL_INTERVAL_MS - 100);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(PIXAI_MIN_POLL_INTERVAL_MS);
    const finished = await promise;

    expect(finished.status).toBe("completed");
    expect(statuses).toEqual(["waiting", "running", "completed"]);
  });

  it("recovers from initial transient 404 responses during waitForTask polling", async () => {
    vi.useFakeTimers();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ defined: true, code: "NOT_FOUND", status: 404, message: "Task not found" }, 404),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          makeTask({
            status: "completed",
            outputs: {
              mediaIds: ["m-2"],
              mediaUrls: ["https://images-ng.pixai.art/images/orig/recovered.png"],
            },
          }),
        ),
      );

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });
    const promise = client.waitForTask("task-404-recover", { intervalMs: 1500, timeoutMs: 10_000 });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PIXAI_MIN_POLL_INTERVAL_MS);
    const finished = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(finished.status).toBe("completed");
  });

  it("throws PixaiTaskError when task fails or is cancelled", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          makeTask({
            status: "failed",
            taskStatusMsgI18n: { key: "ERR", defaultMessage: "GPU worker crashed" },
          }),
        ),
      )
      .mockResolvedValueOnce(jsonResponse(makeTask({ status: "cancelled" })));

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });

    await expect(client.waitForTask("task-fail")).rejects.toMatchObject({
      name: "PixaiTaskError",
      reason: "GPU worker crashed",
    });

    await expect(client.waitForTask("task-cancel")).rejects.toBeInstanceOf(PixaiTaskError);
  });

  it("throws PixaiTimeoutError when waitForTask exceeds timeoutMs", async () => {
    vi.useFakeTimers();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse(makeTask({ status: "waiting" })));

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });

    const waitPromise = client.waitForTask("task-slow", {
      intervalMs: 1500,
      timeoutMs: 2000,
    });
    const assertion = expect(waitPromise).rejects.toBeInstanceOf(PixaiTimeoutError);

    await vi.advanceTimersByTimeAsync(2500);
    await assertion;
  });

  it("aborts waitForTask when AbortSignal triggers", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(makeTask({ status: "waiting" })));

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });
    const promise = client.waitForTask("task-abort", {
      intervalMs: 2000,
      signal: controller.signal,
    });
    const assertion = expect(promise).rejects.toThrow("user cancelled");

    await vi.advanceTimersByTimeAsync(100);
    controller.abort(new Error("user cancelled"));
    await assertion;
  });

  it("uploads image via presigned URL without sending Authorization header on PUT", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          uploadUrl: "https://storage.example.com/presigned?sig=abc",
          externalId: "ext-uuid-1",
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: "media-777",
          type: "IMAGE",
          urls: [{ variant: "PUBLIC", url: "https://images-ng.pixai.art/media-777.png" }],
        }),
      );

    const client = new PixaiClient({ apiKey: "secret-key", fetch: fetchMock });
    const media = await client.uploadImage(new Uint8Array([1, 2, 3]), "image/png", {
      isEphemeral: true,
    });

    expect(media.id).toBe("media-777");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    expect(fetchMock.mock.calls[0][0]).toBe("https://api.pixai.art/v2/media/image/upload-url");
    expect(fetchMock.mock.calls[1][0]).toBe("https://storage.example.com/presigned?sig=abc");

    const putInit = fetchMock.mock.calls[1][1];
    expect(putInit?.method).toBe("PUT");
    expect(putInit?.headers).toEqual({ "Content-Type": "image/png" });
    expect((putInit?.headers as Record<string, string>).Authorization).toBeUndefined();

    expect(fetchMock.mock.calls[2][0]).toBe("https://api.pixai.art/v2/media/image/register");
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toEqual({
      externalId: "ext-uuid-1",
      isEphemeral: true,
    });
  });

  it("validates batchGetMedia IDs and queries media/batch, models, size-config, and palettes", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse([{ id: "m1", type: "IMAGE" }]))
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "mod1", title: "Tsubaki.3", type: "MMDIT26B_MODEL" }], hasMore: false }))
      .mockResolvedValueOnce(jsonResponse({ id: PIXAI_MODELS.TSUBAKI_3, modelId: "m", modelTitle: "Tsubaki.3" }))
      .mockResolvedValueOnce(jsonResponse({ ranges: [] }))
      .mockResolvedValueOnce(jsonResponse({ palettes: [] }));

    const client = new PixaiClient({ apiKey: "k", fetch: fetchMock });

    expect(() => client.batchGetMedia([])).toThrow(PixaiConfigError);

    const media = await client.batchGetMedia(["m1", "m2"]);
    expect(media).toHaveLength(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.pixai.art/v2/media/batch?ids=m1%2Cm2");

    const search = await client.searchModels({ usageType: "MODEL", keyword: "Tsubaki", size: 5 });
    expect(search.data[0].title).toBe("Tsubaki.3");
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://api.pixai.art/v2/generation-model/search?usageType=MODEL&keyword=Tsubaki&size=5",
    );

    await client.getModelVersion(PIXAI_MODELS.TSUBAKI_3);
    expect(fetchMock.mock.calls[2][0]).toBe(
      `https://api.pixai.art/v2/generation-model-version/${PIXAI_MODELS.TSUBAKI_3}`,
    );

    await client.getModelSizeConfig(PIXAI_MODELS.TSUBAKI_3);
    expect(fetchMock.mock.calls[3][0]).toBe(
      `https://api.pixai.art/v2/generation-model/${PIXAI_MODELS.TSUBAKI_3}/size-config`,
    );

    await client.listColorPalettePresets({ lang: "ko" });
    expect(fetchMock.mock.calls[4][0]).toBe(
      "https://api.pixai.art/v2/color-palettes/presets?lang=ko",
    );
  });

  it("parses both v2 BAD_REQUEST errors and numeric-code 401 errors without leaking API key", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            defined: false,
            code: "BAD_REQUEST",
            status: 400,
            message: "Input validation failed",
            data: { issues: [{ path: ["prompt"], message: "Required" }] },
          },
          400,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            message: "Invalid token: Invalid Compact JWS",
            code: 40100001,
          },
          401,
        ),
      );

    const client = new PixaiClient({ apiKey: "super-secret-api-key", fetch: fetchMock });

    await expect(
      client.createImage({ modelVersionId: PIXAI_MODELS.TSUBAKI_3, prompt: "" }),
    ).rejects.toMatchObject({
      name: "PixaiApiError",
      status: 400,
      code: "BAD_REQUEST",
      defined: false,
      data: { issues: [{ path: ["prompt"], message: "Required" }] },
    });

    try {
      await client.getTask("1");
      throw new Error("Expected PixaiApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(PixaiApiError);
      const apiErr = err as PixaiApiError;
      expect(apiErr.status).toBe(401);
      expect(apiErr.code).toBe(40100001);
      expect(apiErr.message).not.toContain("super-secret-api-key");
    }
  });

  it("verifyCredentials succeeds on 404 NOT_FOUND and fails on 401", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          { defined: true, code: "NOT_FOUND", status: 404, message: "Task not found" },
          404,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: "Invalid token: Invalid Compact JWS", code: 40100001 }, 401),
      );

    const validClient = new PixaiClient({ apiKey: "valid", fetch: fetchMock });
    await expect(validClient.verifyCredentials()).resolves.toEqual({ authenticated: true });

    const invalidClient = new PixaiClient({ apiKey: "invalid", fetch: fetchMock });
    await expect(invalidClient.verifyCredentials()).rejects.toMatchObject({
      status: 401,
      code: 40100001,
    });
  });
});
